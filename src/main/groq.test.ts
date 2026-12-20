import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanMaxTokens, GroqError, groqTranscribe } from './groq'

const KEY = 'gsk_secret123'
const run = async (impl: () => Promise<Response>) => {
  vi.stubGlobal('fetch', vi.fn(impl))
  try {
    await groqTranscribe(new Uint8Array(10), KEY)
  } catch (e) {
    return e as GroqError
  }
  throw new Error('no error')
}
afterEach(() => vi.unstubAllGlobals())

describe('groqTranscribe failure kinds', () => {
  it('401/403 is auth, 429 is rate, 500 is server', async () => {
    expect((await run(async () => new Response('', { status: 401 }))).kind).toBe('auth')
    expect((await run(async () => new Response('', { status: 403 }))).kind).toBe('auth')
    expect((await run(async () => new Response('', { status: 429 }))).kind).toBe('rate')
    expect((await run(async () => new Response('', { status: 503 }))).kind).toBe('server')
  })
  it('network and timeout', async () => {
    expect((await run(async () => { throw new TypeError('fetch failed') })).kind).toBe('network')
    expect((await run(async () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }) })).kind).toBe('timeout')
  })
  it('never puts the key in the message', async () => {
    for (const st of [401, 429, 500]) expect((await run(async () => new Response('', { status: st }))).message).not.toContain(KEY)
  })
})

describe('cleanMaxTokens', () => {
  it('2 tokens per word plus a margin, more for reasoning models, capped', () => {
    expect(cleanMaxTokens('one two three four five six seven eight nine ten')).toBe(20 + 64)
    expect(cleanMaxTokens('a b', true)).toBe(4 + 64 + 512)
    expect(cleanMaxTokens('word '.repeat(5000))).toBe(4000)
  })
})
