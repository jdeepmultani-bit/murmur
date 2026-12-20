// Built-in app detection: maps the foreground .exe name (and, for browsers, the tab title) to a writing context, so nobody has to list apps by hand.
export type AppCategory = 'personal' | 'work' | 'email' | 'other'

const RULES: [AppCategory, RegExp][] = [
  ['personal', /whatsapp|telegram|discord|signal|messenger|instagram|wechat|line\b|viber|imessage|snapchat/],
  ['work', /slack|teams|zoom|webex|mattermost|skype|chime|notion|linear|asana|trello|jira|figma/],
  ['email', /outlook|olk|thunderbird|mailspring|mailbird|emclient|hxoutlook|hxmail|spark|winword/]
]
// Web apps inside a browser are told apart by the window title, e.g. "Inbox (3) - me@gmail.com - Gmail"
const BROWSER = /chrome|msedge|brave|firefox|opera|vivaldi|arc|zen|librewolf|waterfox/
const WEB: [AppCategory, RegExp][] = [
  ['email', /[-–|]\s*gmail$|\b(?:mail|inbox|new message|compose|reply)\b.*\boutlook\b|\boutlook\b.*\b(?:mail|inbox)\b|[-–|]\s*outlook$|outlook\.(?:com|office)|\byahoo mail\b|\bproton ?mail\b|\bzoho mail\b|\bicloud mail\b|\bfastmail\b|\bmail\b.*(?:\bnew message\b|\bcompose\b|\breply\b|\bre:|\bfw:|\bfwd:)|(?:\bnew message\b|\bcompose\b|\breply\b|^re:|^fw:|^fwd:).*\bmail\b/],
  ['personal', /whatsapp|messenger|telegram|discord|instagram|signal/],
  ['work', /slack|microsoft teams|notion|linear|asana|trello|jira/]
]
// Chat apps: lists stay as plain sentences there (setting "auto, except chats")
const CHAT = /whatsapp|telegram|discord|signal|messenger|instagram|wechat|line\b|viber|imessage|snapchat|slack|teams|mattermost|skype/

// Browsers end the window title with their own name ("… - Gmail - Brave"); Edge may add a profile and a zero-width space
const BROWSER_SUFFIX = /(?:\s+(?:and \d+ more pages?|[-–—]\s+(?:personal|work|profile \d+)))*\s+[-–—]\s+(?:google chrome|brave|microsoft\W*edge|mozilla firefox|firefox|opera|vivaldi|arc|zen browser|zen|librewolf|waterfox)\s*$/u

export function categoryOf(exe: string, title = ''): AppCategory {
  const e = exe.toLowerCase()
  if (BROWSER.test(e)) {
    const t = title.toLowerCase().replace(BROWSER_SUFFIX, '')
    return WEB.find(([, rx]) => rx.test(t))?.[0] ?? 'other'
  }
  return RULES.find(([, rx]) => rx.test(e))?.[0] ?? 'other'
}

export const isChat = (exe: string, title = ''): boolean => CHAT.test(BROWSER.test(exe.toLowerCase()) ? title.toLowerCase() : exe.toLowerCase())

// A NEW compose window (title still the placeholder) in Outlook or Gmail: the subject box is one Shift+Tab before the body. Replies and anything else: no.
export const hasSubjectBox = (exe: string, title = ''): boolean =>
  subjectEmpty(exe, title) && (BROWSER.test(exe.toLowerCase()) ? /\bgmail\b|\boutlook\b/i.test(title) : /^(?:outlook|olk)\.exe$/i.test(exe))

// Compose windows still showing their placeholder title have an empty subject; any other title (RE:, FW:, a real subject) means "present or unknown"
export const subjectEmpty = (exe: string, title = ''): boolean => categoryOf(exe, title) === 'email' && /^(?:new message|new mail|compose mail|untitled - message|\(no subject\)|write: \(no subject\))/i.test(title.trim())
