/** Index to cut an audio buffer at: the quietest 500 ms window after minSamples, else maxSamples. Keeps words whole. */
export function silenceCut(x: Float32Array, rate: number, minSec = 20, maxSec = 30): number {
  const min = Math.floor(minSec * rate), max = Math.min(x.length, Math.floor(maxSec * rate)), win = Math.floor(rate / 2)
  if (x.length < min + win) return 0
  let best = max, bestE = Infinity
  for (let s = min; s + win <= max; s += win >> 2) {
    let e = 0
    for (let i = s; i < s + win; i += 8) e += x[i] * x[i]
    if (e < bestE) (bestE = e, (best = s + (win >> 1)))
  }
  return best
}
