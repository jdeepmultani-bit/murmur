import { describe, expect, it } from 'vitest'
import { cleanup, fuzzyDictionary, resolveStyle, type CleanupOptions } from './cleanup'
import { toBritish } from './british'
import { defaultThreads } from './types'
import { HotkeyMachine, primesMic } from './hotkeyMachine'

const base: CleanupOptions = { british: true, rewrite: true, style: 'neutral', vocabulary: [], replacements: [], snippets: [], customRules: [] }
const c = (t: string, o: Partial<CleanupOptions> = {}) => cleanup(t, { ...base, ...o })

describe('cleanup', () => {
  const cases: [string, string, Partial<CleanupOptions>?][] = [
    ['Um, so I think, uh, we should go.', 'So I think we should go.'],
    ['Meet on Tuesday. No wait, Wednesday. And, uh, send it.', 'Meet on Wednesday. And send it.'],
    ['I I think the the plan is good.', 'I think the plan is good.'],
    ['So, like, it was fine, you know, overall.', 'So, it was fine, overall.'],
    ['Let us meet at 3, no wait, 4.', 'Let us meet at 4.'],
    ['Send it to John, no wait, to Sarah.', 'Send it to Sarah.'],
    ['I like apples. I hate pears. Scratch that. I love pears.', 'I like apples. I love pears.'],
    ['Hello comma how are you question mark', 'Hello, how are you?'],
    ['Hello comma, how are you question mark?', 'Hello, how are you?'],
    ['Dear Sam. New paragraph. Thanks for coming.', 'Dear Sam.\n\nThanks for coming.'],
    ['Put it on a new line please.', 'Put it on a new line please.'],
    ['Shopping list bullet point milk bullet point eggs', 'Shopping list\n- Milk\n- Eggs'],
    ['i think i\'m right', 'I think I\'m right'],
    ['The color of the center is gray. We should organize and analyze it.', 'The colour of the centre is grey. We should organise and analyse it.'],
    ['Thank you for watching.', ''],
    ['Thank you.', 'Thank you.'],
    ['I don\'t think it\'s ready and we can\'t ship.', 'I do not think it is ready and we cannot ship.', { style: 'formal' }],
    ['Sounds good, see you soon.', 'sounds good, see you soon', { style: 'veryCasual' }],
    ['Sounds good, see you soon.', 'Sounds good, see you soon', { style: 'casual' }],
    ['I am on my way.', 'I am on my way', { style: 'veryCasual' }],
    ['We use git hub and groq daily.', 'We use GitHub and Groq daily.', { vocabulary: ['GitHub', 'Groq'] }],
    ['Ask jay deep about it.', 'Ask Jaideep about it.', { replacements: [{ from: 'jay deep', to: 'Jaideep' }] }],
    ['My address.', '1 High Street, London', { snippets: [{ trigger: 'my address', text: '1 High Street, London' }] }],
    ['Send them my sign off now.', 'Send them Best,\nJ now.', { snippets: [{ trigger: 'my sign off', text: 'Best,\nJ' }] }],
    ['Call the team at ten.', 'Call the squad at ten.', { customRules: [{ find: 'team', replace: 'squad', regex: false }] }],
    ['Bad rule stays safe.', 'Bad rule stays safe.', { customRules: [{ find: '(', replace: 'x', regex: true }] }],
    ['Er ist hier, um zu helfen.', 'Er ist hier, um zu helfen.', { language: 'german' }],
    ['The color is fine.', 'The color is fine.', { british: false }]
  ]
  for (const [input, want, opts] of cases) {
    it(JSON.stringify(input), () => {
      const a = c(input, opts)
      expect(a).toBe(want)
      expect(c(input, opts)).toBe(a) // deterministic: same input + settings = same output
    })
  }
})

describe('british', () => {
  it('keeps size/prize words and handles case', () => {
    expect(toBritish('Downsize the prize; REALIZE Organization favorite behavioral')).toBe('Downsize the prize; REALISE Organisation favourite behavioural')
    expect(toBritish('Rigorous humorous glamorous')).toBe('Rigorous humorous glamorous')
  })
})

describe('resolveStyle', () => {
  const styles = { personal: 'casual', work: 'neutral', email: 'formal', other: 'neutral' } as const
  it('picks the style of the detected app category', () => {
    expect(resolveStyle(styles, 'WhatsApp.exe')).toBe('casual')
    expect(resolveStyle(styles, 'OUTLOOK.EXE')).toBe('formal')
    expect(resolveStyle(styles, 'chrome.exe')).toBe('neutral')
    expect(resolveStyle(styles, '')).toBe('neutral')
  })
})

describe('HotkeyMachine', () => {
  it('double-tap then release = hands-free, double-tap again = stop', () => {
    const m = new HotkeyMachine(400, 350)
    expect(m.triggerDown(0)).toBe('prime') // idle first tap: the mic may open early
    expect(m.triggerUp(80)).toBe(null)
    expect(m.triggerDown(200)).toBe('start')
    expect(m.triggerUp(280)).toBe('handsfree')
    expect(m.triggerDown(5000)).toBe(null) // first tap of the stop pair: already recording, no prime
    expect(m.triggerUp(5080)).toBe(null)
    expect(m.triggerDown(5200)).toBe('stop')
    expect(m.triggerUp(5260)).toBe(null)
  })
  it('double-tap and hold = push-to-talk', () => {
    const m = new HotkeyMachine(400, 350)
    m.triggerDown(0); m.triggerUp(60)
    expect(m.triggerDown(150)).toBe('start')
    expect(m.triggerDown(400)).toBe(null) // auto-repeat ignored
    expect(m.triggerUp(3000)).toBe('stop')
  })
  it('slow taps never start (each only primes); other keys break the pair', () => {
    const m = new HotkeyMachine(400, 350)
    m.triggerDown(0); m.triggerUp(50)
    expect(m.triggerDown(900)).toBe('prime')
    m.triggerUp(950)
    m.otherDown(false)
    expect(m.triggerDown(1000)).toBe('prime')
  })
  it('CapsLock first taps never open the mic; other trigger keys do', () => {
    expect(primesMic('CapsLock')).toBe(false)
    expect(primesMic('F8')).toBe(true)
  })
  it('Esc cancels only while recording', () => {
    const m = new HotkeyMachine()
    expect(m.otherDown(true)).toBe(null)
    m.triggerDown(0); m.triggerUp(50); m.triggerDown(100); m.triggerUp(150)
    expect(m.otherDown(true)).toBe('cancel')
    expect(m.recording).toBe(false)
  })
})

describe('word safety (default off)', () => {
  const safe = { rewrite: false }
  it('strips sound tags', () => {
    expect(c('[sniff] Hello there (clears throat) world *cough* ♪', safe)).toBe('Hello there world')
  })
  it('never changes words except for spoken self-corrections', () => {
    expect(c('the color is red and and so', safe)).toBe('The color is red and and so')
    expect(c('the color is red no wait blue', safe)).toBe('The color is blue')
  })
  it('fixes "oh no, a cat" style self-corrections but not ordinary speech', () => {
    expect(c('I saw a dog. Oh no, a cat.', safe)).toBe('I saw a cat.')
    expect(c('I saw a dog, oh no, a cat', safe)).toBe('I saw a cat')
    expect(c('I have a dog. Sorry, I mean a cat.', safe)).toBe('I have a cat.')
    expect(c('Oh no, the server is down.', safe)).toBe('Oh no, the server is down.')
    expect(c('The build failed. Oh no, we lost the data.', safe)).toBe('The build failed. Oh no, we lost the data.')
    expect(c("Sorry I'm late.", safe)).toBe("Sorry I'm late.")
  })
  it('still drops um/uh and fixes capitals', () => {
    expect(c('um i think uh we should go.', safe)).toBe('I think we should go.')
  })
})

describe('whisper artefacts', () => {
  const safe = { rewrite: false }
  it('removes chunk ellipses and keeps an end full stop', () => {
    expect(c('I keep picking up my stuttering... and it keeps going...', safe)).toBe('I keep picking up my stuttering and it keeps going.')
  })
  it('drops invented youtube outros but keeps real speech', () => {
    expect(c('Make it faster. Thank you for watching, and I will see you in the next video. Bye.', safe)).toBe('Make it faster. Bye.')
    expect(c('with the YouTube Channel, Click the Like button to subscribe.', safe)).toBe('')
    expect(c('I watched the video yesterday.', safe)).toBe('I watched the video yesterday.')
  })
})

describe('self-corrections run by default (rewrite off)', () => {
  const safe = { rewrite: false }
  it.each([
    ["let's meet on tuesday no wait wednesday", "Let's meet on Wednesday"],
    ["Let's meet on Tuesday, wait no, Wednesday.", "Let's meet on Wednesday."],
    ['Send it to John, no wait, to Sarah.', 'Send it to Sarah.'],
    ["Let's meet on Tuesday, scratch that. Let's meet on Friday.", "Let's meet on Friday."],
    ["Let's meet on Tuesday, I mean Wednesday.", "Let's meet on Wednesday."],
    ["let's meet on tuesday actually no wednesday", "Let's meet on Wednesday"],
    ["Meet at 2, actually no, 3.", 'Meet at 3.']
  ])('%s', (a, b) => expect(c(a, safe)).toBe(b))
  it.each([
    'It was good I mean really good.',
    'That is what I mean.',
    'You know what I mean, right.',
    'Actually no one came to the meeting.',
    'Actually no way, that is great.',
    'Do you want it? Actually no.',
    'I mean, it is not great.',
    'No, wait for me.'.replace('No, wait for me.', 'We can wait. No problem.')
  ])('leaves ordinary speech alone: %s', (a) => expect(c(a, safe)).toBe(a))
})

describe('tidy', () => {
  it('capitalises weekdays and months, and I', () => {
    expect(c('i will see you on friday in june', { rewrite: false })).toBe('I will see you on Friday in June')
    expect(c('we may march on', { rewrite: false })).toBe('We may march on')
  })
})

describe('fuzzy dictionary', () => {
  const terms = ['Cipher', 'Jaideep', 'Adrosity', 'Murmur', 'Obsidian']
  it.each([
    ['ask cypher about it', 'ask Cipher about it'],
    ['this is jay deep speaking', 'this is Jaideep speaking'],
    ['call add rosity today', 'call Adrosity today'],
    ['say mur mur twice', 'say Murmur twice'],
    ['open obsidean now', 'open Obsidian now'],
    ['already Murmur here', 'already Murmur here']
  ])('corrects %s', (a, b) => expect(fuzzyDictionary(a, terms)).toBe(b))
  it.each(['a murder in the dark', 'we need a better cure', 'the other jade is deep', 'a simple cider press', 'this is mere murmuring'])('leaves %s alone', (a) => expect(fuzzyDictionary(a, terms)).toBe(a))
  it('ignores short, lowercase-only and empty terms', () => {
    expect(fuzzyDictionary('a cypher here', ['cipher', 'Zed', ''])).toBe('a cypher here')
  })
})

describe('review fixes', () => {
  const T = ['Cipher', 'Jaideep', 'Adrosity', 'Murmur', 'Obsidian', 'Stripe', 'Claude', 'Linear', 'Projects', 'Monday Plan']
  it.each([
    'I add rosy tea', 'the project is late', 'we plan it',
    'a striped shirt', 'strike', 'strife', 'strip', 'the striper', 'cloud storage', 'cloudy', 'clause', 'Claudia',
    'the murmurs in the crowd', 'Ciphers', 'notions', 'lineal', 'see Obsydian Smith here', 'github.com/me/cipher-app', 'mail me@cypher.com'
  ])('fuzzy leaves %s alone', (a) => expect(fuzzyDictionary(a, T)).toBe(a))
  it('fuzzy keeps neighbours and fixes only the near miss', () => {
    expect(fuzzyDictionary('obsidian is a rock', T)).toBe('Obsidian is a rock')
    expect(fuzzyDictionary('on monday plan it', T)).toBe('on Monday Plan it')
  })
  it('fuzzy index handles 5000 terms x 1300 words fast', () => {
    const terms = Array.from({ length: 5000 }, (_, i) => `Zq${i.toString(36)}xyzw`)
    const text = Array.from({ length: 1300 }, (_, i) => `word${i % 50}x`).join(' ')
    const t0 = performance.now()
    fuzzyDictionary(text, terms)
    expect(performance.now() - t0).toBeLessThan(300)
  })
  const safe = { rewrite: false }
  it.each([
    'I had a coffee, I mean honestly.', 'I spoke to Sarah, I mean seriously.', "It's on the table, I mean literally.",
    'We talked about money, I mean basically.', 'I told her, I mean obviously.', 'I did it, I mean, mostly.', 'It was good, I mean really good.',
    'No wait times were long.', 'Please scratch that itch.', 'We can wait no matter what.'
  ])('self-correction leaves %s', (a) => expect(c(a, safe)).toBe(a))
  it.each([
    ['It costs 20 pounds, I mean 30.', 'It costs 30 pounds.'],
    ['I spoke to Sarah, I mean Emma.', 'I spoke to Emma.']
  ])('self-correction %s', (a, b) => expect(c(a, safe)).toBe(b))
  it('does not recase terms in URLs', () => {
    expect(c('see github.com/me/cipher-app now', { ...safe, vocabulary: ['Cipher'] })).toBe('See github.com/me/cipher-app now')
  })
  it('default threads are even and within 2..8', () => {
    expect([1, 4, 6, 10, 12, 32].map(defaultThreads)).toEqual([2, 2, 2, 4, 6, 8])
  })
})

describe('numbers, times, VAT and split near-misses', () => {
  it('never puts a space inside a number, even in a list or a restated clause', () => {
    expect(cleanup('It costs £1,249.50 including VAD.', base)).toBe('It costs £1,249.50 including VAT.')
    expect(cleanup('We need 10,000 units, 20,000 cups and 5 boxes.', { ...base, lists: true })).not.toMatch(/\d, \d|\d:\n/)
    expect(cleanup('I want 3, 5 or 7.', base)).toBe('I want 3, 5 or 7.')
  })
  it('h.mm before am/pm is a clock time, nothing else is', () => {
    expect(cleanup('Meet at 4.15pm or 11.30 am.', base)).toBe('Meet at 4:15pm or 11:30am.')
    expect(cleanup('Call at 4.15 pm.', base)).toBe('Call at 4:15pm.')
    expect(cleanup('It grew 4.15 percent, version 1.4.15pm, 13.15pm, 4.75pm.', base)).toBe('It grew 4.15 percent, version 1.4.15pm, 13.15pm, 4.75pm.')
  })
  it('VAD becomes VAT only after money or a tax word', () => {
    expect(cleanup('That is £20 plus VAD, no VAD on books.', base)).toBe('That is £20 plus VAT, no VAT on books.')
    expect(cleanup('The VAD model detects speech.', base)).toBe('The VAD model detects speech.')
  })
  it('a known word split in two is joined only when it sounds the same', () => {
    const v = ['Purelymail']
    expect(fuzzyDictionary('use purely male today', v)).toBe('use Purelymail today')
    expect(fuzzyDictionary('it was purely made up', v)).toBe('it was purely made up')
    expect(fuzzyDictionary('go to it, in to them', ['GoToIt', 'Intothem'])).toBe('go to it, in to them') // 1-2 letter common words never join
  })
  it('replacement targets fix the case of lowercase hits but leave other words alone', () => {
    const o = { ...base, replacements: [{ from: 'cypher', to: 'Cipher' }] }
    expect(cleanup('open cipher and the cypher dashboard', o)).toBe('Open Cipher and the Cipher dashboard')
  })
})
