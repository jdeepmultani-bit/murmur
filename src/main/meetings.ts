// Meeting notetaker: detects call windows (offer only, never auto-records), runs the notes session,
// feeds 20-30 s audio chunks from the overlay recorder to local whisper, stores text only.
import { desktopCapturer, globalShortcut, Notification, session, type WebFrameMain } from 'electron'
import fs from 'fs'
import path from 'path'
import { detectMeeting, MeetingDebounce } from '../shared/meetingDetect'
import { cleanChunk, noteFileName, notesMarkdown, summarise } from '../shared/notes'
import type { Meeting } from '../shared/types'
import { db, deleteMeeting, saveMeeting } from './store'
import { listWindows } from './platform'
import type { Transcript, TranscribeOptions } from './stt'

export interface MeetingDeps {
  transcribe: (audio: Uint8Array, o: TranscribeOptions) => Promise<Transcript>
  vocabulary: () => string[]
  dictating: () => boolean // dictation has priority over note chunks
  toOverlay: (cmd: string, payload?: Record<string, unknown>) => void
  push: () => void
  isOverlay: (frame: WebFrameMain | null) => boolean // only the overlay recorder may capture system audio
  onEnd?: () => void // meeting closed
  aiNotes?: (transcript: string) => Promise<{ summary: string[]; actions: string[]; decisions: string[]; questions: string[] } | null> // optional Groq notes
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let deps: MeetingDeps
let live: Meeting | null = null
let finalising: ReturnType<typeof setTimeout> | null = null
let queue: Promise<unknown> = Promise.resolve()
const debounce = new MeetingDebounce(2, 3)
let poll: ReturnType<typeof setInterval> | null = null
const shown = new Set<Notification>() // keeps notifications alive until clicked/closed, or GC drops the click handler

export function startNotes(appName = 'Meeting', title = ''): void {
  if (live) return
  const now = new Date()
  const hhmm = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  live = { id: `${now.getTime()}`, title: title || `${appName} notes, ${hhmm}`, app: appName, startedAt: now.getTime(), endedAt: 0, transcript: [], summary: null }
  saveMeeting(live)
  deps.toOverlay('notes', { on: true, id: live.id, deviceId: db.settings.micDeviceId })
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
  m.summary = summarise(m.transcript, db.vault.terms)
  saveMeeting(m)
  live = null
  deps.onEnd?.()
  deps.push()
  // Groq's shorter notes replace the offline ones a moment later; the offline ones stay if Groq is off, slow or fails
  void deps.aiNotes?.(m.transcript.map((l) => l.text).join(' ')).then((ai) => {
    if (!ai || !m.summary) return
    m.summary = { ...m.summary, summary: ai.summary, actions: ai.actions.map((text) => ({ text })), decisions: ai.decisions, questions: ai.questions }
    saveMeeting(m)
    deps.push()
  })
}

/** A chunk of 16 kHz mono WAV from the overlay recorder. */
export function onChunk(id: string, audio: Uint8Array, offsetMs: number, peak: number, final: boolean): void {
  if (!live || live.id !== id) return
  queue = queue.then(async () => {
    if (!live || live.id !== id) return
    if (peak >= 0.008) {
      while (deps.dictating()) await sleep(300)
      try {
        const tr = await deps.transcribe(audio, { language: 'en', vocabulary: deps.vocabulary() })
        const text = cleanChunk(tr.text)
        if (text && live && live.id === id) {
          live.transcript.push({ t: offsetMs, text })
          saveMeeting(live)
          deps.push()
        }
      } catch { /* a failed chunk is skipped; the meeting carries on */ }
    }
    if (final) finish(id)
  })
}

export function notesError(id: string): void {
  if (live?.id === id) finish(id) // mic/loopback could not open: close with whatever we have
}

export function removeMeeting(id: string): void {
  if (live?.id === id) return
  deleteMeeting(id)
  deps.push()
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
    const file = path.join(dir, noteFileName(m))
    fs.writeFileSync(file, notesMarkdown(m), 'utf8')
    return { ok: true, path: file }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}

function scan(): void {
  if (!db.settings.meetingDetect || live) return
  const hit = detectMeeting(listWindows())
  const ev = debounce.push(!!hit)
  if (ev === 'start' && hit && Notification.isSupported()) {
    const n = new Notification({ title: 'Meeting detected', body: `${hit.app}: take notes? Nothing is recorded until you click.`, silent: true })
    shown.add(n)
    n.on('click', () => (shown.delete(n), startNotes(hit.app)))
    n.on('close', () => shown.delete(n))
    n.show()
  }
}

export function applyMeetingSettings(): void {
  if (poll) clearInterval(poll)
  poll = db.settings.meetingDetect ? setInterval(scan, 5000) : null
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
