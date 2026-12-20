import { app, BrowserWindow, Menu, nativeTheme, screen } from 'electron'
import path from 'path'
import { displayAt, dockBounds, onAnyDisplay, type Disp } from '../shared/placement'
import { hitBox, stepHover, type Box, type HoverState } from '../shared/hover'
import { leftButtonDown } from './platform'
import { db, saveSettings } from './store'
import { setNotesShortcut } from './meetings'
import type { Settings } from '../shared/types'
import { checkOnOpen, combos, machine, overlayLog, pushState, res, S } from './state'
import { releaseHold } from './dictation'

export const toOverlay = (cmd: string, payload: Record<string, unknown> = {}) => S.overlay?.webContents.send('cmd', { cmd, ...payload })
export const fromOverlay = (e: Electron.IpcMainEvent) => !!S.overlay && e.sender === S.overlay.webContents
export const isOverlay = (f: Electron.WebFrameMain | null): boolean => {
  const top = f?.top
  const mf = S.overlay?.webContents.mainFrame
  return !!top && !!mf && top.processId === mf.processId && top.routingId === mf.routingId
}

export function applySettings(s: Settings): void {
  machine.doubleTapMs = s.doubleTapMs
  machine.holdMs = s.holdMs
  combos.handsfree = s.handsfreeKeys
  combos.hold = s.holdKeys
  setNotesShortcut(s.notesKeys)
  nativeTheme.themeSource = s.theme
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: s.launchAtLogin, args: ['--hidden'] })
  S.overlay?.webContents.send('cmd', { cmd: 'settings', triggerKey: s.triggerKey, paused: s.paused, handsfreeKeys: s.handsfreeKeys, notesKeys: s.notesKeys, dock: s.dock })
  placeOverlay()
  buildTrayMenu()
}

// ---------------------------------------------------------------- windows
function loadPage(win: BrowserWindow, page: string, hash = ''): void {
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/${page}.html${hash ? '#' + hash : ''}`)
  else win.loadFile(path.join(__dirname, `../renderer/${page}.html`), { hash })
}
const webPrefs = { preload: path.join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }

export function showDash(page = ''): void {
  checkOnOpen()
  if (!S.dash) {
    S.dash = new BrowserWindow({
      width: 1120, height: 740, minWidth: 900, minHeight: 600, show: false, frame: false,
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#0c0b10' : '#f7f6f9', title: 'Murmur', icon: res('icon.png'),
      webPreferences: webPrefs
    })
    loadPage(S.dash, 'index', page)
    S.dash.once('ready-to-show', () => S.dash?.show())
    S.dash.on('close', (e) => {
      if (!S.quitting) (e.preventDefault(), S.dash?.hide())
    })
    S.dash.on('closed', () => (S.dash = null))
    return
  }
  if (page) S.dash.webContents.send('navigate', page)
  S.dash.show()
  S.dash.focus()
}

// The line: docked at the middle of the chosen edge of the monitor under the cursor, in every phase (also while recording).
// Topmost is native (WS_EX_TOPMOST via 'screen-saver' level) and re-asserted after every move, display change and re-creation. It never takes focus.
let placeTimer: NodeJS.Timeout | undefined
// cached: the follow poll runs every 30 ms; refreshed on every display change
let displays: Disp[] | null = null
export const allDisplays = (): Disp[] => (displays ??= screen.getAllDisplays().map((d) => ({ id: d.id, workArea: d.workArea })))
function overlayBounds(): Electron.Rectangle {
  const d = displayAt(allDisplays(), screen.getCursorScreenPoint())
  S.lastDisplay = d.id
  return dockBounds(d.workArea, db.settings.dock)
}
export function raiseOverlay(): void {
  const overlay = S.overlay
  if (!overlay || overlay.isDestroyed()) return
  overlay.setAlwaysOnTop(true, 'screen-saver')
  if (!overlay.isVisible()) overlay.showInactive()
}
function setOverlayBounds(b: Electron.Rectangle): void {
  const overlay = S.overlay
  if (!overlay || overlay.isDestroyed()) return
  resetHover()
  overlay.setBounds(b)
  const c = overlay.getBounds() // crossing monitors with different scaling can land the first call rescaled: set once more if so
  if (c.x !== b.x || c.y !== b.y || c.width !== b.width || c.height !== b.height) overlay.setBounds(b)
  raiseOverlay()
  overlayLog(`place ${b.x},${b.y} ${b.width}x${b.height} display=${S.lastDisplay} dock=${db.settings.dock} topmost=${overlay.isAlwaysOnTop()} visible=${overlay.isVisible()}`)
}
export function placeOverlay(now = false): void {
  clearTimeout(placeTimer)
  const run = () => {
    const overlay = S.overlay
    if (!overlay || overlay.isDestroyed() || S.drag) return
    const b = overlayBounds()
    const c = overlay.getBounds()
    if (c.x === b.x && c.y === b.y && c.width === b.width && c.height === b.height) return raiseOverlay()
    setOverlayBounds(b)
  }
  if (now) run()
  else placeTimer = setTimeout(run, 120)
}

export function createOverlay(): void {
  const overlay = new BrowserWindow({
    width: 300, height: 140, show: false, frame: false, transparent: true, resizable: false, movable: false,
    focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, minimizable: false, maximizable: false,
    webPreferences: { ...webPrefs, backgroundThrottling: false }
  })
  S.overlay = overlay
  overlay.setAlwaysOnTop(true, 'screen-saver')
  overlay.setIgnoreMouseEvents(true, { forward: true })
  overlay.setVisibleOnAllWorkspaces(true)
  loadPage(overlay, 'overlay')
  overlay.once('ready-to-show', () => {
    setOverlayBounds(overlayBounds())
    applySettings(db.settings)
  })
  // renderer crashed: bring the line back (any dictation in it is lost; main resets to idle)
  overlay.webContents.on('render-process-gone', (_e, d) => {
    overlayLog(`renderer gone: ${d.reason}`)
    if (S.quitting) return
    S.phase = 'idle'
    machine.sync(false)
    releaseHold()
    const old = S.overlay
    S.overlay = null
    old?.destroy()
    createOverlay()
  })
}

// Main owns hover: the window takes the mouse only while the real cursor rests on the dock (rect sent by the renderer, window-relative DIP)
let dockRect: Box | null = null
let hover: HoverState = { inside: false, run: 0 }
export const setDockRect = (r: Box): void => void (dockRect = r)
/** Back to click-through; the next poll re-evaluates from the cursor. */
export function resetHover(): void {
  hover = { inside: false, run: 0 }
  if (!S.overlay || S.overlay.isDestroyed()) return
  S.overlay.setIgnoreMouseEvents(true, { forward: true })
  toOverlay('hover', { inside: false })
}
function pollHover(): void {
  const o = S.overlay
  if (!o || o.isDestroyed() || S.drag || !dockRect) return
  const p = screen.getCursorScreenPoint()
  const b = o.getBounds()
  if (!hover.inside && !hitBox(p, b, { x: -60, y: -60, width: b.width + 120, height: b.height + 120 }, 0)) return void (hover.run = 0)
  if (leftButtonDown()) return // a press in progress keeps whatever state it started in
  // idle zone must be rested on for 150 ms (5 polls) so passing through or grabbing a scrollbar never triggers it; the pill reacts at once
  const next = stepHover(hover, hitBox(p, b, dockRect), S.phase === 'idle' ? 5 : 1, 2)
  const changed = next.inside !== hover.inside
  hover = next
  if (!changed) return
  o.setIgnoreMouseEvents(!next.inside, { forward: true })
  toOverlay('hover', { inside: next.inside })
}

/** One-time watchers: display changes, and following the cursor to another monitor (400 ms poll, moves only when the monitor changes). */
export function watchDisplays(): void {
  const replace = () => ((displays = null), placeOverlay())
  screen.on('display-metrics-changed', replace)
  screen.on('display-added', replace)
  screen.on('display-removed', () => {
    displays = null
    // the line's monitor may be gone: never leave it stranded
    if (S.overlay && !onAnyDisplay(S.overlay.getBounds(), allDisplays())) placeOverlay(true)
    else replace()
  })
  setInterval(() => {
    pollHover()
    if (!S.overlay || S.drag) return
    const id = displayAt(allDisplays(), screen.getCursorScreenPoint()).id
    if (id !== S.lastDisplay) placeOverlay(true)
  }, 30) // fast enough to feel instant when the cursor crosses monitors; only moves when the monitor changes
}

export function buildTrayMenu(): void {
  const tray = S.tray
  if (!tray) return
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Murmur', click: () => showDash() },
      { label: db.settings.paused ? 'Resume shortcut' : 'Pause shortcut', click: () => (saveSettings({ paused: !db.settings.paused }), applySettings(db.settings), pushState()) },
      { type: 'separator' },
      { label: 'Quit Murmur', click: () => app.quit() }
    ])
  )
  tray.setToolTip(db.settings.paused ? 'Murmur (paused)' : 'Murmur: double-tap the shortcut to dictate')
}
