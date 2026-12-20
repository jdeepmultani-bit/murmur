// Silent updates from this project's GitHub Releases, through electron-updater.
// One function (checkUpdates) and one small state machine; the installer's hash is checked against latest.yml.
import { app, net, powerMonitor } from 'electron'
import { autoUpdater } from 'electron-updater'
import { afterFailure, canInstall, onDownloaded, shouldCheck, tickAction } from '../shared/updatePolicy'

export interface UpdateResult { status: 'uptodate' | 'downloading' | 'waiting' | 'blocked' | 'offline'; version: string }
interface Deps {
  enabled: () => boolean
  tried: () => string
  setTried: (v: string) => void
  busy: () => { dictating: boolean; meeting: boolean; dashFocused: boolean }
}

let deps: Deps
let phase: 'idle' | 'checking' | 'downloading' | 'ready' | 'error' = 'idle'
let version = ''
let pending = false // a check could not run or failed offline: look again when the connection is back
let wanted = false // the user clicked Check now, so install even if automatic updates are off
let blocked = false // the silent install of this version already failed once: only install-on-quit is left
let retried = false // the single delayed retry after an online failure has been used
let inflight: Promise<UpdateResult> | null = null
let timer: ReturnType<typeof setInterval> | undefined

const out = (status: UpdateResult['status']): UpdateResult => ({ status, version })
const allowed = (): boolean => deps.enabled() || wanted
const syncQuit = (): void => { autoUpdater.autoInstallOnAppQuit = allowed() }

// every 30 s while a check is pending or an update waits for an idle moment; net.isOnline() is local, no traffic
function arm(): void { timer ??= setInterval(tick, 30_000) }
function tick(): void {
  const a = tickAction({ ready: phase === 'ready', allowed: allowed(), pending })
  if (a === 'install') tryInstall()
  else if (a === 'check') void checkUpdates()
  else { clearInterval(timer); timer = undefined }
}

function tryInstall(): void {
  if (!canInstall({ ready: phase === 'ready', allowed: allowed(), ...deps.busy() })) return
  try {
    deps.setTried(version) // remembered across the restart: if the install fails we must not try again on every launch
    autoUpdater.quitAndInstall(true, true) // silent install, then start Murmur again
  } catch { phase = 'error' }
}

function fail(enabled: boolean): void {
  phase = 'error'
  const a = afterFailure({ enabled, online: net.isOnline(), retried })
  pending = a.pending
  if (pending) arm()
  if (a.retryLater) { retried = true; setTimeout(() => void checkUpdates(), 10 * 60_000) }
}

/** Toggle switched off: no automatic checks, downloads, restarts or install-on-quit. */
export function stopAuto(): void { wanted = false; pending = false; autoUpdater.autoInstallOnAppQuit = false }

export function checkUpdates(manual = false): Promise<UpdateResult> {
  if (!app.isPackaged) return Promise.resolve(out('uptodate')) // dev builds have no app-update.yml
  if (manual) wanted = true
  if (blocked) return Promise.resolve(out('blocked'))
  if (phase === 'ready') { syncQuit(); arm(); tryInstall(); return Promise.resolve(out('waiting')) }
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
      retried = false
      if (!r?.isUpdateAvailable) { phase = 'idle'; return out('uptodate') }
      version = r.updateInfo.version
      phase = 'downloading'
      syncQuit()
      autoUpdater.downloadUpdate().catch(() => fail(enabled))
      return out('downloading')
    } catch {
      fail(enabled)
      return out('offline')
    } finally { inflight = null }
  })())
}

export function initUpdates(d: Deps): void {
  deps = d
  if (d.tried() === app.getVersion()) d.setTried('') // that install worked
  if (!app.isPackaged) return
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.logger = null
  autoUpdater.on('error', () => {}) // failures are handled where the call is made; an unhandled 'error' event would throw
  autoUpdater.on('update-downloaded', (i) => {
    version = i.version
    syncQuit()
    if (onDownloaded({ version, tried: d.tried(), current: app.getVersion() }) === 'blocked') { blocked = true; phase = 'error'; return }
    phase = 'ready'; arm(); tryInstall()
  })
  void checkUpdates() // at start (Windows boot); offline, it keeps looking every 30 s until the connection is back
  setInterval(() => void checkUpdates(), 3600_000) // hourly: a PC that only sleeps still gets updates the same day
  powerMonitor.on('resume', () => void checkUpdates()) // woke from sleep or hibernate
  powerMonitor.on('unlock-screen', () => void checkUpdates())
}
