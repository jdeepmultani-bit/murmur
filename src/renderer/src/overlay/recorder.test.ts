import { describe, expect, it } from 'vitest'
import { SPEECH_FLOOR } from '../../../shared/phantom'
import { pauseBelow, tailDone, tickWindow } from './recorder'

describe('pause and tick rules', () => {
  it('pause threshold follows the segment peak but never drops below 0.003', () => {
    expect(pauseBelow(0)).toBe(SPEECH_FLOOR)
    expect(pauseBelow(0.005)).toBe(SPEECH_FLOOR)
    expect(pauseBelow(0.1)).toBeCloseTo(0.02)
  })
  it('tick window: none when off, follows the real latency (0.05 s fallback), capped, never the old 150-340 ms guess', () => {
    expect(tickWindow(0, false)).toBeNull()
    expect(tickWindow(undefined, true)).toEqual([480, 4000])
    expect(tickWindow(0.042, true)).toEqual([352, 3872])
    expect(tickWindow(2, true)![1]).toBe(Math.round(0.46 * 16000))
  })
})

describe('stop tail', () => {
  it('always records at least 3 blocks after stop, ends early only when quiet, never past 6', () => {
    expect(tailDone(2, 2)).toBe(false)
    expect(tailDone(3, 2)).toBe(true)
    expect(tailDone(3, 0)).toBe(false)
    expect(tailDone(6, 0)).toBe(true)
  })
})
