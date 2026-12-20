import { app, BrowserWindow, Menu, nativeTheme, screen } from 'electron'
import path from 'path'
import { displayAt, dockBounds, onAnyDisplay, type Disp } from '../shared/placement'
import { db, saveSettings } from './store'
import { setNotesShortcut } from './meetings'
import type { Settings } from '../shared/types'
import { checkOnOpen, combos, machine, overlayLog, pushState, refreshGpu, res, S } from './state'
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
  if (page === 'settings') void refreshGpu() // engine settings: the graphics card may have changed since the cached look
  if (!S.dash || S.dash.isDestroyed()) {
    const w = (S.dash = new BrowserWindow({
      width: 1120, height: 740, minWidth: 900, minHeight: 600, show: false, frame: false,
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#0c0b10' : '#f7f6f9', title: 'Murmur', icon: res('icon.png'),
      webPreferences: webPrefs
    }))
    loadPage(w, 'index', page)
    w.once('ready-to-show', () => w.show())
    w.on('closed', () => { if (S.dash === w) S.dash = null }) // closing frees the window's renderer memory; opening makes a new one
    return
  }
  if (page) S.dash.webContents.send('navigate', page)
  S.dash.show()
  S.dash.focus()
}

// The line: docked at the middle of the chosen edge of the monitor under the cursor, in every phase (also while recording).
// Topmost is native (WS_EX_TOPMOST via 'screen-saver' level) and re-asserted after every move, display change and re-creation. It never takes focus.
let placeTimer: NodeJS.Timeout | undefined
// cached: the follow poll runs up to every 30 ms; refreshed on every display change
let displays: Disp[] | null = null
export const allDisplays = (): Disp[] => {
  if (displays) return displays
  const l = screen.getAllDisplays().map((d) => ({ id: d.id, workArea: d.workArea }))
  if (l.length) displays = l // an empty list (monitors asleep, remote desktop gone) is never kept
  return l
}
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
    if (!overlay || overlay.isDestroyed() || S.drag || !allDisplays().length) return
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
    width: 300, height: 260, show: false, frame: false, transparent: true, resizable: false, movable: false,
    focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, minimizable: false, maximizable: false,
    webPreferences: { ...webPrefs, backgroundThrottling: false }
  })
  S.overlay = overlay
  overlay.setAlwaysOnTop(true, 'screen-saver')
  overlay.setIgnoreMouseEvents(true, { forward: true })
  overlay.setVisibleOnAllWorkspaces(true)
  loadPage(overlay, 'overlay')
  overlay.once('ready-to-show', () => {
    placeOverlay(true)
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

/** One-time watchers: display changes, and following the cursor to another monitor (250 ms poll when idle, 30 ms while dictating). */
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
  const follow = (): void => {
    setTimeout(follow, S.phase === 'idle' ? 250 : 30) // fast only while dictating, so the line keeps up with the cursor; scheduled first so one throw cannot end the loop
    const ds = allDisplays()
    if (S.overlay && !S.drag && ds.length && displayAt(ds, screen.getCursorScreenPoint()).id !== S.lastDisplay) placeOverlay(true)
  }
  follow()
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
