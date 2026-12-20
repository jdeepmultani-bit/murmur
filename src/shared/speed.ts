// Pure helpers for the "typing vs speaking" speed test.
import { wordDiff } from './diff'

export const SPEED_TEXT = 'The quick brown fox jumps over the lazy dog. Sphinx of black quartz, judge my vow.'

/** Lowercase words with punctuation stripped ("Dog." → "dog"). */
export const words = (s: string): string[] =>
  s.toLowerCase().split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean)

/** Typing score: correct words (word-level LCS, so one skipped word does not zero the rest) per minute, and accuracy % of the target. */
export function wpm(text: string, target: string, ms: number): { wpm: number; accuracy: number; correct: number } {
  const t = words(target)
  const correct = wordDiff(words(text).join(' '), t.join(' ')).filter((p) => p.kind === 'same').length
  return { wpm: ms > 0 ? Math.round(correct / (ms / 60000)) : 0, accuracy: t.length ? Math.round((correct / t.length) * 100) : 0, correct }
}

/** Hours saved writing `n` words by voice instead of typing. */
export const hoursSaved = (typing: number, speaking: number, n = 10000): number =>
  typing > 0 && speaking > 0 ? Math.max(0, n / typing - n / speaking) / 60 : 0
