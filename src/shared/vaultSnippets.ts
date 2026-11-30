// Snippets kept in an Obsidian note ("Murmur Snippets.md"): each "## heading" is the trigger phrase, the text under it is typed.
import type { Snippet } from './types'

export const SNIPPET_NOTE = 'murmur snippets'

export function parseSnippetNote(md: string): Snippet[] {
  const body = md.replace(/^﻿?---\r?\n[\s\S]*?\r?\n---\r?\n/, '') // frontmatter
  const out: Snippet[] = []
  for (const part of body.split(/^##[ \t]+/m).slice(1)) {
    const nl = part.indexOf('\n')
    const trigger = (nl < 0 ? part : part.slice(0, nl)).trim()
    let text = nl < 0 ? '' : part.slice(nl + 1).replace(/^\s*\n|\s+$/g, '')
    const fence = text.match(/^```[^\n]*\n([\s\S]*?)\n```$/) // a code block is typed exactly as written inside it
    if (fence) text = fence[1]
    if (trigger && text) out.push({ trigger, text })
  }
  return out
}

/** Your own snippets win over vault ones with the same trigger. */
export function mergeSnippets(own: Snippet[], vault: Snippet[]): Snippet[] {
  const key = (s: Snippet) => s.trigger.trim().toLowerCase()
  const have = new Set(own.map(key))
  return [...own, ...vault.filter((s) => !have.has(key(s)))]
}
