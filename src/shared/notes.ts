// Deterministic meeting notes: extractive summary, action items, decisions, questions, key terms, Markdown. No AI, same input => same output.
import { dayStr } from './insights'
import type { ActionItem, Meeting, MeetingLine, NotesSummary } from './types'

/** Code-unit order: unlike localeCompare it never depends on the machine's ICU data or locale. */
export const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

const STOP = new Set(
  `a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its just let me more most my no nor not now of off on once only or other our out over own same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yeah okay right um uh like really going gonna think know mean got get one`.split(/\s+/)
)
const NUM = /\d/
const CAP = /(?<!^)(?<![.!?]\s)\b[A-Z][a-z]{2,}/
const ACTION = [
  /\b(i('| wi)ll|we('| wi)ll|let me|i can take|i'm going to|i am going to)\b/i,
  /\b(we|you|i) (need|have|should|must|ought) to\b/i,
  /\b(can|could|would) you (please )?\w+/i,
  /\baction item|to-?do|follow[- ]?up|next steps?|take (the )?(lead|ownership)|send (me|over|out)|circle back\b/i
]
const DEADLINE = /\b(by|before|until|on|this|next)\s+(mon|tues|wednes|thurs|fri|satur|sun)day|by (eod|eow|tomorrow|tonight|end of (the )?(day|week|month))|\bby \d{1,2}(st|nd|rd|th)?\b/i
const DECISION = /\b(we (agreed|decided|settled)|(let's|let us) (go with|do|use)|the decision is|decided to|we're going (with|to)|approved|sign(ed)? off)\b/i
const QUESTION_START = /^(who|what|when|where|why|how|can|could|should|do|does|is|are)\b/i
const OWNER = /^([A-Z][a-z]{2,})\s+(will|can|to|should|needs? to|is going to)\b/

const tokens = (s: string) => (s.toLowerCase().match(/[a-z']+/g) ?? []).filter((w) => w.length > 2 && !STOP.has(w))
const wc = (s: string) => (s.match(/\S+/g) ?? []).length

export function sentences(lines: MeetingLine[]): string[] {
  const text = lines.map((l) => l.text.trim()).filter(Boolean).join(' ')
  return text.split(/(?<=[.!?])\s+(?=[A-Z"'])/).map((s) => s.trim()).filter((s) => wc(s) >= 4)
}

const trimSentence = (s: string) => s.replace(/\s+/g, ' ').trim()
const LEAD = /^(?:(?:and|so|but|well|yeah|yes|okay|ok|right|like|then|also|um|uh|basically|actually|i mean|you know)[,\s]+)+/i
/** One short line from a spoken sentence: drops lead-in chatter, cuts long ones at a clause boundary. */
export function brief(s: string, max = 16): string {
  let t = trimSentence(s).replace(LEAD, '').replace(/\s+([,.;!?])/g, '$1')
  if (wc(t) > max) {
    const head = t.split(' ').slice(0, max).join(' ')
    const cut = Math.max(head.lastIndexOf(','), head.lastIndexOf(';'), head.lastIndexOf(' and '), head.lastIndexOf(' but '))
    t = (cut > head.length * 0.5 ? head.slice(0, cut) : head).replace(/[,;:\s]+$/, '') + '…'
  }
  return t ? t[0].toUpperCase() + t.slice(1) : t
}
const isQuestion = (s: string) => s.endsWith('?') || QUESTION_START.test(s)

/** boost: extra terms (e.g. from the Obsidian dictionary) that should rank higher. */
export function summarise(lines: MeetingLine[], boost: string[] = []): NotesSummary {
  const sents = sentences(lines)
  const N = sents.length
  const toks = sents.map(tokens)
  const df = new Map<string, number>()
  for (const t of toks) for (const w of new Set(t)) df.set(w, (df.get(w) ?? 0) + 1)
  const idf = (w: string) => Math.log(1 + N / (df.get(w) ?? 1))
  const bst = new Set(boost.map((b) => b.toLowerCase()))

  const scores = sents.map((s, i) => {
    const t = toks[i]
    if (!t.length) return 0
    const tf = new Map<string, number>()
    for (const w of t) tf.set(w, (tf.get(w) ?? 0) + 1)
    let sc = 0
    for (const [w, n] of tf) sc += n * idf(w) * (bst.has(w) ? 1.5 : 1)
    sc /= Math.sqrt(t.length)
    if (NUM.test(s) || CAP.test(s)) sc *= 1.3
    if (i < N * 0.1 || i >= N * 0.9) sc *= 1.2
    return sc
  })

  const k = Math.min(5, Math.max(3, Math.ceil(N * 0.05)))
  const chosen: number[] = []
  const jac = (a: number, b: number) => {
    const A = new Set(toks[a]), B = new Set(toks[b])
    let inter = 0
    for (const w of A) if (B.has(w)) inter++
    return inter / (A.size + B.size - inter || 1)
  }
  for (const i of sents.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b)) {
    if (chosen.length >= k) break
    if (scores[i] <= 0 || isQuestion(sents[i]) || chosen.some((c) => jac(c, i) > 0.6)) continue
    chosen.push(i)
  }
  chosen.sort((a, b) => a - b)

  const actions: ActionItem[] = []
  const decisions: string[] = []
  const questions: string[] = []
  sents.forEach((s, i) => {
    const text = brief(s)
    const request = ACTION[2].test(s)
    if ((request || (!s.endsWith('?') && (ACTION.some((r) => r.test(s)) || OWNER.test(s))))) {
      const item: ActionItem = { text }
      const o = OWNER.exec(s)
      if (o) item.owner = o[1]
      const d = DEADLINE.exec(s)
      if (d) item.due = d[0]
      actions.push(item)
    }
    if (DECISION.test(s)) decisions.push(text)
    if (s.endsWith('?') && !request) {
      const mine = new Set(toks[i])
      const answered = toks.slice(i + 1, i + 4).some((t, j) => !sents[i + 1 + j].endsWith('?') && t.some((w) => mine.has(w)))
      if (!answered) questions.push(text)
    }
  })

  const termScore = new Map<string, number>()
  for (const t of toks) for (const w of t) termScore.set(w, (termScore.get(w) ?? 0) + idf(w) * (bst.has(w) ? 2 : 1))
  const terms = [...termScore].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0])).slice(0, 5).map(([w]) => w)

  return {
    summary: chosen.map((i) => brief(sents[i], 20)),
    // an action with a deadline is likelier real: list those first, keep spoken order inside each group
    actions: [...actions.filter((a) => a.due), ...actions.filter((a) => !a.due)].slice(0, 6),
    decisions: decisions.slice(0, 4),
    questions: questions.slice(0, 4),
    terms
  }
}

export const stamp = (ms: number): string => {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export function notesMarkdown(m: Meeting): string {
  const sm = m.summary ?? summarise(m.transcript)
  const list = (items: string[]) => (items.length ? items.map((x) => `- ${x}`).join('\n') : '_None noted._')
  const date = dayStr(new Date(m.startedAt)) // local day, as shown in the app
  const mins = m.endedAt ? Math.max(1, Math.round((m.endedAt - m.startedAt) / 60000)) : 0
  return [
    '---',
    `date: ${date}`,
    `app: ${m.app}`,
    ...(mins ? [`duration: ${mins} min`] : []),
    `tags: [meeting${sm.terms.length ? ', ' + sm.terms.map((t) => t.replace(/\s+/g, '-')).join(', ') : ''}]`,
    '---',
    `# ${m.title} (${date})`,
    '',
    '## Summary',
    list(sm.summary),
    '',
    '## Decisions',
    list(sm.decisions),
    '',
    '## Action items',
    sm.actions.length ? sm.actions.map((a) => `- [ ] ${a.text}${a.owner || a.due ? ` (${[a.owner, a.due].filter(Boolean).join(', ')})` : ''}`).join('\n') : '_None noted._',
    '',
    '## Open questions',
    list(sm.questions),
    '',
    '## Transcript',
    ...m.transcript.map((l) => `**[${stamp(l.t)}]** ${l.text}`),
    ''
  ].join('\n')
}

/** Windows-safe file name for the vault. */
export const noteFileName = (m: Meeting): string => `${dayStr(new Date(m.startedAt))} ${m.title.replace(/[\\/:*?"<>|#^[\]]+/g, '').trim().slice(0, 60) || 'Meeting'}.md`

/** Whisper emits placeholders for silence/noise; drop them. */
export const cleanChunk = (t: string): string => {
  const x = t.replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*/g, ' ').replace(/\s+/g, ' ').trim()
  return /[\p{L}\p{N}]/u.test(x) ? x : ''
}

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
