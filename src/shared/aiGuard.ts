// Safety net for AI cleanup: the model may delete words (fillers, false starts, corrected parts) and change punctuation,
// capitals and layout, but every word it outputs must have been said, in the same order. Anything else is rejected.
const toks = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{N}']+/gu)?.map((w) => w.replace(/^'+|'+$/g, '')).filter(Boolean) ?? []
const GLUE = new Set(['and', 'then', 'where', 'which', 'so', 'but', 'also', 'with', 'to', 'a', 'the'])
const NUM = /^\d+(?:st|nd|rd|th|s|am|pm|k|m)?$/ // "seven" -> "7", "3pm": numbers may be written as digits

/** True if `out` only keeps (in order) words from `said`, plus digits and the user's name. */
export function safeEdit(said: string, out: string, name = ''): boolean {
  const a = toks(said)
  const b = toks(out)
  if (!b.length) return false
  if (a.length > 12 && b.length < a.length * 0.25) return false // deleted most of it: a summary, not a cleanup
  const extra = new Set(toks(name))
  let glue = Math.max(1, Math.floor(a.length / 25)) // light grammar may add a few linking words
  // longest common subsequence: the output words it cannot match must be digits, the name, or a few linking words
  const dp = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let x = a.length - 1; x >= 0; x--) for (let y = b.length - 1; y >= 0; y--) dp[x][y] = a[x] === b[y] ? dp[x + 1][y + 1] + 1 : Math.max(dp[x + 1][y], dp[x][y + 1])
  let x = 0
  for (let y = 0; y < b.length; y++) {
    while (x < a.length && a[x] !== b[y] && dp[x + 1][y] >= dp[x][y]) x++
    if (x < a.length && a[x] === b[y] && dp[x][y] === dp[x + 1][y + 1] + 1) { x++; continue }
    const w = b[y]
    if (!NUM.test(w) && !extra.has(w) && !(GLUE.has(w) && glue-- > 0)) return false
  }
  return true
}
