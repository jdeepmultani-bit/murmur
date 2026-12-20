// Deterministic meeting notes: extractive summary, action items, decisions, questions, key terms, Markdown. No AI, same input => same output.
import { dayStr } from './insights'
import type { ActionItem, Meeting, MeetingLine, MeetingTopic, NotesSummary } from './types'

/** Code-unit order: unlike localeCompare it never depends on the machine's ICU data or locale. */
export const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

const STOP = new Set(
  `a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its just let me more most my no nor not now of off on once only or other our out over own same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yeah okay right um uh like really going gonna think know mean got get one`.split(/\s+/)
)
const NUM = /\d/
const CAP = /(?<!^)(?<![.!?]\s)\b[A-Z][a-z]{2,}/
// An action needs a first-person commitment, a direct request, or "Name will", followed by a verb and an object (the last capture group is the verb).
const COMMIT = /\b(?:i(?:'| wi)ll|we(?:'| wi)ll|i'm going to|i am going to|let me|i can take|(?:we|you|i) (?:need|have|should|must) to)\s+(\w+)\s+\S/i
const REQUEST = /\b(?:can|could|would) you (?:please )?(\w+)\s+\S/i
const NAMED = /^([A-Z][a-z]{2,})\s+(?:will|can|to|should|needs? to|is going to)\s+(\w+)\s+\S/
const WEAK_VERB = new Set(['show', 'see', 'say', 'tell', 'look', 'try', 'think', 'be', 'go', 'come', 'mean', 'know', 'just', 'also', 'not', 'probably', 'talk', 'hear', 'explain'])
const CHATTER = /\b(i think|maybe|i guess|kind of|sort of|anyway|you know|i don't know|i mean)\b/i
const SMALLTALK = /^(?:thanks|thank you|hi|hello|hey|good (?:morning|afternoon|evening)|welcome|sorry|can you hear|you're on mute|let's get started|shall we)\b|\b(?:weather|commute|weekend|how are you)\b/i
const DEADLINE = /\b(by|before|until|on|this|next)\s+(mon|tues|wednes|thurs|fri|satur|sun)day|by (eod|eow|tomorrow|tonight|end of (the )?(day|week|month))|\bby \d{1,2}(st|nd|rd|th)?\b/i
const DECISION = /\b(we (agreed|decided|settled)|(let's|let us) (go with|do|use)|the decision is|decided to|we're going (with|to)|approved|sign(ed)? off)\b/i
const QUESTION_START = /^(who|what|when|where|why|how|can|could|should|do|does|is|are)\b/i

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
    if (!t.length || SMALLTALK.test(sents[i])) return 0
    const tf = new Map<string, number>()
    for (const w of t) tf.set(w, (tf.get(w) ?? 0) + 1)
    let sc = 0
    for (const [w, n] of tf) sc += n * idf(w) * (bst.has(w) ? 1.5 : 1)
    sc /= Math.sqrt(t.length)
    if (NUM.test(s) || CAP.test(s)) sc *= 1.3
    if (i < N * 0.1 || i >= N * 0.9) sc *= 1.2
    return sc
  })

  const k = Math.min(4, Math.max(2, Math.ceil(N * 0.05)))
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
    const request = REQUEST.exec(s)
    const named = NAMED.exec(s)
    const m = [request, !s.endsWith('?') ? COMMIT.exec(s) : null, !s.endsWith('?') ? named : null].find((x) => x && !WEAK_VERB.has(x[x.length - 1].toLowerCase()))
    if (m && wc(s) >= 5 && wc(s) <= 28 && !CHATTER.test(s)) {
      const item: ActionItem = { text }
      if (named && !STOP.has(named[1].toLowerCase())) item.owner = named[1]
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
    actions: [...actions.filter((a) => a.due), ...actions.filter((a) => !a.due)].slice(0, 5),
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
    ...(Object.values(m.speakers ?? {}).length ? [`Participants: ${Object.values(m.speakers ?? {}).join(', ')}`, ''] : []),
    ...(m.topics?.length ? ['## Topics', ...m.topics.map((t) => `### ${t.title} (${stamp(t.from)}-${stamp(t.to)})\n${t.points.map((p) => `- ${p}`).join('\n')}`), ''] : []),
    '## Decisions',
    list(sm.decisions),
    '',
    '## Action items',
    sm.actions.length ? sm.actions.map((a) => `- [${a.done ? 'x' : ' '}] ${a.text}${a.owner || a.due ? ` (${[a.owner, a.due].filter(Boolean).join(', ')})` : ''}`).join('\n') : '_None noted._',
    '',
    '## Open questions',
    list(sm.questions),
    '',
    '## Transcript',
    ...m.transcript.map((l) => `**[${stamp(l.t)}]** ${speakerLabel(m, l) ? `${speakerLabel(m, l)}: ` : ''}${l.text}`),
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

/** Who a line is attributed to: the mic is Me; call audio takes a name only when the AI says exactly one person spoke there. '' = unknown (mixed audio). */
export function speakerLabel(m: Meeting, l: MeetingLine): string {
  if (l.speaker === 'me') return 'Me'
  if (l.speaker !== 'them') return ''
  const names = Object.values(m.speakers ?? {})
  return names.length === 1 && m.remoteSpeakers === 1 ? names[0] : 'Them'
}

/** An id that is safe to put in a file name. */
export const validId = (id: unknown): id is string => typeof id === 'string' && /^[\w-]+$/.test(id)

const WORDS = (s: string) => s.toLowerCase().match(/[a-z0-9']+/g) ?? []
const STOCK = new Set(['you', 'bye', 'thank', 'thanks', 'okay', 'ok', 'so', 'yeah', 'hmm', 'uh', 'um', 'oh', 'the', 'and', 'i', 'a', 'it', 'hello', 'hi', 'good', 'please', 'subtitles', 'amara', 'org'])
/** Whisper invents a stock word or two on noise: such a text on a near-silent chunk is not speech. */
export const isHallucination = (text: string, peak: number): boolean => {
  const w = WORDS(text)
  return peak < 0.01 && w.length <= 2 && w.every((x) => STOCK.has(x))
}
/** Counts as someone speaking (keeps a note alive): 3+ real words on an audible chunk, or a clearly loud chunk even if whisper failed. */
/** Chunks quieter than this are not sent to whisper; the same level counts as audible for isSpeech. */
export const QUIET_PEAK = 0.003
export const isSpeech = (text: string, peak: number): boolean => (peak >= QUIET_PEAK && !isHallucination(text, peak) && WORDS(text).length >= 3) || peak >= 0.05

/** The mic can pick up the speakers: a quiet 'me' line of 5+ words, 80% of which the call audio said at about the same time, is an echo. A loud mic line is the user really speaking. */
export function dropEchoes(lines: MeetingLine[]): MeetingLine[] {
  const them = lines.filter((l) => l.speaker === 'them')
  return lines.filter((l) => {
    const mine = WORDS(l.text)
    if (l.speaker !== 'me' || mine.length < 5 || (l.peak ?? 0) >= ECHO_PEAK) return true
    const heard = new Set(them.filter((x) => Math.abs(x.t - l.t) < 13000).flatMap((x) => WORDS(x.text)))
    return mine.filter((w) => heard.has(w)).length / mine.length < 0.8
  })
}
const ECHO_PEAK = 0.06 // a mic chunk this loud holds the user's own voice, not just speaker bleed

/** One line per utterance, "mm:ss M|T text", consecutive same-speaker lines merged: the cheapest form to send to a model. */
export function compactTranscript(lines: MeetingLine[]): string {
  const out: { t: number; who: string; text: string }[] = []
  for (const l of lines) {
    const who = l.speaker === 'them' ? 'T' : l.speaker === 'me' ? 'M' : 'S'
    const last = out[out.length - 1]
    if (last?.who === who) last.text += ' ' + l.text.trim()
    else out.push({ t: l.t, who, text: l.text.trim() })
  }
  return out.map((o) => `${stamp(o.t)} ${o.who} ${o.text}`).join('\n')
}

export interface AiNotes { title: string; summary: string[]; topics: MeetingTopic[]; actions: ActionItem[]; speakers: Record<string, string>; remote: number }

const strs = (v: unknown, n: number, len = 200): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim().slice(0, len)).slice(0, n) : [])
const clock = (v: unknown): number => {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? v * 1000 : 0
  const p = String(v ?? '').split(':').map(Number)
  return p.length > 3 || p.some((x) => !Number.isFinite(x)) ? 0 : p.reduce((a, x) => a * 60 + x, 0) * 1000
}

/** Model reply -> notes, or null when it is not usable JSON with a summary (caller then keeps the offline notes). */
export function parseAiNotes(raw: string): AiNotes | null {
  const x = raw.replace(/<think>[\s\S]*?<\/think>/g, '')
  const a = x.indexOf('{'), b = x.lastIndexOf('}')
  if (a < 0 || b <= a) return null
  let j: Record<string, unknown>
  try { j = JSON.parse(x.slice(a, b + 1)) } catch { return null }
  if (!j || typeof j !== 'object') return null
  const rec = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((o): o is Record<string, unknown> => !!o && typeof o === 'object') : [])
  const topics = rec(j.topics).flatMap((o) => (typeof o.title === 'string' && o.title.trim() ? [{ title: o.title.trim().slice(0, 100), from: clock(o.from), to: clock(o.to), points: strs(o.points, 5) }] : [])).slice(0, 8)
  const actions = rec(j.actions).flatMap((o) => (typeof o.text === 'string' && o.text.trim() ? [{ text: o.text.trim().slice(0, 200), ...(typeof o.owner === 'string' && o.owner.trim() ? { owner: o.owner.trim().slice(0, 40) } : {}), done: false }] : [])).slice(0, 8)
  const speakers: Record<string, string> = {}
  if (j.speakers && typeof j.speakers === 'object') for (const [k, v] of Object.entries(j.speakers).slice(0, 6)) if (typeof v === 'string' && v.trim()) speakers[k.slice(0, 10)] = v.trim().slice(0, 40)
  const summary = strs(j.summary, 5)
  if (!summary.length && !topics.length) return null
  const remote = typeof j.remote === 'number' && j.remote >= 0 && j.remote <= 20 ? Math.floor(j.remote) : 0
  return { title: typeof j.title === 'string' ? j.title.trim().slice(0, 80) : '', summary, topics, actions, speakers, remote }
}

/** Joins the notes of the two halves of a very long meeting (no extra model call). */
export function mergeAiNotes(a: AiNotes, b: AiNotes): AiNotes {
  const seen = new Set<string>()
  return {
    title: a.title || b.title,
    summary: [...a.summary, ...b.summary].slice(0, 5),
    topics: [...a.topics, ...b.topics],
    actions: [...a.actions, ...b.actions].filter((x) => !seen.has(x.text.toLowerCase()) && seen.add(x.text.toLowerCase())),
    // pieces that disagree about who was on the call: show no names rather than wrong ones
    speakers: a.remote === b.remote && Object.keys(a.speakers).every((k) => !(k in b.speakers) || b.speakers[k] === a.speakers[k]) ? { ...b.speakers, ...a.speakers } : {},
    remote: Math.max(a.remote, b.remote)
  }
}

/** Notes of several pieces of one long meeting, in order; the summary takes bullets from every piece in turn. */
export function mergeAll(parts: AiNotes[]): AiNotes {
  const m = parts.reduce(mergeAiNotes)
  const summary: string[] = []
  for (let i = 0; summary.length < 5 && parts.some((p) => i < p.summary.length); i++) for (const p of parts) if (p.summary[i] && summary.length < 5) summary.push(p.summary[i])
  return { ...m, summary }
}

/** The n lines that share the most words with the question (earlier line wins ties), in spoken order. */
export function bestLines(lines: MeetingLine[], question: string, n = 12): MeetingLine[] {
  const q = new Set(tokens(question))
  return lines
    .map((l, i) => ({ l, i, s: new Set(tokens(l.text)) }))
    .map((o) => ({ ...o, n: [...q].filter((w) => o.s.has(w)).length }))
    .filter((o) => o.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, n)
    .sort((a, b) => a.i - b.i)
    .map((o) => o.l)
}
