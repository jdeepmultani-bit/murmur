import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import { categoryOf, dayStr, EMPTY_STATS, migrateStats } from '../shared/insights'
import type { CleanupStats } from '../shared/cleanup'
import { DEFAULT_SETTINGS, type HistoryItem, type Meeting, type Settings, type Stats, type VaultState } from '../shared/types'

const file = (n: string) => path.join(app.getPath('userData'), n)
function readJson<T>(n: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file(n), 'utf8'))
  } catch {
    return fallback
  }
}
// write-then-rename so a crash mid-write never corrupts the file
function writeJson(n: string, v: unknown): void {
  const p = file(n)
  fs.writeFileSync(p + '.tmp', JSON.stringify(v))
  fs.renameSync(p + '.tmp', p)
}

export const db = {
  settings: DEFAULT_SETTINGS as Settings,
  history: [] as HistoryItem[],
  stats: EMPTY_STATS() as Stats,
  vault: { terms: [], syncedAt: 0, files: 0, scanning: false } as VaultState,
  meetings: [] as Meeting[],
  gpu: null as { gpu: string; strong: boolean } | null
}

export function load(): void {
  fs.mkdirSync(app.getPath('userData'), { recursive: true })
  db.settings = { ...DEFAULT_SETTINGS, ...readJson<Partial<Settings>>('settings.json', {}) }
  if (!db.settings.settingsV) (db.settings.threads === 8 && (db.settings.threads = DEFAULT_SETTINGS.threads), saveSettings({ settingsV: 2 })) // one time: 8 was the old default, saved for every existing user: let the CPU-based default apply
  if (db.settings.settingsV < 3) (db.settings.unloadModelMin === 0 && (db.settings.unloadModelMin = DEFAULT_SETTINGS.unloadModelMin), saveSettings({ settingsV: 3 })) // one time: 0 was only ever saved before the setting had a UI
  if (db.settings.settingsV < 4) ([5, 10].includes(db.settings.unloadModelMin) && (db.settings.unloadModelMin = DEFAULT_SETTINGS.unloadModelMin), saveSettings({ settingsV: 4 })) // one time: the old 10 min default (and the dropped 5 min option) become 3 min
  const look = db.settings.look as string
  if (look !== 'calm' && look !== 'fresh') saveSettings({ look: look === 'field' ? 'fresh' : 'calm' }) // 2.0 looks: copper → calm, field → fresh, anything else → calm
  db.stats = migrateStats(readJson<Partial<Stats>>('stats.json', {}))
  db.vault = { ...db.vault, ...readJson<Partial<VaultState>>('vault-terms.json', {}), scanning: false }
  fs.rmSync(file('secrets.bin'), { force: true }) // legacy cloud keys: nothing is stored any more
  db.gpu = readJson('gpu.json', null)
}

/** The disk reads dictation does not need: run after the keyboard hook and overlay are up. */
export function loadLater(): void {
  db.history = readJson('history.json', [])
  loadMeetings()
  prune()
}

export function saveGpu(g: { gpu: string; strong: boolean }): void {
  db.gpu = g
  writeJson('gpu.json', g)
}

export function saveSettings(patch: Partial<Settings>): void {
  db.settings = { ...db.settings, ...patch }
  writeJson('settings.json', db.settings)
  if ('historyDays' in patch) prune()
}

function prune(): void {
  const d = db.settings.historyDays
  if (d === 0) db.history = []
  else if (d > 0) db.history = db.history.filter((h) => h.at >= Date.now() - d * 864e5)
  db.history = db.history.slice(0, 2000)
  writeJson('history.json', db.history)
}

export function saveVault(): void {
  writeJson('vault-terms.json', db.vault)
}

export function addHistory(item: HistoryItem, fx?: CleanupStats): void {
  const day = dayStr(new Date(item.at))
  db.stats.words += item.words
  db.stats.seconds += item.durationMs / 1000
  db.stats.dictations += 1
  db.stats.byDay[day] = (db.stats.byDay[day] ?? 0) + item.words
  const st = db.stats
  const app = item.app.replace(/\.exe$/i, '') || 'Unknown'
  st.byApp[app] = (st.byApp[app] ?? 0) + item.words
  const cat = categoryOf(item.app)
  st.byCategory[cat] = (st.byCategory[cat] ?? 0) + item.words
  st.byHour[new Date(item.at).getHours()] += item.words
  st.longest = Math.max(st.longest, item.words)
  if (fx) {
    st.fixes.fillers += fx.fillersRemoved
    st.fixes.corrections += fx.correctionsApplied
    st.fixes.dictionary += fx.dictionaryFixes + fx.customRules
    st.fixes.spelling += fx.spellingFixes
    st.fixes.commands += fx.commands
  }
  writeJson('stats.json', st)
  if (db.settings.historyDays !== 0) db.history.unshift(item)
  prune()
}

export function deleteHistory(id: string): void {
  db.history = db.history.filter((h) => h.id !== id)
  writeJson('history.json', db.history)
}
export function clearHistory(): void {
  db.history = []
  writeJson('history.json', db.history)
}

// ---- meetings: one JSON file each in userData/meetings (transcript text only, never audio)
const meetingsDir = () => path.join(app.getPath('userData'), 'meetings')
function loadMeetings(): void {
  try {
    db.meetings = fs.readdirSync(meetingsDir()).filter((f) => f.endsWith('.json')).flatMap((f) => {
      try { return [JSON.parse(fs.readFileSync(path.join(meetingsDir(), f), 'utf8')) as Meeting] } catch { return [] }
    })
    // a meeting left open by a crash is closed at its last transcript line
    for (const m of db.meetings) if (!m.endedAt) m.endedAt = m.startedAt + (m.transcript.at(-1)?.t ?? 0)
    db.meetings.sort((a, b) => b.startedAt - a.startedAt)
  } catch { db.meetings = [] }
}
export function saveMeeting(m: Meeting): void {
  fs.mkdirSync(meetingsDir(), { recursive: true })
  const p = path.join(meetingsDir(), `${m.id}.json`)
  fs.writeFileSync(p + '.tmp', JSON.stringify(m))
  fs.renameSync(p + '.tmp', p)
  if (!db.meetings.includes(m)) db.meetings = [m, ...db.meetings.filter((x) => x.id !== m.id)]
}
export function deleteMeeting(id: string): void {
  if (!/^[\w-]+$/.test(id)) return
  db.meetings = db.meetings.filter((m) => m.id !== id)
  fs.rmSync(path.join(meetingsDir(), `${id}.json`), { force: true })
}
