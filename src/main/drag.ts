import { BrowserWindow, screen } from 'electron'
import { displayAt, nearestEdge, type Disp } from '../shared/placement'
import { db, saveSettings } from './store'
import { leftButtonDown } from './platform'
import { overlayLog, S } from './state'
import { allDisplays, applySettings, placeOverlay, raiseOverlay, resetHover } from './windows'

// ---- drag to an edge: the line follows the cursor and four subtle targets show on the monitor; release snaps to the nearest edge
const TARGETS_HTML = 'data:text/html;charset=utf-8,' + encodeURIComponent(`<!doctype html><html><head><style>
html,body{margin:0;height:100%;background:transparent;overflow:hidden}
i{position:absolute;display:block;border-radius:18px;background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.22);box-shadow:0 4px 24px rgba(0,0,0,.25);transition:background .14s ease,transform .14s ease,border-color .14s ease;opacity:0;animation:in .18s ease-out forwards}
i.on{background:rgba(255,255,255,.30);border-color:rgba(255,255,255,.6);transform:scale(1.08)}
#left{left:10px;top:calc(50% - 50px);width:26px;height:100px}#right{right:10px;top:calc(50% - 50px);width:26px;height:100px}
#top{top:10px;left:calc(50% - 50px);width:100px;height:26px}#bottom{bottom:10px;left:calc(50% - 50px);width:100px;height:26px}
@keyframes in{to{opacity:1}}@media (prefers-reduced-motion:reduce){i{animation:none;opacity:1;transition:none}}
</style></head><body><i id="left"></i><i id="right"></i><i id="top"></i><i id="bottom"></i>
<script>window.hi=(e)=>document.querySelectorAll('i').forEach((x)=>x.classList.toggle('on',x.id===e))</script></body></html>`)

const hiEdge = (t: BrowserWindow, edge: string): void => void t.webContents.executeJavaScript(`window.hi && window.hi('${edge}')`).catch(() => {})

function showTargets(d: Disp): BrowserWindow {
  const t = new BrowserWindow({
    ...d.workArea, show: false, frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true,
    alwaysOnTop: true, hasShadow: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  t.setIgnoreMouseEvents(true) // fully click-through: never takes mouse input
  t.setAlwaysOnTop(true, 'screen-saver', 0) // just below the line
  void t.loadURL(TARGETS_HTML)
  t.webContents.once('did-finish-load', () => S.drag && !t.isDestroyed() && hiEdge(t, S.drag.edge)) // once on load; later only on a change
  t.once('ready-to-show', () => (t.isDestroyed() ? undefined : (t.showInactive(), raiseOverlay())))
  return t
}

/** Button pressed on the line: once the real left button has moved the cursor 5 px, the drag starts; releasing it snaps. Works from the OS button state, so it does not depend on the page's pointer events. */
let armTimer: NodeJS.Timeout | null = null
export function armDrag(): void {
  if (armTimer) clearInterval(armTimer)
  const p0 = screen.getCursorScreenPoint()
  const stop = (): void => { clearInterval(mine); if (armTimer === mine) armTimer = null } // only this arm's own timer: a newer arm may own armTimer now
  const mine = (armTimer = setInterval(() => {
    if (!leftButtonDown()) return (overlayLog('drag arm ended without a move (click, or button not seen)'), stop())
    const p = screen.getCursorScreenPoint()
    if (Math.hypot(p.x - p0.x, p.y - p0.y) >= 5) { stop(); beginDrag() }
  }, 16))
  setTimeout(stop, 3000)
}

export function beginDrag(): void {
  endDrag(false)
  if (!S.overlay) return
  const p0 = screen.getCursorScreenPoint()
  const b0 = S.overlay.getBounds()
  const d0 = displayAt(allDisplays(), p0)
  overlayLog('drag start')
  S.drag = {
    targets: showTargets(d0),
    display: d0.id,
    edge: db.settings.dock,
    timeout: setTimeout(() => endDrag(true), 15_000), // a lost pointer-up never leaves targets on screen
    timer: setInterval(() => {
      try {
        const drag = S.drag
        const overlay = S.overlay
        if (!drag || !overlay) return endDrag(false)
        if (!leftButtonDown()) return endDrag(true) // released: snap to the nearest edge
        const p = screen.getCursorScreenPoint()
        const all = allDisplays()
        if (!all.some((x) => p.x >= x.workArea.x && p.x < x.workArea.x + x.workArea.width && p.y >= x.workArea.y && p.y < x.workArea.y + x.workArea.height)) {
          // cursor left every work area (e.g. onto the taskbar or off-screen): wait at the edge, cancel only when not on any monitor at all
          if (!screen.getAllDisplays().some((x) => p.x >= x.bounds.x && p.x < x.bounds.x + x.bounds.width && p.y >= x.bounds.y && p.y < x.bounds.y + x.bounds.height)) return endDrag(false)
        }
        overlay.setPosition(b0.x + p.x - p0.x, b0.y + p.y - p0.y)
        const d = displayAt(all, p)
        if (d.id !== drag.display) {
          drag.targets?.destroy()
          drag.targets = showTargets(d)
          drag.display = d.id
        }
        const edge = nearestEdge(d.workArea, p)
        if (edge !== drag.edge) {
          drag.edge = edge
          if (drag.targets && !drag.targets.webContents.isLoading()) hiEdge(drag.targets, edge) // still loading: did-finish-load sends the latest edge
        }
      } catch (e) {
        overlayLog(`drag error: ${(e as Error).message}`)
        endDrag(false)
      }
    }, 16)
  }
}

/** Every drag exit path ends here exactly once: release (commit), cancel, timeout, lost display or error. */
export function endDrag(commit: boolean): void {
  const d = S.drag
  if (!d) return
  S.drag = null
  try {
    clearInterval(d.timer)
    clearTimeout(d.timeout)
    if (commit) {
      const p = screen.getCursorScreenPoint()
      saveSettings({ dock: nearestEdge(displayAt(allDisplays(), p).workArea, p) })
    }
  } finally {
    if (d.targets && !d.targets.isDestroyed()) d.targets.destroy()
    overlayLog(`drag end ${commit ? 'snap ' + db.settings.dock : 'cancel'}`)
    S.lastDisplay = -1
    resetHover()
    applySettings(db.settings) // tells the line its edge and places it
    placeOverlay(true)
  }
}
