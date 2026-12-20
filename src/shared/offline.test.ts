// Sir's live tests with the AI clean-up off (no key, 429, offline): raw whisper -> what the rules alone must type
import { describe, expect, it } from 'vitest'
import { cleanup, corrections, type CleanupOptions } from './cleanup'
import { splitSubject } from './layout'
import { categoryOf } from './appCategory'

const o: CleanupOptions = { british: true, rewrite: false, style: 'neutral', vocabulary: [], replacements: [], snippets: [], customRules: [], lists: true }
const mail = (raw: string, name = '') => {
  const sp = splitSubject(raw)
  return { subject: sp.subject, body: cleanup(sp.rest, { ...o, email: true, name }) }
}

describe('email detection in browsers', () => {
  it.each([
    ['brave.exe', 'Compose Mail - me@gmail.com - Gmail - Brave'],
    ['brave.exe', 'Inbox (3) - me@gmail.com - Gmail - Brave'],
    ['chrome.exe', 'Inbox (3) - me@gmail.com - Gmail - Google Chrome'],
    ['msedge.exe', 'Mail - Jaideep - Outlook - Personal - Microsoft\u200b Edge'],
    ['firefox.exe', 'Inbox - me@outlook.com - Outlook — Mozilla Firefox']
  ])('%s "%s" is email', (exe, title) => expect(categoryOf(exe, title)).toBe('email'))
  it('other pages stay other', () => {
    expect(categoryOf('brave.exe', 'Gmail API docs - Google Search - Brave')).toBe('other')
    expect(categoryOf('chrome.exe', 'Economic Outlook 2027 - Reuters - Google Chrome')).toBe('other')
  })
})

describe('email layout and spoken subject', () => {
  it('live: Subject, ... Hi Sam ... Thanks, JDeep', () => {
    expect(mail('Subject, invoice follow up. Hi Sam, just checking you got the invoice from last week. Thanks, JDeep.', 'Jaideep')).toEqual({
      subject: 'Invoice follow up',
      body: 'Hi Sam,\n\nJust checking you got the invoice from last week.\n\nThanks,\nJaideep'
    })
  })
  it('a lone "Thanks." after a greeting is the sign-off, with no invented name', () => {
    expect(mail('Hi Sam, just checking you got the invoice from last week. Thanks.', 'Jaideep').body).toBe('Hi Sam,\n\nJust checking you got the invoice from last week.\n\nThanks,')
  })
  it('"Email Sam, subject, Q3 budget, new line, hi Sam ..."', () => {
    expect(mail('Email Sam, subject, Q3 budget, new line, hi Sam, quick one, can you send the numbers by Friday? Cheers, Jay.')).toEqual({ subject: 'Q3 budget', body: 'Hi Sam,\n\nQuick one, can you send the numbers by Friday?\n\nCheers,\nJay' })
  })
  it('"Cheers Jay!" sign-off', () => {
    expect(mail('Hi Sam, quick one, can you send the numbers by Friday? Cheers Jay!').body).toBe('Hi Sam,\n\nQuick one, can you send the numbers by Friday?\n\nCheers,\nJay')
  })
  it('guards: no greeting keeps thanks in the body; "subject to" is not a subject', () => {
    expect(mail('Can you send it over? Thanks.').body).toBe('Can you send it over? Thanks.')
    expect(splitSubject('Subject to approval, we can start Monday. Thanks.').subject).toBe('')
  })
})

describe('lists', () => {
  const shop = 'Shopping list:\n- Milk\n- Eggs\n- Bread\n- Two bananas\n- A pack of AA batteries'
  it.each([':', ',', '.'])('"Shopping list%s milk, eggs, ..."', (p) =>
    expect(cleanup(`Shopping list${p} ${p === '.' ? 'Milk' : 'milk'}, eggs, bread, two bananas and a pack of AA batteries.`, o)).toBe(shop)
  )
  it('first, second, third in one sentence', () => {
    expect(cleanup('First call Sam, second email Priya, third book the room.', o)).toBe('- First call Sam\n- Second email Priya\n- Third book the room.')
  })
  it('tasks for tomorrow with a correction', () => {
    expect(cleanup('Tasks for tomorrow. Call the bank, no wait, call the accountant first, then the bank, then pick up the kids at quarter past three.', o)).toBe(
      'Tasks for tomorrow:\n- Call the accountant first\n- Then the bank\n- Then pick up the kids at quarter past three'
    )
  })
  it('ordinary comma sentences stay sentences', () => {
    expect(cleanup('I went home, ate dinner, and slept.', o)).toBe('I went home, ate dinner, and slept.')
    expect(cleanup('Meet at 10:30, bring the slides, the laptop and the charger.', o)).toBe('Meet at 10:30, bring the slides, the laptop and the charger.')
    expect(cleanup('Open https://x.co, then a, b and c.', o)).toBe('Open https://x.co, then a, b and c.')
    expect(cleanup('Note: I will be late, sorry, really sorry.', o)).toBe('Note: I will be late, sorry, really sorry.')
  })
})

describe('self-corrections', () => {
  it('live: "uh, no. What I mean is"', () => {
    expect(cleanup('So, um, I think we should, uh, no. What I mean is we should probably just launch next week', o)).toBe('So I think we should probably just launch next week')
  })
  it('live: Monday, actually no, Tuesday, scratch that, Wednesday morning', () => {
    expect(cleanup('Send it to Priya on Monday, actually no, Tuesday, scratch that, send it Wednesday morning.', o)).toBe('Send it to Priya on Wednesday morning.')
  })
  it('same-kind slot swapped in place', () => {
    expect(cleanup('Meet at 3pm on Friday, no wait, 4pm.', o)).toBe('Meet at 4pm on Friday.')
    expect(cleanup("It's 9am, actually make that 9.30am, book in the strategy room for the second floor", o)).toBe("It's 9:30am, book in the strategy room for the second floor")
    expect(cleanup('Set the price to £1999, no £2449 per year or £249 a month', o)).toBe('Set the price to £2449 per year or £249 a month')
    expect(corrections('Set the price to £1,999, no £2,449 per year or £249 a month')).toMatch(/^Set the price to £2, ?449 per year or £249 a month$/) // the ", " split inside 2,449 is restated()'s, fixed on v2-r
    expect(cleanup('I have 3 kids. Sorry, 4 kids.', o)).toBe('I have 4 kids.')
    expect(cleanup('The report is late, let me rephrase, the client has not sent the data.', o)).toBe('The client has not sent the data.')
  })
  it('"I mean" after a complete clause corrects only the same kind of slot', () => {
    expect(cleanup('It was Monday, I mean it was hard.', o)).toBe('It was Monday, I mean it was hard.')
    expect(cleanup("Let's meet on Tuesday, I mean Wednesday.", o)).toBe("Let's meet on Wednesday.")
    expect(cleanup('It was Monday, I mean it was Tuesday.', o)).toBe('It was Tuesday.')
    for (const s of ['We shipped it, I mean we fixed the bugs first.', 'It was fine, I mean it was not great.']) expect(cleanup(s, o)).toBe(s)
  })
  it('plain speech survives', () => {
    for (const s of ['I know what I mean.', "No, it's fine.", 'Well what I mean is it should show the update button.', 'This is broken. And what I mean is every single part of the dashboard.', 'We meet on Monday. Sorry, Tuesday works better for them.', 'I have no money for 3 days.', 'The correction was applied on Monday.', 'I said no 3 times.', 'I emailed Priya. Sorry, Sam, I forgot.', 'Like I said, we ship Friday.', 'Like what?'])
      expect(cleanup(s, o)).toBe(s)
  })
})

describe('tech words, addresses and fillers', () => {
  it('live: casing, npm install, .env', () => {
    // "fixer" -> "fix to" is a misheard word, not a casing fix: left alone
    expect(cleanup('Push the fixer github update the api key in the .emv file and run nmp install whisper.cpp', o)).toBe('Push the fixer GitHub update the API key in the .env file and run npm install whisper.cpp')
  })
  it('no over-reach', () => {
    expect(cleanup('I phone her every day.', o)).toBe('I phone her every day.')
    expect(cleanup('See https://github.com/x/api for details.', o)).toBe('See https://github.com/x/api for details.')
    expect(cleanup('The env is fine. Dot env is a word I say.', o)).toBe('The env is fine. Dot env is a word I say.')
    expect(cleanup('My wifi and wi fi are down.', o)).toBe('My Wi-Fi and Wi-Fi are down.')
  })
  it('spoken email address and url', () => {
    expect(cleanup('My email is j.test at gmail.com and the site is adorasty.co.uk slash pricing.', o)).toBe('My email is j.test@gmail.com and the site is adorasty.co.uk/pricing.')
    expect(cleanup('Write to sam at gmail dot com today.', o)).toBe('Write to sam@gmail.com today.')
    expect(cleanup('Sign in at gmail.com.', o)).toBe('Sign in at gmail.com.')
    expect(cleanup('We met at google.com offices in the dot com era.', o)).toBe('We met at google.com offices in the dot com era.')
  })
  it('"returned to 429" is a status code', () => {
    expect(cleanup('API returned to 429, so retry with backoff.', o)).toBe('API returned a 429, so retry with backoff.')
    expect(cleanup('Sales returned to 200 a day.', o)).toBe('Sales returned to 200 a day.')
  })
  it('"max 5 tribes" is tries only after a retry/max context', () => {
    expect(cleanup('Retry with exponential backoff, max 5 tribes, 200 milliseconds base.', o)).toBe('Retry with exponential backoff, max 5 tries, 200 milliseconds base.')
    expect(cleanup('Give it up to 3 tribes then stop.', o)).toBe('Give it up to 3 tries then stop.')
    expect(cleanup('Max five tribes.', o)).toBe('Max five tries.')
    expect(cleanup('We visited 5 tribes in the Amazon.', o)).toBe('We visited 5 tribes in the Amazon.')
  })
  it('comma before a non-restrictive "which" after an amount', () => {
    expect(cleanup('It is £20 a month which is about 17% cheaper.', o)).toBe('It is £20 a month, which is about 17% cheaper.')
    expect(cleanup('The rate went up 5% which means we pay more.', o)).toBe('The rate went up 5%, which means we pay more.')
    for (const s of ['Pick the 2 which you like.', 'It was built in 2024 which is when we moved.', 'Tell me which is cheaper.', 'The plan which is cheaper wins.', 'It costs £20, which is fine.', 'Refund the £20 which was charged twice.'])
      expect(cleanup(s, o)).toBe(s)
  })
  it('spoken padding goes, real uses stay', () => {
    expect(cleanup('So basically, like, I was thinking, you know, we could kind of kind of move it. I like bread. It looks like rain. You know what I mean?', o)).toBe(
      'So I was thinking, we could kind of move it. I like bread. It looks like rain. You know what I mean?'
    )
  })
  it('replacements match any case', () => {
    expect(cleanup('Thanks from JAY DEEP', { ...o, replacements: [{ from: 'jay deep', to: 'Jaideep' }] })).toBe('Thanks from Jaideep')
  })
})

describe('long unpunctuated runs', () => {
  it('a full stop only before a strong restart cue', () => {
    const run = 'I went to the shop this morning to get some milk for the coffee and some bread for the kids lunch boxes and the queue was really long because only one till was open and then I realised I had left my wallet in the car so yeah it was a long morning overall'
    expect(cleanup(run, o)).toBe('I went to the shop this morning to get some milk for the coffee and some bread for the kids lunch boxes and the queue was really long because only one till was open. And then I realised I had left my wallet in the car. So yeah it was a long morning overall')
    const short = 'I went out and then I came back'
    expect(cleanup(short, o)).toBe(short)
  })
})
