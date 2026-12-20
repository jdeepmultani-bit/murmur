import { describe, expect, it } from 'vitest'
import { dropPhantomThanks } from './phantom'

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
  it('drops a closing "Thank you." after a silent tail', () => {
    expect(dropPhantomThanks('I will send it tomorrow. Thank you.', wav([3, 0.4], [1.2, 0.003]))).toBe('I will send it tomorrow.')
  })
  it('keeps a real "thank you" spoken at the end', () => {
    expect(dropPhantomThanks('I will send it tomorrow. Thank you.', wav([3, 0.4], [0.4, 0.3]))).toBe('I will send it tomorrow. Thank you.')
  })
  it('drops a lone "Thank you." from a short or faint clip, keeps one from a real clip', () => {
    expect(dropPhantomThanks('Thank you.', wav([0.8, 0.2]))).toBe('')
    expect(dropPhantomThanks('Thank you.', wav([1.2, 0.2]))).toBe('Thank you.')
    expect(dropPhantomThanks('Thank you.', wav([3, 0.02]))).toBe('')
    expect(dropPhantomThanks('Thank you.', wav([3, 0.3]))).toBe('Thank you.')
  })
  it('a single click in a silent clip is not speech', () => {
    const w = wav([0.4, 0.0005], [1, 0.0005])
    new DataView(w.buffer).setInt16(44 + 2 * 3000, Math.round(0.3 * 32767), true)
    for (const t of ['Thank you.', 'Thanks.', 'you', 'Bye.', 'Okay.', 'Thanks for watching']) expect(dropPhantomThanks(t, w)).toBe('')
  })
  it('leaves other text alone', () => {
    expect(dropPhantomThanks('Thanks for the update, I will check.', wav([3, 0.3], [1, 0.001]))).toBe('Thanks for the update, I will check.')
  })
})
