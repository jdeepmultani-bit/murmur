import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, nativeTheme, powerMonitor, safeStorage, screen, session, shell, Tray } from 'electron'
import fs from 'fs'
import path from 'path'
import { cleanupWithStats, resolveStyle, type CleanupStats } from '../shared/cleanup'
import { ComboMachine, HotkeyMachine, PushToTalk, type ComboAction } from '../shared/hotkeyMachine'
import { categoryOf, isChat } from '../shared/appCategory'
import { detectGpu, download, MODELS, modelPath, remove as removeModel, userDownloaded, type ModelId } from './models'
import { switchEngine, type Target } from '../shared/engineSwitch'
import { GroqError, groqClean, groqNotes, groqTranscribe, warmGroq } from './groq'
import { safeEdit } from '../shared/aiGuard'
import { type AppState, type Settings } from '../shared/types'
import { addHistory, clearHistory, db, deleteHistory, load, saveSettings } from './store'
import { joinSegments, silentWav, WhisperEngine } from './stt'
import { activeVaultTerms } from '../shared/vaultTerms'
import { mergeSnippets } from '../shared/vaultSnippets'
import { dropPhantomThanks } from '../shared/phantom'
import { applyVault, scan as scanVault, stopVault } from './vault'
import { applyMeetingSettings, initMeetings, notesError, onChunk, removeMeeting, saveToVault, setNotesShortcut, stopMeetings, toggleNotes } from './meetings'
import { captureCombo, foregroundApp, foregroundTitle, insertText, keysDown, leftButtonDown, setOnEscape, startKeyHook, stopKeyHook } from './platform'
import { allowedUrl } from './net'
import { checkNow, clearUpdate, currentUpdate, initUpdates, installNow } from './updates'
import { displayAt, dockBounds, nearestEdge, onAnyDisplay, type Disp, type Dock } from '../shared/placement'

const vendor = (...p: string[]) => app.isPackaged ? path.join(process.resourcesPath, ...p) : path.join(__dirname, '../../vendor', ...p)
// Models are downloaded at setup (installer stays small). large-v3-turbo on a GPU: benchmark on the user's own recordings, WER 5.8% vs 13.7% for small.en, ~0.46 s after release
const EXE_DIR = vendor(app.isPackaged ? 'whisper' : 'whisper-vk')
const bundled = (f: string) => vendor('models', f)
const curModel = () => modelPath(db.settings.localModel, bundled)
const engine = new WhisperEngine(EXE_DIR, '', 8)
let setup: AppState['setup'] = { gpu: '', strongGpu: false, models: { turbo: false, small: false }, download: null, switching: null }

/** Groq key, decrypted. Stored with Windows DPAPI (safeStorage) so it is never plain text on disk. */
const groqKey = (): string => {
  const k = db.settings.groqKey
  if (!k.startsWith('enc:')) return k
  try {
    return safeStorage.decryptString(Buffer.from(k.slice(4), 'base64'))
  } catch {
    return ''
  }
}
const useLocal = () => db.settings.engineMode !== 'groq'
/** The local engine is the primary (not just a backup) for this mode. */
const localFirst = () => db.settings.engineMode === 'local' || db.settings.engineMode === 'localThenGroq'

let sttVia: 'groq' | 'local' | 'fallback' = 'local' // engine that produced the last text ('fallback' = Groq failed, this PC did it)
/** Speech to text with the chosen engine. One Groq attempt per request; it falls back only to a backup that is ready, never on a rejected key. */
async function stt(audio: Uint8Array): Promise<string> {
  return dropPhantomThanks(await sttRaw(audio), audio)
}
async function sttRaw(audio: Uint8Array): Promise<string> {
  const mode = db.settings.engineMode
  const key = groqKey()
  if (mode === 'groq' || mode === 'groqThenLocal') {
    if (!key) throw new Error('Add your Groq key in Settings')
    try {
      const t = await groqTranscribe(audio, key)
      sttVia = 'groq'
      return t
    } catch (e) {
      if (mode === 'groq' || (e instanceof GroqError && e.kind === 'auth')) throw e
      if (engine.status.state !== 'ready') throw new Error(`${(e as Error).message}, and no backup engine is ready`)
      const t = (await engine.transcribe(audio, 'audio/wav', { language: 'en', vocabulary: [] })).text
      sttVia = 'fallback'
      return t
    }
  }
  sttVia = 'local'
  try {
    return (await engine.transcribe(audio, 'audio/wav', { language: 'en', vocabulary: [] })).text
  } catch (e) {
    if (mode !== 'localThenGroq' || !key) throw e
    const t = await groqTranscribe(audio, key)
    sttVia = 'groq'
    return t
  }
}
// timing.log in the Murmur data folder: one line per transcription (ms taken, audio ms, text) so slow cases can be diagnosed
/** Appends to a log in the Murmur data folder, rotating at 1 MB (one .1 copy kept). Never given keys or secrets. */
function logTo(file: string, line: string): void {
  const p = path.join(app.getPath('userData'), file)
  try {
    if (fs.statSync(p).size > 1_000_000) fs.renameSync(p, p + '.1')
  } catch { /* no log yet */ }
  fs.appendFile(p, `${new Date().toISOString()} ${line}\n`, () => {})
}
const overlayLog = (line: string) => logTo('overlay.log', line)
engine.onTime = (ms, audioMs, text) => logTo('timing.log', `${ms}ms for ${audioMs}ms audio: ${text.slice(0, 80)}`)
// meeting chunks are 8-13 s, so they get their own wider-window engine, started only when a meeting begins
let notesEngine: WhisperEngine | null = null
const notesTranscribe = (a: Uint8Array, o: { language: string; vocabulary: string[] }) => {
  if (!notesEngine) {
    notesEngine = new WhisperEngine(EXE_DIR, curModel(), db.settings.threads)
    void notesEngine.start().catch(() => {})
  }
  return notesEngine.transcribe(a, 'audio/wav', o)
}
let blockedRequests = 0
const res = (f: string) => path.join(app.getAppPath(), 'resources', f) // inside app.asar (unpacked copy too) so tray and window icons resolve when packaged

let dash: BrowserWindow | null = null
let overlay: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false

// ---------------------------------------------------------------- dictation session
type Phase = 'idle' | 'recording' | 'processing'
let phase: Phase = 'idle'
let sessionId = 0
let targetApp = ''
let targetTitle = ''
let gotAudio = false // overlay delivered this session's audio
let failed: { audio: Uint8Array; mime: string; app: string; title: string; durationMs: number; prefix: string } | null = null
let pre: Promise<string | null>[] = []
// setup mic test: this session runs the real pipeline but returns the text to the wizard instead of pasting it
let testSession: { id: number; done: (r: { text?: string; error?: string }) => void } | null = null // segments transcribed while the user is still speaking
const machine = new HotkeyMachine()
const combos = new ComboMachine()
// hold-to-talk: one recording per hold, none if released within 150 ms
let lostKeyCheck: NodeJS.Timeout | undefined
const ptt = new PushToTalk(
  () => {
    if (phase !== 'idle') return false
    start(true)
    if ((phase as Phase) !== 'recording') return false // start() can refuse (engine not ready)
    // a key-up the hook never saw (elevated window, lock screen) must not leave the mic open
    clearInterval(lostKeyCheck)
    lostKeyCheck = setInterval(() => {
      if (!ptt.active) return clearInterval(lostKeyCheck)
      if (!keysDown(db.settings.holdKeys)) (combos.reset(), ptt.on('holdStop'))
    }, 250)
    return true
  },
  () => stop(),
  () => cancel()
)
const releaseHold = () => (ptt.reset(), combos.endHold(), clearInterval(lostKeyCheck))

const toOverlay = (cmd: string, payload: Record<string, unknown> = {}) => overlay?.webContents.send('cmd', { cmd, ...payload })
const fromOverlay = (e: Electron.IpcMainEvent) => !!overlay && e.sender === overlay.webContents
const isOverlay = (f: Electron.WebFrameMain | null): boolean => {
  const top = f?.top
  const mf = overlay?.webContents.mainFrame
  return !!top && !!mf && top.processId === mf.processId && top.routingId === mf.routingId
}

function start(fromButton: boolean): void {
  if (phase !== 'idle') return
  if (localFirst() && engine.status.state === 'error' && !(db.settings.engineMode === 'localThenGroq' && groqKey())) {
    machine.sync(false)
    toOverlay('error', { message: engine.status.error ?? 'Speech engine is not available' })
    showDash('settings')
    return
  }
  targetApp = foregroundApp()
  targetTitle = foregroundTitle()
  phase = 'recording'
  sessionId++
  pre = []
  gotAudio = false
  if (fromButton) machine.sync(true)
  overlayLog(`rec start ${sessionId}`)
  toOverlay('start', { id: sessionId, deviceId: db.settings.micDeviceId, sounds: db.settings.sounds })
}

function stop(): void {
  if (phase !== 'recording') return
  releaseHold()
  phase = 'processing'
  machine.sync(false)
  overlayLog(`rec stop ${sessionId}`)
  toOverlay('stop')
  // watchdog: if the overlay never sends the audio, do not leave dictation stuck in 'processing'
  const id = sessionId
  setTimeout(() => {
    if (phase === 'processing' && sessionId === id && !gotAudio) {
      phase = 'idle'
      toOverlay('error', { message: 'Recording did not finish. Try again.' })
    }
  }, 10_000)
}

function cancel(): void {
  releaseHold()
  if (phase === 'idle') return
  phase = 'idle'
  overlayLog(`rec cancel ${sessionId}`)
  sessionId++ // invalidates in-flight audio/transcription
  machine.sync(false)
  toOverlay('cancel')
}

// No whisper prompt: a comma list of vocabulary/vault terms made whisper copy its Title Case and invent text (benchmark on the user's own audio: WER 22% -> 14%, invented-text clips 11 -> 2). Vocabulary is applied after transcription instead.

async function transcribeAndClean(audio: Uint8Array, _mime: string, exe: string, prefix = '', title = ''): Promise<{ raw: string; text: string; fx: CleanupStats }> {
  const s = db.settings
  const vault = s.vaultSync ? activeVaultTerms(db.vault.terms, s.vaultHidden, s.vocabulary, s.replacements.map((r) => r.to)) : []
  if (s.groqFormat) warmGroq()
  const tail = { text: audio.length > 44 + 4800 ? await stt(audio) : '', language: 'en' }
  const tr = { ...tail, text: joinSegments(`${prefix} ${tail.text}`) }
  const style = resolveStyle(s.styles, exe, title)
  // AI cleanup (optional, Groq): backtracking, false starts, lists, emails like Wispr Flow; its text then gets the normal rules (dictionary, snippets, style)
  const key = groqKey()
  // 4 words or fewer: nothing for the AI to restructure, the rules are instant
  const ai =s.groqFormat && key && tr.text.trim().split(/\s+/).length > 4 ? await groqClean(tr.text, { category: categoryOf(exe, title), style, name: s.userName }, key, (o) => safeEdit(tr.text, o, s.userName), (why) => logTo('timing.log', `ai ${why}`)) : null
  const { text, stats: fx } = cleanupWithStats(ai ?? tr.text, {
    language: tr.language,
    british: s.british,
    rewrite: s.rewrite,
    style,
    vocabulary: [...s.vocabulary, ...vault],
    replacements: s.replacements,
    snippets: s.vaultSync ? mergeSnippets(s.snippets, db.vault.snippets ?? []) : s.snippets,
    customRules: s.customRules,
    lists: s.lists === 'auto' || (s.lists === 'autoNoChat' && !isChat(exe, title)),
    email: s.emailLayout === 'anyApp' || (s.emailLayout === 'emailApps' && categoryOf(exe, title) === 'email'),
    name: s.userName
  })
  return { raw: tr.text, text, fx }
}

const wordCount = (t: string) => (t.match(/[\p{L}\p{N}]+/gu) ?? []).length

async function processAudio(id: number, audio: Uint8Array, mime: string, durationMs: number, peak: number): Promise<void> {
  if (id !== sessionId || phase !== 'processing') return
  gotAudio = true
  let prefix = ''
  const test = testSession?.id === id ? testSession : null
  if (test) testSession = null
  try {
    if (durationMs < 400 || peak < 0.004) return void (test?.done({ text: '' }), toOverlay('empty'))
    toOverlay('processing')
    const parts = await Promise.all(pre)
    if (parts.includes(null)) throw new Error('Transcription failed')
    prefix = parts.join(' ')
    const { raw, text, fx } = await transcribeAndClean(audio, mime, targetApp, prefix, targetTitle)
    if (id !== sessionId) return // cancelled while transcribing
    if (test) return void (test.done({ text }), toOverlay(text ? 'done' : 'empty'))
    if (!text) return void toOverlay('empty')
    const via = sttVia
    await insertText(text.endsWith('\n') ? text : text + ' ', db.settings.keepClipboard)
    addHistory({ id: `${Date.now()}-${id}`, at: Date.now(), raw, text, app: targetApp, words: wordCount(text), durationMs, via: via === 'groq' ? 'groq' : 'local' }, fx)
    failed = null
    if (via === 'fallback') toOverlay('note', { message: 'Used this PC (Groq unavailable)' })
    else toOverlay('done')
    pushState()
  } catch (e) {
    if (test) return void (test.done({ error: (e as Error).message }), toOverlay('error', { message: (e as Error).message }))
    failed = { audio, mime, app: targetApp, title: targetTitle, durationMs, prefix }
    toOverlay('error', { message: (e as Error).message || 'Transcription failed' })
    pushState()
  } finally {
    if (id === sessionId) phase = 'idle'
  }
}

// ---------------------------------------------------------------- state + settings
function state(): AppState {
  setup.models = { turbo: !!modelPath('turbo', bundled), small: !!modelPath('small', bundled) }
  return { settings: { ...db.settings, groqKey: db.settings.groqKey ? 'set' : '' }, setup, engine: engine.status, history: db.history, stats: db.stats, platform: process.platform, hasFailed: !!failed, update: currentUpdate(), vault: db.vault, meetings: db.meetings }
}
const pushState = () => dash?.webContents.send('state', state())
async function autoUpdateCheck(): Promise<void> {
  if (db.settings.checkUpdates) await checkNow()
}
// opening the window also looks for an update (at most every 10 minutes), so the button is there whenever you look
let lastUpdateCheck = 0
function checkOnOpen(): void {
  if (!db.settings.checkUpdates || Date.now() - lastUpdateCheck < 10 * 60_000) return
  lastUpdateCheck = Date.now()
  void checkNow()
}

function applySettings(s: Settings): void {
  machine.doubleTapMs = s.doubleTapMs
  machine.holdMs = s.holdMs
  combos.handsfree = s.handsfreeKeys
  combos.hold = s.holdKeys
  setNotesShortcut(s.notesKeys)
  nativeTheme.themeSource = s.theme
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: s.launchAtLogin, args: ['--hidden'] })
  overlay?.webContents.send('cmd', { cmd: 'settings', triggerKey: s.triggerKey, paused: s.paused, handsfreeKeys: s.handsfreeKeys, notesKeys: s.notesKeys, dock: s.dock })
  placeOverlay()
  buildTrayMenu()
}

function registerIpc(): void {
  ipcMain.handle('state:get', () => state())
  ipcMain.handle('settings:set', (_e, patch: Partial<Settings>) => {
    if (patch.groqKey === 'set') delete patch.groqKey // the dashboard echoes the masked value
    else if (patch.groqKey && safeStorage.isEncryptionAvailable()) patch.groqKey = 'enc:' + safeStorage.encryptString(patch.groqKey.trim()).toString('base64')
    saveSettings(patch)
    if ('localModel' in patch || 'engineMode' in patch) applyEngine()
    if (patch.threads) engine.setThreads(db.settings.threads)
    if ('vaultSync' in patch || 'vaultPath' in patch) applyVault()
    if ('meetingDetect' in patch) applyMeetingSettings()
    if (patch.checkUpdates) void autoUpdateCheck()
    if (patch.checkUpdates === false) clearUpdate()
    applySettings(db.settings)
    pushState()
  })
  ipcMain.handle('hotkey:capture', () => captureCombo())
  // Settings "Test AI cleanup": a messy sample through Groq and the guard; the key stays in main
  ipcMain.handle('ai:test', async (_e, sample?: string) => {
    const key = groqKey()
    if (!key) return { ok: false, error: 'Add your Groq key first' }
    const raw = typeof sample === 'string' && sample.trim() ? sample.slice(0, 2000) : "Because I've written down what Whisper heard. Sorry, I've spoken what Whisper's heard. I mean, Murmur has heard."
    const t0 = Date.now()
    let why = ''
    const out = await groqClean(raw, { category: 'other', style: 'neutral', name: db.settings.userName }, key, (o) => safeEdit(raw, o, db.settings.userName), (w) => (why = w))
    return out ? { ok: true, ms: Date.now() - t0, raw, text: out } : { ok: false, ms: Date.now() - t0, raw, error: `Murmur would use its own cleanup (${why})` }
  })
  ipcMain.handle('engine:switch', (_e, t: Target) => runSwitch(t))
  // mic test from setup: records with the line and runs the real pipeline, but the text comes back here and is never pasted
  ipcMain.handle('setup:test', () =>
    new Promise<{ text?: string; error?: string }>((done) => {
      if (phase !== 'idle') return done({ error: 'Finish the current dictation first' })
      start(true)
      if ((phase as Phase) !== 'recording') return done({ error: engine.status.error ?? 'Speech engine is not ready' })
      testSession = { id: sessionId, done }
      setTimeout(() => testSession?.id === sessionId && phase === 'recording' && stop(), 10_000) // never leaves the mic open
    })
  )
  ipcMain.handle('engine:test', async () => {
    const t0 = Date.now()
    try {
      await stt(silentWav(1000))
      return { ok: true, ms: Date.now() - t0 }
    } catch (e) {
      return { ok: false, error: (e as Error).message }
    }
  })
  ipcMain.handle('history:delete', (_e, id: string) => (deleteHistory(id), pushState()))
  ipcMain.handle('history:clear', () => (clearHistory(), pushState()))
  ipcMain.handle('clipboard:copy', (_e, text: string) => clipboard.writeText(text))
  ipcMain.handle('retry', async () => {
    if (!failed) return { ok: false, error: 'Nothing to retry' }
    try {
      const f = failed
      const { raw, text, fx } = await transcribeAndClean(f.audio, f.mime, f.app, f.prefix, f.title)
      failed = null
      if (text) {
        await clipboard.writeText(text)
        addHistory({ id: `${Date.now()}-r`, at: Date.now(), raw, text, app: f.app, words: wordCount(text), durationMs: f.durationMs }, fx)
      }
      pushState()
      return { ok: true, text }
    } catch (e) {
      return { ok: false, error: (e as Error).message }
    }
  })
  ipcMain.handle('win:minimise', () => dash?.minimize())
  ipcMain.handle('win:close', () => dash?.hide())
  ipcMain.handle('open:url', (_e, url: string) => {
    if (['ms-settings:privacy-microphone', 'https://console.groq.com/keys', 'https://console.groq.com/settings/limits', currentUpdate()?.url].includes(url) && typeof url === 'string') void shell.openExternal(url)
  })
  ipcMain.handle('update:check', async () => {
    return { ok: await checkNow() }
  })
  ipcMain.handle('update:install', () => installNow())
  ipcMain.handle('dictate:toggle', () => (phase === 'idle' ? start(true) : stop()))
  ipcMain.handle('dictate:stop', () => stop())
  ipcMain.handle('dictate:cancel', () => cancel())
  ipcMain.handle('dash:open', () => showDash())
  ipcMain.handle('vault:pick', async () => {
    const r = await dialog.showOpenDialog(dash!, { properties: ['openDirectory'], defaultPath: db.settings.vaultPath })
    return r.canceled ? '' : r.filePaths[0]
  })
  ipcMain.handle('vault:rescan', () => void scanVault())
  ipcMain.handle('notes:toggle', () => toggleNotes())
  ipcMain.handle('notes:delete', (_e, id: string) => removeMeeting(id))
  ipcMain.handle('notes:save', (_e, id: string) => saveToVault(id))
  // audio and transcript text are only accepted from the overlay recorder, never from another page
  ipcMain.on('notes:chunk', (e, id: string, audio: Uint8Array, offsetMs: number, peak: number, final: boolean) => fromOverlay(e) && onChunk(id, audio, offsetMs, peak, final))
  ipcMain.on('notes:error', (e, id: string) => fromOverlay(e) && notesError(id))
  ipcMain.on('dictate:chunk', (e, id: number, audio: Uint8Array) => {
    if (!fromOverlay(e) || id !== sessionId || phase === 'idle') return
    pre.push(stt(audio).then((t) => t, () => null))
  })
  ipcMain.on('overlay:audio', (e, id: number, audio: Uint8Array, mime: string, durationMs: number, peak: number) => {
    if (fromOverlay(e)) void processAudio(id, audio, mime, durationMs, peak)
  })
  ipcMain.on('overlay:micError', (e, id: number, message: string) => {
    if (!fromOverlay(e) || id !== sessionId) return
    phase = 'idle'
    machine.sync(false)
    toOverlay('error', { message })
  })
  ipcMain.on('overlay:mouse', (_e, inside: boolean) => overlay?.setIgnoreMouseEvents(!inside, { forward: true }))
  // drag the line to any screen edge, also while recording; 'end' snaps, 'cancel' (lost pointer, Esc) puts it back
  ipcMain.on('overlay:drag', (e, what: 'arm' | 'start' | 'end' | 'cancel') => {
    if (!fromOverlay(e)) return
    if (what === 'arm') armDrag()
    else if (what === 'start') beginDrag()
    else endDrag(what === 'end')
  })

}

// ---------------------------------------------------------------- windows
function loadPage(win: BrowserWindow, page: string, hash = ''): void {
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/${page}.html${hash ? '#' + hash : ''}`)
  else win.loadFile(path.join(__dirname, `../renderer/${page}.html`), { hash })
}
const webPrefs = { preload: path.join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }

function showDash(page = ''): void {
  checkOnOpen()
  if (!dash) {
    dash = new BrowserWindow({
      width: 1120, height: 740, minWidth: 900, minHeight: 600, show: false, frame: false,
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#0c0b10' : '#f7f6f9', title: 'Murmur', icon: res('icon.png'),
      webPreferences: webPrefs
    })
    loadPage(dash, 'index', page)
    dash.once('ready-to-show', () => dash?.show())
    dash.on('close', (e) => {
      if (!quitting) (e.preventDefault(), dash?.hide())
    })
    dash.on('closed', () => (dash = null))
    return
  }
  if (page) dash.webContents.send('navigate', page)
  dash.show()
  dash.focus()
}

// The line: docked at the middle of the chosen edge of the monitor under the cursor, in every phase (also while recording).
// Topmost is native (WS_EX_TOPMOST via 'screen-saver' level) and re-asserted after every move, display change and re-creation. It never takes focus.
let placeTimer: NodeJS.Timeout | undefined
let lastDisplay = -1
// cached: the follow poll runs every 30 ms; refreshed on every display change
let displays: Disp[] | null = null
const allDisplays = (): Disp[] => (displays ??= screen.getAllDisplays().map((d) => ({ id: d.id, workArea: d.workArea })))
function overlayBounds(): Electron.Rectangle {
  const d = displayAt(allDisplays(), screen.getCursorScreenPoint())
  lastDisplay = d.id
  return dockBounds(d.workArea, db.settings.dock)
}
function raiseOverlay(): void {
  if (!overlay || overlay.isDestroyed()) return
  overlay.setAlwaysOnTop(true, 'screen-saver')
  if (!overlay.isVisible()) overlay.showInactive()
}
function setOverlayBounds(b: Electron.Rectangle): void {
  if (!overlay || overlay.isDestroyed()) return
  overlay.setBounds(b)
  const c = overlay.getBounds() // crossing monitors with different scaling can land the first call rescaled: set once more if so
  if (c.x !== b.x || c.y !== b.y || c.width !== b.width || c.height !== b.height) overlay.setBounds(b)
  raiseOverlay()
  overlayLog(`place ${b.x},${b.y} ${b.width}x${b.height} display=${lastDisplay} dock=${db.settings.dock} topmost=${overlay.isAlwaysOnTop()} visible=${overlay.isVisible()}`)
}
function placeOverlay(now = false): void {
  clearTimeout(placeTimer)
  const run = () => {
    if (!overlay || overlay.isDestroyed() || drag) return
    const b = overlayBounds()
    const c = overlay.getBounds()
    if (c.x === b.x && c.y === b.y && c.width === b.width && c.height === b.height) return raiseOverlay()
    setOverlayBounds(b)
  }
  if (now) run()
  else placeTimer = setTimeout(run, 120)
}

function createOverlay(): void {
  overlay = new BrowserWindow({
    width: 300, height: 260, show: false, frame: false, transparent: true, resizable: false, movable: false,
    focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, minimizable: false, maximizable: false,
    webPreferences: { ...webPrefs, backgroundThrottling: false }
  })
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
    if (quitting) return
    phase = 'idle'
    machine.sync(false)
    releaseHold()
    const old = overlay
    overlay = null
    old?.destroy()
    createOverlay()
  })
}

/** One-time watchers: display changes, and following the cursor to another monitor (400 ms poll, moves only when the monitor changes). */
function watchDisplays(): void {
  const replace = () => ((displays = null), placeOverlay())
  screen.on('display-metrics-changed', replace)
  screen.on('display-added', replace)
  screen.on('display-removed', () => {
    displays = null
    // the line's monitor may be gone: never leave it stranded
    if (overlay && !onAnyDisplay(overlay.getBounds(), allDisplays())) placeOverlay(true)
    else replace()
  })
  setInterval(() => {
    if (!overlay || drag) return
    const id = displayAt(allDisplays(), screen.getCursorScreenPoint()).id
    if (id !== lastDisplay) placeOverlay(true)
  }, 30) // fast enough to feel instant when the cursor crosses monitors; only moves when the monitor changes
}

// ---- drag to an edge: the line follows the cursor and four subtle targets show on the monitor; release snaps to the nearest edge
let drag: { timer: NodeJS.Timeout; timeout: NodeJS.Timeout; targets: BrowserWindow | null; display: number; edge: Dock } | null = null
const TARGETS_HTML = 'data:text/html;charset=utf-8,' + encodeURIComponent(`<!doctype html><html><head><style>
html,body{margin:0;height:100%;background:transparent;overflow:hidden}
i{position:absolute;display:block;border-radius:18px;background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.22);box-shadow:0 4px 24px rgba(0,0,0,.25);transition:background .14s ease,transform .14s ease,border-color .14s ease;opacity:0;animation:in .18s ease-out forwards}
i.on{background:rgba(255,255,255,.30);border-color:rgba(255,255,255,.6);transform:scale(1.08)}
#left{left:10px;top:calc(50% - 50px);width:26px;height:100px}#right{right:10px;top:calc(50% - 50px);width:26px;height:100px}
#top{top:10px;left:calc(50% - 50px);width:100px;height:26px}#bottom{bottom:10px;left:calc(50% - 50px);width:100px;height:26px}
@keyframes in{to{opacity:1}}@media (prefers-reduced-motion:reduce){i{animation:none;opacity:1;transition:none}}
</style></head><body><i id="left"></i><i id="right"></i><i id="top"></i><i id="bottom"></i>
<script>window.hi=(e)=>document.querySelectorAll('i').forEach((x)=>x.classList.toggle('on',x.id===e))</script></body></html>`)

function showTargets(d: Disp): BrowserWindow {
  const t = new BrowserWindow({
    ...d.workArea, show: false, frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true,
    alwaysOnTop: true, hasShadow: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  t.setIgnoreMouseEvents(true) // fully click-through: never takes mouse input
  t.setAlwaysOnTop(true, 'screen-saver', 0) // just below the line
  void t.loadURL(TARGETS_HTML)
  t.once('ready-to-show', () => (t.isDestroyed() ? undefined : (t.showInactive(), raiseOverlay())))
  return t
}

/** Button pressed on the line: once the real left button has moved the cursor 5 px, the drag starts; releasing it snaps. Works from the OS button state, so it does not depend on the page's pointer events. */
let armTimer: NodeJS.Timeout | null = null
function armDrag(): void {
  if (armTimer) clearInterval(armTimer)
  const p0 = screen.getCursorScreenPoint()
  const stop = (): void => { if (armTimer) clearInterval(armTimer); armTimer = null }
  armTimer = setInterval(() => {
    if (!leftButtonDown()) return stop()
    const p = screen.getCursorScreenPoint()
    if (Math.hypot(p.x - p0.x, p.y - p0.y) >= 5) { stop(); beginDrag() }
  }, 16)
  setTimeout(stop, 3000)
}

function beginDrag(): void {
  endDrag(false)
  if (!overlay) return
  const p0 = screen.getCursorScreenPoint()
  const b0 = overlay.getBounds()
  const d0 = displayAt(allDisplays(), p0)
  overlayLog('drag start')
  drag = {
    targets: showTargets(d0),
    display: d0.id,
    edge: db.settings.dock,
    timeout: setTimeout(() => endDrag(true), 15_000), // a lost pointer-up never leaves targets on screen
    timer: setInterval(() => {
      try {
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
        if (edge !== drag.edge || drag.targets?.webContents.isLoading() === false) {
          drag.edge = edge
          void drag.targets?.webContents.executeJavaScript(`window.hi && window.hi('${edge}')`).catch(() => {})
        }
      } catch (e) {
        overlayLog(`drag error: ${(e as Error).message}`)
        endDrag(false)
      }
    }, 16)
  }
}

/** Every drag exit path ends here exactly once: release (commit), cancel, timeout, lost display or error. */
function endDrag(commit: boolean): void {
  const d = drag
  if (!d) return
  drag = null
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
    lastDisplay = -1
    applySettings(db.settings) // tells the line its edge and places it
    placeOverlay(true)
  }
}

// ---------------------------------------------------------------- engine switching
const PHRASE = ['quick', 'brown', 'fox', 'jumps', 'lazy', 'dog']
/** Real speech check: the bundled phrase must come back with most of its words. */
function checkPhrase(text: string, who: string): void {
  overlayLog(`switch test ${who}: "${text.slice(0, 80)}"`)
  const got = PHRASE.filter((w) => text.toLowerCase().includes(w)).length
  if (got < 4) throw new Error(`${who} test failed: heard "${text.slice(0, 60)}"`)
}
async function testLocal(m: ModelId): Promise<void> {
  const wav = new Uint8Array(fs.readFileSync(res('test-phrase.wav')))
  const p = modelPath(m, bundled)
  if (!p) throw new Error('Model file missing')
  // the running engine already has this model: test it directly; otherwise a temporary engine, so the active one keeps working
  if (useLocal() && curModel() === p && engine.status.state === 'ready') return checkPhrase((await engine.transcribe(wav, 'audio/wav', { language: 'en', vocabulary: [] })).text, MODELS[m].label)
  const tmp = new WhisperEngine(EXE_DIR, p, db.settings.threads)
  try {
    await tmp.start()
    checkPhrase((await tmp.transcribe(wav, 'audio/wav', { language: 'en', vocabulary: [] })).text, MODELS[m].label)
  } finally {
    tmp.stop()
  }
}

let switching: Promise<void> | null = null
/** Safe switch: check, download + verify, real-speech test, activate, then remove user-downloaded models no longer used. The old engine stays on any failure. */
function runSwitch(t: Target): Promise<void> {
  if (switching) return switching
  const step = (s: string, error?: string) => ((setup.switching = { step: s, mode: t.mode, model: t.model, error }), pushState())
  switching = switchEngine(t, { mode: db.settings.engineMode, model: db.settings.localModel }, {
    have: (m) => !!modelPath(m, bundled),
    download: (m) =>
      download(m, (pct) => ((setup.download = { model: m, pct }), pushState()), () => step('verifying')).then(
        () => void ((setup.download = null), pushState()),
        (e) => {
          setup.download = { model: m, pct: 0, error: (e as Error).message }
          throw e
        }
      ),
    verify: async (m) => {
      if (!modelPath(m, bundled)) throw new Error('Model failed verification')
    },
    test: async (x) => {
      if (x.mode === 'groq' || x.mode === 'groqThenLocal') checkPhrase(await groqTranscribe(new Uint8Array(fs.readFileSync(res('test-phrase.wav'))), groqKey()), 'Groq')
      if (x.mode !== 'groq' && x.model) await testLocal(x.model)
    },
    activate: (x) => {
      saveSettings(x.model ? { engineMode: x.mode, localModel: x.model } : { engineMode: x.mode })
      notesEngine?.stop() // holds the old model file open; the next meeting chunk starts it on the new one
      notesEngine = null
      applyEngine()
      applySettings(db.settings)
    },
    userDownloaded,
    remove: (m) => {
      // the old engine process may still hold the file for a moment after it is stopped
      const rm = (n: number) => { try { removeModel(m) } catch { if (n < 5) setTimeout(() => rm(n + 1), 1500) } }
      rm(0)
    },
    hasGroqKey: () => !!groqKey(),
    onStep: (s) => step(s)
  })
    .then(() => void (setup.switching = null))
    .catch((e) => step('failed', (e as Error).message))
    .finally(() => ((switching = null), pushState()))
  return switching
}

/** Start, switch or stop the local engine to match the engine settings. */
function applyEngine(): void {
  if (!useLocal()) return engine.stop()
  engine.setModel(curModel())
}

function buildTrayMenu(): void {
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

// ---------------------------------------------------------------- lifecycle
app.commandLine.appendSwitch('disable-background-networking')
app.on('web-contents-created', (_e, wc) => {
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  wc.on('will-navigate', (e) => e.preventDefault())
})
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => showDash())
  app.whenReady().then(() => {
    load()
    Menu.setApplicationMenu(null)
    session.defaultSession.setPermissionRequestHandler((_wc, perm, cb, details) => {
      const media = (details as { mediaTypes?: string[] }).mediaTypes ?? []
      cb(perm === 'media' && media.length > 0 && media.every((t) => t === 'audio'))
    })
    session.defaultSession.setPermissionCheckHandler((_wc, perm) => perm === 'media')
    session.defaultSession.webRequest.onBeforeRequest((d, cb) => {
      const ok = allowedUrl(d.url, process.env.ELECTRON_RENDERER_URL)
      if (!ok) { blockedRequests++; console.log('[murmur:net] blocked', d.url.slice(0, 80)) }
      cb({ cancel: !ok })
    })
    engine.setThreads(db.settings.threads) // also updates status.threads; no process yet, so nothing is killed
    engine.onStatus = () => pushState()
    initUpdates(pushState)
    // start with Windows is on by default; installs from before that default get it switched on once
    if (!db.settings.loginDefaulted) saveSettings({ launchAtLogin: true, loginDefaulted: true })
    // look for an update just after launch and show the button; if there is no internet yet, try again every 15 seconds until GitHub answers
    const launchCheck = async (): Promise<void> => { if (db.settings.checkUpdates) { lastUpdateCheck = Date.now(); if (!(await checkNow())) setTimeout(() => void launchCheck(), 15_000) } }
    setTimeout(() => void launchCheck(), 2_000)
    setInterval(() => void autoUpdateCheck(), 24 * 3600_000)
    // the GPU model now ships with the app: a downloaded duplicate from 1.1.0 is 574 MB of wasted disk
    if (userDownloaded('turbo') && fs.existsSync(bundled(MODELS.turbo.file)) && fs.statSync(bundled(MODELS.turbo.file)).size === MODELS.turbo.bytes) {
      try { removeModel('turbo') } catch { /* in use elsewhere: try again next start */ }
    }
    applyEngine()
    if (db.settings.onboarded && useLocal() && !curModel()) showDash('settings') // model missing (e.g. after an update): the engine card offers the download
    void detectGpu().then((g) => ((setup = { ...setup, gpu: g.gpu, strongGpu: g.strong }), pushState()))
    applyVault(pushState)
    initMeetings({ transcribe: notesTranscribe, vocabulary: () => [], dictating: () => phase !== 'idle', toOverlay, push: pushState, isOverlay, aiNotes: async (t) => { const k = groqKey(); return db.settings.groqFormat && k ? groqNotes(t, k) : null } })
    registerIpc()
    createOverlay()
    watchDisplays()
    setOnEscape(() => endDrag(false))
    tray = new Tray(nativeImage.createFromPath(res('tray.png')))
    tray.on('click', () => showDash())
    buildTrayMenu()
    if (!process.argv.includes('--hidden') || !db.settings.onboarded) showDash()

    const onCombo = (a: ComboAction): void => {
      if (a === 'toggle') return phase === 'idle' ? start(true) : phase === 'recording' ? stop() : undefined
      ptt.on(a) // waits 150 ms: Ctrl+Alt is also the start of shortcuts like Ctrl+Alt+N or AltGr letters, which must not open the mic
    }
    // sleep, lock or resume can swallow key-ups: start from a clean key state
    const forgetKeys = () => (combos.reset(), ptt.reset(), clearInterval(lostKeyCheck))
    powerMonitor.on('suspend', forgetKeys)
    powerMonitor.on('resume', forgetKeys)
    powerMonitor.on('lock-screen', forgetKeys)
    startKeyHook(machine, combos, () => db.settings.triggerKey, () => !db.settings.paused, (a) => {
      if (a === 'start') start(false)
      else if (a === 'stop') stop()
      else if (a === 'cancel') cancel()
      else if (a === 'handsfree') toOverlay('handsfree')
    }, onCombo)

    // dev-only end-to-end hook: feeds a recorded file through the real pipeline into the focused app
    const testAudio = process.env.MURMUR_TEST_AUDIO
    if (testAudio && !app.isPackaged) {
      setTimeout(() => {
        targetApp = foregroundApp()
        phase = 'processing'
        const id = ++sessionId
        console.log('[murmur:test] target app:', targetApp)
        void processAudio(id, new Uint8Array(fs.readFileSync(testAudio)), testAudio.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg', 3000, 1).then(() =>
          console.log('[murmur:test] done. last:', JSON.stringify(db.history[0]?.text ?? null), 'failed:', !!failed, 'blocked requests:', blockedRequests)
        )
      }, Number(process.env.MURMUR_TEST_DELAY ?? 5000))
    }
  })
  app.on('before-quit', () => {
    quitting = true
    releaseHold()
    engine.stop()
    notesEngine?.stop()
    stopVault()
    stopMeetings()
    stopKeyHook()
  })
  app.on('window-all-closed', () => {
    /* stay in tray */
  })
}
