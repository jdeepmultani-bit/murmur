import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Meeting } from '../shared/types'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { summarise } from '../shared/notes'

const db = vi.hoisted(() => ({ meetings: [] as Meeting[], settings: { groqFormat: true } as Record<string, unknown>, vault: { terms: [] as string[] } }))
const saveMeeting = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({ app: {}, desktopCapturer: {}, globalShortcut: {}, Notification: {}, session: { defaultSession: { setDisplayMediaRequestHandler: () => {} } } }))
vi.mock('./store', () => ({ db, deleteMeeting: () => {}, saveMeeting }))
vi.mock('./state', () => ({ groqKey: () => 'k' }))
vi.mock('./platform', () => ({ listWindows: () => [] }))
vi.mock('./groq', () => ({ groqAsk: async () => null }))
vi.mock('./engine', () => ({ hasLocalModel: () => true }))
vi.mock('./stt', () => ({ sleep: async () => {} }))
const { initMeetings, onChunk, regenNotes, saveToVault, setActionDone, startNotes, stopNotes } = await import('./meetings')

const said = 'I will send the forecast to Sam by Friday. Can you please review the budget draft today? We decided to launch the new site next month. '.repeat(3)
const meeting = (): Meeting => ({ id: '1', title: 't', app: 'Zoom', startedAt: 1, endedAt: 2, transcript: [{ t: 0, text: said }], summary: null })
const aiNotes = vi.fn()

beforeEach(() => {
  db.meetings = [meeting()]
  aiNotes.mockReset()
  saveMeeting.mockReset()
  initMeetings({ transcribe: vi.fn(), vocabulary: () => [], dictating: () => false, toOverlay: () => {}, push: () => {}, isOverlay: () => false, aiNotes })
})

describe('notes without a stored summary (cut short by a crash)', () => {
  it('ticking an item of the shown summary stores it and ticks it', () => {
    const shown = summarise(db.meetings[0].transcript)
    expect(shown.actions.length).toBeGreaterThan(0)
    setActionDone('1', 0, shown.actions[0].text, true)
    expect(db.meetings[0].summary?.actions[0]).toEqual({ ...shown.actions[0], done: true })
  })
  it('a mismatched text still ticks nothing', () => {
    setActionDone('1', 0, 'something else', true)
    expect(db.meetings[0].summary?.actions.some((a) => a.done)).toBe(false)
  })
  it('regen runs the AI notes and replaces decisions and questions', async () => {
    aiNotes.mockResolvedValue({ title: 'Budget', summary: ['s'], topics: [], actions: [{ text: 'Send forecast', done: false }], decisions: ['Launch next month'], questions: [], speakers: {}, remote: 1 })
    expect(await regenNotes('1')).toEqual({ ok: true })
    const m = db.meetings[0]
    expect([m.title, m.topics, m.summary?.decisions, m.summary?.questions, m.summary?.actions.length]).toEqual(['Budget', [], ['Launch next month'], [], 1])
  })
  it('regen reports failures and rejects bad ids', async () => {
    aiNotes.mockResolvedValue(null)
    expect((await regenNotes('1')).ok).toBe(false)
    expect(db.meetings[0].topics).toBeUndefined()
    expect((await regenNotes('../x')).ok).toBe(false)
  })
})

describe('review fixes', () => {
  it('AI notes keep ticks made meanwhile (matched on normalised text)', async () => {
    db.meetings[0].summary = { ...summarise(db.meetings[0].transcript), actions: [{ text: 'Send the forecast.', done: true }, { text: 'Other', done: false }] }
    aiNotes.mockResolvedValue({ title: '', summary: [], topics: [], actions: [{ text: 'send the  forecast' }, { text: 'New one' }], decisions: [], questions: [], speakers: {}, remote: 0 })
    expect(await regenNotes('1')).toEqual({ ok: true })
    expect(db.meetings[0].summary?.actions.map((a) => !!a.done)).toEqual([true, false])
  })
  it('a chunk whose save throws does not stop later chunks or the finish', async () => {
    aiNotes.mockResolvedValue(null)
    startNotes('Zoom')
    const live = saveMeeting.mock.calls[0][0] as Meeting
    saveMeeting.mockImplementationOnce(() => { throw new Error('EPERM') })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    stopNotes()
    onChunk(live.id, 'me', new Uint8Array(44), 0, 0, false)
    onChunk(live.id, 'me', new Uint8Array(44), 1000, 0, true)
    await vi.waitFor(() => expect(live.endedAt).toBeGreaterThan(0))
  })
  it('saving to the vault never overwrites another note of the same name; the same export is reused', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-'))
    db.settings.vaultPath = root
    const a = saveToVault('1').path!
    expect(saveToVault('1').path).toBe(a)
    fs.writeFileSync(a, 'user edited')
    const b = saveToVault('1').path!
    expect([path.basename(b), fs.readFileSync(a, 'utf8')]).toEqual([path.basename(a).replace(/\.md$/, ' (2).md'), 'user edited'])
    fs.rmSync(root, { recursive: true, force: true })
  })
})
