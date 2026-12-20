// Ordinary speech that only looks like a correction, filler or list cue: the offline rules must leave its meaning alone
import { describe, expect, it } from 'vitest'
import { cleanup, type CleanupOptions } from './cleanup'

const o: CleanupOptions = { british: false, rewrite: false, style: 'neutral', vocabulary: [], replacements: [], snippets: [], customRules: [], lists: true }

describe('plain sentences stay as said', () => {
  it.each([
    // 10. a name or number after "sorry" / "no" / "I mean" that starts a new clause
    'I emailed John, sorry Dave, I\'ll do yours next.',
    'The total is 40, no 40 is too much.',
    'My son turned 18, I mean 18 is a big deal.',
    'We fixed it on Monday, no Tuesday was the release.',
    // 11. fillers that carry meaning
    'Basically the plan works.',
    'He said, like, three words.',
    // 12.
    'Then it returned to 200 a day.',
    // 13.
    'Sorry I meant to call you yesterday.',
    // 14.
    'Can you delete that? It\'s the old version.',
    'Please delete that, it\'s spam.',
    // 15.
    'There\'s no wait at the restaurant.',
    'We got there early and there was no wait.',
    // 16.
    'I\'m sorry, I can\'t come tonight.',
    'So sorry about that.',
    // 17.
    'She asked if the drive to Leeds was bad. No, it was fine.',
    'I bought it for 20 pounds, actually it was worth it.',
    // 18.
    'She went to the ER last night.',
    // 20.
    'Things got busy, the kids got sick, and work piled up.',
    // everyday sentences touching the same cues
    'Sorry, I\'m running late.',
    'No, I don\'t think so.',
    'Actually, the meeting went well.',
    'I mean, it\'s not a big deal.',
    'I like the new design.',
    'Scratch that idea, it won\'t work.',
    'Sorry to bother you, but do you have a minute?',
    'No problem, see you tomorrow.',
    'I\'d like a coffee, please.',
    'The steps are slippery, so be careful.',
    'Oh no, the train is delayed.',
    'I got the tickets, the snacks were sold out, and we left early.',
    // one word changed from the cases above
    'We planned Monday, no Tuesday works better.',
    'She asked if the drive to Leeds was bad. No, it was the traffic.',
    'Keep Friday and delete that Monday morning.',
    'There\'ll be almost no wait.',
    'Expect no wait at the counter.'
  ])('%s', (s) => expect(cleanup(s, o)).toBe(s))
})

describe('the real corrections still apply', () => {
  it.each([
    ['I emailed John, sorry, Dave.', 'I emailed Dave.'],
    ['So, you know, we could start.', 'So, we could start.'],
    ["We should meet at the cafe. Scratch that, I'll call you.", "I'll call you."],
    ['Lunch at the cafe, no wait, at the pub.', 'Lunch at the pub.'],
    ['I went from the shop. No, it was the supermarket.', 'I went from the supermarket.'],
    ['um so i think we should, uh, meet on tuesday no wait wednesday to finalise the colour scheme.', 'So I think we should meet on Wednesday to finalise the colour scheme.'],
    ['so i think we should meet on tuesday no wait wednesday to finalise it.', 'So I think we should meet on Wednesday to finalise it.']
  ])('%s', (s, want) => expect(cleanup(s, o)).toBe(want))
})

describe('email greeting', () => {
  const e = { ...o, email: true, lists: false }
  it('"Hey can you" is not a greeting', () => expect(cleanup('Hey can you send me the report by Friday.', e)).toBe('Hey can you send me the report by Friday.'))
  it('real greetings still work', () => {
    expect(cleanup('Good Morning Sam, the deck is ready.', e)).toBe('Good Morning Sam,\n\nThe deck is ready.')
    expect(cleanup('Hi Sam, can you send me the report by Friday? Thanks.', e)).toBe('Hi Sam,\n\nCan you send me the report by Friday?\n\nThanks,')
    expect(cleanup('Hey Priya can you send me the report by Friday? Thanks.', e)).toBe('Hey Priya,\n\nCan you send me the report by Friday?\n\nThanks,')
  })
})
