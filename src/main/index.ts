import { app, Menu, nativeImage, powerMonitor, session, Tray } from 'electron'
import fs from 'fs'
import path from 'path'
import { type ComboAction } from '../shared/hotkeyMachine'
import { MODELS, remove as removeModel, userDownloaded } from './models'
import { groqNotes } from './groq'
import { db, load, loadLater, saveSettings } from './store'
import { applyVault, stopVault } from './vault'
import { initMeetings, stopMeetings } from './meetings'
import { foregroundApp, setOnEscape, startKeyHook, stopKeyHook, watchKeyHook } from './platform'
import { allowedUrl } from './net'
import { initUpdates } from './updates'
import { bundled, combos, curModel, engine, groqKey, machine, overlayLog, pushState, refreshGpu, res, S, useLocal } from './state'
import { buildTrayMenu, createOverlay, isOverlay, showDash, toOverlay, watchDisplays } from './windows'
import { endDrag } from './drag'
import { registerIpc } from './ipc'
import { applyEngine, notesTranscribe, stopNotesEngine, warmNotesEngine } from './engine'
import { cancel, prime, processAudio, ptt, releaseHold, start, stop } from './dictation'
import { armUnload, idleTrim, wakeEngine } from './memory'

// ---------------------------------------------------------------- lifecycle
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('enable-features', 'NetworkServiceInProcess2') // network stack in the main process: one process fewer, ~12 MB less in the tray (measured)
// must be decided before ready, so the setting is read straight from disk (store.load runs later)
try { if (JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'), 'utf8')).softwareRender) app.disableHardwareAcceleration() } catch { /* first start: defaults */ }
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
      if (!ok) { S.blockedRequests++; console.log('[murmur:net] blocked', d.url.slice(0, 80)) }
      cb({ cancel: !ok })
    })
    // keyboard hook and overlay first: dictation is usable before anything else is loaded
    createOverlay()
    watchDisplays()
    const onCombo = (a: ComboAction): void => {
      wakeEngine()
      if (a === 'toggle') return S.phase === 'idle' ? start(true) : S.phase === 'recording' ? stop() : undefined
      ptt.on(a) // waits 150 ms: Ctrl+Alt is also the start of shortcuts like Ctrl+Alt+N or AltGr letters, which must not open the mic
    }
    // sleep, lock or resume can swallow key-ups: start from a clean key state
    const forgetKeys = () => (combos.reset(), ptt.reset(), clearInterval(S.lostKeyCheck))
    powerMonitor.on('suspend', forgetKeys)
    powerMonitor.on('resume', forgetKeys)
    powerMonitor.on('lock-screen', forgetKeys)
    startKeyHook(machine, combos, () => db.settings.triggerKey, () => !db.settings.paused, (a) => {
      wakeEngine() // first tap / hold: an unloaded model starts loading while the user speaks
      if (a === 'start') start(false)
      else if (a === 'stop') stop()
      else if (a === 'cancel') cancel()
      else if (a === 'handsfree') toOverlay('handsfree')
      else if (a === 'prime') prime()
    }, onCombo)
    watchKeyHook(() => (overlayLog('key hook restarted (it had stopped getting keys)'), S.phase === 'idle' && forgetKeys()))
    engine.setThreads(db.settings.threads) // also updates status.threads; no process yet, so nothing is killed
    engine.onStatus = (st) => (pushState(), st.state === 'ready' && (idleTrim(), armUnload()))
    const logTime = engine.onTime
    engine.onTime = (...a) => (logTime(...a), idleTrim(), armUnload())
    // busy also covers an engine switch/model download (a failed one keeps its error object: not busy), the setup mic test, and a recording waiting for Retry
    initUpdates({ enabled: () => db.settings.checkUpdates, tried: () => db.settings.triedUpdate, setTried: (v) => saveSettings({ triedUpdate: v }), busy: () => ({ dictating: S.phase !== 'idle' || !!(S.setup.switching && !S.setup.switching.error) || !!(S.setup.download && !S.setup.download.error) || !!S.testSession || !!S.failed, meeting: db.meetings.some((m) => !m.endedAt), dashFocused: !!S.dash?.isFocused() }) })
    // start with Windows is on by default; installs from before that default get it switched on once
    if (!db.settings.loginDefaulted) saveSettings({ launchAtLogin: true, loginDefaulted: true })
    // the GPU model now ships with the app: a downloaded duplicate from 1.1.0 is 574 MB of wasted disk
    if (userDownloaded('turbo') && fs.existsSync(bundled(MODELS.turbo.file)) && fs.statSync(bundled(MODELS.turbo.file)).size === MODELS.turbo.bytes) {
      try { removeModel('turbo') } catch { /* in use elsewhere: try again next start */ }
    }
    applyEngine()
    if (db.settings.onboarded && useLocal() && !curModel()) showDash('settings') // model missing (e.g. after an update): the engine card offers the download
    if (db.gpu) S.setup = { ...S.setup, gpu: db.gpu.gpu, strongGpu: db.gpu.strong }
    void refreshGpu() // background re-check every start: catches a new graphics card
    setImmediate(() => (loadLater(), pushState())) // history + meetings: sync disk reads, not needed to dictate
    applyVault(pushState)
    initMeetings({ transcribe: notesTranscribe, vocabulary: () => [], dictating: () => S.phase !== 'idle', toOverlay, push: pushState, onStart: () => void (useLocal() && warmNotesEngine()), onEnd: () => (stopNotesEngine(), idleTrim()), isOverlay, aiNotes: async (t) => { const k = groqKey(); return db.settings.groqFormat && k ? groqNotes(t, k) : null } })
    registerIpc()
    setOnEscape(() => endDrag(false))
    S.tray = new Tray(nativeImage.createFromPath(res('tray.png')))
    S.tray.on('click', () => showDash())
    buildTrayMenu()
    if (!process.argv.includes('--hidden') || !db.settings.onboarded) showDash()
    idleTrim(30_000) // start-up garbage (module loading, first paint) is not needed in the tray

    // dev-only end-to-end hook: feeds a recorded file through the real pipeline into the focused app
    const testAudio = process.env.MURMUR_TEST_AUDIO
    if (testAudio && !app.isPackaged) {
      setTimeout(() => {
        S.targetApp = foregroundApp()
        S.phase = 'processing'
        const id = ++S.sessionId
        console.log('[murmur:test] target app:', S.targetApp)
        void processAudio(id, new Uint8Array(fs.readFileSync(testAudio)), testAudio.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg', 3000, 1).then(() =>
          console.log('[murmur:test] done. last:', JSON.stringify(db.history[0]?.text ?? null), 'failed:', !!S.failed, 'blocked requests:', S.blockedRequests)
        )
      }, Number(process.env.MURMUR_TEST_DELAY ?? 5000))
    }
  })
  app.on('before-quit', () => {
    S.quitting = true
    releaseHold()
    engine.stop()
    S.notesEngine?.stop()
    stopVault()
    stopMeetings()
    stopKeyHook()
  })
  app.on('window-all-closed', () => {
    /* stay in tray */
  })
}
