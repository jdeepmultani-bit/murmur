import { describe, expect, it } from 'vitest'
import { SPEED_TEXT, hoursSaved, words, wpm } from './speed'
import { TYPING_WPM, timeSavedMin } from './insights'

const n = words(SPEED_TEXT).length // 16

describe('speed test', () => {
  it('perfect typing in one minute = word count wpm, 100%', () => {
    expect(n).toBe(16)
    expect(wpm(SPEED_TEXT, SPEED_TEXT, 60000)).toEqual({ wpm: 16, accuracy: 100, correct: 16 })
  })
  it('ignores case and punctuation', () => {
    expect(wpm('the QUICK brown fox jumps over the lazy dog sphinx of black quartz judge my vow', SPEED_TEXT, 30000).wpm).toBe(32)
  })
  it('one skipped word costs one word, not the rest', () => {
    const r = wpm(SPEED_TEXT.replace('brown ', ''), SPEED_TEXT, 60000)
    expect(r.correct).toBe(15)
    expect(r.accuracy).toBe(94)
  })
  it('typos and zero time', () => {
    expect(wpm('teh quick', SPEED_TEXT, 60000).correct).toBe(1)
    expect(wpm(SPEED_TEXT, SPEED_TEXT, 0).wpm).toBe(0)
    expect(wpm('', SPEED_TEXT, 1000)).toEqual({ wpm: 0, accuracy: 0, correct: 0 })
  })
  it('hours saved per 10,000 words', () => {
    expect(hoursSaved(40, 160)).toBeCloseTo((250 - 62.5) / 60)
    expect(hoursSaved(100, 50)).toBe(0)
    expect(hoursSaved(0, 150)).toBe(0)
  })
  it('time saved uses the measured typing speed, else 40', () => {
    expect(TYPING_WPM).toBe(40)
    expect(timeSavedMin({ words: 400, seconds: 120 })).toBe(8)
    expect(timeSavedMin({ words: 400, seconds: 120 }, 80)).toBe(3)
    expect(timeSavedMin({ words: 10, seconds: 600 })).toBe(0)
  })
})
