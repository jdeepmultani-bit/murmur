import { describe, expect, it } from 'vitest'
import { mergeSnippets, parseSnippetNote } from './vaultSnippets'

describe('vault snippets', () => {
  it('reads ## triggers, multi-line text, code blocks, skips frontmatter and empties', () => {
    const md = '---\ntags: x\n---\n# Murmur Snippets\nintro\n\n## my calendar link\nhttps://cal.com/jd\n\n## sign off\nKind regards,\nJaideep\n\n## empty\n\n## code\n```\n  keep  spaces\n```\n'
    expect(parseSnippetNote(md)).toEqual([
      { trigger: 'my calendar link', text: 'https://cal.com/jd' },
      { trigger: 'sign off', text: 'Kind regards,\nJaideep' },
      { trigger: 'code', text: '  keep  spaces' }
    ])
  })
  it('own snippets win on the same trigger', () => {
    expect(mergeSnippets([{ trigger: 'Sign off', text: 'a' }], [{ trigger: 'sign off', text: 'b' }, { trigger: 'x', text: 'c' }])).toEqual([
      { trigger: 'Sign off', text: 'a' },
      { trigger: 'x', text: 'c' }
    ])
  })
})
