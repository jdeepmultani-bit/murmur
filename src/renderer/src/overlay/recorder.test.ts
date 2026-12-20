import { describe, expect, it } from 'vitest'
import { tailDone } from './recorder'

describe('stop tail', () => {
  it('always records at least 3 blocks after stop, ends early only when quiet, never past 6', () => {
    expect(tailDone(2, 2)).toBe(false)
    expect(tailDone(3, 2)).toBe(true)
    expect(tailDone(3, 0)).toBe(false)
    expect(tailDone(6, 0)).toBe(true)
  })
})
