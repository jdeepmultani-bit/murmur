// Built-in app detection: maps the foreground .exe name (and, for browsers, the tab title) to a writing context, so nobody has to list apps by hand.
export type AppCategory = 'personal' | 'work' | 'email' | 'other'

const RULES: [AppCategory, RegExp][] = [
  ['personal', /whatsapp|telegram|discord|signal|messenger|instagram|wechat|line\b|viber|imessage|snapchat/],
  ['work', /slack|teams|zoom|webex|mattermost|skype|chime|notion|linear|asana|trello|jira|figma/],
  ['email', /outlook|olk|thunderbird|mailspring|mailbird|emclient|hxoutlook|spark|winword/]
]
// Web apps inside a browser are told apart by the window title, e.g. "Inbox (3) - me@gmail.com - Gmail"
const BROWSER = /chrome|msedge|brave|firefox|opera|vivaldi|arc|zen|librewolf|waterfox/
const WEB: [AppCategory, RegExp][] = [
  ['email', /gmail|outlook|yahoo mail|proton ?mail|zoho mail|fastmail|\binbox\b|new message|compose/],
  ['personal', /whatsapp|messenger|telegram|discord|instagram|signal/],
  ['work', /slack|microsoft teams|notion|linear|asana|trello|jira/]
]
// Chat apps: lists stay as plain sentences there (setting "auto, except chats")
const CHAT = /whatsapp|telegram|discord|signal|messenger|instagram|wechat|line\b|viber|imessage|snapchat|slack|teams|mattermost|skype/

export function categoryOf(exe: string, title = ''): AppCategory {
  const e = exe.toLowerCase()
  if (BROWSER.test(e)) {
    const t = title.toLowerCase()
    return WEB.find(([, rx]) => rx.test(t))?.[0] ?? 'other'
  }
  return RULES.find(([, rx]) => rx.test(e))?.[0] ?? 'other'
}

export const isChat = (exe: string, title = ''): boolean => CHAT.test(BROWSER.test(exe.toLowerCase()) ? title.toLowerCase() : exe.toLowerCase())
