import { describe, expect, it } from 'vitest'
import { dropPhantomThanks, levels, liftWav, normGain } from './phantom'

// 16 kHz mono WAV: `segments` of [seconds, amplitude 0-1]
function wav(...segments: [number, number][]): Uint8Array {
  const n = segments.reduce((a, [s]) => a + Math.round(s * 16000), 0)
  const b = new Uint8Array(44 + n * 2)
  const v = new DataView(b.buffer)
  let i = 0
  for (const [s, amp] of segments) for (let k = 0; k < Math.round(s * 16000); k++) v.setInt16(44 + 2 * i++, Math.round(amp * 32767 * (k % 2 ? 1 : -1)), true)
  return b
}

describe('phantom thank you', () => {
  it('keeps a whispered real "thank you" in a quiet clip, drops one after a silent tail', () => {
    expect(dropPhantomThanks('Thank you.', wav([3, 0.02]))).toBe('Thank you.')
    expect(dropPhantomThanks('See you soon. Thank you.', wav([3, 0.01], [0.4, 0.008]))).toBe('See you soon. Thank you.')
    expect(dropPhantomThanks('See you soon. Thank you.', wav([3, 0.01], [1.2, 0.0003]))).toBe('See you soon.')
  })
  it('normalisation gain: quiet clips to peak ~0.5, capped at 40x, loud clips untouched', () => {
    expect(normGain(0.05)).toBeCloseTo(10)
    expect(normGain(0.005)).toBe(40)
    expect(normGain(0.25)).toBe(1)
    expect(normGain(0.8)).toBe(1)
    expect(normGain(0)).toBe(1)
  })
  it('drops a closing "Thank you." after a silent tail', () => {
    expect(dropPhantomThanks('I will send it tomorrow. Thank you.', wav([3, 0.4], [1.2, 0.003]))).toBe('I will send it tomorrow.')
  })
  it('keeps a real "thank you" spoken at the end', () => {
    expect(dropPhantomThanks('I will send it tomorrow. Thank you.', wav([3, 0.4], [0.4, 0.3]))).toBe('I will send it tomorrow. Thank you.')
  })
  it('drops a lone "Thank you." from a short or faint clip, keeps one from a real clip', () => {
    expect(dropPhantomThanks('Thank you.', wav([1.2, 0.2]))).toBe('')
    expect(dropPhantomThanks('Thank you.', wav([3, 0.002]))).toBe('')
    expect(dropPhantomThanks('Thank you.', wav([3, 0.3]))).toBe('Thank you.')
  })
  it('liftWav raises a quiet clip to peak ~0.5 and leaves loud or silent ones alone', () => {
    const quiet = wav([1, 0.02])
    expect(levels(liftWav(quiet)).all).toBeCloseTo(0.5, 1)
    expect(levels(quiet).all).toBeCloseTo(0.02, 2) // input untouched
    const loud = wav([1, 0.4])
    expect(liftWav(loud)).toBe(loud)
    const silent = wav([1, 0])
    expect(liftWav(silent)).toBe(silent)
  })
  it('leaves other text alone', () => {
    expect(dropPhantomThanks('Thanks for the update, I will check.', wav([3, 0.3], [1, 0.001]))).toBe('Thanks for the update, I will check.')
  })
})
