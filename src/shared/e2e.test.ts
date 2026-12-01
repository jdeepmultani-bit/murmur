import { describe, expect, it } from 'vitest'
import { cleanup, type CleanupOptions } from './cleanup'

const o: CleanupOptions = { british: false, rewrite: false, style: 'neutral', vocabulary: [], replacements: [], snippets: [], customRules: [], lists: true }
describe('the sentences from real use', () => {
  it('keeps digits when a snippet fires', () => {
    const sn = { ...o, snippets: [{ trigger: 'my email', text: 'a@b.co' }] }
    expect(cleanup('I have 3 apples, my email is 12', sn)).toContain('3 apples')
    expect(cleanup('I have 3 apples, my email is 12', sn)).toContain('a@b.co')
  })
  it('self-correction', () => {
    expect(cleanup('I saw a dog. Oh no, a cat.', o)).toBe('I saw a cat.')
    expect(cleanup('I saw a dog. Oh, no. A cat.', o)).toBe('I saw a cat.')
  })
  it('shopping list with repeated verb', () => {
    expect(cleanup('I went to the shop and I bought a dog, I bought a cat, I bought a stick of celery.', o)).toBe('I went to the shop and I bought:\n- A dog\n- A cat\n- A stick of celery')
  })
  it('changes list', () => {
    expect(cleanup('I made a few changes. I fixed the header, updated the footer, and added a new button.', o)).toBe('I made a few changes:\n- Fixed the header\n- Updated the footer\n- Added a new button')
  })
  it('chained corrections from real use', () => {
    expect(cleanup("Because I've written down what Whisper heard. Sorry, I've spoken what Whisper's heard. I mean, Murmur has heard.", o)).toBe("Because I've spoken what Murmur has heard.")
  })
  it('email with a corrected sign-off', () => {
    expect(cleanup("Hey Dave, it's Bob. Um, I literally just went down to the shop and I'm wondering if you want to come with me. Dear, I mean, sincerely from JD.", { ...o, email: true, name: 'JD' })).toBe("Hey Dave,\n\nIt's Bob. I literally just went down to the shop and I'm wondering if you want to come with me.\n\nSincerely,\nJD")
  })
  it('does not eat normal sentences', () => {
    expect(cleanup("Hi. Sorry, I'm late.", o)).toBe("Hi. Sorry, I'm late.")
    expect(cleanup('That is fine. I mean, it is not great.', o)).toBe('That is fine. I mean, it is not great.')
  })
  it('restarted clause and stray I mean (offline)', () => {
    expect(cleanup("When I come back from the shop I'm going to buy a carrot and stick and a dog, then I'm going to give that stick and a dog, I'm going to give that stick to the dog I mean, and I'm then going to throw the stick so the dog runs after it, and I bought those all from the store, no I mean I bought it from the supermarkets.", o)).toBe("When I come back from the shop I'm going to buy a carrot and stick and a dog, then I'm going to give that stick to the dog, and I'm then going to throw the stick so the dog runs after it, and I bought it from the supermarkets.")
    expect(cleanup('I think we should go, I think it is fine.', o)).toBe('I think we should go, I think it is fine.')
    expect(cleanup('I went home, ate dinner, and slept.', o)).toBe('I went home, ate dinner, and slept.')
  })
  it('"no, actually, it was" corrections (offline)', () => {
    expect(cleanup("I want to count and stick from the supermarket. No, actually, it was a store in Sainsbury's.", o)).toBe("I want to count and stick from a store in Sainsbury's.")
    expect(cleanup("I'm going to go buy the carrot and the stick on the shopper. It actually wasn't a shopper, it was a supermarket. In fact, it wasn't even a supermarket, it was something else completely entirely.", o)).toBe("I'm going to go buy the carrot and the stick on something else completely entirely.")
    expect(cleanup("I went to the shop and I bought a stick and then I actually went to the shop and I... It wasn't actually a shop, it was a supermarket.", o)).toBe('I went to the shop and I bought a stick and then I actually went to a supermarket.')
    expect(cleanup('We went to the beach. It was great.', o)).toBe('We went to the beach. It was great.')
    expect(cleanup("Meet me at the cafe. Actually no, it's the library.", o)).toBe("Meet me at the library.")
  })
})

describe('greeting comma', () => {
  it('survives a filler after the name', () => {
    expect(cleanup('Hi Sarah, um, thanks for the report.', o)).toBe('Hi Sarah, thanks for the report.')
    expect(cleanup('we should, uh, meet', o)).toBe('We should meet')
  })
})

describe('spoken examples', () => {
  it('correction with "actually"', () => {
    expect(cleanup('I went to the shop on Friday, no wait, actually Tuesday, and I bought milk.', o)).toBe('I went to the shop on Tuesday, and I bought milk.')
  })
  it('greeting with a comma before the name', () => {
    expect(cleanup('Hi, Sarah. Thanks for the report. Thanks, Alex.', { ...o, email: true, name: 'Alex' })).toBe('Hi Sarah,\n\nThanks for the report.\n\nThanks,\nAlex')
  })
})
