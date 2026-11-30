import { describe, expect, it } from 'vitest'
import { switchEngine, type ModelId, type SwitchDeps, type Target } from './engineSwitch'

function deps(over: Partial<SwitchDeps> = {}, state = { have: { turbo: true, small: false }, user: { turbo: false, small: false } }) {
  const log: string[] = []
  const d: SwitchDeps = {
    have: (m) => state.have[m],
    download: async (m) => void (log.push(`download ${m}`), (state.have[m] = true), (state.user[m] = true)),
    verify: async (m) => void log.push(`verify ${m}`),
    test: async (t) => void log.push(`test ${t.mode}`),
    activate: (t) => void log.push(`activate ${t.mode}:${t.model}`),
    userDownloaded: (m: ModelId) => state.user[m],
    remove: (m) => void log.push(`remove ${m}`),
    hasGroqKey: () => true,
    onStep: () => {},
    ...over
  }
  return { d, log, state }
}
const GPU: Target = { mode: 'local', model: 'turbo' }

describe('switchEngine', () => {
  it('GPU -> Processor: download, verify, real test, activate, and only then remove nothing bundled', async () => {
    const { d, log } = deps()
    await switchEngine({ mode: 'local', model: 'small' }, GPU, d)
    expect(log).toEqual(['download small', 'verify small', 'test local', 'activate local:small'])
  })
  it('removes a user-downloaded model only after activation, never the one in use', async () => {
    const { d, log } = deps({}, { have: { turbo: true, small: true }, user: { turbo: true, small: true } })
    await switchEngine({ mode: 'local', model: 'small' }, GPU, d)
    expect(log).toEqual(['test local', 'activate local:small', 'remove turbo'])
  })
  it('a failed test keeps the old engine and deletes nothing', async () => {
    const { d, log } = deps({ test: async () => { throw new Error('no speech heard') } }, { have: { turbo: true, small: true }, user: { turbo: true, small: true } })
    await expect(switchEngine({ mode: 'local', model: 'small' }, GPU, d)).rejects.toThrow('no speech heard')
    expect(log.some((l) => l.startsWith('activate') || l.startsWith('remove'))).toBe(false)
  })
  it('disk full during download is reported and nothing changes', async () => {
    const { d, log } = deps({ download: async () => { throw new Error('Not enough disk space: 190 MB needed') } })
    await expect(switchEngine({ mode: 'local', model: 'small' }, GPU, d)).rejects.toThrow('disk space')
    expect(log).toEqual([])
  })
  it('Groq with Processor backup; Groq without a key is refused', async () => {
    const { d, log } = deps()
    await switchEngine({ mode: 'groqThenLocal', model: 'small' }, GPU, d)
    expect(log).toEqual(['download small', 'verify small', 'test groqThenLocal', 'activate groqThenLocal:small'])
    await expect(switchEngine({ mode: 'groq', model: null }, GPU, deps({ hasGroqKey: () => false }).d)).rejects.toThrow('Groq key')
  })
  it('never removes the bundled GPU model', async () => {
    const { d, log } = deps({}, { have: { turbo: true, small: true }, user: { turbo: false, small: true } })
    await switchEngine({ mode: 'groq', model: null }, GPU, d)
    expect(log).toEqual(['test groq', 'activate groq:null', 'remove small'])
  })
})
