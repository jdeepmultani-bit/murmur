export interface DiffPart { t: string; kind: 'same' | 'del' | 'add' }

// Word-level LCS diff of what Whisper heard vs the cleaned text. Inputs are short dictations, so O(n*m) is fine.
export function wordDiff(raw: string, cleaned: string): DiffPart[] {
  const a = raw.split(/\s+/).filter(Boolean)
  const b = cleaned.split(/\s+/).filter(Boolean)
  const n = a.length
  const m = b.length
  const dp = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out: DiffPart[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) (out.push({ t: a[i], kind: 'same' }), i++, j++)
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ t: a[i++], kind: 'del' })
    else out.push({ t: b[j++], kind: 'add' })
  }
  while (i < n) out.push({ t: a[i++], kind: 'del' })
  while (j < m) out.push({ t: b[j++], kind: 'add' })
  return out
}
