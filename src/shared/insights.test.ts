import { describe, expect, it } from 'vitest'
import { cleanup, cleanupWithStats } from './cleanup'
import { categoryOf, heatmap, migrateStats, milestone, streaks } from './insights'

const o = { british: true, rewrite: true, style: 'neutral' as const, vocabulary: ['GitHub'], replacements: [{ from: 'gonna', to: 'going to' }], snippets: [], customRules: [] }

describe('cleanupWithStats', () => {
  it('counts fixes and returns the same text as cleanup', () => {
    const raw = 'um so I am gonna color the github thing, uh, tomorrow'
    const r = cleanupWithStats(raw, o)
    expect(r.text).toBe(cleanup(raw, o))
    expect(r.stats.fillersRemoved).toBe(2)
    expect(r.stats.dictionaryFixes).toBe(2)
    expect(r.stats.spellingFixes).toBe(1)
  })
  it('counts spoken corrections and commands', () => {
    const r = cleanupWithStats('meet on tuesday no wait wednesday comma then lunch', o)
    expect(r.stats.correctionsApplied).toBe(1)
    expect(r.stats.commands).toBe(1)
  })
})
describe('insights helpers', () => {
  it('categorises apps', () => {
    expect(categoryOf('WhatsApp.exe')).toBe('Messages')
    expect(categoryOf('Code.exe')).toBe('Code')
    expect(categoryOf('weird.exe')).toBe('Other')
  })
  it('milestones', () => {
    expect(milestone(12000).name).toBe('an instruction manual')
    expect(milestone(12000).next?.at).toBe(40000)
    expect(milestone(90000).next).toBeUndefined()
  })
  it('streaks', () => {
    const t = new Date(2026, 5, 10)
    const r = streaks({ '2026-06-10': 5, '2026-06-09': 3, '2026-06-05': 1, '2026-06-04': 1, '2026-06-03': 1, '2026-06-02': 1 }, t)
    expect(r).toEqual({ current: 2, longest: 4 })
  })
  it('heatmap shape', () => {
    const g = heatmap({ '2026-06-10': 9 }, 26, new Date(2026, 5, 10))
    expect(g).toHaveLength(26)
    expect(g[0]).toHaveLength(7)
    expect(g.flat().find((c) => c.date === '2026-06-10')?.level).toBe(4)
  })
  it('migrates old stats', () => {
    const s = migrateStats({ words: 5, seconds: 1, dictations: 1, byDay: { a: 1 } })
    expect(s.byHour).toHaveLength(24)
    expect(s.fixes.fillers).toBe(0)
  })
})
