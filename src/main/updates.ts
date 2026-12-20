// Silent updates from this project's GitHub Releases, through electron-updater.
// One function (checkUpdates) and one small state machine; the installer's hash is checked against latest.yml.
import { app, net } from 'electron'
import { autoUpdater } from 'electron-updater'
import { canInstall, shouldCheck } from '../shared/updatePolicy'

export interface UpdateResult { status: 'uptodate' | 'downloading' | 'waiting' | 'offline'; version: string }
interface Deps { enabled: () => boolean; busy: () => { dictating: boolean; meeting: boolean; dashFocused: boolean } }

let deps: Deps
let phase: 'idle' | 'checking' | 'downloading' | 'ready' | 'error' = 'idle'
let version = ''
let pending = false // a check could not run or failed offline: look again when the connection is back
let wanted = false // the user clicked Check now, so install even if automatic updates are off
let inflight: Promise<UpdateResult> | null = null
let timer: ReturnType<typeof setInterval> | undefined

const out = (status: UpdateResult['status']): UpdateResult => ({ status, version })

// every 30 s while a check is pending or an update waits for an idle moment; net.isOnline() is local, no traffic
function arm(): void { timer ??= setInterval(tick, 30_000) }
function tick(): void {
  if (phase === 'ready') tryInstall()
  else if (pending) void checkUpdates()
  if (phase !== 'ready' && !pending) { clearInterval(timer); timer = undefined }
}

function tryInstall(): void {
  if (canInstall({ ready: phase === 'ready', allowed: deps.enabled() || wanted, ...deps.busy() })) autoUpdater.quitAndInstall(true, true) // silent install, then start Murmur again
}

export function checkUpdates(manual = false): Promise<UpdateResult> {
  if (!app.isPackaged) return Promise.resolve(out('uptodate')) // dev builds have no app-update.yml
  if (manual) wanted = true
  if (phase === 'ready') { tryInstall(); return Promise.resolve(out('waiting')) }
  if (phase === 'downloading') return Promise.resolve(out('downloading'))
  if (inflight) return inflight
  const enabled = deps.enabled()
  if (!shouldCheck({ enabled, online: net.isOnline(), manual })) {
    pending = enabled
    if (enabled) arm()
    return Promise.resolve(out('offline'))
  }
  phase = 'checking'
  return (inflight = (async () => {
    try {
      const r = await autoUpdater.checkForUpdates()
      pending = false
      if (!r?.isUpdateAvailable) { phase = 'idle'; return out('uptodate') }
      version = r.updateInfo.version
      phase = 'downloading'
      autoUpdater.autoInstallOnAppQuit = true
      autoUpdater.downloadUpdate().catch(() => { phase = 'error' }) // not retried until the next 24 h check or Check now
      return out('downloading')
    } catch {
      phase = 'error'
      pending = enabled && !net.isOnline() // online but failing (GitHub down) waits for the 24 h check instead of looping
      if (pending) arm()
      return out('offline')
    } finally { inflight = null }
  })())
}

export function initUpdates(d: Deps): void {
  deps = d
  if (!app.isPackaged) return
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.logger = null
  autoUpdater.on('error', () => {}) // failures are handled where the call is made; an unhandled 'error' event would throw
  autoUpdater.on('update-downloaded', () => { phase = 'ready'; arm(); tryInstall() })
  void checkUpdates()
  setInterval(() => void checkUpdates(), 24 * 3600_000)
}
