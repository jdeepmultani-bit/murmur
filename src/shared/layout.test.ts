import { describe, expect, it } from 'vitest'
import { autoList, emailLayout } from './layout'

describe('autoList', () => {
  it('turns a spoken shopping list into bullets without changing words', () => {
    expect(autoList("I'm going to go to the shop, buy a carton of milk, some strawberries, some juice.")).toBe("I'm going to go to the shop:\n- Buy a carton of milk\n- Some strawberries\n- Some juice")
    expect(autoList('I need milk, eggs and bread.')).toBe('I need:\n- Milk\n- Eggs\n- Bread')
  })
  it('leaves ordinary sentences alone', () => {
    for (const t of ['Hi Dave, thanks, see you soon, bye.', 'Okay so yeah, I think so, maybe later, not sure.', 'Let me know if that works, thanks.', 'We met, talked and left.'])
      expect(autoList(t)).toBe(t)
  })
  it('keeps the sentences around the list', () => {
    expect(autoList('Quick one. I need milk, eggs and bread. See you later.')).toBe('Quick one. I need:\n- Milk\n- Eggs\n- Bread\nSee you later.')
  })
})

describe('emailLayout', () => {
  it('splits greeting, body and sign-off, using the setup name', () => {
    expect(emailLayout("Hey Dave, I just wanted to say like let's go and meet at the shop and yeah, sincerely J. Deep", 'Jaideep')).toBe("Hey Dave,\n\nI just wanted to say like let's go and meet at the shop and yeah.\n\nSincerely,\nJaideep")
  })
  it('keeps the spoken name when none is set, and handles no sign-off', () => {
    expect(emailLayout('Hi Sarah, the report is attached. Kind regards, Tom')).toBe('Hi Sarah,\n\nThe report is attached.\n\nKind regards,\nTom')
    expect(emailLayout('Hello team, meeting moved to 3pm.')).toBe('Hello team,\n\nMeeting moved to 3pm.')
  })
  it('does not treat a closing "thanks" as a sign-off, and leaves plain text alone', () => {
    expect(emailLayout('Can you send it over, thanks.')).toBe('Can you send it over, thanks.')
    expect(emailLayout('The shop closes at five.')).toBe('The shop closes at five.')
  })
})

import { categoryOf, isChat } from './appCategory'
describe('browser web apps', () => {
  it('reads the tab title for Gmail, WhatsApp Web and Slack', () => {
    expect(categoryOf('chrome.exe', 'Inbox (3) - me@gmail.com - Gmail')).toBe('email')
    expect(categoryOf('brave.exe', '(2) WhatsApp')).toBe('personal')
    expect(isChat('msedge.exe', 'general - Acme - Slack')).toBe(true)
    expect(categoryOf('chrome.exe', 'YouTube')).toBe('other')
    expect(categoryOf('OUTLOOK.EXE')).toBe('email')
  })
})

import { cleanup } from './cleanup'
describe('full cleanup with layout', () => {
  const o = { british: false, rewrite: false, style: 'neutral' as const, vocabulary: [], replacements: [], snippets: [], customRules: [] }
  it('lays out the email from the screenshot', () => {
    expect(cleanup("Hey Dave, I just wanted to say like let's go and meet at the shop and yeah, sincerely J. Deep", { ...o, email: true, name: 'Jaideep' })).toBe("Hey Dave,\n\nI just wanted to say like let's go and meet at the shop and yeah.\n\nSincerely,\nJaideep")
  })
  it('bullets the shopping list, and leaves it alone when lists are off', () => {
    const raw = "I'm going to go to the shop, buy a carton of milk, some strawberries, some juice."
    expect(cleanup(raw, { ...o, lists: true })).toBe("I'm going to go to the shop:\n- Buy a carton of milk\n- Some strawberries\n- Some juice")
    expect(cleanup(raw, o)).toBe(raw)
  })
})

describe('lists: repeated phrases, changes, ordinals', () => {
  it('turns repeated "I bought" clauses into bullets', () => {
    expect(autoList('I went to the shop and I bought a dog, I bought a cat, I bought a stick of celery.')).toBe('I went to the shop and I bought:\n- A dog\n- A cat\n- A stick of celery')
    expect(autoList('I went to the shop and I bought a dog, I bought a cat, and I bought a stick of celery.')).toBe('I went to the shop and I bought:\n- A dog\n- A cat\n- A stick of celery')
  })
  it('bullets a list of changes', () => {
    expect(autoList('I made some changes: fixed the login bug, updated the readme, added new tests.')).toBe('I made some changes:\n- Fixed the login bug\n- Updated the readme\n- Added new tests')
  })
  it('bullets first/second/third sentences, keeping every word', () => {
    expect(autoList('Here is the plan. First, fix the header. Second, update the footer. Third, add tests.')).toBe('Here is the plan:\n- First, fix the header.\n- Second, update the footer.\n- Third, add tests.')
  })
  it('leaves ordinary sentences alone', () => {
    expect(autoList('I went home, ate dinner, and slept.')).toBe('I went home, ate dinner, and slept.')
    expect(autoList('First, I went home. Then it rained.')).toBe('First, I went home. Then it rained.')
  })
})

import { cleanSubject, fallbackSubject, splitSubject } from './layout'
describe('email paragraphs', () => {
  it('paragraphs a body with no greeting or sign-off and invents neither', () => {
    expect(emailLayout('The numbers are in. Also the venue is booked.')).toBe('The numbers are in.\n\nAlso the venue is booked.')
  })
  it('greeting only', () => {
    expect(emailLayout('Good morning Sam, the deck is ready')).toBe('Good morning Sam,\n\nThe deck is ready.')
  })
  it('sign-off without a name', () => {
    expect(emailLayout('Hi Sam, see you at three. Kind regards')).toBe('Hi Sam,\n\nSee you at three.\n\nKind regards,')
    expect(emailLayout('Hi Sam, see you at three. Speak soon', 'Jai')).toBe('Hi Sam,\n\nSee you at three.\n\nSpeak soon,\nJai')
  })
  it('cuts a long body every 3 sentences without leaving a lone last one', () => {
    const s = (n: number) => Array.from({ length: n }, (_, i) => `Point ${i + 1} is done.`)
    expect(emailLayout(s(6).join(' '))).toBe(`${s(6).slice(0, 3).join(' ')}\n\n${s(6).slice(3).join(' ')}`)
    expect(emailLayout(s(7).join(' ')).split('\n\n')).toHaveLength(2)
    expect(emailLayout(s(4).join(' '))).toBe(s(4).join(' '))
  })
  it('leaves a one-line reply and abbreviations alone', () => {
    expect(emailLayout('Yes that works for me.')).toBe('Yes that works for me.')
    expect(emailLayout('I met Dr. Smith today. He agreed.')).toBe('I met Dr. Smith today. He agreed.')
  })
})

describe('subject', () => {
  it('takes a spoken subject', () => {
    expect(splitSubject('subject invoice for March. hi sam, it is attached')).toEqual({ subject: 'Invoice for March', rest: 'hi sam, it is attached' })
    expect(splitSubject('Subject: Lunch on Friday body: hello team')).toEqual({ subject: 'Lunch on Friday', rest: 'hello team' })
  })
  it('does not invent one', () => {
    expect(splitSubject('Subject to approval, we will go ahead. Thanks.').subject).toBe('')
    expect(splitSubject('subject invoice for March hi sam')).toEqual({ subject: '', rest: 'subject invoice for March hi sam' })
    expect(splitSubject('Hi Sam, the subject is closed. Bye').subject).toBe('')
  })
  it('sanitises', () => {
    expect(cleanSubject('"project update."')).toBe('Project update')
    expect(cleanSubject('a '.repeat(50)).length).toBeLessThanOrEqual(60)
  })
  it('fallback: first clause, 6 words', () => {
    expect(fallbackSubject('Hi Sam,\n\nthe quarterly report needs your review before friday afternoon. Thanks')).toBe('The quarterly report needs your review')
    expect(fallbackSubject('Lunch on friday, are you free?')).toBe('Lunch on friday')
  })
})

describe('review fixes', () => {
  it('does not steal ordinary sentences starting with "subject"', () => {
    for (const t of ['Subject matter experts will join. Please confirm.', 'Subject line is too long. Fix it please.', 'Subject, I wanted to ask about the invoice. Can you check?'])
      expect(splitSubject(t)).toEqual({ subject: '', rest: t })
  })
  it('takes "subject colon x" and drops the word colon', () => {
    expect(splitSubject('subject colon invoice for March. Please pay it')).toEqual({ subject: 'Invoice for March', rest: 'Please pay it' })
  })
  it('trailing words inside a sentence are not a sign-off', () => {
    for (const t of ['Hi Sam, I just wanted to say thank you', 'Hi Sam, no thanks', 'Hi Sam, thanks for that', 'I will do my best']) expect(emailLayout(t, 'Jai')).not.toContain('Jai')
    expect(emailLayout('Hi Sam, I just wanted to say thank you', 'Jai')).toBe('Hi Sam,\n\nI just wanted to say thank you.')
  })
  it('keeps "Dr. Jones" in one sentence', () => {
    expect(emailLayout('I met Dr. Jones. He agreed. Fine. Good. Done. Over.')).toBe('I met Dr. Jones. He agreed. Fine.\n\nGood. Done. Over.')
  })
})
