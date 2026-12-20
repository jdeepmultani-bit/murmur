import { describe, expect, it } from 'vitest'
import { CLIPPED, dropPhantomThanks, levels, normGain } from './phantom'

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
    expect(dropPhantomThanks('Thank you.', wav([1, 0], [3, 0.02]))).toBe('Thank you.') // whispered over silence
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
    expect(dropPhantomThanks('Thank you.', wav([0.3, 0], [0.8, 0.2]))).toBe('Thank you.')
    expect(dropPhantomThanks('Thank you.', wav([0.1, 0.2]))).toBe('')
    expect(dropPhantomThanks('Thank you.', wav([0.4, 0], [1.2, 0.2]))).toBe('Thank you.')
    expect(dropPhantomThanks('Thank you.', wav([3, 0.002]))).toBe('') // at the noise floor: nobody spoke (a whispered clip at 0.02 is kept, see above)
    expect(dropPhantomThanks('Thank you.', wav([1, 0], [3, 0.3]))).toBe('Thank you.')
  })
  it('steady fan noise is not speech, a word above the noise is', () => {
    expect(dropPhantomThanks('Thank you.', wav([2, 0.01]))).toBe('')
    expect(dropPhantomThanks('Thank you.', wav([1, 0.01], [0.3, 0.2], [1, 0.01]))).toBe('Thank you.')
  })
  it('a single click in a silent clip is not speech', () => {
    const w = wav([0.4, 0.0005], [1, 0.0005])
    new DataView(w.buffer).setInt16(44 + 2 * 3000, Math.round(0.3 * 32767), true)
    for (const t of ['Thank you.', 'Thanks.', 'you', 'Bye.', 'Okay.', 'Thanks for watching']) expect(dropPhantomThanks(t, w)).toBe('')
  })
  it('leaves other text alone', () => {
    expect(dropPhantomThanks('Thanks for the update, I will check.', wav([3, 0.3], [1, 0.001]))).toBe('Thanks for the update, I will check.')
  })
  it('drops whole-clip video phrases from room noise, keeps them when clearly spoken', () => {
    const noisy = wav([0.3, 0], [1.2, 0.03], [0.3, 0.004]) // a burst of room noise: ~1.2 s above the floor would pass the 150 ms rule
    for (const t of ['Welcome to the video.', 'you', 'You', 'Thanks for watching!', 'Please subscribe.', 'See you next time.']) expect(dropPhantomThanks(t, wav([0.3, 0], [0.25, 0.03], [0.5, 0.004]))).toBe('')
    expect(dropPhantomThanks('Welcome to the video.', wav([0.5, 0], [1.6, 0.3], [0.5, 0]))).toBe('Welcome to the video.')
    expect(dropPhantomThanks('Welcome to the video series, part two.', noisy)).toBe('Welcome to the video series, part two.')
  })
})

describe('clipping', () => {
  it('counts samples at the rail: a too-loud mic is flagged, normal speech is not', () => {
    expect(levels(wav([1, 0.3])).clipped).toBe(0)
    expect(levels(wav([1, 0.3], [0.001, 1])).clipped).toBeLessThan(CLIPPED) // one pop
    expect(levels(wav([0.5, 0.3], [0.5, 1])).clipped).toBeGreaterThanOrEqual(CLIPPED)
  })
})
