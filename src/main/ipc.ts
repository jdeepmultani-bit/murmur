import { clipboard, dialog, ipcMain, safeStorage, shell } from 'electron'
import { groqClean } from './groq'
import { safeEdit } from '../shared/aiGuard'
import { type Settings } from '../shared/types'
import { type Target } from '../shared/engineSwitch'
import { clearHistory, db, deleteHistory, saveSettings } from './store'
import { silentWav } from './stt'
import { applyVault, scan as scanVault } from './vault'
import { applyMeetingSettings, askMeeting, setActionDone, deleteAudio, notesError, onAudio, onChunk, readAudio, regenNotes, removeMeeting, saveToVault, toggleNotes } from './meetings'
import { captureCombo } from './platform'
import { checkUpdates, stopAuto } from './updates'
import { engine, groqKey, machine, type Phase, pushState, S, state } from './state'
import { applySettings, fromOverlay, placeOverlay, pressLost, setDockRect, toOverlay } from './windows'
import type { Box } from '../shared/hover'
import { applyEngine, runSwitch } from './engine'
import { armDrag, beginDrag, endDrag } from './drag'
import { cancel, logOnset, processAudio, retry, settleTest, start, stop, stt } from './dictation'

export function registerIpc(): void {
  ipcMain.handle('state:get', () => state())
  ipcMain.handle('settings:set', (_e, patch: Partial<Settings>) => {
    if (patch.groqKey === 'set') delete patch.groqKey // the dashboard echoes the masked value
    else if (patch.groqKey && safeStorage.isEncryptionAvailable()) patch.groqKey = 'enc:' + safeStorage.encryptString(patch.groqKey.trim()).toString('base64')
    saveSettings(patch)
    if ('localModel' in patch || 'engineMode' in patch) applyEngine()
    if (patch.threads) engine.setThreads(db.settings.threads)
    if ('vaultSync' in patch || 'vaultPath' in patch) applyVault()
    if ('meetingDetect' in patch) applyMeetingSettings()
    if (patch.checkUpdates) void checkUpdates()
    if (patch.checkUpdates === false) stopAuto()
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
      if (S.phase !== 'idle') return done({ error: 'Finish the current dictation first' })
      start(true)
      if ((S.phase as Phase) !== 'recording') return done({ error: engine.status.error ?? 'Speech engine is not ready' })
      S.testSession = { id: S.sessionId, done }
      setTimeout(() => S.testSession?.id === S.sessionId && S.phase === 'recording' && stop(), 10_000) // never leaves the mic open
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
  ipcMain.handle('retry', () => retry())
  ipcMain.handle('win:minimise', () => S.dash?.minimize())
  ipcMain.handle('win:close', () => S.dash?.close())
  ipcMain.handle('open:url', (_e, url: string) => {
    if (['ms-settings:privacy-microphone', 'https://console.groq.com/keys', 'https://console.groq.com/settings/limits'].includes(url) && typeof url === 'string') void shell.openExternal(url)
  })
  ipcMain.handle('update:check', () => checkUpdates(true))
  ipcMain.handle('dictate:toggle', () => (S.phase === 'idle' ? start(true) : stop()))
  ipcMain.handle('dictate:stop', () => stop())
  ipcMain.handle('dictate:cancel', () => cancel())
  ipcMain.handle('vault:pick', async () => {
    const r = await dialog.showOpenDialog(S.dash!, { properties: ['openDirectory'], defaultPath: db.settings.vaultPath })
    return r.canceled ? '' : r.filePaths[0]
  })
  ipcMain.handle('vault:rescan', () => void scanVault())
  ipcMain.handle('notes:toggle', () => toggleNotes())
  ipcMain.handle('notes:delete', (_e, id: string) => removeMeeting(id))
  ipcMain.handle('notes:save', (_e, id: string) => saveToVault(id))
  ipcMain.handle('notes:ask', (_e, id: string, question: string) => askMeeting(id, question, groqKey()))
  ipcMain.handle('notes:actionDone', (_e, id: string, i: number, text: string, done: boolean) => setActionDone(id, i, text, done))
  ipcMain.handle('notes:regen', (_e, id: string) => regenNotes(id))
  ipcMain.handle('notes:audioGet', (_e, id: string) => readAudio(id))
  ipcMain.handle('notes:audioDelete', (_e, id: string) => deleteAudio(id))
  // audio and transcript text are only accepted from the overlay recorder, never from another page
  ipcMain.on('notes:chunk', (e, id: string, who: string, audio: Uint8Array, offsetMs: number, peak: number, final: boolean) => fromOverlay(e) && onChunk(id, who, audio, offsetMs, peak, final))
  ipcMain.on('notes:audio', (e, id: string, bytes: Uint8Array) => fromOverlay(e) && onAudio(id, bytes))
  ipcMain.on('notes:error', (e, id: string) => fromOverlay(e) && notesError(id))
  ipcMain.on('dictate:chunk', (e, id: number, audio: Uint8Array) => {
    if (!fromOverlay(e) || id !== S.sessionId || S.phase === 'idle') return
    S.pre.push({ audio, p: stt(audio).then((t) => t, () => null) })
  })
  ipcMain.on('overlay:audio', (e, id: number, audio: Uint8Array, mime: string, durationMs: number, peak: number) => {
    if (fromOverlay(e)) void processAudio(id, audio, mime, durationMs, peak)
  })
  ipcMain.on('overlay:onset', (e, liveAt: number, preMs: number, warm: boolean) => fromOverlay(e) && [liveAt, preMs].every(Number.isFinite) && logOnset(liveAt, preMs, !!warm))
  ipcMain.on('overlay:micError', (e, id: number, message: string) => {
    if (!fromOverlay(e) || id !== S.sessionId) return
    S.phase = 'idle'
    settleTest(id, message)
    machine.sync(false)
    toOverlay('error', { message })
  })
  // the page is listening now: a settings message sent before it subscribed (ready-to-show) was lost, leaving the bar on the wrong edge's layout
  ipcMain.on('overlay:ready', (e) => fromOverlay(e) && (applySettings(db.settings), placeOverlay(true)))
  ipcMain.on('overlay:rect', (e, r: Box) => fromOverlay(e) && [r?.x, r?.y, r?.width, r?.height].every(Number.isFinite) && setDockRect(r))
  ipcMain.on('overlay:lost', (e) => fromOverlay(e) && pressLost())
  // drag the line to any screen edge, also while recording; 'end' snaps, 'cancel' (lost pointer, Esc) puts it back
  ipcMain.on('overlay:drag', (e, what: 'arm' | 'start' | 'end' | 'cancel') => {
    if (!fromOverlay(e)) return
    if (what === 'arm') armDrag()
    else if (what === 'start') beginDrag()
    else endDrag(what === 'end')
  })

}
