import { describe, expect, it } from 'vitest'
import { categoryOf, hasSubjectBox, subjectEmpty } from './appCategory'

describe('email app detection', () => {
  it.each([
    ['OUTLOOK.EXE', 'Inbox - me@corp.com - Outlook'],
    ['olk.exe', 'Mail - Me - Outlook'],
    ['thunderbird.exe', 'Inbox - Mozilla Thunderbird'],
    ['HxOutlook.exe', 'Mail'],
    ['chrome.exe', 'Inbox (3) - me@gmail.com - Gmail'],
    ['msedge.exe', 'Mail - Me - Outlook'],
    ['msedge.exe', 'Inbox - me@outlook.com - Outlook'],
    ['firefox.exe', 'Yahoo Mail'],
    ['chrome.exe', 'Inbox | me@proton.me | Proton Mail'],
    ['chrome.exe', 'Zoho Mail - Inbox'],
    ['chrome.exe', 'iCloud Mail'],
    ['brave.exe', 'Fastmail'],
    ['chrome.exe', 'Compose - Mail - Zimbra'],
    ['chrome.exe', 'Reply: Quote - Mail']
  ])('%s "%s" is email', (exe, title) => expect(categoryOf(exe, title)).toBe('email'))
  it.each(['Docker Compose overview | Docker Docs', 'Economic Outlook 2027 - Reuters', 'Inbox Zero tips - Blog', 'Reply guy - Wikipedia', 'New Message Alert Sounds - YouTube', 'Mail merge in Word - Support', 'Gmail API docs - Google Search', 'Outlook vs Gmail comparison - Reddit', 'Gmail - Google Docs'])('"%s" is not email', (title) =>
    expect(categoryOf('chrome.exe', title)).toBe('other')
  )
})

describe('subject box', () => {
  it('knows when the subject is still empty', () => {
    expect(subjectEmpty('chrome.exe', 'New Message - me@gmail.com - Gmail')).toBe(true)
    expect(subjectEmpty('OUTLOOK.EXE', 'Untitled - Message (HTML)')).toBe(true)
    expect(subjectEmpty('OUTLOOK.EXE', '(No subject) - Message (HTML)')).toBe(true)
    expect(subjectEmpty('olk.exe', 'New mail - Outlook')).toBe(true)
    expect(subjectEmpty('OUTLOOK.EXE', 'Invoice for March - Message (HTML)')).toBe(false)
    expect(subjectEmpty('notepad.exe', 'New Message')).toBe(false)
  })
  it('only Gmail and Outlook get the Shift+Tab route', () => {
    expect(hasSubjectBox('chrome.exe', 'New Message - me@gmail.com - Gmail')).toBe(true)
    expect(hasSubjectBox('OUTLOOK.EXE', 'Untitled - Message')).toBe(true)
    expect(hasSubjectBox('chrome.exe', 'Inbox - me@gmail.com - Gmail')).toBe(false) // inline reply or inbox: subject unknown
    expect(hasSubjectBox('OUTLOOK.EXE', 'RE: Invoice - Message (HTML)')).toBe(false)
    expect(subjectEmpty('thunderbird.exe', 'Write: (no subject) - Thunderbird')).toBe(true)
    expect(hasSubjectBox('thunderbird.exe', 'Write: (no subject)')).toBe(false)
    expect(hasSubjectBox('chrome.exe', 'Yahoo Mail')).toBe(false)
  })
})
