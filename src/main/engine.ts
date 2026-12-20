import fs from 'fs'
import { switchEngine, type Target } from '../shared/engineSwitch'
import { download, MODELS, modelPath, remove as removeModel, userDownloaded } from './models'
import type { ModelId } from '../shared/engineSwitch'
import { GroqError, groqTranscribe } from './groq'
import { db, saveSettings } from './store'
import { sleep, WhisperEngine } from './stt'
import { bundled, curModel, engine, EXE_DIR, groqKey, overlayLog, pushState, res, S, useLocal } from './state'
import { applySettings } from './windows'

/** Starts the notes engine if it is not running: called when a meeting starts, so the model loads while the first chunk is still being recorded. */
export function warmNotesEngine(): WhisperEngine {
  if (!S.notesEngine) {
    S.notesEngine = new WhisperEngine(EXE_DIR, curModel(), Math.max(2, db.settings.threads >> 1)) // half the dictation threads: the meeting must not starve dictation
    void S.notesEngine.start().catch(() => {})
  }
  return S.notesEngine
}
/** A local model file exists, so the notes engine can run without Groq. */
export const hasLocalModel = (): boolean => !!modelPath(db.settings.localModel, bundled)
/** Same route as dictation: Groq when the engine mode is Groq-only (no local model to run), else the notes engine. */
export const notesTranscribe = async (a: Uint8Array, o: { language: string; vocabulary: string[] }) => {
  const key = groqKey()
  if (!useLocal() && key) {
    try {
      return { text: await groqTranscribe(a, key), language: 'en' }
    } catch (e) {
      if (!(e instanceof GroqError && e.kind === 'rate')) throw e
      if (!hasLocalModel()) { // no local engine to fall back to: wait out the rate window, one more try
        await sleep(60_000)
        return { text: await groqTranscribe(a, key), language: 'en' }
      }
    }
  }
  return warmNotesEngine().transcribe(a, 'audio/wav', o)
}

/** Frees the notes engine's memory; the next meeting chunk starts it again. */
export function stopNotesEngine(): void {
  S.notesEngine?.stop()
  S.notesEngine = null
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
export function runSwitch(t: Target): Promise<void> {
  if (switching) return switching
  const step = (s: string, error?: string) => ((S.setup.switching = { step: s, mode: t.mode, model: t.model, error }), pushState())
  switching = switchEngine(t, {
    have: (m) => !!modelPath(m, bundled),
    download: (m) =>
      download(m, (pct) => ((S.setup.download = { model: m, pct }), pushState()), () => step('verifying')).then(
        () => void ((S.setup.download = null), pushState()),
        (e) => {
          S.setup.download = { model: m, pct: 0, error: (e as Error).message }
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
      stopNotesEngine() // holds the old model file open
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
    .then(() => void (S.setup.switching = null))
    .catch((e) => step('failed', (e as Error).message))
    .finally(() => ((switching = null), pushState()))
  return switching
}

/** Start, switch or stop the local engine to match the engine settings. */
export function applyEngine(): void {
  if (!useLocal()) return engine.stop()
  engine.setModel(curModel())
}
