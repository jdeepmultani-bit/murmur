import { describe, expect, it } from 'vitest'
import { autoStopReason, CAP_MS, detectMeeting, GONE_MS, MeetingDebounce, SILENT_MS } from './meetingDetect'
import { bestLines, cleanChunk, compactTranscript, dropEchoes, isHallucination, isSpeech, mergeAiNotes, mergeAll, noteFileName, notesMarkdown, parseAiNotes, silenceCut, speakerLabel, summarise, validId } from './notes'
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

describe('short notes', () => {
  const talk = [
    "Thank you. okay yeah so I'll just show you I've done something similar actually but I just use free LLMs.",
    "I don't know what there was a problem was messing with it before anyway so if you go to outreach go to drafts So if I click on this one with 129 and I can just I'll show you what's going on here so we have 129 drafted and if I select them all now I can select which email I've only got this email selected now and I can select them all yep approve them all as well and I have an option to use all the accounts, use my personal one, I didn't name that one, but that's just a test address, it's only on weekdays I'm sending it then I can choose 15 emails per day as the cap and I will send them from 9 o'clock to 5 o'clock and it actually did this.",
    "I'll check on that, but I'm pretty sure, like, If I come down here, it says you can set a daily cap for each email.",
    "Yeah, I need to put it on the cloud.",
    "We agreed email warming and verified leads should come before sending at scale."
  ].map((text, i) => ({ t: i * 1000, text }))
  it('every bullet and action is short', () => {
    const s = summarise(talk)
    for (const x of [...s.summary, ...s.actions.map((a) => a.text), ...s.decisions]) expect(x.split(/\s+/).length).toBeLessThanOrEqual(21)
    expect(s.summary.length).toBeLessThanOrEqual(5)
    expect(s.actions.length).toBeLessThanOrEqual(6)
  })
})

describe('tightened rules', () => {
  const s = summarise(lines)
  it('keeps greetings and small talk out of the summary', () => {
    expect(s.summary.join(' ')).not.toMatch(/Thanks everyone|weather/)
  })
  it('needs a verb and an object, enough words, and no chatter', () => {
    const a = summarise(['I will go.', 'I think we should maybe send the report to the client.', 'I will show you what is going on here.', 'We need to book the venue for the launch.'].map((text, i) => ({ t: i, text })))
    expect(a.actions.map((x) => x.text)).toEqual(['We need to book the venue for the launch.'])
  })
})

describe('transcript for the model', () => {
  const l = [
    { t: 0, text: 'Hi.', speaker: 'me' as const },
    { t: 4000, text: 'How are you?', speaker: 'me' as const },
    { t: 9000, text: 'Fine, Mohib.', speaker: 'them' as const },
    { t: 3700000, text: 'Old note line' }
  ]
  it('merges same-speaker lines, one per utterance', () => {
    expect(compactTranscript(l)).toBe('00:00 M Hi. How are you?\n00:09 T Fine, Mohib.\n1:01:40 S Old note line')
  })
  it('drops a mic line that the call audio already carried', () => {
    const x = [
      { t: 0, text: 'we should ship the budget forecast on friday', speaker: 'me' as const },
      { t: 2000, text: 'We should ship the budget forecast on Friday.', speaker: 'them' as const },
      { t: 30000, text: 'okay I will send it', speaker: 'me' as const }
    ]
    expect(dropEchoes(x).map((y) => y.speaker)).toEqual(['them', 'me'])
  })
})

describe('parseAiNotes', () => {
  const good = '```json\n{"title":"Budget","summary":["a","b"],"topics":[{"title":"T","from":"00:10","to":"1:00:05","points":["p"]}],"actions":[{"text":"Send forecast","owner":"Me"},{"text":""}],"speakers":{"S1":"Mohib"}}\n```'
  it('parses fenced JSON and converts times', () => {
    expect(parseAiNotes(good)).toEqual({ title: 'Budget', summary: ['a', 'b'], topics: [{ title: 'T', from: 10000, to: 3605000, points: ['p'] }], actions: [{ text: 'Send forecast', owner: 'Me', done: false }], decisions: [], questions: [], speakers: { S1: 'Mohib' }, remote: 0 })
  })
  it('reads decisions and open questions, dropping non-strings', () => {
    const x = parseAiNotes('{"summary":["a"],"decisions":["Launch Friday",3,""],"questions":["Who owns the list?"]}')!
    expect([x.decisions, x.questions]).toEqual([['Launch Friday'], ['Who owns the list?']])
  })
  it('rejects bad output', () => {
    for (const bad of ['', 'sorry', '{"summary": ', '{"summary":[]}', '[1]', '{"summary":"x"}']) expect(parseAiNotes(bad)).toBeNull()
  })
  it('merges halves', () => {
    const a = parseAiNotes('{"summary":["1","2","3"],"actions":[{"text":"X"}]}')!
    const b = parseAiNotes('{"summary":["4","5","6"],"actions":[{"text":"x"},{"text":"Y"}]}')!
    const m = mergeAiNotes(a, b)
    expect(m.summary).toEqual(['1', '2', '3', '4', '5'])
    expect(m.actions.map((x) => x.text)).toEqual(['X', 'Y'])
  })
})

describe('ask + auto stop + export', () => {
  it('picks the lines that share the question words', () => {
    const l = lines.map((x, i) => ({ ...x, t: i }))
    expect(bestLines(l, 'Who handles the venue contract?', 2).map((x) => x.text)).toEqual([talk[3], talk[4]])
    expect(bestLines(l, 'zebra giraffe')).toEqual([])
  })
  it('decides when to stop', () => {
    const o = { now: 10 * 3600_000, startedAt: 9 * 3600_000, lastSpeechAt: 10 * 3600_000 - 60_000, goneSince: null }
    expect(autoStopReason(o)).toBeNull()
    expect(autoStopReason({ ...o, lastSpeechAt: o.now - 30_000, goneSince: o.now - GONE_MS })).toBeNull() // window gone but someone spoke 60 s ago: tab switch / screen share
    expect(autoStopReason({ ...o, goneSince: o.now - GONE_MS })).toBe('app')
    expect(autoStopReason({ ...o, goneSince: o.now - GONE_MS + 1 })).toBeNull()
    expect(autoStopReason({ ...o, lastSpeechAt: o.now - SILENT_MS })).toBe('silence')
    expect(autoStopReason({ ...o, startedAt: o.now - CAP_MS, lastSpeechAt: o.now })).toBe('cap')
  })
  it('exports topics, owners and speakers; old notes still export', () => {
    const m: Meeting = {
      id: '2', title: 'Plan', app: 'Zoom', startedAt: Date.UTC(2026, 2, 1, 10), endedAt: Date.UTC(2026, 2, 1, 10, 30),
      transcript: [{ t: 5000, text: 'Hello', speaker: 'them' }, { t: 9000, text: 'Hi', speaker: 'me' }],
      summary: { summary: ['S'], actions: [{ text: 'Send it', owner: 'Mohib', done: true }], decisions: [], questions: [], terms: [] },
      topics: [{ title: 'Intro', from: 0, to: 65000, points: ['greeted'] }], speakers: { S1: 'Mohib' }, remoteSpeakers: 1
    }
    const md = notesMarkdown(m)
    expect(md).toContain('### Intro (00:00-01:05)\n- greeted')
    expect(md).toContain('- [x] Send it (Mohib)')
    expect(md).toContain('**[00:05]** Mohib: Hello')
    expect(md).toContain('**[00:09]** Me: Hi')
    expect(md).toContain('Participants: Mohib')
  })
})

describe('review fixes', () => {
  const echo = 'we should ship the budget forecast on friday'
  const them = { t: 2000, text: 'We should ship the budget forecast on Friday.', speaker: 'them' as const }
  it('keeps a loud mic line, a short one, and one with no call audio around it', () => {
    expect(dropEchoes([{ t: 0, text: echo, speaker: 'me', peak: 0.2 }, them])).toHaveLength(2)
    expect(dropEchoes([{ t: 0, text: 'the forecast on friday', speaker: 'me', peak: 0.01 }, them])).toHaveLength(2) // under 5 words
    expect(dropEchoes([{ t: 0, text: echo, speaker: 'me', peak: 0.01 }, { ...them, t: 60000 }])).toHaveLength(2)
    expect(dropEchoes([{ t: 0, text: echo, speaker: 'me', peak: 0.01 }, them]).map((l) => l.speaker)).toEqual(['them'])
    expect(dropEchoes([{ t: 0, text: 'ok sure thing' }, { t: 1, text: 'ok sure thing', speaker: 'them' }])).toHaveLength(2)
  })
  it('tells speech from noise', () => {
    expect(isHallucination('you', 0.004)).toBe(true)
    expect(isHallucination('Bye.', 0.004)).toBe(true)
    expect(isHallucination('you', 0.2)).toBe(false)
    expect(isHallucination('send the report', 0.004)).toBe(false)
    expect(isSpeech('you', 0.004)).toBe(false)
    expect(isSpeech('send me the report', 0.005)).toBe(false) // noise with invented words
    expect(isSpeech('send me the report', 0.02)).toBe(true)
    expect(isSpeech('', 0.3)).toBe(true) // loud but whisper failed
    expect(isSpeech('hmm ok', 0.02)).toBe(false)
  })
  it('names lines only when exactly one remote speaker', () => {
    const m = { speakers: { S1: 'Mohib' }, remoteSpeakers: 3 } as unknown as Meeting
    expect(speakerLabel(m, { t: 0, text: 'x', speaker: 'them' })).toBe('Them')
    expect(speakerLabel({ ...m, remoteSpeakers: 1 } as unknown as Meeting, { t: 0, text: 'x', speaker: 'them' })).toBe('Mohib')
    expect(speakerLabel(m, { t: 0, text: 'x' })).toBe('')
  })
  it('drops speakers when pieces disagree; spreads the summary', () => {
    const a = parseAiNotes('{"summary":["a1","a2"],"speakers":{"S1":"Mohib"},"remote":1}')!
    const b = parseAiNotes('{"summary":["b1","b2"],"speakers":{"S1":"Sam"},"remote":1}')!
    const c = parseAiNotes('{"summary":["c1"],"speakers":{"S1":"Mohib"},"remote":1}')!
    expect(mergeAiNotes(a, b).speakers).toEqual({})
    expect(mergeAiNotes(a, c).speakers).toEqual({ S1: 'Mohib' })
    expect(mergeAll([a, b, c]).summary).toEqual(['a1', 'b1', 'c1', 'a2', 'b2'])
  })
  it('accepts only safe ids', () => {
    for (const bad of ['../settings', 'a/b', 'a\\b', '', '..', 'x.json']) expect(validId(bad)).toBe(false)
    expect(validId('1766230000000')).toBe(true)
  })
})
