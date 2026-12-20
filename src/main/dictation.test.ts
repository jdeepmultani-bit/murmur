import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  db: { settings: { engineMode: 'groqThenLocal', groqKey: 'enc' } as Record<string, unknown> },
  engine: { status: { state: 'ready' }, transcribe: vi.fn() },
  groq: vi.fn(),
  sleep: vi.fn(async () => {})
}))
vi.mock('electron', () => ({ clipboard: {} }))
vi.mock('./store', () => ({ db: h.db, addHistory: () => {} }))
vi.mock('./stt', () => ({ joinSegments: (t: string) => t.trim(), sleep: h.sleep }))
vi.mock('./platform', () => ({}))
vi.mock('./windows', () => ({ showDash: () => {}, toOverlay: () => {} }))
vi.mock('./state', () => ({ combos: {}, engine: h.engine, groqKey: () => 'k', localFirst: () => false, logTo: () => {}, machine: {}, overlayLog: () => {}, pushState: () => {}, S: { sessionId: 1, sttVia: 'groq' } }))
vi.mock('../shared/phantom', () => ({ CLIPPED: 1, SPEECH_FLOOR: 0.003, dropPhantomThanks: (t: string) => t, levels: () => ({ all: 0, clipped: 0, speechMs: 0, ms: 0 }), liftWav: (a: Uint8Array) => a }))
vi.mock('./groq', async (orig) => ({ ...(await orig<typeof import('./groq')>()), groqTranscribe: h.groq }))
const { GroqError } = await import('./groq')
const { stt } = await import('./dictation')

const audio = new Uint8Array(100)
let now = Date.now()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime((now += 120_000)) // each test starts past the previous test's 60 s Groq pause
  h.groq.mockReset()
  h.sleep.mockClear()
  h.engine.transcribe.mockReset().mockResolvedValue({ text: 'local' })
})

describe('groq transcription failures', () => {
  it('groqThenLocal: a rejected key falls back to the ready local engine', async () => {
    h.db.settings.engineMode = 'groqThenLocal'
    h.engine.status.state = 'ready'
    h.groq.mockRejectedValue(new GroqError('auth', 'Groq key rejected: update it in Settings'))
    expect(await stt(audio)).toBe('local')
  })
  it('groq-only without a local engine: a rate-limited chunk retries once after Retry-After (capped at 5 s)', async () => {
    h.db.settings.engineMode = 'groq'
    h.engine.status.state = 'off'
    h.groq.mockRejectedValueOnce(new GroqError('rate', 'Groq rate limit reached', 30)).mockResolvedValueOnce('groq')
    expect(await stt(audio)).toBe('groq')
    expect(h.sleep).toHaveBeenCalledWith(5000)
    h.groq.mockRejectedValue(new GroqError('rate', 'r', 0))
    await expect(stt(audio)).rejects.toThrow('r')
    expect(h.groq).toHaveBeenCalledTimes(4) // one retry per chunk, no more
  })
  it('a rate limit with a ready local engine falls back and pauses Groq for the next chunks', async () => {
    h.db.settings.engineMode = 'groqThenLocal'
    h.engine.status.state = 'ready'
    h.groq.mockRejectedValueOnce(new GroqError('rate', 'Groq rate limit reached'))
    expect(await stt(audio)).toBe('local')
    expect(await stt(audio)).toBe('local')
    expect(h.groq).toHaveBeenCalledTimes(1)
    expect(h.sleep).not.toHaveBeenCalled()
  })
})
