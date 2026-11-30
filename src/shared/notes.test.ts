import { describe, expect, it } from 'vitest'
import { detectMeeting, MeetingDebounce } from './meetingDetect'
import { cleanChunk, noteFileName, notesMarkdown, silenceCut, summarise } from './notes'
import type { Meeting } from './types'

const talk = [
  'Thanks everyone for joining the budget review today.',
  'We agreed to keep the marketing budget at fifty thousand pounds for the quarter.',
  'Sarah will send the revised forecast by Friday.',
  'We need to book the venue for the launch event.',
  'Who is handling the venue contract?',
  'The launch event is planned for the fourteenth of March in Manchester.',
  'The weather was nice this morning on my commute here.',
  'Can you please share the slides after the call?',
  'We decided to use the new vendor for printing.'
]
const lines = talk.map((text, i) => ({ t: i * 5000, text }))

describe('summarise', () => {
  const s = summarise(lines)
  it('is deterministic', () => expect(summarise(lines)).toEqual(s))
  it('finds action items with owner and deadline', () => {
    const a = s.actions.find((x) => x.text.startsWith('Sarah'))
    expect(a).toMatchObject({ owner: 'Sarah', due: 'by Friday' })
    expect(s.actions.some((x) => /venue/.test(x.text))).toBe(true)
  })
  it('finds decisions and open questions', () => {
    expect(s.decisions).toHaveLength(2)
    expect(s.questions).toEqual(['Who is handling the venue contract?'])
  })
  it('keeps summary in spoken order, no questions', () => {
    expect(s.summary.length).toBeGreaterThan(0)
    const idx = s.summary.map((x) => talk.indexOf(x))
    expect(idx).toEqual([...idx].sort((a, b) => a - b))
    expect(s.summary.every((x) => !x.endsWith('?'))).toBe(true)
  })
  it('handles empty input', () => expect(summarise([])).toEqual({ summary: [], actions: [], decisions: [], questions: [], terms: [] }))
})

describe('markdown + helpers', () => {
  const m: Meeting = { id: '1', title: 'Budget: review?', app: 'Zoom', startedAt: Date.UTC(2026, 2, 1, 10), endedAt: Date.UTC(2026, 2, 1, 10, 30), transcript: lines, summary: null }
  it('exports sections', () => {
    const md = notesMarkdown(m)
    for (const h of ['## Summary', '## Decisions', '## Action items', '## Open questions', '## Transcript']) expect(md).toContain(h)
    expect(md).toContain('- [ ] Sarah will send the revised forecast by Friday. (Sarah, by Friday)')
    expect(md).toContain('**[00:05]**')
  })
  it('makes a safe file name', () => expect(noteFileName(m)).toBe('2026-03-01 Budget review.md'))
  it('drops whisper placeholders', () => {
    expect(cleanChunk('[BLANK_AUDIO]')).toBe('')
    expect(cleanChunk(' (music) hello there [noise]')).toBe('hello there')
  })
  it('cuts at the quietest point between 20 and 30 s', () => {
    const r = 1000
    const x = new Float32Array(35 * r).fill(0.5)
    x.fill(0, 24 * r, 25 * r)
    const c = silenceCut(x, r)
    expect(c).toBeGreaterThan(24 * r)
    expect(c).toBeLessThan(25 * r)
    expect(silenceCut(new Float32Array(10 * r), r)).toBe(0)
  })
})

describe('meeting detection', () => {
  it('matches call windows', () => {
    expect(detectMeeting([{ title: 'Zoom Meeting', exe: 'Zoom.exe' }])?.app).toBe('Zoom')
    expect(detectMeeting([{ title: 'Meet - abc-defg-hij - Google Chrome', exe: 'chrome.exe' }])?.app).toBe('Google Meet')
    expect(detectMeeting([{ title: 'Huddle with Sam - Slack', exe: 'slack.exe' }])?.app).toBe('Slack huddle')
  })
  it('ignores ordinary windows', () => {
    expect(detectMeeting([{ title: 'Meet - abc-defg-hij', exe: 'notepad.exe' }, { title: 'Inbox - Gmail - Google Chrome', exe: 'chrome.exe' }, { title: 'Zoom Workplace', exe: 'Zoom.exe' }])).toBeNull()
  })
  it('debounces start and stop', () => {
    const d = new MeetingDebounce(2, 3)
    expect([true, true, true, false, false, false].map((h) => d.push(h))).toEqual([null, 'start', null, null, null, 'stop'])
  })
})
