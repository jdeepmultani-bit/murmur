// One-click updates from this project's GitHub Releases, through electron-updater.
// Nothing is downloaded until the user clicks Update; the installer's hash is checked against latest.yml, then it installs silently and Murmur restarts.
import { app } from 'electron'
import { autoUpdater } from 'electron-updater'

const REPO = 'jdeepmultani-bit/murmur'
export interface UpdateInfo { version: string; url: string; state: 'available' | 'downloading' | 'installing' | 'error'; pct: number; error?: string }

let cur: UpdateInfo | null = null
let changed: () => void = () => {}

export const currentUpdate = (): UpdateInfo | null => cur
export function clearUpdate(): void { cur = null; changed() }

export function initUpdates(onChange: () => void): void {
  changed = onChange
  if (!app.isPackaged) return // dev builds have no app-update.yml
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.logger = null
  autoUpdater.on('update-available', (i) => { cur = { version: i.version, url: `https://github.com/${REPO}/releases/tag/v${i.version}`, state: 'available', pct: 0 }; changed() })
  autoUpdater.on('update-not-available', () => { cur = null; changed() })
  autoUpdater.on('download-progress', (p) => { if (cur) { cur = { ...cur, state: 'downloading', pct: Math.round(p.percent) }; changed() } })
  autoUpdater.on('update-downloaded', () => {
    if (cur?.state !== 'downloading') return // updates were switched off meanwhile
    if (cur) { cur = { ...cur, state: 'installing', pct: 100 }; changed() }
    setTimeout(() => autoUpdater.quitAndInstall(true, true), 800) // silent install, then start Murmur again
  })
  autoUpdater.on('error', () => { if (cur) { cur = { ...cur, state: 'error', error: 'Could not download the update. Check your connection and try again.' }; changed() } })
}

/** True when GitHub answered (whether or not there is something newer). */
export async function checkNow(): Promise<boolean> {
  if (!app.isPackaged) return true
  try { await autoUpdater.checkForUpdates(); return true } catch { return false }
}

export function installNow(): void {
  if (!cur || cur.state === 'downloading' || cur.state === 'installing') return
  cur = { ...cur, state: 'downloading', pct: 0, error: undefined }; changed()
  autoUpdater.downloadUpdate().catch(() => { if (cur) { cur = { ...cur, state: 'error', error: 'Could not download the update. Check your connection and try again.' }; changed() } })
}
