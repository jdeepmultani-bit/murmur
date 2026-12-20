// Pure matcher: which call app (if any) is among the open top-level windows. No OS access here.
export interface WinInfo { title: string; exe: string }

const BROWSER = /^(chrome|msedge|brave|firefox|opera|vivaldi|arc)\.exe$/i
const RULES: { app: string; test: (w: WinInfo) => boolean }[] = [
  { app: 'Zoom', test: (w) => /^zoom\.exe$/i.test(w.exe) && /^Zoom Meeting$|^Meeting\b|Zoom - Meeting/i.test(w.title) },
  { app: 'Microsoft Teams', test: (w) => /^(ms-teams|teams)\.exe$/i.test(w.exe) && /\| Microsoft Teams$/.test(w.title) },
  { app: 'Google Meet', test: (w) => BROWSER.test(w.exe) && /\bMeet\s[-–]\s[a-z]{3}-[a-z]{4}-[a-z]{3}|meet\.google\.com/i.test(w.title) },
  { app: 'Slack huddle', test: (w) => /^slack\.exe$/i.test(w.exe) && /\bHuddle\b/i.test(w.title) },
  { app: 'Discord', test: (w) => /^discord\.exe$/i.test(w.exe) && /Voice Connected|\bCall\b/i.test(w.title) },
  { app: 'Webex', test: (w) => /^(webex|ptoneclk|atmgr)\.exe$/i.test(w.exe) && /meeting|webex/i.test(w.title) }
]

export function detectMeeting(wins: WinInfo[], only?: string): { app: string; title: string } | null {
  for (const w of wins) {
    if (!w.title) continue
    for (const r of RULES) if ((!only || r.app === only) && r.test(w)) return { app: r.app, title: w.title }
  }
  return null
}

/** Needs `start` consecutive hits to report a meeting and `stop` consecutive misses to drop it (poll-rate independent). */
export class MeetingDebounce {
  private hits = 0
  private misses = 0
  active = false
  constructor(private start = 2, private stop = 3) {}
  /** Returns 'start' / 'stop' on the poll where the state flips, else null. */
  push(hit: boolean): 'start' | 'stop' | null {
    if (hit) (this.hits++, (this.misses = 0))
    else (this.misses++, (this.hits = 0))
    if (!this.active && this.hits >= this.start) return ((this.active = true), 'start')
    if (this.active && this.misses >= this.stop) return ((this.active = false), 'stop')
    return null
  }
}

export const GONE_MS = 60_000 // the call window has been closed this long
export const SILENT_MS = 10 * 60_000 // nobody spoke on either track
export const CAP_MS = 4 * 3600_000
/** Why a running note should stop now, or null. goneSince = since when the detected call window is missing (null: it is there, or the note was started by hand).
 *  A missing window alone is not enough (a browser tab switch or a Zoom screen share hides it): nobody must have spoken for that long too. */
export function autoStopReason(o: { now: number; startedAt: number; lastSpeechAt: number; goneSince: number | null }): 'cap' | 'silence' | 'app' | null {
  if (o.now - o.startedAt >= CAP_MS) return 'cap'
  if (o.now - o.lastSpeechAt >= SILENT_MS) return 'silence'
  if (o.goneSince !== null && o.now - o.goneSince >= GONE_MS && o.now - o.lastSpeechAt >= GONE_MS) return 'app'
  return null
}
