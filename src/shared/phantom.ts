// Whisper invents "Thank you." when audio ends in silence or noise. Real speech is never touched: the words are only dropped
// when the sound itself shows nobody said them (a silent tail, or a clip that is nothing but a faint blip).
/** A clip that is only one of these is almost always whisper inventing it on silence or a click (see phantom.ts). */
export const STOCK_PHRASE = /^\s*(?:thank you|thanks|bye|okay|ok)(?: (?:so|very) much)?[.!]*\s*$/i
/** Whisper's whole-clip inventions on room noise (video intros/outros, a lone "you"): almost never dictated alone, so they need clear speech to stay. */
export const VIDEO_PHRASE = /^\s*(?:you|thanks for watching|thank you for watching|welcome to (?:the|my|this) (?:video|channel)|(?:please )?(?:like and )?subscribe(?: to (?:the|my) channel)?|see you (?:in the next (?:video|one)|next time)|subtitles by .*|(?:i'?ll )?see you (?:later|soon))[.!]*\s*$/i

const THANKS = /(?:^|(?<=[.!?]\s))\s*(?:thank you|thanks)(?: (?:so|very) much)?(?: for (?:listening|watching))?[.!]*\s*$/i

/** Loudest sample (0-1) in each part of a 16 kHz 16-bit mono WAV (44-byte header): the whole clip and its last `tailMs`. */
export function levels(wav: Uint8Array, tailMs = 800): { all: number; tail: number; ms: number; speechMs: number; clipped: number } {
  const n = Math.max(0, (wav.length - 44) >> 1)
  const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
  const tailFrom = Math.max(0, n - Math.round((tailMs / 1000) * 16000))
  let all = 0
  let blockPeak = 0
  let tail = 0
  let hot = 0 // samples at the rail: the mic input is overdriven
  const blocks: number[] = [] // peak of each 10 ms block
  for (let i = 0; i < n; i++) {
    const a = Math.abs(v.getInt16(44 + i * 2, true)) / 32768
    if (a > all) all = a
    if (a >= 0.99) hot++
    if (i >= tailFrom && a > tail) tail = a
    if (a > blockPeak) blockPeak = a
    if (i % 160 === 159 || i === n - 1) (blocks.push(blockPeak), (blockPeak = 0))
  }
  // speech = blocks near the clip's own loudest level (so a whisper counts, and one click sample among silence does not), never below the noise floor
  // and never without contrast against the clip's own noise (p20 = 20th-percentile block): steady fan noise is not speech
  const p20 = [...blocks].sort((a, b) => a - b)[Math.floor(blocks.length * 0.2)] ?? 0
  const floor = Math.max(0.004, all * 0.3, 2.5 * p20)
  return { all, tail, ms: (n / 16000) * 1000, speechMs: blocks.filter((b) => b > floor).length * 10, clipped: n ? hot / n : 0 }
}

/** Share of samples at the rail above which a clip counts as overdriven (a plosive pop clips a few samples, a too-loud mic thousands). */
export const CLIPPED = 0.001

/** One floor for "was anything said at all": loudest 64 ms block RMS below this is silence. Above a laptop mic's noise floor, below a whisper. */
export const SPEECH_FLOOR = 0.0015

/** Gain that lifts a quiet clip's sample peak to about 0.5 (max 40x); clips already at 0.25 or above are left alone. */
export const normGain = (peak: number): number => (peak <= 0 || peak >= 0.25 ? 1 : Math.min(40, 0.5 / peak))

/** Peak-normalises a 16-bit mono WAV (44-byte header) with normGain; returns the same array when no gain is needed. */
export function liftWav(wav: Uint8Array): Uint8Array {
  const n = Math.max(0, (wav.length - 44) >> 1)
  const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
  let peak = 0
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(v.getInt16(44 + i * 2, true)) / 32768)
  const g = normGain(peak)
  if (g === 1) return wav
  const out = new Uint8Array(wav)
  const o = new DataView(out.buffer)
  for (let i = 0; i < n; i++) o.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(v.getInt16(44 + i * 2, true) * g))), true)
  return out
}

/** Removes an invented closing "Thank you." (silent tail) or an invented lone "Thank you." (very short or faint clip). */
export function dropPhantomThanks(text: string, wav: Uint8Array): string {
  const { all, tail, speechMs } = levels(wav)
  if (VIDEO_PHRASE.test(text)) return speechMs < 400 ? '' : text
  if (STOCK_PHRASE.test(text)) return speechMs < 150 ? '' : text
  const m = THANKS.exec(text)
  return m && tail < all * 0.12 ? text.slice(0, m.index).trim() : text // relative: a whispered clip is judged like a loud one
}
