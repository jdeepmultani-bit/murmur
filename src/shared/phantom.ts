// Whisper invents "Thank you." when audio ends in silence or noise. Real speech is never touched: the words are only dropped
// when the sound itself shows nobody said them (a silent tail, or a clip that is nothing but a faint blip).
const THANKS = /(?:^|(?<=[.!?]\s))\s*(?:thank you|thanks)(?: (?:so|very) much)?(?: for (?:listening|watching))?[.!]*\s*$/i

/** Loudest sample (0-1) in each part of a 16 kHz 16-bit mono WAV (44-byte header): the whole clip and its last `tailMs`. */
export function levels(wav: Uint8Array, tailMs = 800): { all: number; tail: number; ms: number } {
  const n = Math.max(0, (wav.length - 44) >> 1)
  const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
  const tailFrom = Math.max(0, n - Math.round((tailMs / 1000) * 16000))
  let all = 0
  let tail = 0
  for (let i = 0; i < n; i++) {
    const a = Math.abs(v.getInt16(44 + i * 2, true)) / 32768
    if (a > all) all = a
    if (i >= tailFrom && a > tail) tail = a
  }
  return { all, tail, ms: (n / 16000) * 1000 }
}

/** Gain that lifts a quiet clip's sample peak to about 0.5 (max 40x); clips already at 0.25 or above are left alone. */
export const normGain = (peak: number): number => (peak <= 0 || peak >= 0.25 ? 1 : Math.min(40, 0.5 / peak))

/** Removes an invented closing "Thank you." (silent tail) or an invented lone "Thank you." (very short or faint clip). */
export function dropPhantomThanks(text: string, wav: Uint8Array): string {
  const m = THANKS.exec(text)
  if (!m) return text
  const { all, tail, ms } = levels(wav)
  const alone = m.index === 0 && m[0].length >= text.trim().length
  // relative to the clip's own level, so a whispered (or peak-normalised) clip is judged like a loud one
  const phantom = alone ? ms < 2000 || all < 0.004 : tail < all * 0.12
  return phantom ? text.slice(0, m.index).trim() : text
}
