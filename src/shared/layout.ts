// Deterministic layout: spoken lists become bullets, emails get greeting / body / sign-off lines.
// Only line breaks, bullets, capitals and end punctuation change. Words are never added or removed,
// except the user's own name after a sign-off (from setup) replacing what whisper heard for it.
const cap = (s: string) => s.replace(/^\p{Ll}/u, (c) => c.toUpperCase())
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length
/** Splits at commas, but never inside a number ("1,249.50", "10,000"). */
export const COMMA = /\s*(?:(?<!\d),|,(?!\d))\s*/

// Items of a real list are noun phrases or commands ("milk", "call Sam"), never clauses or interjections.
const NOT_ITEM = /^(?:i|i'm|i've|i'll|you|we|he|she|they|it|it's|that|this|there|so|but|because|if|when|then|yeah|yes|no|ok|okay|thanks|thank|bye|see|maybe|not|just|like|well|also)\b/i
const CUE = /^(.*\b(?:need(?: to (?:get|buy|do))?|buy|bought|grab|grabbed|pick up|picked up|bring|brought|include[sd]?|including|following|things to (?:do|buy|get)|items?|list|changes?|updates?|fixes|tasks?|steps?|points?|reasons?|issues?|problems?|to-?dos?|to do)\b:?)\s+(.+)$/i

function splitItems(parts: string[]): string[] {
  const last = parts[parts.length - 1]
  const m = /^(.*?)\s*,?\s+(?:and|or)\s+(.+)$/i.exec(last)
  const out = m && words(m[1]) <= 6 ? [...parts.slice(0, -1), m[1], m[2]] : parts
  return out.map((p) => p.trim().replace(/^(?:and|or)\s+/i, '')).filter(Boolean)
}
const okItems = (items: string[], max = 6) => items.length >= 3 && items.every((i) => words(i) <= max && !NOT_ITEM.test(i))

const DET = new Set(['a', 'an', 'the', 'some', 'my', 'his', 'her', 'our', 'their', 'your', 'one', 'two', 'three', 'more', 'another'])
/** "I went to the shop and I bought a dog, I bought a cat, I bought some celery": the same verb phrase repeats, so it ends the intro and each rest is an item. */
function repeated(parts: string[]): { intro: string; items: string[] } | null {
  const ps = parts.map((p) => p.replace(/^(?:and|or)\s+/i, '').trim())
  if (ps.length < 3) return null
  const w = ps.slice(1).map((p) => p.split(/\s+/))
  let n = 0
  while (w.every((x) => x.length > n + 1 && x[n].toLowerCase() === w[0][n].toLowerCase()) && !DET.has(w[0][n].toLowerCase())) n++
  if (n < 1 || (n === 1 && w[0][0].length < 4)) return null
  const phrase = w[0].slice(0, n).join(' ')
  const at = ps[0].toLowerCase().lastIndexOf(phrase.toLowerCase())
  if (at < 0 || (at > 0 && ps[0][at - 1] !== ' ')) return null
  const first = ps[0].slice(at + phrase.length).trim()
  const items = [first, ...w.map((x) => x.slice(n).join(' '))]
  return first && okItems(items, 8) ? { intro: ps[0].slice(0, at + phrase.length), items } : null
}

const INTRO = /\b(?:list|agenda|things to (?:do|buy|get)|to-?dos?|steps|tasks)$/i
function listify(sentence: string): string {
  const lead = /^\s*/.exec(sentence)![0]
  let body = sentence.trim()
  if (!body.includes(',')) return sentence
  body = body.replace(/[.!?]+$/, '')
  const parts = body.split(COMMA)
  let intro = ''
  let items: string[] = []
  const colon = /^([^:,]{1,60}):\s+(.+)$/.exec(body) // "Shopping list: milk, eggs, bread and AA batteries"
  const colonItems = colon && words(colon[1]) <= 6 ? splitItems(colon[2].split(COMMA)) : []
  const rep = repeated(parts)
  if (okItems(colonItems, 8)) {
    intro = colon![1]
    items = colonItems
  } else if (INTRO.test(parts[0]) && words(parts[0]) <= 6 && okItems(splitItems(parts.slice(1)), 8)) {
    intro = parts[0] // "Shopping list, milk, eggs, bread": whisper wrote a comma for the colon
    items = splitItems(parts.slice(1))
  } else if (rep) {
    intro = rep.intro
    items = rep.items
  } else if (parts.length >= 4 && words(parts[0]) >= 3 && okItems(splitItems(parts.slice(1)))) {
    intro = parts[0]
    items = splitItems(parts.slice(1))
  } else {
    const m = CUE.exec(parts[0])
    if (!m) return sentence
    const rest = splitItems([m[2], ...parts.slice(1)])
    if (!okItems(rest, 8)) return sentence
    intro = m[1].replace(/:$/, '')
    items = rest
  }
  return `${lead}${cap(intro)}:\n${items.map((i) => `- ${cap(i)}`).join('\n')}\n`
}

/** "I'm going to the shop, buy milk, some strawberries, some juice." -> intro line + 3 bullets. */
// "First, fix the header. Second, update the footer. Third, add tests." -> bullets (the ordinal words stay: nothing is removed)
const ORD = /^\s*(?:first(?:ly)?|second(?:ly)?|third(?:ly)?|fourth|fifth|next|then|after that|finally|lastly|number (?:one|two|three|four|five))\b/i
function ordinals(line: string): string {
  // "first call Sam, second email Priya, third book the room": the comma before a later ordinal ends an item
  const s = line.match(/[^.!?]+[.!?]*/g)?.flatMap((x) => x.split(/,\s+(?=(?:second(?:ly)?|third(?:ly)?|fourth|fifth|finally|lastly|number (?:two|three|four|five))\b)/i))
  if (!s) return line
  const at = s.findIndex((x) => /^\s*(?:first(?:ly)?|number one)\b/i.test(x))
  if (at < 0 || s.length - at < 3 || !s.slice(at).every((x) => ORD.test(x))) return line
  const intro = s.slice(0, at).join('').trim().replace(/[.!?]+$/, '')
  return (intro ? `${cap(intro)}:\n` : '') + s.slice(at).map((x) => `- ${cap(x.trim())}`).join('\n') + '\n'
}

// "I made a few changes. I fixed the header, updated the footer, added tests." -> the first sentence introduces, the second becomes bullets
// (the leading "I"/"we" of the first item is dropped so every bullet starts with its verb)
const CUE_END = /\b(?:list|agenda|changes|updates|fixes|tasks|steps|things|items|points|reasons|issues|problems|to-?dos|following)(?: for (?:today|tomorrow|this week|next week|the week))?[.!?:]*\s*$/i
function bulletsAfterCue(sentence: string): string | null {
  const body = sentence.trim().replace(/[.!?]+$/, '')
  if (!body.includes(',')) return null
  const items = splitItems(body.split(COMMA)).map((i, n) => (n === 0 ? i.replace(/^(?:i|we)\s+/i, '') : i))
  return okItems(items.map((i) => i.replace(/^then\s+/i, '')), 8) ? items // "then the bank": a sequence after a cue line is still a list
    .map((i) => `- ${cap(i)}`).join('\n') + '\n' : null
}
function listLine(line: string): string {
  const s = line.match(/[^.!?]+[.!?]*/g)
  if (!s) return line
  const out = s.map((x) => x)
  for (let i = 0; i < s.length; i++) {
    const b = i > 0 && CUE_END.test(s[i - 1]) ? bulletsAfterCue(s[i]) : null
    if (b) {
      out[i - 1] = s[i - 1].replace(/[.!?:]*\s*$/, '') + ':\n'
      out[i] = b
    } else out[i] = listify(s[i])
  }
  return out.join('')
}

export function autoList(t: string): string {
  return t
    .split('\n')
    .map((line) => (line.startsWith('- ') ? line : ordinals(line).split('\n').map((l) => (l.startsWith('- ') ? l : listLine(l))).join('\n')))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\n +/g, '\n')
    .trim()
}

// no i flag, so the name must really be capitalised ("Hey can you ..." is not "Hey Can,"); a bare greeting word needs its own punctuation
const GREET = /^((?:[Hh]i|[Hh]ey|[Hh]ello|[Hh]iya|[Dd]ear|[Gg]ood (?:[Mm]orning|[Aa]fternoon|[Ee]vening)|[Mm]orning|[Aa]fternoon)(?: there| all| team| everyone| guys)?(?: (?!I(?!\p{L}))\p{Lu}[\p{L}'’-]*(?: \p{Lu}[\p{L}'’-]*)?)?)(?:[,!.]\s*|(?<=(?: there| all| team| everyone| guys| \p{Lu}[\p{L}'’-]*))\s+)(?=\S)/u
const SURE = 'kind regards|best regards|warm regards|regards|best wishes|all the best|yours sincerely|yours truly|sincerely|cheers|best|speak soon|talk soon|take care'
const SIGN = new RegExp(String.raw`(?:^|(?<=[,.;!?]))\s*\b(${SURE}|many thanks|thanks again|thank you|thanks)\b[,.!]?(?:\s+from)?((?:\s+\p{Lu}[\p{L}'’.-]*){0,3})[.!]?\s*$`, 'iu')

// A new paragraph starts at these; long runs without one are cut every 3 sentences.
const TOPIC = /^(?:also|secondly|thirdly|finally|furthermore|moreover|additionally|separately|by the way|on another note|on a different note|one more thing|another thing|in other news|as for|regarding)\b/i
const SENTENCE = /(?<!\b(?:Mr|Mrs|Ms|Dr|St|vs|etc|e\.g|i\.e)\.)(?<=[.!?])\s+(?=\p{Lu})/u
function paragraphs(body: string): string[] {
  const out: string[][] = []
  for (const s of body.split(SENTENCE)) {
    if (out.length && !TOPIC.test(s)) out[out.length - 1].push(s)
    else out.push([s])
  }
  return out.flatMap((g) => {
    if (g.length < 5) return [g.join(' ')]
    const cuts: string[][] = []
    for (let i = 0; i < g.length; i += 3) cuts.push(g.slice(i, i + 3))
    const last = cuts.pop()!
    if (last.length === 1) cuts[cuts.length - 1].push(...last) // a lone last sentence rejoins the paragraph before
    else cuts.push(last)
    return cuts.map((c) => c.join(' '))
  })
}

/** Hey Dave, ... sincerely J. Deep -> "Hey Dave,\n\n...\n\nSincerely,\nJaideep". A greeting or sign-off said aloud gets its own line; none is ever invented. The body is paragraphed. */
export function emailLayout(t: string, name = ''): string {
  if (t.includes('\n')) return t // already laid out by spoken commands
  t = t.replace(/^(Hi|Hey|Hello|Hiya|Dear),(?= \p{Lu}[\p{L}'’-]*[,.!])/u, '$1') // Whisper writes "Hi, Sarah."
  const g = GREET.exec(t)
  let body = g ? t.slice(g[0].length) : t
  const s = SIGN.exec(body)
  const sure = s && new RegExp(`^(?:${SURE})$`, 'i').test(s[1])
  const nameOk = s && /^(?:\s+\p{Lu}[\p{L}'’.-]*){0,3}$/u.test(s[2]) // the SIGN regex is case-insensitive: "thanks for that" must not read as a name
  const own = s && /(?:^|[.!?])$/.test(body.slice(0, s.index).trim()) // "... last week. Thanks." : its own last sentence
  const sign = s && nameOk && (sure || s[2].trim() || (g && own)) ? s : null // "thanks" alone at the end is part of the body, unless the email opened with a greeting
  if (!g && !sign) {
    const p = paragraphs(t)
    return p.length > 1 ? p.join('\n\n') : t
  }
  if (sign) body = body.slice(0, sign.index)
  body = cap(body.trim().replace(/[,;:]+$/, ''))
  if (body && !/[.!?]$/.test(body)) body += '.'
  const who = sign && (sure || sign[2].trim()) ? (name.trim() || sign[2].trim().replace(/(?<=\p{L}{2})\.$/u, '')) : '' // a lone "Thanks." gets no invented name
  return [g ? `${cap(g[1])},` : '', ...(body ? paragraphs(body) : []), sign ? `${cap(sign[1].toLowerCase())},${who ? `\n${who}` : ''}` : ''].filter(Boolean).join('\n\n')
}

/** Sentence case, no quotes or trailing punctuation, at most 60 characters (cut at a word). */
export function cleanSubject(s: string): string {
  const t = s.replace(/["“”'‘’`]+/g, '').replace(/\s+/g, ' ').trim().replace(/[.!?,;:\-–\s]+$/, '').replace(/^[.,;:\-–\s]+/, '')
  const cut = t.length > 60 ? t.slice(0, 60).replace(/\s+\S*$/, '') : t
  return cap(cut)
}

/** "subject: invoice for March. hi sam ..." / "subject colon x. body: ..." -> the subject and the rest. Only after ":" / "colon", or when a greeting or "body" follows; else it is ordinary speech. */
export function splitSubject(t: string): { subject: string; rest: string } {
  const m = /^\s*(?:(?:send an |write an |new )?email(?: to)? [\p{L}'’-]+,?\s+)?subject(?: line)?\b(?:\s*(:)|\s*,|\s+colon\b[:,.]?)?\s*(.{1,80}?)(?:\s*[.!?]+\s+|(\s+body\s*[:.,]\s*|\s*,?\s*new (?:line|paragraph)\b[\s,.:]*))(\S.*)$/isu.exec(t)
  const subject = m ? cleanSubject(m[2]) : ''
  const ok = m && subject && (m[3] || /^(?:hi|hey|hello|hiya|dear|good (?:morning|afternoon|evening)|body)\b/i.test(m[4]) || m[1] || /^\s*subject(?: line)?\s+colon/i.test(t) || /^\s*(?:send an |write an |new )?email/i.test(t))
  return ok ? { subject, rest: m[4].trim() } : { subject: '', rest: t }
}

/** Fallback when no AI subject: the first clause of the message body (greeting skipped), 6 words at most. */
export function fallbackSubject(text: string): string {
  const body = text.replace(/\n+/g, ' ').replace(GREET, '').trim()
  const clause = body.split(/[.!?,;:]\s|[.!?]$/)[0]
  return cleanSubject(clause.split(/\s+/).slice(0, 6).join(' '))
}
