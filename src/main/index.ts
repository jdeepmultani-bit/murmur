import { app, Menu, nativeImage, powerMonitor, session, Tray } from 'electron'
import fs from 'fs'
import { type ComboAction } from '../shared/hotkeyMachine'
import { MODELS, remove as removeModel, userDownloaded } from './models'
import { groqNotes } from './groq'
import { db, load, loadLater, saveSettings } from './store'
import { applyVault, stopVault } from './vault'
import { initMeetings, stopMeetings } from './meetings'
import { foregroundApp, setOnEscape, startKeyHook, stopKeyHook } from './platform'
import { allowedUrl } from './net'
import { checkNow, initUpdates } from './updates'
import { autoUpdateCheck, bundled, combos, curModel, engine, groqKey, machine, pushState, refreshGpu, res, S, useLocal } from './state'
import { buildTrayMenu, createOverlay, isOverlay, showDash, toOverlay, watchDisplays } from './windows'
import { endDrag } from './drag'
import { registerIpc } from './ipc'
import { applyEngine, notesTranscribe, stopNotesEngine } from './engine'
import { cancel, processAudio, ptt, releaseHold, start, stop } from './dictation'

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
      if (!ok) { S.blockedRequests++; console.log('[murmur:net] blocked', d.url.slice(0, 80)) }
      cb({ cancel: !ok })
    })
    // keyboard hook and overlay first: dictation is usable before anything else is loaded
    createOverlay()
    watchDisplays()
    const onCombo = (a: ComboAction): void => {
      if (a === 'toggle') return S.phase === 'idle' ? start(true) : S.phase === 'recording' ? stop() : undefined
      ptt.on(a) // waits 150 ms: Ctrl+Alt is also the start of shortcuts like Ctrl+Alt+N or AltGr letters, which must not open the mic
    }
    // sleep, lock or resume can swallow key-ups: start from a clean key state
    const forgetKeys = () => (combos.reset(), ptt.reset(), clearInterval(S.lostKeyCheck))
    powerMonitor.on('suspend', forgetKeys)
    powerMonitor.on('resume', forgetKeys)
    powerMonitor.on('lock-screen', forgetKeys)
    startKeyHook(machine, combos, () => db.settings.triggerKey, () => !db.settings.paused, (a) => {
      if (a === 'start') start(false)
      else if (a === 'stop') stop()
      else if (a === 'cancel') cancel()
      else if (a === 'handsfree') toOverlay('handsfree')
    }, onCombo)
    engine.setThreads(db.settings.threads) // also updates status.threads; no process yet, so nothing is killed
    engine.onStatus = () => pushState()
    initUpdates(pushState)
    // start with Windows is on by default; installs from before that default get it switched on once
    if (!db.settings.loginDefaulted) saveSettings({ launchAtLogin: true, loginDefaulted: true })
    // look for an update just after launch and show the button; if there is no internet yet, try again every 15 seconds until GitHub answers
    const launchCheck = async (): Promise<void> => { if (db.settings.checkUpdates) { S.lastUpdateCheck = Date.now(); if (!(await checkNow())) setTimeout(() => void launchCheck(), 15_000) } }
    setTimeout(() => void launchCheck(), 2_000)
    setInterval(() => void autoUpdateCheck(), 24 * 3600_000)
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
    initMeetings({ transcribe: notesTranscribe, vocabulary: () => [], dictating: () => S.phase !== 'idle', toOverlay, push: pushState, onEnd: stopNotesEngine, isOverlay, aiNotes: async (t) => { const k = groqKey(); return db.settings.groqFormat && k ? groqNotes(t, k) : null } })
    registerIpc()
    setOnEscape(() => endDrag(false))
    S.tray = new Tray(nativeImage.createFromPath(res('tray.png')))
    S.tray.on('click', () => showDash())
    buildTrayMenu()
    if (!process.argv.includes('--hidden') || !db.settings.onboarded) showDash()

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
