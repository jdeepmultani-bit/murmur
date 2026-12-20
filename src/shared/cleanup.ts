// Murmur text engine: pure, deterministic, local. No network, no randomness, no clock.
import type { CustomRule, Replacement, Snippet, Style, Settings } from './types'
import { categoryOf } from './appCategory'
import { toBritish } from './british'
import { autoList, COMMA, emailLayout } from './layout'
import { COMMON_WORDS } from './commonWords'

export interface CleanupOptions {
  language?: string // Whisper's detected/forced language; English-only rules are skipped otherwise
  british: boolean
  rewrite?: boolean // opt-in word-changing stages (british, corrections, stutter, soft fillers); default off so output words = spoken words
  style: Style
  vocabulary: string[]
  replacements: Replacement[]
  snippets: Snippet[]
  customRules: CustomRule[]
  lists?: boolean // 3+ spoken items become bullets
  email?: boolean // greeting / body / sign-off on their own lines
  name?: string // sign-off name
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const B = '(?<![\\p{L}\\p{N}])' // unicode-aware word boundaries
const E = '(?![\\p{L}\\p{N}])'
/** Phrase matcher: case-insensitive, whitespace/comma tolerant, CamelCase may arrive split ("Git Hub"). */
export function phraseRe(p: string): RegExp {
  const body = p
    .trim()
    .split(/\s+/)
    .map((w) => esc(w).replace(/(\p{Ll})(?=\p{Lu})|(\p{L})(?=\p{N})|(\p{N})(?=\p{L})/gu, '$&[\\s-]?'))
    .join('[\\s,]+')
  return new RegExp(`${B}${body}${E}`, 'giu')
}
const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

// whisper prints non-speech as text: [sniff] (clears throat) *cough* ♪. Real brackets only appear later, from spoken commands.
export const stripTags = (t: string): string =>
  t
    .replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|[♪♫]/g, ' ')
    .replace(/\s*(?:\.{2,}|…)\s*$/, '.') // whisper's trailing-off ellipsis becomes a plain full stop
    .replace(/[ \t]*(?:\.{2,}|…)[ \t]+(?=\p{Lu})/gu, '. ') // stopped and restarted: a sentence break
    .replace(/[ \t]*(?:\.{2,}|…)[ \t]*/g, ' ') // mid-text ellipses are pause/chunk artefacts, never something the user said
    .replace(/[ \t\r]+/g, ' ') // line breaks stay: AI cleanup lays out lists and emails with them
    .replace(/ *\n */g, '\n')
    .trim()

// Whisper's training-data outros: it invents these on silence or noise. Removed only as whole sentences, wherever they appear.
const OUTRO = /(?:^|(?<=[.!?]\s))[^.!?]*\b(?:thanks? (?:you )?(?:so much )?for watching|see you (?:in the |next )?(?:next )?(?:video|time|one)|(?:please )?(?:like and )?subscribe|like button|(?:the |my )?youtube channel|subtitles by|transcribed by)\b[^.!?]*[.!?]*\s*/gi

const HALLUCINATIONS = [
  /^(thanks|thank you) (so much )?for watching[.!]*$/i,
  /^please subscribe[.!]*$/i,
  /^subtitles by .*$/i,
  /^\[(music|silence|blank_audio)\]$/i
]

// ---- 1. spoken commands -------------------------------------------------------
const NOT_ARTICLE = '(?<!\\b(?:a|the|new)\\s)'
const COMMANDS: [RegExp, string][] = [
  [new RegExp(`[ \\t,]*${NOT_ARTICLE}\\bnew paragraph\\b[\\s,.;:]*`, 'gi'), '\n\n'],
  [new RegExp(`[ \\t,]*${NOT_ARTICLE}\\bnew ?line\\b[\\s,.;:]*`, 'gi'), '\n'],
  [/[\s,.;:]*\bbullet point\b[\s,.;:]*/gi, '\n- '],
  [/[\s,.;:!?]*\bfull stop\b[.,;:!?]*/gi, '. '],
  [/[\s,.;:!?]*\bquestion mark\b[.,;:!?]*/gi, '? '],
  [/[\s,.;:!?]*\bexclamation (?:mark|point)\b[.,;:!?]*/gi, '! '],
  [/[\s,.;:!?]*\bsemicolon\b[.,;:!?]*/gi, '; '],
  [/[\s,.;:!?]*\bcolon\b[.,;:!?]*/gi, ': '],
  [/[\s,.;:!?]*\bcomma\b[.,;:!?]*/gi, ', '],
  [/[\s,]*\bopen (?:bracket|paren(?:thesis)?)\b[\s,.]*/gi, ' ('],
  [/[\s,.]*\bclose (?:bracket|paren(?:thesis)?)\b/gi, ')']
]
export function spokenCommands(t: string, c?: { n: number }): string {
  for (const [re, sym] of COMMANDS) t = t.replace(re, () => (c && c.n++, sym))
  return t
}

// ---- 2. spoken corrections ----------------------------------------------------
function lastSentenceEnd(s: string): number {
  let idx = -1
  for (const m of s.matchAll(/[.!?](?=\s)|\n/g)) idx = m.index!
  return idx
}
const SCRATCH = /(?<=(?:^|[,.;:!?\n])\s*)[\s,]*\b(?:scratch that|delete that|strike that)\b(?=\s*(?:[,.;:]|$)|\s+(?:I|I'm|I'll|we|let's|let|it|so|now|okay|ok|instead|actually)\b)[\s,.;:!?]*/i // starts its clause and ends it: not "scratch that itch", "please delete that, it's spam", "can you delete that?"
const FIX = /[\s,]*\b(?:(?<!\b(?:is|was|be|been|there's|it's|had|has|have|with)\s+)no,? wait(?!\s*(?:[.!?]|$)|\s+at\b)|wait,? no|sorry,? I meant?(?!\s+(?:to|it)\b)|or rather)\b(?!\s+(?:times?|list|room|period|for|until|till|while|matter|one|way|longer|more|need|idea|doubt|problems?|thanks?)\b)[\s,.;:!?]*/i
// Softer cues ("I saw a dog. Oh no, a cat."). They are also ordinary speech ("oh no, the server is down"), so they only act when a short replacement lines up with a word already said.
const FIX_SOFT = /[\s,]*\b(?:oh,? no|no,? no|oh,? sorry|sorry|oops|whoops|actually,? no|I mean)\b[\s,.;:!?]*/gi
const SOFT_MAX = 4
const NUM_RE = /^[£$€]?\d[\d,.]*(?:st|nd|rd|th|k|m|%|am|pm)?$/i
const DAYS_SET = new Set(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'april', 'june', 'july', 'august', 'september', 'october', 'november', 'december'])
const LOWER_OK = new Set(['a', 'an', 'the', 'my', 'his', 'her', 'our', 'their', 'your', 'some', 'to', 'for', 'with', 'in', 'on', 'at', 'of', 'and', 'or', 'but', 'two', 'three', 'one', 'this', 'that'])
export function corrections(t: string, c?: { n: number }): string {
  t = slotFix(restartCues(t), c)
  let m: RegExpExecArray | null
  for (let guard = 0; (m = SCRATCH.exec(t)) && guard < 50; guard++) {
    if (c) c.n++
    const before = t.slice(0, m.index).replace(/[\s,.;:!?]+$/, '')
    const end = lastSentenceEnd(before)
    const keep = end >= 0 ? before.slice(0, end + 1) : ''
    t = keep + (keep && !keep.endsWith('\n') ? ' ' : '') + t.slice(m.index + m[0].length)
  }
  for (let guard = 0; (m = FIX.exec(t)) && guard < 50; guard++) {
    if (c) c.n++
    const before = t.slice(0, m.index)
    const after = t.slice(m.index + m[0].length)
    const stop = /[.!?\n]/.exec(after)
    const repl = (stop ? after.slice(0, stop.index) : after).trim().split(/\s+/).filter(Boolean)
    while (repl.length > 1 && /^(?:actually|rather)[,]?$/i.test(repl[0])) repl.shift() // "no wait, actually Tuesday"
    const rest = stop ? after.slice(stop.index) : ''
    const cut = lastSentenceEnd(before) + 1
    const head = before.slice(0, cut)
    const words = before.slice(cut).trim().split(/\s+/).filter(Boolean)
    if (repl.length && words.length) {
      // anchor on the first replacement word ("to John, no wait, to Sarah"); otherwise swap the last word, or for a restated clause drop back to the last comma
      const a = norm(repl[0])
      let i = words.length - 1
      while (i >= 0 && norm(words[i]) !== a) i--
      const comma = repl.findIndex((w) => /,$/.test(w)) // "actually Tuesday, and I bought milk" restates one word, not a clause
      if (i < 0 && (comma < 0 ? repl.length : comma + 1) >= 3) i = words.findLastIndex((w) => /[,;:]$/.test(w)) + 1
      words.splice(i >= 0 ? i : words.length - 1)
    }
    const sentence = [...words, ...repl].join(' ')
    t = head + (head && !/\s$/.test(head) && sentence ? ' ' : '') + sentence + rest
  }
  // soft cues: replace from the last matching word of the sentence before; leave the text alone if nothing lines up
  let pos = 0
  for (let guard = 0; guard < 50; guard++) {
    FIX_SOFT.lastIndex = pos
    m = FIX_SOFT.exec(t)
    if (!m) break
    const before = t.slice(0, m.index)
    const after = t.slice(m.index + m[0].length)
    const stop = /[.!?\n]/.exec(after)
    const repl = (stop ? after.slice(0, stop.index) : after).trim().split(/\s+/).filter(Boolean)
    const rest = stop ? after.slice(stop.index) : ''
    const cut = lastSentenceEnd(before) + 1
    const words = before.slice(cut).trim().split(/\s+/).filter(Boolean)
    const a = repl.length ? norm(repl[0]) : ''
    const iMean = /^[\s,]*I mean/i.test(m[0])
    // "I mean" is also a filler ("it was good I mean really good"): it only corrects after a comma or a full stop
    if (iMean && !m[0].includes(',') && !/([.!?;]|\bno)$/i.test(before)) {
      pos = m.index + m[0].length
      continue
    }
    let i = words.length - 1
    while (i >= 0 && norm(words[i]) !== a) i--
    // restating: a longer replacement is fine when it swaps a span of about the same length ("I've written X. Sorry, I've spoken Y")
    if (i >= 0 && repl.length > SOFT_MAX && words.length - i < repl.length - 2) i = -1
    if (i >= 0 && i === words.length - 1 && repl.length > 1 && norm(repl[0]) === norm(words[i]) && iMean) i = -1 // "turned 18, I mean 18 is a big deal" repeats the word, changes nothing
    // "It was Monday, I mean it was hard": after "I mean" the first changed word must be the same kind of slot (day, number, name) as the one it replaces
    if (i >= 0 && iMean && !/\bno$/i.test(before)) { // "no I mean ..." is an explicit correction
      let k = 0
      while (k < repl.length && i + k < words.length && norm(repl[k]) === norm(words[i + k])) k++
      if (k < repl.length && i + k < words.length) {
        const kind = slotKind(repl[k], true)
        if (!kind || kind !== slotKind(words[i + k], i + k > 0)) i = -1
      }
    }
    if (i < 0 && repl.length >= 2 && repl.length <= 5 && words.length) {
      // same ending: "what Whisper's heard. I mean, Murmur has heard" swaps the word before the shared ending
      let s = 0
      while (s < repl.length - 1 && s < words.length && norm(repl[repl.length - 1 - s]) === norm(words[words.length - 1 - s])) s++
      if (s >= 1 && repl.length - s <= 3 && (!iMean || repl.length - s >= 2) && words.length - s - 1 >= 0) i = words.length - s - 1
    }
    // an unfinished fragment ("...with me. Dear, I mean, sincerely from JD") is replaced whole; not after a bare "sorry" ("I'm sorry, I can't come")
    if (i < 0 && words.length && words.length <= 2 && repl.length <= 6 && !/^[\s,]*sorry/i.test(m[0]) && (/^\s*,/.test(m[0]) || !/[.!?]$/.test(words[words.length - 1]))) i = 0
    // "Tuesday, I mean Wednesday" / "20 pounds, I mean 30": a lone word with nothing in common is swapped only for the same kind of word
    if (i < 0 && /^[\s,]*(?:I mean|actually)/i.test(m[0]) && repl.length === 1 && words.length > 1) {
      const j = NUM_RE.test(repl[0]) ? words.findLastIndex((w) => NUM_RE.test(w)) : -1
      const last = words[words.length - 1]
      if (j >= 0) {
        words[j] = repl[0] // in place: "It costs 20 pounds, I mean 30." -> "It costs 30 pounds."
        if (c) c.n++
        const head = before.slice(0, cut)
        const sentence = words.join(' ')
        t = head + (head && !/\s$/.test(head) ? ' ' : '') + sentence + rest
        pos = head.length
        continue
      }
      const day = (w: string) => DAYS_SET.has(w.toLowerCase())
      if ((day(last) && day(repl[0])) || (/^\p{Lu}/u.test(last) && /^\p{Lu}/u.test(repl[0]) && words.length > 1 && !/^(?:I|I'm|I'll|I've)$/.test(last))) i = words.length - 1
    }
    if (!repl.length || repl.length > 8 || !words.length || i < 0) {
      pos = m.index + m[0].length
      continue
    }
    if (c) c.n++
    words.splice(i)
    if (words.length && LOWER_OK.has(a)) repl[0] = repl[0].toLowerCase() // "Oh no. A cat." -> mid-sentence "a cat"
    const head = before.slice(0, cut)
    const sentence = [...words, ...repl].join(' ')
    t = head + (head && !/\s$/.test(head) && sentence ? ' ' : '') + sentence + rest
    pos = head.length
  }
  return restated(itWas(t, c), c).replace(/(?<!\b(?:what|that|this|if|you|do|did|does|exactly|know))(?<=[\p{L}\p{N}]) +\bI mean\b(?=\s*,)/giu, () => (c && c.n++, '')) // "to the dog I mean, and" -> "to the dog, and"
}

// "we should, uh, no. What I mean is we should..." / "..., let me rephrase, ..." / "..., correction, ...": read as "no wait" (FIX anchors or drops the clause).
// "what I mean is" only after "no"/"sorry" ("Well what I mean is...", "I know what I mean" are plain speech); the others only after a comma.
const restartCues = (t: string): string =>
  t
    .replace(/[\s,]*\b(?:no|sorry)[.,!]?\s+what I mean is\b[\s,:]*/gi, ', no wait, ')
    .replace(/,\s*(?:let me rephrase(?: that)?|correction)\s*[,:.]\s*/gi, ', no wait, ')

// Same-slot corrections: "on Monday, actually no, Tuesday" -> "on Tuesday"; "on Tuesday, scratch that, send it Wednesday morning" -> "on Wednesday morning".
// The replacement (up to the next comma) minus words restating the sentence start must begin with a day, time, number or name,
// and the sentence must already hold one of the same kind: that one is swapped in place. Anything else is left to the rules below.
const SLOT_CUE = /[\s,]*\b(?:no,? wait|wait,? no|actually,? no|no,? I mean|sorry,? I meant?|I mean|or rather|scratch that|strike that|delete that|oh,? sorry|no,? sorry|sorry|(?:actually,? )?make that|(?<=,\s*)no(?=\s))\b[\s,.;:!?]*/gi
const TIME_RE = /^\d{1,2}(?:[:.]\d{2})?(?:am|pm)?$|^(?:noon|midday|midnight)$/i
const SLOT_TAIL = new Set(['morning', 'afternoon', 'evening', 'night', 'lunchtime', 'am', 'pm', "o'clock", 'pounds', 'dollars', 'euros', 'percent'])
function slotKind(w: string, mid: boolean): string {
  const x = w.replace(/[,.;:!?]+$/, '')
  if (DAYS_SET.has(x.toLowerCase()) || /^(?:today|tomorrow|tonight)$/i.test(x)) return 'day'
  if (NUM_RE.test(x) || TIME_RE.test(x)) return 'num'
  return mid && /^\p{Lu}\p{Ll}+$/u.test(x) && !COMMON_WORDS.has(x.toLowerCase()) ? 'name' : ''
}
function slotFix(t: string, c?: { n: number }): string {
  let pos = 0
  for (let guard = 0; guard < 50; guard++) {
    SLOT_CUE.lastIndex = pos
    const m = SLOT_CUE.exec(t)
    if (!m) break
    pos = m.index + m[0].length
    const before = t.slice(0, m.index)
    const after = t.slice(pos)
    const stop = /[,.](?!\d)|[!?\n]/.exec(after) // "£2,449" and "9.30am" are one word
    const repl = (stop ? after.slice(0, stop.index) : after).trim().split(/\s+/).filter(Boolean)
    const cut = lastSentenceEnd(before) + 1
    const midSentence = !/[.!?]\s*$/.test(before)
    const words = before.slice(cut).trim().replace(/[.!?]+$/, '').split(/\s+/).filter(Boolean)
    const lead = /^(?:actually|rather)$/i.test(repl[0] ?? '') ? 1 : 0 // "no wait, actually Tuesday"
    let k = 0
    while (lead + k < repl.length - 1 && k < words.length && norm(repl[lead + k]) === norm(words[k])) k++ // "send it" restates the start
    const rep = repl.slice(lead + k)
    const kind = rep.length ? slotKind(rep[0], true) : ''
    const tail = rep.slice(1)
    const j = kind ? words.findLastIndex((w, i) => slotKind(w, i > 0) === kind) : -1
    const aligned = j >= 0 && tail.length > 0 && tail.every((w, i) => norm(w) === norm(words[j + 1 + i] ?? ''))
    // "to £1,999, no £2,449 per year or ...": mid-sentence, a number or day ending the clause is replaced and the rest carries on
    if (!midSentence && stop && /,/.test(stop[0])) continue // "I emailed Priya. Sorry, Sam, I forgot.": a new sentence must be the whole correction
    // "40, no 40 is too much" / "Monday, no Tuesday was the release": a repeat, or a slot that starts a new clause, is no correction
    if (j >= 0 && norm(rep[0]) === norm(words[j])) continue
    const carry = !aligned && midSentence && kind !== 'name' && j === words.length - 1 && (rep.length === 1 || SLOT_TAIL.has((rep[1] ?? '').toLowerCase()) || /^(?:per|a|an|each|or|and|to|at|for|so|because|then|with|by|before|after|from|until|till|instead)$/i.test(rep[1] ?? '')) // "meet on Tuesday no wait Wednesday to finalise it": the sentence carries on after the swapped day
    if (/^[\s]*(?:scratch|strike|delete) that/i.test(m[0]) && before.trim() && !/[.!?;:]\s*$/.test(before)) continue // "keep Friday and delete that Monday file": the cue must start its clause
    if (kind === 'name' && stop?.[0] === ',' && !/,\s*$/.test(m[0])) continue // "I emailed John, sorry Dave, I'll do yours next" talks to Dave
    if (j < 0 || (!carry && (rep.length > 3 || (kind === 'name' && rep.length > 1) || (!aligned && !tail.every((w) => SLOT_TAIL.has(w.toLowerCase())))))) continue
    if (c) c.n++
    const punct = /[,;:]*$/.exec(words[j + (aligned ? tail.length : 0)])![0]
    words.splice(j, aligned ? rep.length : 1, ...rep.slice(0, -1), rep[rep.length - 1] + (carry ? '' : punct))
    const head = before.slice(0, cut)
    t = head + (head && !/\s$/.test(head) ? ' ' : '') + words.join(' ') + (stop ? after.slice(stop.index) : '')
    pos = head.length
  }
  return t
}

// "...from the supermarket. No, actually, it was a store in Sainsbury's." / "It wasn't a shop, it was a supermarket."
// The place or thing after the last preposition of the sentence before is swapped for what "it was". Needs a correction cue or a
// "wasn't X, it was" contrast, so plain sentences like "It was great." are left alone.
const IT_WAS = /(?:^|(?<=[.!?]\s+)|(?<=\s))((?:no,?\s+|actually,?\s+|in fact,?\s+|sorry,?\s+|wait,?\s+|oh,?\s+)*)(it\s+(?:actually\s+)?(?:wasn'?t|was not|isn'?t|is not)\s+(?:even\s+|actually\s+|really\s+)*[^,.!?]{1,40}?,\s*)?it(?:'s|\s+was|\s+is)\s+(?:actually\s+)?([^.!?\n]+)[.!?]?/gi
const PREP = /^(.*\b)(from|at|in|into|to|on|with|by|for|near)\s+[^,.!?\n]*$/i // greedy prefix = the LAST preposition
function itWas(t: string, c?: { n: number }): string {
  for (let guard = 0; guard < 10; guard++) {
    let changed = false
    IT_WAS.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = IT_WAS.exec(t))) {
      // an explicit contrast only: "wasn't X, it was Y", or "no, it was" + a noun or slot ("No, it was fine." / "actually it was worth it" are answers)
      let before = t.slice(0, m.index).replace(/[\s.!?,]+$/, '')
      before = before.replace(/(?:,?\s+(?:and|but|so|then))?\s+I$/i, '') // cut-off "...and I" before the correction
      const end = lastSentenceEnd(before + ' ') + 1
      const sentence = before.slice(end)
      const p = PREP.exec(sentence)
      if (!p) continue
      // an explicit contrast only: "wasn't X, it was Y", or "no, it was" + the same kind of thing ("the supermarket" -> "a store"); "No, it was fine." / "actually it was worth it" are answers
      const kindOf = (s: string) => { const w = s.trim().split(/\s+/)[0] ?? ''; return /^(?:a|an|the|my|our|your|his|her|their|some|this|that)$/i.test(w) ? 'det' : slotKind(w, true) }
      if (!m[2] && !(/\bno\b/i.test(m[1]) && kindOf(m[3]) && kindOf(m[3]) === kindOf(sentence.slice(p[1].length + p[2].length)))) continue
      if (c) c.n++
      const fixed = p[1] + p[2] + ' ' + m[3].trim()
      const after = t.slice(m.index + m[0].length)
      t = before.slice(0, end) + fixed + '.' + (after.trim() ? ' ' + after.trimStart() : '')
      changed = true
      break
    }
    if (!changed) break
  }
  return t
}

// "I'm going to give that stick and a dog, I'm going to give that stick to the dog\": a clause restarted with the same 3+ words replaces the first try
const LEAD = /^(?:then|and|so|but|also)\s+/i
function restated(t: string, c?: { n: number }): string {
  return t.replace(/[^.!?\n]+/g, (sentence) => {
    const parts = sentence.split(COMMA)
    for (let k = 0; k < parts.length - 1; k++) {
      const lead = LEAD.exec(parts[k].trim())?.[0] ?? ''
      const a = parts[k].trim().slice(lead.length).split(/\s+/).map(norm)
      const b = parts[k + 1].trim().replace(LEAD, '').split(/\s+/).map(norm)
      let n = 0
      while (n < a.length && n < b.length && a[n] && a[n] === b[n]) n++
      const c2 = parts[k + 2]?.trim().replace(LEAD, '').split(/\s+/).map(norm) ?? []
      const list = c2.length >= n && a.slice(0, n).every((w, i) => w === c2[i]) // "I bought a dog, I bought a cat, I bought..." is a list, not a restart
      if (n >= 4 && !list) {
        if (c) c.n++
        const lead0 = /^\s*/.exec(parts[k])![0]
        parts.splice(k, 2, lead0 + lead + parts[k + 1].trim())
        k--
      }
    }
    return parts.join(', ')
  })
}

// ---- 3. fillers ---------------------------------------------------------------
// commas Whisper puts around a filler are pause artefacts: they go with it ("we should, uh, meet" -> "we should meet")
const FILLER = /(?:,\s*)?(?<![\p{L}'’-])(?:u+m+|u+h+m*|e+r+m+|e+r|a+h+|h+m+|m{2,})(?![\p{L}'’-])(?:\s*,)?/giu
const KEEP_FILLER = /E+R+M*/ // capital-R "ER" is the hospital ward; "er", "Er," and "erm" are fillers
const SOFT_FILLER = /,\s*(?:you know|like|I mean|sort of|kind of)\s*,/gi
const STUTTER = /(?<![\p{L}'’])([\p{L}'’]+)(?:\s+\1)+(?![\p{L}'’])/giu
const KEEP_REPEAT = new Set(['that', 'had', 'is', 'very', 'really', 'so', 'no', 'bye', 'ha', 'yes', 'yeah', 'well', 'now', 'go', 'there'])
// Spoken padding that is never content: ", like," / ", you know," between commas, a leading "basically," / "like," with its comma, a doubled "kind of kind of".
// Always on, even with rewrite off (offline must read clean), so only the pause-marked forms go: "I like bread", "it looks like",
// "you know what I mean?", "Basically the plan works." (no comma: it carries meaning) and ", like, three words" (before an amount it means "about") stay.
const AMOUNT = '\\d|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|a (?:few|couple|dozen|hundred|thousand)|half|hundreds|thousands'
export function speechFillers(t: string, c?: { n: number }): string {
  const hit = (r: string) => (c && c.n++, r)
  return t
    .replace(new RegExp(`,\\s*(?:like|you know|basically|literally)\\s*,(?!\\s*(?:${AMOUNT})\\b)`, 'gi'), () => hit(','))
    .replace(/(^|[.!?]\s+|\bso\s+)(?:basically|like),\s+/gi, (_, a: string) => hit(a))
    .replace(/(?<![\p{L}'’])(kind of|sort of|you know|I mean|I think)(?:[\s,]+\1)+(?![\p{L}'’])/giu, (_, w: string) => hit(w))
}

export function fillers(t: string, c?: { n: number }, rewrite = true): string {
  const hit = (r: string) => (c && c.n++, r)
  t = t.replace(FILLER, (m, off: number, all: string) => KEEP_FILLER.test(m) ? m : hit(/^,.*,$/s.test(m) && /\b(?:hi|hello|hey|dear)\s+[\p{L}'’-]+$/iu.test(all.slice(0, off)) ? ',' : '')) // "Hi Sarah, um, thanks" keeps the greeting comma
  return rewrite ? t.replace(SOFT_FILLER, () => hit(',')).replace(STUTTER, (m, w: string) => (KEEP_REPEAT.has(w.toLowerCase()) ? m : hit(w))) : t
}

// ---- 4. dictionary + vocabulary ---------------------------------------------
export function dictionary(t: string, replacements: Replacement[], vocabulary: string[], c?: { n: number }): string {
  for (const r of replacements) if (r.from.trim()) t = t.replace(phraseRe(r.from), (m) => (c && m !== r.to && c.n++, r.to))
  for (const v of vocabulary) if (v.trim()) t = t.replace(phraseRe(v), (m, off: number, all: string) => (inLink(all, off, off + m.length) ? m : (c && m !== v.trim() && c.n++, v.trim())))
  return t
}

// Built-in casing of common tech terms, whole words only, never inside a URL or path. Runs before the user's dictionary, so their entries win.
// a space is allowed only where whisper splits the word ("git hub", "chat GPT"); never "I phone" or "open AI"
const TECH = ['git ?hub', 'API', 'npm', 'JSON', 'URL', 'iPhone', 'mac ?OS', 'YouTube', 'chat ?GPT', 'OpenAI', 'java ?script', 'type ?script', 'wi[ -]?fi', 'PDF', 'CSV', 'SQL', 'HTML', 'CSS', 'USB', 'AI']
const TECH_TO = ['GitHub', 'API', 'npm', 'JSON', 'URL', 'iPhone', 'macOS', 'YouTube', 'ChatGPT', 'OpenAI', 'JavaScript', 'TypeScript', 'Wi-Fi', 'PDF', 'CSV', 'SQL', 'HTML', 'CSS', 'USB', 'AI']
const TECH_RE = TECH.map((p, i) => [new RegExp(`${B}${p}${E}`, 'giu'), TECH_TO[i]] as const)
// ".env" only next to file/key/install/run words
const DOT_ENV = /(?<![\p{L}\p{N}.])(?:\.|dot\s+)(?:emv|env|nv|enve)(?![\p{L}\p{N}])(?:(?=[^.!?\n]{0,30}\b(?:file|files|install|key|keys|run|variables?|config|secrets?)\b)|(?<=\b(?:file|install|key|keys|run|edit|open|the|your|my|in)\s+\S+))/giu
export function techTerms(t: string, c?: { n: number }): string {
  for (const [re, to] of TECH_RE) t = t.replace(re, (m: string, off: number, all: string) => (m === to || inLink(all, off, off + m.length) ? m : (c && c.n++, to)))
  t = t.replace(/\b(?:nmp|mpm)(?=\s+(?:install|i|run|start|test|update|ci)\b)/gi, () => (c && c.n++, 'npm'))
  return t.replace(DOT_ENV, (m) => (m === '.env' ? m : (c && c.n++, '.env')))
}

// "j.test at gmail.com" -> "j.test@gmail.com", "gmail dot com" -> "gmail.com", "adorasty.co.uk slash pricing" -> "adorasty.co.uk/pricing".
// "at" only joins a real address shape: a known mail host, or a local part with a dot, digit or underscore. "returned to 429" -> "returned a 429".
const TLD = '(?:com|co\\.uk|co|uk|org|net|io|ai|dev|app|me|ie|eu)'
export function spokenAddresses(t: string): string {
  return t
    .replace(new RegExp(`\\b([a-z0-9-]+) dot (${TLD})\\b`, 'gi'), (m, a: string, b: string) => (COMMON_WORDS.has(a.toLowerCase()) ? m : `${a}.${b}`)) // not "the dot com era"
    .replace(new RegExp(`(?<![\\w.@])([a-z0-9._+-]+) at ([a-z0-9-]+\\.${TLD}(?:\\.[a-z]{2})?)\\b`, 'gi'), (m, local: string, host: string) =>
      /[._\d]/.test(local) || (!COMMON_WORDS.has(local.toLowerCase()) && /^(?:gmail|googlemail|outlook|hotmail|live|yahoo|icloud|proton(?:mail)?|me)\./i.test(host)) ? `${local}@${host}` : m)
    .replace(new RegExp(`\\b([a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.${TLD}(?:/[\\w-]+)*) slash ([\\w-]+)`, 'gi'), '$1/$2')
    .replace(/(\b(?:api|server|request|endpoint|call)\b[^.!?\n]{0,30}?\b(?:returned|returns|threw|throws)) to (?=[1-5]\d\d\b)/gi, '$1 a ')
    .replace(/(\b(?:max(?:imum)?|up to|retry|retries|attempts?)\s+(?:of\s+)?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+)tribes\b/gi, '$1tries') // misheard "max 5 tries"
    // "£20 a month which is 17% cheaper": "which is/means..." after an amount (money, %, unit) adds a remark, so it takes a comma; a bare number ("the 2 which you like", "in 2024 which") is left alone
    .replace(/((?:[£$€]\d[\d,.]*[km]?|\b\d[\d,.]*\s*(?:%|percent\b|pounds\b|dollars\b|euros\b))(?:\s+(?:a|an|per|each)\s+(?:month|year|week|day|hour|user|seat))?) which (?=(?:is|means|works out|saves|comes to)\b)/gi, '$1, which ')
}

// Without AI, a very long run with no sentence end (> 40 words) gets a full stop before a strong restart cue only. Nothing else is guessed.
export function splitLongRuns(t: string): string {
  return t.replace(/[^.!?\n]+/g, (run) => {
    if ((run.match(/\S+/g) ?? []).length <= 40) return run
    let since = 0
    return run.replace(/(\S+)(\s+)|\S+$/g, (m, w: string, sp: string, off: number) => {
      since++
      const next = run.slice(off + m.length)
      if (w && since >= 8 && /^(?:and then I|so yeah|but then)\b/i.test(next)) return (since = 0, w.replace(/[,;:]+$/, '') + '.' + sp)
      return m
    })
  })
}

// Near-miss spellings of known terms ("cypher" -> "Cipher", "jay deep" -> "Jaideep", "add rosity" -> "Adrosity"). Very conservative:
// when in doubt the words are left alone. The Replacements table stays the reliable path.
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}]/gu, '')
/** Rough sound-alike key: ph=f, ck=k, soft c=s, z=s, y=i, doubled letters collapsed, vowels after the first letter dropped. */
export function phoneticKey(w: string): string {
  const k = w.toLowerCase().replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/[cq]/g, 'k').replace(/[zx]/g, 's').replace(/y/g, 'i').replace(/(.)\1+/gu, '$1')
  return k[0] + k.slice(1).replace(/[aeiou]+/g, '')
}
function editDist(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}
function within1(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  if (i === a.length || i === b.length) return true // equal, or one extra letter at the end
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)
}
/** Inside a URL, path, email, hashtag or hyphenated/dotted compound: never recase. */
function inLink(t: string, s: number, e: number): boolean {
  const p = t[s - 1] ?? ''
  const n = t[e] ?? ''
  const letter = (c?: string) => !!c && /[\p{L}\p{N}]/u.test(c)
  return /[/@\\_:#]/.test(p) || (/[.-]/.test(p) && letter(t[s - 2])) || /[/@\\_']/.test(n) || (/[.-]/.test(n) && letter(t[e + 1]))
}
interface Fz { term: string; n: string; pk: string }
let fzCache: { key: string; by: Map<string, Fz[]> } = { key: '', by: new Map() }
const fuzzyIndex = (terms: string[]): Map<string, Fz[]> => {
  const key = terms.join('\u0001')
  if (fzCache.key !== key) {
    const by = new Map<string, Fz[]>()
    const seen = new Set<string>()
    const near = [...COMMON_WORDS]
    for (const raw of terms) {
      const term = raw.trim()
      const n = letters(term)
      if (n.length < 5 || seen.has(n) || !/^[\p{L}\p{N}' -]+$/u.test(term) || !(/\p{Lu}/u.test(term) || /\s/.test(term))) continue
      seen.add(n)
      if (near.some((w) => within1(w, n))) continue // too close to an ordinary word to guess
      const k = n[0] + n.length
      by.set(k, [...(by.get(k) ?? []), { term, n, pk: phoneticKey(n) }])
    }
    fzCache = { key, by }
  }
  return fzCache.by
}
const SENTENCE_START = /(?:^|[.!?\n]\s*)$/
export function fuzzyDictionary(t: string, terms: string[], c?: { n: number }): string {
  const by = fuzzyIndex(terms)
  if (!by.size) return t
  const toks = [...t.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ s: m[0], i: m.index!, e: m.index! + m[0].length }))
  let out = ''
  let at = 0
  for (let i = 0; i < toks.length; ) {
    let best: { f: Fz; d: number; n: number } | null = null
    for (let n = 1; n <= Math.min(3, toks.length - i); n++) {
      const span = toks.slice(i, i + n)
      if (!span.every((x) => /^\p{L}+$/u.test(x.s)) || span.some((x, k) => k && !/^[ \t-]+$/.test(t.slice(span[k - 1].e, x.i)))) continue
      const heard = span.map((x) => x.s).join('')
      const g = heard.toLowerCase()
      if (g.length < 4 || span.some((x) => COMMON_WORDS.has(x.s.toLowerCase()) && (n === 1 || x.s.length < 3))) continue // a joined span may hold a longer common word ("add rosity"), never a 1-2 letter function word
      const pk = phoneticKey(g) // once per span, not per term
      const start = span[0].i
      const end = span[n - 1].e
      const link = inLink(t, start, end)
      const odd = /^\p{Lu}/u.test(span[0].s) && !SENTENCE_START.test(t.slice(0, start)) // a different proper noun
      for (let len = g.length - 2; len <= g.length + 2; len++) {
        for (const f of by.get(g[0] + len) ?? []) {
          const max = f.n.length < 8 ? 1 : 2
          const exact = g === f.n
          if (link || (!exact && (odd || g.startsWith(f.n) || f.n.startsWith(g)))) continue // inflections and stems ("striped", "strip") are other words
          const d = exact ? 0 : editDist(g, f.n, max)
          if (!exact && (d > max || pk !== f.pk || (n > 1 && (f.n.length < 6 || Math.abs(g.length - f.n.length) > 1)))) continue // split words must sound the same joined ("purely male" = Purelymail, "purely made" is not)
          if (!best || d < best.d) best = { f, d, n } // lowest distance, fewer words on a tie (n ascends)
        }
      }
    }
    if (!best) {
      i++
      continue
    }
    const start = toks[i].i
    const end = toks[i + best.n - 1].e
    if (t.slice(start, end) !== best.f.term) {
      out += t.slice(at, start) + best.f.term
      at = end
      if (c) c.n++
    }
    i += best.n
  }
  return out + t.slice(at)
}

// ---- 5. custom rules ----------------------------------------------------------
export function customRules(t: string, rules: CustomRule[], c?: { n: number }): string {
  for (const r of rules) {
    if (!r.find) continue
    if (!r.regex) {
      t = t.replace(phraseRe(r.find), () => (c && c.n++, r.replace))
      continue
    }
    try {
      const re = new RegExp(r.find, 'gu')
      if (c) c.n += [...t.matchAll(re)].length
      t = t.replace(re, r.replace)
    } catch {
      /* invalid user regex: rule skipped */
    }
  }
  return t
}

// ---- 6. tidy ------------------------------------------------------------------
// weekdays and months are always capitalised; 'may' and 'march' are also ordinary words so they stay
const DAYS = /(?<![\p{L}\p{N}'’])(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|april|june|july|august|september|october|november|december)(?![\p{L}\p{N}'’])/giu
export function tidy(t: string, english: boolean): string {
  t = t
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/ +([,;:!?)]|\.(?![\p{L}\p{N}]))/gu, '$1') // " .env" / " .gitignore" keep their space
    .replace(/\( +/g, '(')
    .replace(/,+/g, ',')
    .replace(/[,;:]+([.!?])/g, '$1')
    .replace(/([.!?])[,;:]+/g, '$1')
    .replace(/([,;!?])(?=\p{L})/gu, '$1 ')
    .replace(/(^|[.!?] |\n)[ ,;:]+/g, '$1')
  if (english) t = t.replace(/(?<![\p{L}\p{N}'’])i(?=[\s,.;:!?'’]|$)/gu, 'I')
  if (english) t = t.replace(DAYS, (w) => w[0].toUpperCase() + w.slice(1))
  if (english) t = t.replace(/(?<![\p{L}\p{N}£$€.,])(1[0-2]|0?[1-9])\.([0-5]\d) ?([ap]m)\b/giu, '$1:$2$3') // whisper writes "4.15pm": a clock time
  if (english) t = t.replace(/(?<=(?:[£$€]\d[\d,.]*|\d (?:pounds|dollars|euros)|\b(?:including|plus|excluding|ex|inc|add|no))[ ,]+)VAD\b/gi, (m) => (m === 'VAD' ? 'VAT' : m)) // misheard tax, only where money talk makes it certain
  return t.replace(/(^|[.!?] +|\n(?:- )?)(\p{Ll})/gu, (_, a: string, b: string) => a + b.toUpperCase()).trim()
}

// ---- 7. style -----------------------------------------------------------------
const PRON = /\b(I|you|we|they|he|she|it|that|there|what|who|where|here)['’](m|re|ve|ll|d|s)\b/gi
const FULL: Record<string, string> = { m: 'am', re: 'are', ve: 'have', ll: 'will', d: 'would', s: 'is' }
export function applyStyle(t: string, style: Style, english: boolean, vocabulary: string[]): string {
  if (style === 'formal' && english) {
    t = t
      .replace(/\b(can)['’]t\b/gi, '$1not')
      .replace(/\b(w)on['’]t\b/gi, (_, w: string) => (w === 'W' ? 'Will not' : 'will not'))
      .replace(/\b(sh)an['’]t\b/gi, '$1all not')
      .replace(/\b(\p{L}+)n['’]t\b/giu, '$1 not')
      .replace(/\b(l)et['’]s\b/gi, '$1et us')
      .replace(PRON, (m, p: string, c: string) =>
        c.toLowerCase() === 's' && /^(i|you|we|they)$/i.test(p) ? m : `${p} ${FULL[c.toLowerCase()]}`
      )
  }
  if (style === 'casual' || style === 'veryCasual') {
    if (!t.includes('\n') && !/[.!?] /.test(t)) t = t.replace(/(?<!\.)\.$/, '')
  }
  if (style === 'veryCasual') {
    const first = /^[\p{L}'’]+/u.exec(t)?.[0]
    const vocab = new Set(vocabulary.map((v) => v.toLowerCase()))
    if (first && first !== 'I' && !/^I['’]/.test(first) && !vocab.has(first.toLowerCase()) && first.slice(1) === first.slice(1).toLowerCase())
      t = t[0].toLowerCase() + t.slice(1)
  }
  return t
}

export function resolveStyle(styles: Settings['styles'], exe: string, title = ''): Style {
  return styles[categoryOf(exe, title)]
}

// ---- pipeline -----------------------------------------------------------------
export interface CleanupStats {
  fillersRemoved: number; correctionsApplied: number; dictionaryFixes: number; spellingFixes: number
  commands: number; snippets: number; customRules: number; wordsChanged: number
}
const words = (t: string) => t.match(/[\p{L}\p{N}'’-]+/gu) ?? []
const NONE = (): CleanupStats => ({ fillersRemoved: 0, correctionsApplied: 0, dictionaryFixes: 0, spellingFixes: 0, commands: 0, snippets: 0, customRules: 0, wordsChanged: 0 })

/** Same text as cleanup(), plus how many fixes each stage made (all deterministic). */
export function cleanupWithStats(raw: string, o: CleanupOptions): { text: string; stats: CleanupStats } {
  const stats = NONE()
  let t = stripTags(raw).replace(OUTRO, '').trim()
  if (!t || HALLUCINATIONS.some((h) => h.test(t))) return { text: '', stats }
  const english = !o.language || /^en/i.test(o.language)
  // one-word replacement targets ("cypher" -> "Cipher") are known spellings too: whisper's lowercase "cipher" gets their case
  o = { ...o, vocabulary: [...o.vocabulary, ...o.replacements.map((r) => r.to.trim()).filter((w) => /^[\p{L}\p{N}'’-]+$/u.test(w) && /\p{Lu}/u.test(w))] }
  const whole = norm(t)
  const exact = o.snippets.find((s) => s.trigger.trim() && norm(s.trigger) === whole)
  if (exact) return { text: exact.text, stats: { ...stats, snippets: 1 } }

  const c = { cmd: { n: 0 }, cor: { n: 0 }, fil: { n: 0 }, dic: { n: 0 }, rul: { n: 0 } }
  if (english) t = speechFillers(fillers(corrections(spokenCommands(t, c.cmd), c.cor), c.fil, !!o.rewrite), c.fil)
  if (english) t = techTerms(spokenAddresses(t), c.dic)
  t = dictionary(t, o.replacements, o.vocabulary, c.dic)
  if (english) t = fuzzyDictionary(t, [...o.vocabulary, o.name ?? ''], c.dic)
  if (english && o.british && o.rewrite) {
    const before = words(t)
    t = toBritish(t)
    const after = words(t)
    stats.spellingFixes = before.length === after.length ? before.filter((w, i) => w !== after[i]).length : 0
  }
  t = customRules(t, o.customRules, c.rul)
  const held: string[] = []
  for (const s of o.snippets)
    if (s.trigger.trim()) t = t.replace(phraseRe(s.trigger), () => (stats.snippets++, `${held.push(s.text) - 1}`))
  t = applyStyle(tidy(english ? splitLongRuns(t) : t, english), o.style, english, o.vocabulary)
  if (english && o.email) t = emailLayout(t, o.name)
  if (english && o.lists) t = autoList(t)
  Object.assign(stats, { commands: c.cmd.n, correctionsApplied: c.cor.n, fillersRemoved: c.fil.n, dictionaryFixes: c.dic.n, customRules: c.rul.n })
  stats.wordsChanged = stats.correctionsApplied + stats.dictionaryFixes + stats.spellingFixes + stats.customRules
  return { text: t.replace(/(\d+)/g, (_, i: string) => held[Number(i)]), stats }
}

export const cleanup = (raw: string, o: CleanupOptions): string => cleanupWithStats(raw, o).text
