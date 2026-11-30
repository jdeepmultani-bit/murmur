import { describe, expect, it } from 'vitest'
import { safeEdit } from './aiGuard'

describe('AI cleanup guard', () => {
  it('accepts deletions, punctuation, layout and digits', () => {
    expect(safeEdit('Because I\'ve written down what Whisper heard. Sorry, I\'ve spoken what Whisper\'s heard. I mean, Murmur has heard.', "Because I've spoken what Murmur has heard.")).toBe(true)
    expect(safeEdit('um I bought like seven crabs', 'I bought 7 crabs.')).toBe(true)
    expect(safeEdit('hey dave it is bob sincerely from JD', 'Hey Dave,\n\nIt is Bob.\n\nSincerely,\nJaideep', 'Jaideep')).toBe(true)
  })
  it('rejects invented or reordered words and summaries', () => {
    expect(safeEdit('I went to the shop', 'I went to the store')).toBe(false)
    expect(safeEdit('I dove into the crab shop and I bought seven crabs while I was there', 'I dove into the crab shop, where I bought 7 crabs')).toBe(true)
    expect(safeEdit('call Sam', 'call Sam and then Bob')).toBe(false)
    const raw = "When I come back from the shop I'm going to buy a carrot and stick and a dog, then I'm going to give that stick and a dog, I'm going to give that stick to the dog I mean, and I'm then going to throw the stick so the dog runs after it, and I bought those all from the store, no I mean I bought it from the supermarkets."
    expect(safeEdit(raw, "When I come back from the shop I'm going to buy a carrot, a stick and a dog, then I'm going to give that stick to the dog and I'm then going to throw the stick so the dog runs after it, and I bought it from the supermarkets")).toBe(true)
    expect(safeEdit('call Sam then email Bob', 'Email Bob then call Sam')).toBe(false)
    expect(safeEdit('so I went to the shop and bought a crab and a fish and some celery today', 'Shopping done.')).toBe(false)
    expect(safeEdit('hello', '')).toBe(false)
  })
})
