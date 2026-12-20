// neutral = "Formal" in the UI (caps + full punctuation); formal is the strict legacy mode that expands contractions
export type Style = 'formal' | 'neutral' | 'casual' | 'veryCasual'

export interface Replacement { from: string; to: string }
export interface Snippet { trigger: string; text: string }
export interface CustomRule { find: string; replace: string; regex: boolean }

export interface Settings {
  triggerKey: string
  doubleTapMs: number
  holdMs: number
  micDeviceId: string
  language: string
  threads: number // whisper.cpp CPU threads
  settingsV: number // one-time migrations done (2 = threads default, 3 = idle unload default, 4 = idle unload 10 -> 3 min)
  british: boolean
  rewrite: boolean // adds British spelling, repeated-word collapse and the rarer comma-wrapped fillers (", sort of,", ", kind of,", ", I mean,"). Always on regardless: capitals, punctuation, um/uh, spoken corrections ("scratch that") and pure pause fillers (", like,", ", you know,", a leading "Basically,", a doubled "kind of kind of")
  styles: Record<'personal' | 'work' | 'email' | 'other', Style>
  vocabulary: string[]
  replacements: Replacement[]
  snippets: Snippet[]
  customRules: CustomRule[]
  historyDays: number // 0 = don't keep, -1 = forever
  theme: 'system' | 'dark' | 'light'
  look: 'calm' | 'fresh' // Apple calm (default, green) or ColorOS fresh (blue); colours set by the data-look attribute on <html>
  sounds: boolean
  keepClipboard: boolean // leave each dictation on the clipboard (on); off puts back what was there before
  checkUpdates: boolean // ask GitHub for a newer release at startup; off = no connection at all
  launchAtLogin: boolean
  triedUpdate: string // version a silent install was started for; stops a restart loop if that install fails
  loginDefaulted: boolean // set once after the start-with-Windows default was applied, so a later off stays off
  onboarded: boolean
  paused: boolean
  vaultSync: boolean // learn spelling from an Obsidian vault
  vaultPath: string
  vaultHidden: string[] // vault terms the user switched off
  meetingDetect: boolean // offer to take notes when a call window appears
  handsfreeKeys: string[] // uiohook key names, left/right merged ('Ctrl', 'Meta'); press once to start, again to stop. [] = off
  holdKeys: string[] // hold to talk, release to finish. [] = off
  lists: 'spoken' | 'auto' | 'autoNoChat' // spoken = only "bullet point"; auto = 3+ items become bullets
  emailLayout: 'off' | 'emailApps' | 'anyApp'
  userName: string // sign-off name for emails
  engineMode: 'local' | 'groq' | 'localThenGroq' | 'groqThenLocal' // groqThenLocal: Groq first, this PC's engine as backup
  localModel: 'turbo' | 'small' // turbo needs a GPU; small runs on any CPU
  groqKey: string // stored encrypted by the main process ('enc:' + base64); the dashboard only sees whether one is set
  groqFormat: boolean // optional AI cleanup via Groq (text only): backtracking, false starts, lists, emails; rejected if it adds any word
  notesKeys: string[] // meeting notes start/stop
  keepMeetingAudio: boolean // keep each meeting's audio (compressed) in the app folder, for playback
  dock: 'right' | 'left' | 'top' | 'bottom' // screen edge of the bar; it follows the mouse to other screens while idle
  typingWpm?: number // measured by the speed test; unset = assume 40 wpm for "time saved"
  softwareRender: boolean // no GPU compositing (applies at the next start): ~40 MB less in the tray, ~65 MB after the dashboard was open; transparency/smoothness not yet checked on a real screen
  unloadModelMin: number // free the speech model after this many idle minutes, reloaded on the hotkey (~1.1 s); 0 = keep it loaded
}

export interface HistoryItem {
  id: string
  at: number
  raw: string
  text: string
  app: string
  words: number
  durationMs: number
  via?: 'groq' | 'local' // which engine produced the text
}

export interface Stats {
  words: number; seconds: number; dictations: number; byDay: Record<string, number>
  fixes: { fillers: number; corrections: number; dictionary: number; spelling: number; commands: number }
  byApp: Record<string, number>; byCategory: Record<string, number>; byHour: number[]; longest: number
}

export interface AppState {
  settings: Settings
  engine: { state: 'starting' | 'ready' | 'error'; model: string; threads: number; error?: string }
  setup: { gpu: string; strongGpu: boolean; models: Record<'turbo' | 'small', boolean>; download: { model: string; pct: number; error?: string } | null; switching: { step: string; mode: string; model: string | null; error?: string } | null }
  history: HistoryItem[]
  stats: Stats
  platform: string
  hasFailed: boolean
  version: string // this build
  vault: VaultState
  meetings: Meeting[]
}

export interface VaultState { terms: string[]; syncedAt: number; files: number; scanning: boolean; error?: string; snippets?: Snippet[] }

export const TRIGGER_KEYS = ['CapsLock', 'CtrlRight', 'AltRight', 'F13', 'F14', 'F15', 'F16', 'F17', 'F18', 'F19', 'F20', 'F21', 'F22', 'F23', 'F24']

/** Half the logical cores (about the physical cores), 2 to 8, even (the Settings list is even numbers): more threads than cores slow whisper down. */
export const defaultThreads = (cpus: number): number => Math.max(2, Math.min(8, Math.floor(cpus / 2)) & ~1)

export const DEFAULT_SETTINGS: Settings = {
  triggerKey: 'CapsLock',
  doubleTapMs: 400,
  holdMs: 350,
  micDeviceId: '',
  language: 'en',
  threads: defaultThreads(globalThis.navigator?.hardwareConcurrency ?? 8), // only the main process builds defaults
  settingsV: 0,
  british: false,
  rewrite: false,
  styles: { personal: 'casual', work: 'neutral', email: 'neutral', other: 'neutral' },
  vocabulary: ['Murmur'],
  replacements: [],
  snippets: [],
  customRules: [],
  historyDays: 30,
  theme: 'system',
  look: 'calm',
  sounds: true,
  keepClipboard: true,
  checkUpdates: true,
  launchAtLogin: true,
  triedUpdate: '',
  loginDefaulted: false,
  onboarded: false,
  paused: false,
  vaultSync: false,
  vaultPath: '',
  vaultHidden: [],
  meetingDetect: true,
  handsfreeKeys: ['Ctrl', 'Meta'],
  holdKeys: ['Ctrl', 'Alt'],
  lists: 'autoNoChat',
  emailLayout: 'emailApps',
  userName: '',
  engineMode: 'local',
  localModel: 'turbo',
  groqKey: '',
  groqFormat: false,
  notesKeys: ['Ctrl', 'Alt', 'N'],
  keepMeetingAudio: false,
  dock: 'right',
  softwareRender: false,
  unloadModelMin: 3
}

// ---- meeting notes (Notetaker)
export interface MeetingLine { t: number; text: string; speaker?: 'me' | 'them'; peak?: number } // peak = loudest sample of the chunk; speaker is missing for mic-only (mixed) audio and in old notes; t = ms since the meeting started; speaker missing in old notes
export interface ActionItem { text: string; owner?: string; due?: string; done?: boolean }
export interface MeetingTopic { title: string; from: number; to: number; points: string[] } // from/to = ms since the meeting started
export interface NotesSummary { summary: string[]; actions: ActionItem[]; decisions: string[]; questions: string[]; terms: string[] }
export interface Meeting {
  id: string
  title: string
  app: string
  startedAt: number
  endedAt: number // 0 while recording
  transcript: MeetingLine[]
  summary: NotesSummary | null // summary.actions holds the action items (owner, done)
  // all below are missing in notes saved by older versions: read them with ?? defaults
  topics?: MeetingTopic[]
  speakers?: Record<string, string> // AI's guess, e.g. { S1: 'Mohib' }: only names the transcript made clear
  remoteSpeakers?: number // how many different people the AI heard on the call audio
  aiFailed?: boolean // AI notes were wanted but the call failed: the offline notes are shown
  backlogSec?: number // seconds of audio still waiting for whisper (live notes only)
  audioPath?: string
}
