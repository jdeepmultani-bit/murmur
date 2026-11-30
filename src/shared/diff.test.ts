import { describe, expect, it } from 'vitest'
import { wordDiff } from './diff'

describe('wordDiff', () => {
  it('marks removed fillers and added words', () => {
    const d = wordDiff('um send it to github', 'Send it to GitHub.')
    expect(d.filter((p) => p.kind === 'del').map((p) => p.t)).toContain('um')
    expect(d.filter((p) => p.kind === 'add').map((p) => p.t)).toContain('GitHub.')
  })
  it('is identical for equal text and handles empty', () => {
    expect(wordDiff('a b', 'a b').every((p) => p.kind === 'same')).toBe(true)
    expect(wordDiff('', '')).toEqual([])
  })
})
