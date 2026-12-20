import { clipboard } from 'electron'
import { cleanupWithStats, resolveStyle, type CleanupStats } from '../shared/cleanup'
import { primesMic, PushToTalk } from '../shared/hotkeyMachine'
import { categoryOf, hasSubjectBox, isChat } from '../shared/appCategory'
import { cleanSubject, fallbackSubject, splitSubject } from '../shared/layout'
import { GroqError, groqClean, groqSubject, groqTranscribe, warmGroq } from './groq'
import { safeEdit } from '../shared/aiGuard'
import { addHistory, db } from './store'
import { joinSegments, sleep } from './stt'
import { activeVaultTerms } from '../shared/vaultTerms'
import { mergeSnippets } from '../shared/vaultSnippets'
import { CLIPPED, dropPhantomThanks, levels, liftWav, SPEECH_FLOOR } from '../shared/phantom'
import { foregroundApp, foregroundTitle, insertEmail, insertSubject, keysDown, lastInput } from './platform'
import { combos, engine, groqKey, localFirst, logTo, machine, overlayLog, type Phase, pushState, S } from './state'
import { showDash, toOverlay } from './windows'

/** Speech to text with the chosen engine. One Groq attempt per request (one more after a rate limit when nothing else can do it); it falls back only to a backup that is ready. */
export async function stt(audio: Uint8Array): Promise<string> {
  const raw = await sttRaw(liftWav(audio)) // quiet (whispered) clips are lifted for whisper; the phantom check sees the raw level
  const kept = dropPhantomThanks(raw, audio)
  const l = levels(audio)
  if (l.clipped >= CLIPPED) clippedId = S.sessionId
  logTo('timing.log', `levels: peak ${l.all.toFixed(4)} clipped ${(l.clipped * 100).toFixed(2)}% speech ${l.speechMs}ms of ${Math.round(l.ms)}ms${kept === raw ? '' : ` | dropped "${raw.slice(0, 40)}"`}`)
  return kept
}
let clippedId = -1 // session whose audio was overdriven
let clipNoticeDay = '' // the too-loud notice shows once a day, not on every dictation
const RANK = { groq: 0, local: 1, fallback: 2 }
/** Parallel chunks finish in any order: the dictation's "via" is the worst of its parts (fallback > local > groq). */
const markVia = (v: keyof typeof RANK): void => void (RANK[v] > RANK[S.sttVia] && (S.sttVia = v))
// Beam search 5 on a strong GPU: synthetic fast/mumbled/noisy set WER 7.0% -> 5.6% (fast speech no longer truncated: "Book it in..." -> "Okay."), ~+100 ms for 5 s audio on an RX 7800 XT (idle CPU; with all cores busy greedy 1.2 s, beam 2.5 s).
// Greedy elsewhere: on CPU it costs seconds. -sns, -nf, best-of 5, high-pass and a neutral prompt measured no better (prompt worse).
const localOpts = () => ({ language: 'en', vocabulary: [], beam: db.gpu?.strong ? 5 : 1 })
let groqPausedUntil = 0 // after a 429, new chunks go to the local engine for 60 s (same window as the cleanup pause)
let keyRejected: 'no' | 'pending' | 'shown' = 'no' // a rejected key with a working backup: the notice shows once per run
const localReady = (): boolean => engine.status.state === 'ready'
async function groqWithBackoff(audio: Uint8Array, key: string): Promise<string> {
  if (Date.now() < groqPausedUntil && localReady()) throw new GroqError('rate', 'Groq rate limit reached')
  try {
    return await groqTranscribe(audio, key)
  } catch (e) {
    if (!(e instanceof GroqError && e.kind === 'rate')) throw e
    groqPausedUntil = Date.now() + 60_000
    if (localReady()) throw e
    await sleep(Math.min(5000, (e.retryAfterSec || 1) * 1000)) // no backup: this chunk tries once more
    return groqTranscribe(audio, key)
  }
}
async function sttRaw(audio: Uint8Array): Promise<string> {
  const sid = S.sessionId
  const via = (v: keyof typeof RANK): void => void (sid === S.sessionId && markVia(v)) // a result of a session that is no longer current is ignored
  if (localFirst() && engine.status.state === 'starting') toOverlay('note', { message: 'Speech engine starting…' }) // the first dictation waits for the model to load
  const s0 = db.settings
  const mode = s0.engineMode
  const key = groqKey()
  if (mode === 'groq' || mode === 'groqThenLocal') {
    if (!key) throw new Error(s0.groqKey ? "Groq key can't be read on this PC: paste it again in Settings" : 'Add your Groq key in Settings')
    try {
      const t = await groqWithBackoff(audio, key)
      via('groq')
      return t
    } catch (e) {
      const kind = e instanceof GroqError ? e.kind : ''
      if (mode === 'groq' && (kind !== 'rate' || !localReady())) throw e // groq-only: a ready local engine covers rate limits only
      if (!localReady()) throw new Error(`${(e as Error).message}, and no backup engine is ready`)
      const t = (await engine.transcribe(audio, 'audio/wav', localOpts())).text
      if (kind === 'auth' && keyRejected === 'no') keyRejected = 'pending'
      via('fallback')
      return t
    }
  }
  try {
    const t = (await engine.transcribe(audio, 'audio/wav', localOpts())).text
    via('local')
    return t
  } catch (e) {
    if (mode !== 'localThenGroq' || !key) throw e
    const t = await groqTranscribe(audio, key)
    via('groq')
    return t
  }
}

// ---------------------------------------------------------------- dictation session
// hold-to-talk: one recording per hold, none if released within 150 ms
export const ptt = new PushToTalk(
  () => {
    if (S.phase !== 'idle') return false
    start(true)
    if ((S.phase as Phase) !== 'recording') return false // start() can refuse (engine not ready)
    // a key-up the hook never saw (elevated window, lock screen) must not leave the mic open
    clearInterval(S.lostKeyCheck)
    S.lostKeyCheck = setInterval(() => {
      if (!ptt.active) return clearInterval(S.lostKeyCheck)
      if (!keysDown(db.settings.holdKeys)) (combos.reset(), ptt.on('holdStop'))
    }, 250)
    return true
  },
  () => stop(),
  () => cancel()
)
export const releaseHold = () => (ptt.reset(), combos.endHold(), clearInterval(S.lostKeyCheck))

/** First tap of a double-tap: the overlay opens the mic early so the first word is not lost (recorder.ts Mic; it skips this during notes). Not on hold combos: Ctrl+Alt also starts other shortcuts. Not on CapsLock (primesMic). */
export function prime(): void {
  if (S.phase === 'idle' && primesMic(db.settings.triggerKey)) toOverlay('prime', { deviceId: db.settings.micDeviceId })
}

let tStart = 0 // hotkey time, for the onset log
/** Overlay: the dictation's first kept sample (pre-roll included) is from liveAt. Negative = the pre-roll reaches back before the hotkey. */
export function logOnset(liveAt: number, preMs: number, warm: boolean): void {
  logTo('timing.log', `onset: audio from ${Math.round(liveAt - tStart)}ms after the hotkey (${warm ? 'warm mic' : 'mic opened'}, pre-roll ${Math.round(preMs)}ms)`)
}

export function start(fromButton: boolean): void {
  if (S.phase !== 'idle') return
  tStart = Date.now()
  if (localFirst() && engine.status.state === 'error' && !(db.settings.engineMode === 'localThenGroq' && groqKey())) {
    machine.sync(false)
    toOverlay('error', { message: engine.status.error ?? 'Speech engine is not available' })
    showDash('settings')
    return
  }
  S.targetApp = foregroundApp()
  S.targetTitle = foregroundTitle()
  S.phase = 'recording'
  S.sessionId++
  S.pre = []
  S.sttVia = 'groq'
  S.gotAudio = false
  if (fromButton) machine.sync(true)
  overlayLog(`rec start ${S.sessionId}`)
  toOverlay('start', { id: S.sessionId, deviceId: db.settings.micDeviceId, sounds: db.settings.sounds })
}

let tStop = 0 // when the user stopped speaking, for the per-stage timing log
export function stop(): void {
  if (S.phase !== 'recording') return
  tStop = Date.now()
  releaseHold()
  S.phase = 'processing'
  machine.sync(false)
  overlayLog(`rec stop ${S.sessionId}`)
  toOverlay('stop')
  // watchdog: if the overlay never sends the audio, do not leave dictation stuck in 'processing'
  const id = S.sessionId
  setTimeout(() => {
    if (S.phase === 'processing' && S.sessionId === id && !S.gotAudio) {
      S.phase = 'idle'
      settleTest(id, 'Recording did not finish. Try again.')
      toOverlay('error', { message: 'Recording did not finish. Try again.' })
    }
  }, 10_000)
}

/** Settles the setup mic test of this session (if any) so its IPC promise never hangs. */
export function settleTest(id: number, error: string): void {
  if (S.testSession?.id !== id) return
  const t = S.testSession
  S.testSession = null
  t.done({ error })
}

export function cancel(): void {
  releaseHold()
  if (S.phase === 'idle') return
  S.phase = 'idle'
  settleTest(S.sessionId, 'Cancelled')
  overlayLog(`rec cancel ${S.sessionId}`)
  S.sessionId++ // invalidates in-flight audio/transcription
  machine.sync(false)
  toOverlay('cancel')
}

// No whisper prompt: a comma list of vocabulary/vault terms made whisper copy its Title Case and invent text (benchmark on the user's own audio: WER 14% -> 22%, invented-text clips 2 -> 11). Vocabulary is applied after transcription instead (cleanup.ts dictionary).

async function transcribeAndClean(audio: Uint8Array, _mime: string, exe: string, prefix: string | Promise<string> = '', title = ''): Promise<{ raw: string; text: string; fx: CleanupStats; subject: string; email: boolean; ms: { stt: number; ai: number }; aiWhy: string }> {
  const s = db.settings
  const vault = s.vaultSync ? activeVaultTerms(db.vault.terms, s.vaultHidden, s.vocabulary, s.replacements.map((r) => r.to)) : []
  if (s.groqFormat) warmGroq()
  const t0 = Date.now()
  // the tail starts transcribing while earlier chunks may still be pending (Groq runs them in parallel)
  const [pre, tailText] = await Promise.all([prefix, audio.length > 44 + 4800 ? stt(audio) : ''])
  const tr = { text: joinSegments(`${pre} ${tailText}`), language: 'en' }
  const t1 = Date.now()
  const email = s.emailLayout === 'anyApp' || (s.emailLayout === 'emailApps' && categoryOf(exe, title) === 'email')
  const sp = email ? splitSubject(tr.text) : { subject: '', rest: tr.text }
  const raw = tr.text
  tr.text = sp.rest
  const style = resolveStyle(s.styles, exe, title)
  // AI cleanup (optional, Groq): backtracking, false starts, lists, emails like Wispr Flow; its text then gets the normal rules (dictionary, snippets, style)
  const key = groqKey()
  // under 6 words: nothing for the AI to restructure, the rules are instant
  const short = tr.text.trim().split(/\s+/).length < 6
  let aiWhy = !s.groqFormat ? '' : !key ? (s.groqKey ? 'key unreadable' : 'no key') : short ? 'under 6 words' : ''
  const ai = s.groqFormat && key && !short ? await groqClean(tr.text, { category: categoryOf(exe, title), style, name: s.userName }, key, (o) => safeEdit(tr.text, o, s.userName), (why) => (logTo('timing.log', `ai ${why}`), (aiWhy = why.replace(/ \d+ms.*$/s, '')))) : null
  const o = {
    language: tr.language,
    british: s.british,
    rewrite: s.rewrite,
    style,
    vocabulary: [...s.vocabulary, ...vault],
    replacements: s.replacements,
    snippets: s.vaultSync ? mergeSnippets(s.snippets, db.vault.snippets ?? []) : s.snippets,
    customRules: s.customRules,
    lists: s.lists === 'auto' || (s.lists === 'autoNoChat' && !isChat(exe, title)),
    email,
    name: s.userName
  }
  const { text, stats: fx } = cleanupWithStats(ai ?? tr.text, o)
  const subject = sp.subject ? cleanSubject(cleanupWithStats(sp.subject, { ...o, email: false, lists: false }).text) : '' // same dictionary and filler rules as the body
  return { raw, text, fx, subject, email, ms: { stt: t1 - t0, ai: Date.now() - t1 }, aiWhy }
}

/** Fills an empty subject box once the body is in. Groq sees the text only when AI formatting is on; otherwise the rule fallback is used.
 * Skipped if any key or mouse button went down after the paste: the user moved on, and Shift+Tab, Ctrl+V, Tab would type into the wrong place. */
async function autoSubject(id: number, text: string, app: string, title: string, pastedAt: number): Promise<void> {
  const key = groqKey()
  const subject = (db.settings.groqFormat && key && (await groqSubject(text, key))) || fallbackSubject(text)
  await null // the caller's finally sets idle first
  if (lastInput > pastedAt) return logTo('timing.log', 'auto subject skipped: input after the paste')
  if (subject && id === S.sessionId && S.phase === 'idle') await insertSubject(subject, app, title, db.settings.keepClipboard).catch(() => {})
}

let keyWarned = false // the unreadable-key notice is shown once per run
const wordCount = (t: string) => (t.match(/[\p{L}\p{N}]+/gu) ?? []).length

export async function processAudio(id: number, audio: Uint8Array, mime: string, durationMs: number, peak: number): Promise<void> {
  if (id !== S.sessionId || S.phase !== 'processing') return
  S.gotAudio = true
  const chunks = S.pre // streamed segments, each with its audio so a failed one can be redone
  let pre: Promise<string> = Promise.resolve('')
  const test = S.testSession?.id === id ? S.testSession : null
  if (test) S.testSession = null
  try {
    if (durationMs < 250 || peak < SPEECH_FLOOR) {
      logTo('timing.log', `no paste: ${durationMs < 250 ? 'too short' : 'too quiet'} (${durationMs}ms, peak ${peak.toFixed(4)})`)
      return void (test?.done({ text: '' }), toOverlay('empty'))
    }
    toOverlay('processing')
    const tAudio = Date.now()
    pre = Promise.all(chunks.map((c) => c.p)).then((parts) => {
      if (parts.includes(null)) throw new Error('Transcription failed') // never paste text with a middle section missing
      return parts.join(' ')
    })
    pre.catch(() => {}) // the failure is reported through transcribeAndClean
    const { raw, text, fx, subject, email, ms, aiWhy } = await transcribeAndClean(audio, mime, S.targetApp, pre, S.targetTitle)
    if (id !== S.sessionId) return void test?.done({ error: 'Cancelled' }) // cancelled while transcribing: the setup test must not hang
    if (test) return void (test.done({ text }), toOverlay(text ? 'done' : 'empty'))
    if (!text) return void (logTo('timing.log', `no paste: ${raw.trim() ? `cleanup removed everything from "${raw.slice(0, 60)}"` : 'empty transcript'}`), toOverlay('empty'))
    const how = S.sttVia
    const tPaste = Date.now()
    await insertEmail(text.endsWith('\n') ? text : text + ' ', subject, S.targetApp, S.targetTitle, db.settings.keepClipboard)
    const pastedAt = Date.now() // insertEmail waits after its Ctrl+V, so our own injected keys are already counted in lastInput
    S.failed = null // pasted: nothing below may leave a Retry that pastes a second copy
    const afterPaste = (e: unknown) => logTo('timing.log', `after paste: ${(e as Error).message}`) // the text is already in: log, never report a failure
    logTo('timing.log', `stages: stop->audio ${tAudio - tStop}ms, stt ${ms.stt}ms, ai ${ms.ai}ms${aiWhy && aiWhy !== 'ok' ? ` (${aiWhy})` : ''}, paste ${Date.now() - tPaste}ms, total ${Date.now() - tStop}ms`)
    try { addHistory({ id: `${Date.now()}-${id}`, at: Date.now(), raw, text, app: S.targetApp, words: wordCount(text), durationMs, via: how === 'groq' ? 'groq' : 'local' }, fx) } catch (e) { afterPaste(e) }
    // safeStorage cannot decrypt a key saved under another Windows profile: say so once instead of silently skipping the AI clean-up
    const day = new Date().toDateString()
    const keyLost = aiWhy === 'key unreadable' && !keyWarned
    if (keyLost) (keyWarned = true, logTo('timing.log', 'groq key set but cannot be decrypted on this PC'))
    if (how === 'fallback' && keyRejected === 'pending') (keyRejected = 'shown', toOverlay('note', { message: 'Groq key rejected: update it in Settings' }))
    else if (how === 'fallback') toOverlay('note', { message: 'Used this PC (Groq unavailable)' })
    else if (keyLost) toOverlay('note', { message: "Groq key can't be read on this PC: paste it again in Settings" })
    else if (clippedId === id && clipNoticeDay !== day) (clipNoticeDay = day, toOverlay('note', { message: 'Your mic is too loud: lower its level in Windows Sound settings' })) // clipped audio garbles whisper; no auto gain (it ate whispers)
    else toOverlay('done')
    try { pushState() } catch (e) { afterPaste(e) }
    if (email && !subject && hasSubjectBox(S.targetApp, S.targetTitle)) void autoSubject(id, text, S.targetApp, S.targetTitle, pastedAt) // after the paste: never delays typing
  } catch (e) {
    if (test) return void (test.done({ error: (e as Error).message }), toOverlay('error', { message: (e as Error).message }))
    logTo('timing.log', `no paste: error: ${(e as Error).message}`)
    const f = (S.failed = { audio, mime, app: S.targetApp, title: S.targetTitle, durationMs, parts: chunks.map((c) => c.audio) as (string | Uint8Array)[] })
    setTimeout(() => { if (S.failed === f) S.failed = null }, 10 * 60_000).unref() // Retry keeps the audio for 10 min, not until the next success
    void Promise.all(chunks.map((c) => c.p)).then((r) => { if (S.failed === f) f.parts = r.map((t, i) => t ?? chunks[i].audio) }) // keep the text of chunks that worked; retry redoes only the failed ones
    toOverlay('error', { message: (e as Error).message || 'Transcription failed' })
    pushState()
  } finally {
    if (id === S.sessionId) S.phase = 'idle'
  }
}

export async function retry(): Promise<{ ok: boolean; error?: string; text?: string }> {
  if (!S.failed) return { ok: false, error: 'Nothing to retry' }
  try {
    const f = S.failed
    const { raw, text, fx, subject } = await transcribeAndClean(f.audio, f.mime, f.app, Promise.all(f.parts.map((p) => (typeof p === 'string' ? p : stt(p)))).then((a) => a.join(' ')), f.title)
    S.failed = null
    if (text) {
      await clipboard.writeText(subject ? `Subject: ${subject}\n\n${text}` : text)
      addHistory({ id: `${Date.now()}-r`, at: Date.now(), raw, text, app: f.app, words: wordCount(text), durationMs: f.durationMs }, fx)
    }
    pushState()
    return { ok: true, text }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}
