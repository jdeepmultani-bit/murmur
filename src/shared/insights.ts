// Pure helpers behind the Insights page: app categories, word-count milestones, streaks, heatmap grid.
import type { Stats } from './types'

export const CATEGORIES = ['AI prompts', 'Messages', 'Emails', 'Documents', 'Code', 'Other'] as const
export type Category = (typeof CATEGORIES)[number]

// Matched against the foreground exe name (window titles are not read).
const CAT_RULES: [Category, RegExp][] = [
  ['AI prompts', /chatgpt|claude|gemini|perplexity|copilot|grok/],
  ['Messages', /whatsapp|discord|telegram|slack|signal|teams|messenger|skype|zoom/],
  ['Emails', /outlook|thunderbird|olk|mail|spark/],
  ['Documents', /winword|word|docs|notion|obsidian|notepad|onenote|excel|powerpnt|typora|logseq/],
  ['Code', /code|cursor|devenv|idea|pycharm|webstorm|terminal|powershell|cmd|windsurf|sublime/]
]
export function categoryOf(exe: string): Category {
  const e = exe.toLowerCase()
  return CAT_RULES.find(([, re]) => re.test(e))?.[0] ?? 'Other'
}

export const TYPING_WPM = 40 // average typist, used until the speed test measures the user
/** Minutes saved by dictating instead of typing at `typingWpm` (settings.typingWpm, else 40). */
export const timeSavedMin = (s: Pick<Stats, 'words' | 'seconds'>, typingWpm?: number): number =>
  Math.max(0, s.words / (typingWpm || TYPING_WPM) - s.seconds / 60)

export const EMPTY_STATS =(): Stats => ({
  words: 0, seconds: 0, dictations: 0, byDay: {}, fixes: { fillers: 0, corrections: 0, dictionary: 0, spelling: 0, commands: 0 },
  byApp: {}, byCategory: {}, byHour: Array(24).fill(0), longest: 0
})
/** Fills fields an older stats.json lacks. */
export function migrateStats(raw: Partial<Stats> | null | undefined): Stats {
  const d = EMPTY_STATS()
  const r = raw ?? {}
  return {
    ...d, ...r,
    byDay: r.byDay ?? {}, fixes: { ...d.fixes, ...r.fixes }, byApp: r.byApp ?? {}, byCategory: r.byCategory ?? {},
    byHour: Array.isArray(r.byHour) && r.byHour.length === 24 ? r.byHour : d.byHour
  }
}

export const MILESTONES: [number, string][] = [
  [0, 'a quiet start'], [30, 'a tweet'], [120, 'a quick email'], [500, 'a school essay'], [2000, 'a short story'],
  [10000, 'an instruction manual'], [40000, 'a novella'], [80000, 'a full novel']
]
/** Biggest milestone reached plus the next target. */
export function milestone(words: number): { name: string; next?: { name: string; at: number } } {
  let i = 0
  while (i + 1 < MILESTONES.length && words >= MILESTONES[i + 1][0]) i++
  const nx = MILESTONES[i + 1]
  return { name: MILESTONES[i][1], next: nx ? { name: nx[1], at: nx[0] } : undefined }
}

export const dayStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function streaks(byDay: Record<string, number>, today = new Date()): { current: number; longest: number } {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  if (!byDay[dayStr(d)]) d.setDate(d.getDate() - 1) // today not started yet doesn't break a streak
  let current = 0
  for (; byDay[dayStr(d)]; d.setDate(d.getDate() - 1)) current++
  let longest = 0
  let run = 0
  let prev = 0
  for (const k of Object.keys(byDay).filter((k) => byDay[k] > 0).sort()) {
    const t = Date.parse(k + 'T12:00:00')
    run = prev && Math.round((t - prev) / 864e5) === 1 ? run + 1 : 1
    prev = t
    longest = Math.max(longest, run)
  }
  return { current, longest: Math.max(longest, current) }
}

/** weeks x 7 grid (Mon-first), oldest week first; level 0-4 relative to the busiest day. */
export function heatmap(byDay: Record<string, number>, weeks = 26, today = new Date()): { date: string; words: number; level: number; future: boolean }[][] {
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const start = new Date(end)
  start.setDate(start.getDate() - ((end.getDay() + 6) % 7) - (weeks - 1) * 7)
  const max = Math.max(1, ...Object.values(byDay))
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start)
      d.setDate(start.getDate() + w * 7 + i)
      const date = dayStr(d)
      const words = byDay[date] ?? 0
      return { date, words, level: words ? Math.min(4, 1 + Math.floor((words / max) * 3.999)) : 0, future: d > end }
    })
  )
}
