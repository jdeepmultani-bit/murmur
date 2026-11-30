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

export function detectMeeting(wins: WinInfo[]): { app: string; title: string } | null {
  for (const w of wins) {
    if (!w.title) continue
    for (const r of RULES) if (r.test(w)) return { app: r.app, title: w.title }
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
