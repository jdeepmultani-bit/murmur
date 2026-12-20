// Whisper invents "Thank you." when audio ends in silence or noise. Real speech is never touched: the words are only dropped
// when the sound itself shows nobody said them (a silent tail, or a clip that is nothing but a faint blip).
import { STOCK_PHRASE } from './cleanup'

const THANKS = /(?:^|(?<=[.!?]\s))\s*(?:thank you|thanks)(?: (?:so|very) much)?(?: for (?:listening|watching))?[.!]*\s*$/i

/** Loudest sample (0-1) in each part of a 16 kHz 16-bit mono WAV (44-byte header): the whole clip and its last `tailMs`. */
export function levels(wav: Uint8Array, tailMs = 800): { all: number; tail: number; ms: number; speechMs: number } {
  const n = Math.max(0, (wav.length - 44) >> 1)
  const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
  const tailFrom = Math.max(0, n - Math.round((tailMs / 1000) * 16000))
  let all = 0
  let blockPeak = 0
  let speechBlocks = 0 // 10 ms blocks above the speech floor: one click sample is not speech
  let tail = 0
  for (let i = 0; i < n; i++) {
    const a = Math.abs(v.getInt16(44 + i * 2, true)) / 32768
    if (a > all) all = a
    if (i >= tailFrom && a > tail) tail = a
    if (a > blockPeak) blockPeak = a
    if (i % 160 === 159 || i === n - 1) (speechBlocks += blockPeak > 0.03 ? 1 : 0), (blockPeak = 0)
  }
  return { all, tail, ms: (n / 16000) * 1000, speechMs: speechBlocks * 10 }
}

/** Removes an invented closing "Thank you." (silent tail) or an invented lone "Thank you." (very short or faint clip). */
export function dropPhantomThanks(text: string, wav: Uint8Array): string {
  const { all, tail, ms, speechMs } = levels(wav) // ms is the recorded length, before any padding
  if (STOCK_PHRASE.test(text)) return ms < 1000 || speechMs < 150 ? '' : text
  const m = THANKS.exec(text)
  return m && tail < Math.max(0.02, all * 0.12) ? text.slice(0, m.index).trim() : text
}
