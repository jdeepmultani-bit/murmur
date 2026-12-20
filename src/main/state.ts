import { app, safeStorage, type BrowserWindow, type Tray } from 'electron'
import fs from 'fs'
import path from 'path'
import { ComboMachine, HotkeyMachine } from '../shared/hotkeyMachine'
import { detectGpu, modelPath } from './models'
import { type AppState } from '../shared/types'
import { db, saveGpu } from './store'
import { WhisperEngine } from './stt'
import { checkNow, currentUpdate } from './updates'
import { type Dock } from '../shared/placement'

const vendor = (...p: string[]) => app.isPackaged ? path.join(process.resourcesPath, ...p) : path.join(__dirname, '../../vendor', ...p)
// Models are downloaded at setup (installer stays small). large-v3-turbo on a GPU: benchmark on the user's own recordings, WER 5.8% vs 13.7% for small.en, ~0.46 s after release
export const EXE_DIR = vendor(app.isPackaged ? 'whisper' : 'whisper-vk')
export const bundled = (f: string) => vendor('models', f)
export const curModel = () => modelPath(db.settings.localModel, bundled)
export const engine = new WhisperEngine(EXE_DIR, '', 8)

/** Groq key, decrypted. Stored with Windows DPAPI (safeStorage) so it is never plain text on disk. */
export const groqKey = (): string => {
  const k = db.settings.groqKey
  if (!k.startsWith('enc:')) return k
  try {
    return safeStorage.decryptString(Buffer.from(k.slice(4), 'base64'))
  } catch {
    return ''
  }
}
export const useLocal = () => db.settings.engineMode !== 'groq'
/** The local engine is the primary (not just a backup) for this mode. */
export const localFirst = () => db.settings.engineMode === 'local' || db.settings.engineMode === 'localThenGroq'

// timing.log in the Murmur data folder: one line per transcription (ms taken, audio ms, text) so slow cases can be diagnosed
/** Appends to a log in the Murmur data folder, rotating at 1 MB (one .1 copy kept). Never given keys or secrets. */
export function logTo(file: string, line: string): void {
  const p = path.join(app.getPath('userData'), file)
  try {
    if (fs.statSync(p).size > 1_000_000) fs.renameSync(p, p + '.1')
  } catch { /* no log yet */ }
  fs.appendFile(p, `${new Date().toISOString()} ${line}\n`, () => {})
}
export const overlayLog = (line: string) => logTo('overlay.log', line)
engine.onTime = (ms, audioMs, text) => logTo('timing.log', `${ms}ms for ${audioMs}ms audio: ${text.slice(0, 80)}`)

export const res = (f: string) => path.join(app.getAppPath(), 'resources', f) // inside app.asar (unpacked copy too) so tray and window icons resolve when packaged

export type Phase = 'idle' | 'recording' | 'processing'

/** All shared mutable state of the main process (window refs, dictation session, engine handles). Other modules read and write S.x. */
export const S = {
  setup: { gpu: '', strongGpu: false, models: { turbo: false, small: false }, download: null, switching: null } as AppState['setup'],
  sttVia: 'local' as 'groq' | 'local' | 'fallback', // engine that produced the last text ('fallback' = Groq failed, this PC did it)
  // meeting chunks are 8-13 s, so they get their own wider-window engine, started only when a meeting begins
  notesEngine: null as WhisperEngine | null,
  blockedRequests: 0,
  dash: null as BrowserWindow | null,
  overlay: null as BrowserWindow | null,
  tray: null as Tray | null,
  quitting: false,
  // dictation session
  phase: 'idle' as Phase,
  sessionId: 0,
  targetApp: '',
  targetTitle: '',
  gotAudio: false, // overlay delivered this session's audio
  failed: null as { audio: Uint8Array; mime: string; app: string; title: string; durationMs: number; prefix: string } | null,
  pre: [] as Promise<string | null>[],
  // setup mic test: this session runs the real pipeline but returns the text to the wizard instead of pasting it
  testSession: null as { id: number; done: (r: { text?: string; error?: string }) => void } | null, // segments transcribed while the user is still speaking
  lostKeyCheck: undefined as NodeJS.Timeout | undefined,
  lastUpdateCheck: 0,
  lastDisplay: -1,
  drag: null as { timer: NodeJS.Timeout; timeout: NodeJS.Timeout; targets: BrowserWindow | null; display: number; edge: Dock } | null
}

export const machine = new HotkeyMachine()
export const combos = new ComboMachine()

// ---------------------------------------------------------------- state + settings
export function state(): AppState {
  S.setup.models = { turbo: !!modelPath('turbo', bundled), small: !!modelPath('small', bundled) }
  return { settings: { ...db.settings, groqKey: db.settings.groqKey ? 'set' : '' }, setup: S.setup, engine: engine.status, history: db.history, stats: db.stats, platform: process.platform, hasFailed: !!S.failed, update: currentUpdate(), vault: db.vault, meetings: db.meetings }
}
export const pushState = () => { if (S.dash && !S.dash.isDestroyed() && !S.dash.webContents.isDestroyed()) S.dash.webContents.send('state', state()) }
/** Looks at the graphics card (PowerShell, ~1 s), caches it for the next start, shows it. */
export const refreshGpu = () => detectGpu().then((g) => {
  if (!g.gpu) return // failed look (timeout, PowerShell error): keep what we had
  saveGpu(g)
  if (g.gpu !== S.setup.gpu || g.strong !== S.setup.strongGpu) (S.setup = { ...S.setup, gpu: g.gpu, strongGpu: g.strong }), pushState()
})
export async function autoUpdateCheck(): Promise<void> {
  if (db.settings.checkUpdates) await checkNow()
}
// opening the window also looks for an update (at most every 10 minutes), so the button is there whenever you look
export function checkOnOpen(): void {
  if (!db.settings.checkUpdates || Date.now() - S.lastUpdateCheck < 10 * 60_000) return
  S.lastUpdateCheck = Date.now()
  void checkNow()
}
