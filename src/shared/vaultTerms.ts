// Deterministic vocabulary mining from markdown notes. Pure: no fs, no Electron.
import { COMMON_WORDS } from './commonWords'
import { cmp } from './notes'

export const MAX_VAULT_TERMS = 400
const common = (w: string) => COMMON_WORDS.has(w.toLowerCase())
const CONNECTORS = new Set(['of', 'the', 'and', 'for', 'to', 'in', 'a', 'on', 'de', 'van', 'von'])
// short caps words that are ordinary words or noise, never worth forcing
const NOT_ACRONYMS = new Set(['OK', 'AM', 'PM', 'AD', 'BC', 'TV', 'ID', 'OR', 'AND', 'THE', 'TODO', 'NOTE', 'WIP', 'FYI', 'ETC', 'ASAP', 'VI', 'II', 'III', 'IV', 'NOV', 'OCT', 'AUG', 'SEP', 'DEC', 'JAN', 'FEB', 'MAR', 'APR', 'JUN', 'JUL'])

/** Strip frontmatter, code, urls and markdown noise so only prose is mined. */
export function stripMarkdown(t: string): string {
  return t
    .replace(/^---\r?\n[\s\S]*?\r?\n---/, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/!\[\[[^\]]*\]\]/g, ' ')
}

/** Returns the canonical term if a single token deserves forced spelling, else ''. lowerSeen = lowercase words seen anywhere. */
export function singleTerm(w: string, lowerSeen: ReadonlySet<string>): string {
  if (w.length < 2 || !/^[A-Za-z0-9]+$/.test(w)) return ''
  if (/^\d+(st|nd|rd|th|s|k|m|x)?$/i.test(w)) return ''
  if (/\d/.test(w)) return /[A-Za-z]/.test(w) && w.length <= 10 && !/^[0-9a-f]+$/i.test(w) ? w : '' // no hashes/ids
  if (/^[A-Z]{2,6}$/.test(w)) return NOT_ACRONYMS.has(w) || common(w) ? '' : w
  if (/[a-z][A-Z]/.test(w) || /^[a-z]+[A-Z]/.test(w)) return w // GitHub, iPhone, eBay
  if (/^[A-Z][a-z]+$/.test(w) && w.length >= 3) return !common(w) && !/^(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/.test(w) && !lowerSeen.has(w.toLowerCase()) ? w : ''
  return ''
}

/** A run of capitalised words ("Token Saving Playbook") -> term, with common edge words trimmed. */
export function multiTerm(run: string[]): string {
  let a = 0
  let b = run.length
  while (a < b && (common(run[a]) || run[a].length < 2)) a++
  while (b > a && (common(run[b - 1]) || run[b - 1].length < 2)) b--
  const w = run.slice(a, b)
  return w.length >= 2 && w.length <= 5 ? w.join(' ') : ''
}

const TOKEN = /[A-Za-z0-9]+/g
const RUN = /\b[A-Z][A-Za-z0-9]*(?: (?:(?:of|the|and|de|van|von) )?[A-Z][A-Za-z0-9]*)*/g

export class TermCollector {
  private counts = new Map<string, { surface: Map<string, number>; n: number }>()
  private lower = new Set<string>()
  private singles = new Map<string, number>() // capitalised single tokens: judged at result() once lowerSeen is complete
  private direct = new Map<string, number>() // titles / links / tags: judged at result() too

  private bump(term: string, w = 1): void {
    const k = term.toLowerCase()
    const e = this.counts.get(k) ?? { surface: new Map(), n: 0 }
    e.n += w
    e.surface.set(term, (e.surface.get(term) ?? 0) + w)
    this.counts.set(k, e)
  }

  /** title = note filename without .md */
  add(title: string, text: string): void {
    const body = stripMarkdown(text)
    for (const m of body.matchAll(/(?<![A-Za-z0-9])[a-z]+(?![A-Za-z0-9])/g)) this.lower.add(m[0])
    this.direct.set(title, (this.direct.get(title) ?? 0) + 2)
    for (const m of body.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g)) {
      for (const x of [m[1], m[2]]) if (x) this.direct.set(x.trim().split('/').pop()!, (this.direct.get(x.trim().split('/').pop()!) ?? 0) + 1)
    }
    for (const m of body.matchAll(/(?:^|\s)#([\p{L}\p{N}_\-/]+)/gu)) for (const p of m[1].split(/[_\-/]/)) this.direct.set(p, (this.direct.get(p) ?? 0) + 1)
    const prose = body.replace(/\[\[|\]\]|[#*_>|[\]()]/g, ' ')
    for (const line of prose.split('\n')) {
      for (const m of line.matchAll(RUN)) {
        const t = multiTerm(m[0].split(' '))
        if (t) this.bump(t)
      }
      for (const m of line.matchAll(TOKEN)) {
        const w = m[0]
        if (/[A-Z0-9]/.test(w.slice(1)) || /^[A-Z]{2,6}$/.test(w) || /^[A-Z][a-z]+$/.test(w)) this.singles.set(w, (this.singles.get(w) ?? 0) + 1)
      }
    }
  }

  result(max = MAX_VAULT_TERMS): string[] {
    for (const [w, n] of this.singles) {
      const t = singleTerm(w, this.lower)
      if (t) this.bump(t, n)
    }
    for (const [raw, n] of this.direct) {
      const words = raw.trim().split(/\s+/)
      const t = words.length > 1 ? (words.every((x) => /^[A-Z0-9]/.test(x) || CONNECTORS.has(x)) ? (words.length <= 5 ? words.join(' ') : '') : '') : singleTerm(raw.trim(), this.lower)
      if (t) this.bump(t, n)
    }
    return [...this.counts.values()]
      .map((e) => ({ t: [...e.surface].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]))[0][0], n: e.n }))
      .sort((a, b) => b.n - a.n || cmp(a.t, b.t))
      .slice(0, max)
      .map((x) => x.t)
  }
}

/** Whisper initial prompt: user words first, then vault terms, whole terms only, within the char budget (~200 tokens). */
export function buildPrompt(user: string[], vault: string[], max = 800): string {
  let out = ''
  const seen = new Set<string>()
  for (const t of [...user, ...vault]) {
    const w = t.trim()
    if (!w || seen.has(w.toLowerCase())) continue
    const next = out ? `${out}, ${w}` : w
    if (next.length > max) break
    seen.add(w.toLowerCase())
    out = next
  }
  return out
}

/** Vault terms safe to feed cleanup: not hidden, not shadowing a user word or a user replacement result. */
export function activeVaultTerms(terms: string[], hidden: string[], user: string[], replacementTargets: string[]): string[] {
  const skip = new Set([...hidden, ...user, ...replacementTargets].map((x) => x.trim().toLowerCase()))
  return terms.filter((t) => !skip.has(t.toLowerCase()))
}
