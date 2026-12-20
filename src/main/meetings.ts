// Meeting notetaker: detects call windows (offer only, never auto-records), runs the notes session,
// feeds 8-13 s audio chunks (mic and call audio as two tracks) from the overlay recorder to local whisper, stores the text,
// and (setting) the compressed audio in userData/meeting-audio.
import { app, desktopCapturer, globalShortcut, Notification, session, type WebFrameMain } from 'electron'
import fs from 'fs'
import path from 'path'
import { groqKey } from './state'
import { autoStopReason, detectMeeting, MeetingDebounce } from '../shared/meetingDetect'
import { type AiNotes, cleanChunk, compactTranscript, dropEchoes, isHallucination, isSpeech, noteFileName, QUIET_PEAK, notesMarkdown, summarise, validId } from '../shared/notes'
import { dropPhantomThanks } from '../shared/phantom'
import type { Meeting } from '../shared/types'
import { db, deleteMeeting, saveMeeting } from './store'
import { listWindows } from './platform'
import { groqAsk } from './groq'
import { hasLocalModel } from './engine'
import { sleep, type Transcript, type TranscribeOptions } from './stt'

export interface MeetingDeps {
  transcribe: (audio: Uint8Array, o: TranscribeOptions) => Promise<Transcript>
  vocabulary: () => string[]
  dictating: () => boolean // dictation has priority over note chunks
  toOverlay: (cmd: string, payload?: Record<string, unknown>) => void
  push: () => void
  isOverlay: (frame: WebFrameMain | null) => boolean // only the overlay recorder may capture system audio
  onStart?: () => void // meeting opened
  onEnd?: () => void // meeting closed
  aiNotes?: (transcript: string) => Promise<AiNotes | null> // optional Groq notes; the transcript is shared/notes compactTranscript()
}

let deps: MeetingDeps
let live: Meeting | null = null
let finalising: ReturnType<typeof setTimeout> | null = null
let queue: Promise<unknown> = Promise.resolve()
const debounce = new MeetingDebounce(2, 3)
let poll: ReturnType<typeof setInterval> | null = null
let backlog = 0 // seconds of audio queued for whisper
const BACKLOG_WARN = 120, BACKLOG_MAX = 600
let watched: string | null = null // call app the note was started for; null = started by hand
let lastSpeech = 0
let failedRun = 0 // consecutive chunks whose transcription failed
let warned = false // the overlay note is shown once per meeting
const NOT_WORKING = 'Notes are not being transcribed: check the speech engine'
let goneSince: number | null = null
const shown = new Set<Notification>() // keeps notifications alive until clicked/closed, or GC drops the click handler

export function startNotes(appName = 'Meeting', title = '', detected = false): void {
  if (live) return
  const now = new Date()
  const hhmm = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  live = { id: `${now.getTime()}`, title: title || `${appName} notes, ${hhmm}`, app: appName, startedAt: now.getTime(), endedAt: 0, transcript: [], summary: null }
  saveMeeting(live)
  watched = detected ? appName : null
  backlog = 0
  lastSpeech = now.getTime()
  goneSince = null
  failedRun = 0
  warned = false
  if (db.settings.engineMode === 'groq' && !groqKey() && !hasLocalModel()) (warned = true, deps.toOverlay('note', { message: NOT_WORKING }))
  deps.onStart?.()
  deps.toOverlay('notes', { on: true, id: live.id, deviceId: db.settings.micDeviceId, keepAudio: db.settings.keepMeetingAudio })
  deps.push()
}

export function stopNotes(): void {
  if (!live || finalising) return
  deps.toOverlay('notes', { on: false, id: live.id })
  const id = live.id
  // the overlay flushes its last chunk and flags it final; if it never does, close anyway
  finalising = setTimeout(() => void queue.then(() => finish(id)), 8000)
  deps.push()
}

export const toggleNotes = (): void => (live ? stopNotes() : startNotes())

function finish(id: string): void {
  if (!live || live.id !== id) return
  if (finalising) clearTimeout(finalising)
  finalising = null
  live.endedAt = Date.now()
  const m = live
  m.transcript = dropEchoes(m.transcript)
  delete m.backlogSec
  m.summary = summarise(m.transcript, db.vault.terms)
  saveMeeting(m)
  live = null
  deps.onEnd?.()
  deps.push()
  // Groq's notes replace the offline ones a moment later; the offline ones stay if Groq is off, slow or fails
  const compact = compactTranscript(m.transcript)
  const wanted = db.settings.groqFormat && !!groqKey() && compact.split(/\s+/).length >= 40
  void deps.aiNotes?.(compact).then((ai) => {
    if (ai) applyAi(m, ai)
    else if (wanted && m.summary && db.meetings.includes(m)) (m.aiFailed = true, saveMeeting(m), deps.push())
  })
}

/** Groq's notes replace the offline ones (decisions and questions too: the offline ones are guesses). */
function applyAi(m: Meeting, ai: AiNotes): void {
  if (!m.summary || !db.meetings.includes(m)) return // deleted meanwhile: do not bring it back
  delete m.aiFailed
  m.remoteSpeakers = ai.remote
  if (ai.title) m.title = ai.title
  m.topics = ai.topics
  m.speakers = ai.speakers
  const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const ticked = new Set(m.summary.actions.filter((a) => a.done).map((a) => norm(a.text))) // ticks made meanwhile survive the swap
  const actions = ai.actions.map((a) => (ticked.has(norm(a.text)) ? { ...a, done: true } : a))
  m.summary = { ...m.summary, summary: ai.summary.length ? ai.summary : m.summary.summary, actions, decisions: ai.decisions, questions: ai.questions }
  saveMeeting(m)
  deps.push()
}

const regenerating = new Set<string>()
/** "Create AI notes" on a saved meeting: the same Groq pipeline as at the end of a meeting, run on the stored transcript. */
export async function regenNotes(id: string): Promise<{ ok: boolean; error?: string }> {
  const m = validId(id) ? db.meetings.find((x) => x.id === id) : undefined
  if (!m || !m.endedAt || live?.id === id) return { ok: false, error: 'Note not found' }
  if (!db.settings.groqFormat || !groqKey() || !deps.aiNotes) return { ok: false, error: 'Add a Groq key and turn on AI cleanup in Settings' }
  const compact = compactTranscript(m.transcript)
  if (compact.split(/\s+/).length < 40) return { ok: false, error: 'Too little was said for AI notes' }
  if (regenerating.has(id)) return { ok: false, error: 'Already writing notes' }
  regenerating.add(id)
  try {
    m.summary ??= summarise(m.transcript, db.vault.terms) // notes cut short by a crash never got one
    const ai = await deps.aiNotes(compact)
    if (!ai) return { ok: false, error: 'Groq did not answer. Try again.' }
    applyAi(m, ai)
    return { ok: true }
  } finally {
    regenerating.delete(id)
  }
}

/** A chunk of 16 kHz mono WAV from the overlay recorder: 'me' = mic, 'them' = call audio, 'mix' = the only stream there is (no speaker known). */
export function onChunk(id: string, who: string, audio: Uint8Array, offsetMs: number, peak: number, final: boolean): void {
  const speaker = who === 'them' ? 'them' : who === 'me' ? 'me' : undefined
  if (!live || live.id !== id) return
  const sec = Math.max(0, (audio.length - 44) / 32000)
  if (backlog > BACKLOG_MAX && !final) return void console.warn(`notes: whisper is ${Math.round(backlog)} s behind, chunk dropped`)
  if (backlog > BACKLOG_WARN && backlog - sec <= BACKLOG_WARN) console.warn(`notes: whisper is ${Math.round(backlog)} s behind, chunks are queued in order`)
  backlog += sec
  live.backlogSec = Math.round(backlog)
  deps.push()
  queue = queue.then(async () => {
    try {
      if (!live || live.id !== id) return
      let text = ''
      if (peak >= QUIET_PEAK) {
        while (deps.dictating()) (lastSpeech = Date.now(), await sleep(300)) // waiting is not silence
        try {
          const tr = await deps.transcribe(audio, { language: 'en', vocabulary: deps.vocabulary() })
          text = cleanChunk(dropPhantomThanks(tr.text, audio))
          if (isHallucination(text, peak)) text = ''
          failedRun = 0
        } catch { // a failed chunk is skipped; the meeting carries on, but the user hears about a run of failures
          if (++failedRun >= 3 && !warned) (warned = true, deps.toOverlay('note', { message: NOT_WORKING }))
        }
      }
      if (!live || live.id !== id) return
      if (text) {
        live.transcript.push({ t: offsetMs, text, ...(speaker ? { speaker } : {}), peak: Math.round(peak * 1000) / 1000 })
        live.transcript.sort((a, b) => a.t - b.t) // the two tracks interleave
      }
      if (isSpeech(text, peak)) lastSpeech = Date.now() // not just any text: whisper invents words on noise, and fails on some real speech
      backlog = Math.max(0, backlog - sec)
      live.backlogSec = Math.round(backlog)
      saveMeeting(live)
      deps.push()
    } finally {
      if (!(live && live.id === id)) backlog = 0
    }
    if (final) finish(id)
  }).catch((e) => console.warn(`notes: chunk failed: ${(e as Error).message}`)) // a rejected queue would skip every later chunk and stopNotes' finish
}

export function notesError(id: string): void {
  if (live?.id === id) finish(id) // mic/loopback could not open: close with whatever we have
}

export function removeMeeting(id: string): void {
  if (!validId(id) || live?.id === id) return
  const f = audioFile(id)
  if (f) fs.rmSync(f, { force: true })
  deleteMeeting(id)
  deps.push()
}

const audioFile = (id: string): string => (validId(id) ? path.join(app.getPath('userData'), 'meeting-audio', `${id}.webm`) : '')

/** Next piece of the compressed meeting audio from the overlay; the path is always built here from the id. */
export function onAudio(id: string, bytes: Uint8Array): void {
  const m = db.meetings.find((x) => x.id === id)
  const f = audioFile(id)
  if (!m || !f || !db.settings.keepMeetingAudio || !(bytes instanceof Uint8Array)) return
  try {
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.appendFileSync(f, bytes)
    if (m.audioPath !== f) (m.audioPath = f, saveMeeting(m))
  } catch { /* disk full or locked: the notes carry on without audio */ }
}

export async function readAudio(id: string): Promise<Uint8Array | null> {
  const f = audioFile(id)
  try { return f && db.meetings.find((x) => x.id === id)?.audioPath ? await fs.promises.readFile(f) : null } catch { return null }
}

/** Deletes only the audio; the notes stay. */
export function deleteAudio(id: string): void {
  const m = db.meetings.find((x) => x.id === id)
  const f = audioFile(id)
  if (!m || !f || live?.id === id) return
  fs.rmSync(f, { force: true })
  delete m.audioPath
  saveMeeting(m)
  deps.push()
}

/** Ticks or unticks one action item of a saved note; the text must match so a list that changed meanwhile is not mis-ticked. */
export function setActionDone(id: string, index: number, text: string, done: boolean): void {
  const m = validId(id) ? db.meetings.find((x) => x.id === id) : undefined
  // notes cut short by a crash have no stored summary: the page shows summarise(transcript), so store exactly that (no boost terms, or the text check below fails)
  if (m && !m.summary && m.endedAt && live?.id !== id) m.summary = summarise(m.transcript)
  const a = Number.isInteger(index) && index >= 0 ? m?.summary?.actions[index] : undefined
  if (!m || !a || a.text !== text || typeof done !== 'boolean') return
  if (done) a.done = true
  else delete a.done
  saveMeeting(m)
  deps.push()
}

/** Short answer about one meeting from its summary and the lines that best match the question. */
export async function askMeeting(id: string, question: string, key: string): Promise<{ ok: boolean; answer?: string; error?: string }> {
  const m = db.meetings.find((x) => x.id === id)
  const q = String(question ?? '').trim().slice(0, 300)
  if (!m || !q) return { ok: false, error: 'Ask a question about a saved note' }
  if (!key || !db.settings.groqFormat) return { ok: false, error: 'Add a Groq key and turn on AI cleanup to ask questions' }
  const a = await groqAsk(m.summary?.summary ?? [], m.transcript, q, key)
  return a ? { ok: true, answer: a } : { ok: false, error: 'Groq did not answer. Try again.' }
}

/** Writes Markdown into <vault>/Meetings/. Called only from an explicit click. */
export function saveToVault(id: string): { ok: boolean; path?: string; error?: string } {
  const m = db.meetings.find((x) => x.id === id)
  const root = db.settings.vaultPath
  if (!m) return { ok: false, error: 'Note not found' }
  if (!root || !fs.existsSync(root)) return { ok: false, error: 'Obsidian vault folder not found. Set it in Dictionary.' }
  try {
    const dir = path.join(root, 'Meetings')
    fs.mkdirSync(dir, { recursive: true })
    const md = notesMarkdown(m)
    const base = path.join(dir, noteFileName(m)).slice(0, -3)
    // never overwrite another note of the same name: "<name> (2).md", "(3)"...; an identical earlier export is reused
    for (let n = 1; ; n++) {
      const file = n === 1 ? `${base}.md` : `${base} (${n}).md`
      try {
        fs.writeFileSync(file, md, { encoding: 'utf8', flag: 'wx' })
        return { ok: true, path: file }
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
        if (fs.readFileSync(file, 'utf8') === md) return { ok: true, path: file }
      }
    }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}

function scan(): void {
  if (live) {
    if (finalising) return
    const now = Date.now()
    if (watched) goneSince = detectMeeting(listWindows(), watched) ? null : (goneSince ?? now)
    if (autoStopReason({ now, startedAt: live.startedAt, lastSpeechAt: lastSpeech, goneSince })) stopNotes()
    return
  }
  if (!db.settings.meetingDetect) return
  const hit = detectMeeting(listWindows())
  const ev = debounce.push(!!hit)
  if (ev === 'start' && hit && Notification.isSupported()) {
    const n = new Notification({ title: 'Meeting detected', body: `${hit.app}: take notes? Nothing is recorded until you click.`, silent: true })
    shown.add(n)
    n.on('click', () => (shown.delete(n), startNotes(hit.app, '', true)))
    n.on('close', () => shown.delete(n))
    n.show()
  }
}

// the poll always runs: besides detection it ends a note when the call is over, everyone is silent, or 4 hours passed
export function applyMeetingSettings(): void {
  poll ??= setInterval(scan, 5000)
}

export function initMeetings(d: MeetingDeps): void {
  deps = d
  // system audio ("loopback") is granted only while a notes session is running, and only to our own pages
  session.defaultSession.setDisplayMediaRequestHandler((req, cb) => {
    if (!live || finalising || !deps.isOverlay(req.frame)) return cb({})
    desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).then((s) => cb(s[0] ? { video: s[0], audio: 'loopback' } : {}), () => cb({}))
  })
  applyMeetingSettings()
}

/** Notes shortcut from settings, e.g. ['Ctrl', 'Alt', 'N'] -> "Control+Alt+N". Returns false if Windows or another app already owns it. */
export function setNotesShortcut(keys: string[]): boolean {
  globalShortcut.unregisterAll()
  if (!keys.length) return true
  const acc = keys.map((k) => ({ Ctrl: 'Control', Meta: 'Super' })[k] ?? k).join('+')
  try {
    return globalShortcut.register(acc, toggleNotes)
  } catch {
    return false
  }
}

export function stopMeetings(): void {
  if (poll) clearInterval(poll)
  globalShortcut.unregisterAll()
  if (live) finish(live.id) // keep what was transcribed so far
}
