import { describe, expect, it } from 'vitest'
import { activeVaultTerms, buildPrompt, TermCollector } from './vaultTerms'

const run = (notes: [string, string][]) => {
  const c = new TermCollector()
  for (const [t, x] of notes) c.add(t, x)
  return c.result()
}

describe('vault terms', () => {
  it('keeps names, acronyms, camelcase and digit words', () => {
    const r = run([['Cipher', 'We use GitHub and an iPhone with GTA6. The GHL account is on Murmur. Book My Dives is a client.']])
    for (const t of ['GitHub', 'iPhone', 'GTA6', 'GHL', 'Murmur']) expect(r).toContain(t)
  })
  it('never forces ordinary words', () => {
    const r = run([['Notes', 'Today we met. The plan is OK. Time to go. I think it is A good plan. Tuesday and March.'], ['Other', 'the plan and time']])
    for (const t of ['Today', 'The', 'Plan', 'OK', 'Time', 'I', 'A', 'Tuesday', 'March']) expect(r).not.toContain(t)
  })
  it('drops a capitalised word that also appears lowercase', () => {
    expect(run([['x', 'Sprocket launch. A new sprocket arrived.']])).not.toContain('Sprocket')
    expect(run([['x', 'Sprocket launch. Sprocket again.']])).toContain('Sprocket')
  })
  it('finds multi-word names, trimming common edge words', () => {
    const r = run([['x', 'See Token Saving Playbook. The Obsidian Vault is here.']])
    expect(r).toContain('Token Saving Playbook')
    expect(r).not.toContain('The Obsidian Vault')
  })
  it('reads wikilinks, titles and is deterministic', () => {
    const notes: [string, string][] = [['Project Aurora', '[[Jaideep Singh|Jaideep]] and [[Zephyrus#Plan]] #WiFi-Setup']]
    const r = run(notes)
    expect(r).toContain('Project Aurora')
    expect(r).toContain('Jaideep Singh')
    expect(r).toContain('Zephyrus')
    expect(run(notes)).toEqual(r)
  })
  it('ranks by frequency and caps', () => {
    const c = new TermCollector()
    c.add('a', 'Zorblax Zorblax Zorblax Quillon')
    expect(c.result()[0]).toBe('Zorblax')
    expect(c.result(1)).toHaveLength(1)
  })
  it('builds a prompt within budget, user first, de-duplicated', () => {
    const p = buildPrompt(['Murmur'], ['murmur', 'GitHub', 'Zephyrus'], 20)
    expect(p).toBe('Murmur, GitHub')
  })
  it('filters hidden and shadowing terms', () => {
    expect(activeVaultTerms(['A1', 'B2', 'C3', 'D4'], ['a1'], ['b2'], ['c3'])).toEqual(['D4'])
  })
})
