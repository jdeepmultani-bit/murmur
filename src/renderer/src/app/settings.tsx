import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cleanup } from '../../../shared/cleanup'
import { TRIGGER_KEYS, type AppState, type Settings, type Style } from '../../../shared/types'
import { api } from '../api'
import { Icon } from '../icons'
import { Card, CommitInput, MicTest, PageHead, Row, Segmented, Toggle, arrowNav } from './ui'
import { EngineSettings, Glyph, KeyCapture } from './setup'
import { type Update, keyName } from './pages'
import './settings.css'
import { SpeedTest } from './speedtest'

interface P { s: AppState; update: Update }

/** Icon chip + title + one muted line, first child of a Card (Card has no icon slot yet). */
function CardTitle({ icon, title, desc, tone, children }: { icon: ReactNode; title: string; desc?: ReactNode; tone?: 'c2' | 'c3' | 'c4'; children?: ReactNode }) {
  return (
    <header className="cardTitle">
      <span className={`chipIcon ${tone ?? ''}`}>{icon}</span>
      <div className="grow">
        <h3>{title}</h3>
        {desc && <p>{desc}</p>}
      </div>
      {children}
    </header>
  )
}

const TONES: { value: Style; label: string }[] = [
  { value: 'neutral', label: 'Formal' },
  { value: 'casual', label: 'Casual' },
  { value: 'veryCasual', label: 'Very casual' }
]
const CATS = [
  { id: 'personal', label: 'Personal', apps: 'WhatsApp, Telegram, Discord, Signal, Messenger, Instagram' },
  { id: 'work', label: 'Work', apps: 'Slack, Teams, Zoom, Webex, Notion, Linear' },
  { id: 'email', label: 'Email', apps: 'Outlook, Gmail, Thunderbird, Mailspring, Word' },
  { id: 'other', label: 'Other', apps: 'Browsers, editors, notes and every other app' }
] as const
type Cat = (typeof CATS)[number]['id']

// Hand-written examples per app type, in tone order Formal, Casual, Very casual.
const T = (s: Style) => TONES.findIndex((t) => t.value === s)
const PERSONAL = [
  ['Are we still meeting on Wednesday?', 'Yes. Would 6 pm at the café work for you?'],
  ['Still on for Wednesday?', 'Yep! See you at the café at six.'],
  ['wed still good?', 'yep, café at 6!']
]
const WORK = [
  'I’ve uploaded the revised brief. Please add your feedback by Wednesday so I can include it before the review.',
  'I’ve popped the updated brief in the shared folder. Could you take a look by Wednesday?',
  'updated brief is in the folder. drop any notes in by wed if you can!'
]
const EMAIL = [
  ['Request for feedback on the draft', 'Dear Priya,', 'Please review the attached draft and share your feedback by Wednesday. I will include your comments before Thursday’s review.', 'Kind regards,'],
  ['A quick look at the draft?', 'Hi Priya,', 'I’ve attached the updated draft. Could you send me your thoughts by Wednesday? Thanks for taking a look!', 'Thanks,'],
  ['quick draft check', 'hey priya,', 'draft’s attached. can you send me any notes by wed? thanks!', 'cheers,']
]
const OTHER = [
  'The next review will focus on the revised welcome flow. Feedback from the practice session will inform the final copy and the shortcut placement.',
  'At the next review, we’ll walk through the new welcome flow and use the practice session to decide what to change.',
  'next review is a run-through of the new welcome flow. after the practice session we’ll see what needs a tweak.'
]

function ToneExample({ cat, tone, name }: { cat: Cat; tone: Style; name: string }) {
  const i = T(tone)
  const n = i === 2 ? name.toLowerCase() : name
  if (cat === 'personal')
    return (
      <div className="chat">
        <p className="bubble">{PERSONAL[i][0]}</p>
        <p className="bubble mine">{PERSONAL[i][1]}</p>
      </div>
    )
  if (cat === 'work')
    return (
      <div className="workMsg">
        <span className="avatar">{name.slice(0, 2).toUpperCase()}</span>
        <div>
          <b>{name}</b> <span className="small muted">10:14 AM</span>
          <p>{WORK[i]}</p>
        </div>
      </div>
    )
  if (cat === 'email') {
    const [subject, greeting, body, sign] = EMAIL[i]
    return (
      <div className="mail">
        <div className="mailMeta">
          <span><b>To:</b> {i === 2 ? 'priya' : 'Priya'} &lt;priya@example.com&gt;</span>
          <span><b>Subject:</b> {subject}</span>
        </div>
        <p>{greeting}</p>
        <p>{body}</p>
        <p>{sign}<br />{n}</p>
      </div>
    )
  }
  return <p className="docPara">{OTHER[i]}</p>
}

// ------------------------------------------------------------------ Style
const SAMPLE = "um so i think we should, uh, meet on tuesday no wait wednesday to finalise the colour scheme. i don't think it's ready yet"
export function StylePage({ s, update }: P) {
  const st = s.settings
  const [sample, setSample] = useState(SAMPLE)
  const [previewStyle, setPreviewStyle] = useState<Style>(st.styles.personal)
  const out = cleanup(sample, { british: st.british, rewrite: st.rewrite, style: previewStyle, vocabulary: st.vocabulary, replacements: st.replacements, snippets: st.snippets, customRules: st.customRules })
  const [tab, setTab] = useState<Cat>('personal')
  const cat = CATS.find((c) => c.id === tab)!
  const [find, setFind] = useState('')
  const [repl, setRepl] = useState('')
  const [rx, setRx] = useState(false)
  // sliding pill under the active app tab
  const tabsRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const b = tabsRef.current?.querySelector<HTMLElement>('[aria-selected=true]')
    if (b) (tabsRef.current!.style.setProperty('--x', `${b.offsetLeft}px`), tabsRef.current!.style.setProperty('--w', `${b.offsetWidth}px`))
  }, [tab])
  return (
    <div className="page stylePage">
      <PageHead title="Style" sub="Choose how Murmur writes in your apps." />
      <Card>
        <CardTitle icon={<Glyph name="sparkle" />} title="Live preview" desc="Type as you’d speak.">
          <Segmented value={previewStyle} options={TONES} onChange={setPreviewStyle} />
        </CardTitle>
        <div className="preview">
          <textarea rows={4} value={sample} onChange={(e) => setSample(e.target.value)} aria-label="Sample speech" />
          <div className="previewOut">
            <strong>Output</strong>
            <p aria-live="polite">{out || <span className="muted">Nothing to insert</span>}</p>
          </div>
        </div>
      </Card>

      <Card>
        <CardTitle icon={<Icon name="pen" size={18} />} title="Writing" tone="c2" />
        <Row label="Rewrite words" hint="Removes fillers and repeated words.">
          <Toggle on={st.rewrite} onChange={(v) => update({ rewrite: v })} label="Rewrite words" />
        </Row>
        <Row label="British English" hint="Uses UK spelling when Rewrite words is on.">
          <Toggle on={st.british} onChange={(v) => update({ british: v })} label="British English" />
        </Row>
        <Row label="Lists" hint="Format spoken lists as bullets.">
          <select aria-label="Lists" value={st.lists} onChange={(e) => update({ lists: e.target.value as Settings['lists'] })}>
            <option value="autoNoChat">Automatic, except in chats</option>
            <option value="auto">Automatic everywhere</option>
            <option value="spoken">Only when I say “bullet point”</option>
          </select>
        </Row>
        <Row label="Email layout" hint="Put greetings and sign-offs on separate lines.">
          <select aria-label="Email layout" value={st.emailLayout} onChange={(e) => update({ emailLayout: e.target.value as Settings['emailLayout'] })}>
            <option value="emailApps">In email apps (Gmail, Outlook…)</option>
            <option value="anyApp">Any app, when it sounds like an email</option>
            <option value="off">Off</option>
          </select>
        </Row>
        <Row label="Your name" hint="Used in your email sign-off.">
          <CommitInput aria-label="Your name" placeholder="Your name" value={st.userName} onCommit={(v) => update({ userName: v.trim() })} />
        </Row>
      </Card>

      <Card>
        <CardTitle icon={<Glyph name="mail" />} title="Tone per app" desc="Murmur sees which app you’re in. Pick a tone for each kind." tone="c3" />
        <div className="toneBar">
          <div className="toneTabs" ref={tabsRef} role="tablist" aria-label="App type" onKeyDown={arrowNav}>
            {CATS.map((c) => (
              <button key={c.id} id={`toneTab-${c.id}`} role="tab" aria-selected={tab === c.id} aria-controls="tonePanel" tabIndex={tab === c.id ? 0 : -1} className={tab === c.id ? 'on' : ''} onClick={() => setTab(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
          <Segmented value={st.styles[tab]} options={TONES} onChange={(v) => update({ styles: { ...st.styles, [tab]: v } })} />
        </div>
        <div id="tonePanel" role="tabpanel" aria-labelledby={`toneTab-${tab}`}>
          <div className={`toneExample ${tab}`} key={`${tab}-${st.styles[tab]}`}>
            <ToneExample cat={tab} tone={st.styles[tab]} name={st.userName.trim() || 'Alex'} />
          </div>
          <p className="toneApps small muted">{cat.apps}</p>
        </div>
      </Card>

      <Card>
        <CardTitle icon={<Icon name="refresh" size={18} />} title="Custom rules" desc="Your own find → replace on every dictation. Tick regex for patterns ($1 works)." tone="c4" />
        <div className="pairs">
          {st.customRules.map((r, i) => (
            <div className="pair" key={i}>
              <CommitInput aria-label="Find" value={r.find} onCommit={(v) => update({ customRules: st.customRules.map((x, j) => (j === i ? { ...x, find: v } : x)) })} />
              <Icon name="arrow" size={16} />
              <CommitInput aria-label="Replace with" value={r.replace} onCommit={(v) => update({ customRules: st.customRules.map((x, j) => (j === i ? { ...x, replace: v } : x)) })} />
              <span className="tag">{r.regex ? 'regex' : 'phrase'}</span>
              <button className="iconBtn" aria-label="Remove" onClick={() => update({ customRules: st.customRules.filter((_, j) => j !== i) })}>
                <Icon name="trash" size={15} />
              </button>
            </div>
          ))}
          <form
            className="pair new"
            onSubmit={(e) => {
              e.preventDefault()
              if (find) update({ customRules: [...st.customRules, { find, replace: repl, regex: rx }] })
              setFind('')
              setRepl('')
            }}
          >
            <input aria-label="Find" placeholder="Find" value={find} onChange={(e) => setFind(e.target.value)} />
            <Icon name="arrow" size={16} />
            <input aria-label="Replace with" placeholder="Replace with" value={repl} onChange={(e) => setRepl(e.target.value)} />
            <label className="hstack small muted">
              <input type="checkbox" checked={rx} onChange={(e) => setRx(e.target.checked)} /> regex
            </label>
            <button className="btn small" aria-label="Add rule" disabled={!find}>
              <Icon name="plus" size={14} />
            </button>
          </form>
        </div>
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ Settings
function EngineTest() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    const r = await api.invoke<{ ok: boolean; ms?: number; error?: string }>('engine:test')
    setBusy(false)
    setMsg(r.ok ? { ok: true, text: `Works offline: 1 s of audio in ${r.ms} ms` } : { ok: false, text: r.error ?? 'Failed' })
  }
  return (
    <div className="hstack">
      <button className="btn" disabled={busy} onClick={() => void run()}>
        {busy ? 'Testing…' : 'Run test'}
      </button>
      {msg && <span className={msg.ok ? 'okText' : 'errText'}>{msg.text}</span>}
    </div>
  )
}

type Look = Settings['look']
const LOOKS: { value: Look; label: string; sub: string }[] = [
  { value: 'calm', label: 'Calm', sub: 'Quiet green, roomy' },
  { value: 'fresh', label: 'Fresh', sub: 'Bright blue, soft tints' }
]

export function SettingsPage({ s, update }: P) {
  const [upd, setUpd] = useState('')
  const [speed, setSpeed] = useState(false)
  const st = s.settings
  const look = st.look
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])
  useEffect(() => {
    const load = () => navigator.mediaDevices.enumerateDevices().then((d) => setMics(d.filter((x) => x.kind === 'audioinput' && x.deviceId !== 'default' && x.deviceId !== 'communications')))
    void load()
    navigator.mediaDevices.addEventListener('devicechange', load)
    return () => navigator.mediaDevices.removeEventListener('devicechange', load)
  }, [])
  return (
    <div className="page settingsPage">
      <PageHead title="Settings" sub="Set up how Murmur listens and runs." />
      <div className="setGrid">
        <Card>
          <CardTitle icon={<Glyph name="keyboard" />} title="Shortcuts" desc="Click one, press your keys, let go. Esc cancels." />
          <Row label="Hands-free" hint="Press once to start, again to finish.">
            <KeyCapture label="hands-free shortcut" value={st.handsfreeKeys} onChange={(k) => update({ handsfreeKeys: k })} />
          </Row>
          <Row label="Hold to talk" hint="Hold while you speak, let go to finish.">
            <KeyCapture label="hold-to-talk shortcut" value={st.holdKeys} onChange={(k) => update({ holdKeys: k })} />
          </Row>
          <Row label="Meeting notes" hint="Starts and stops notes.">
            <KeyCapture label="notes shortcut" value={st.notesKeys} onChange={(k) => update({ notesKeys: k })} />
          </Row>
          <Row label="Pause shortcut" hint="Murmur ignores the keys until you resume.">
            <Toggle on={st.paused} onChange={(v) => update({ paused: v })} label="Pause shortcut" />
          </Row>
        </Card>

        <Card>
          <CardTitle icon={<Icon name="mic" size={18} />} title="Microphone" desc="Opens only while you dictate." tone="c2" />
          <Row label="Input device">
            <select aria-label="Input device" value={st.micDeviceId} onChange={(e) => update({ micDeviceId: e.target.value })}>
              <option value="">System default</option>
              {mics.map((m) => (
                <option key={m.deviceId} value={m.deviceId}>
                  {m.label || 'Microphone'}
                </option>
              ))}
            </select>
          </Row>
          <div className="micBlock">
            <MicTest deviceId={st.micDeviceId} />
            <button className="link small" onClick={() => void api.invoke('open:url', 'ms-settings:privacy-microphone')}>
              Windows microphone privacy settings
            </button>
          </div>
          <Row label="Start and stop sounds">
            <Toggle on={st.sounds} onChange={(v) => update({ sounds: v })} label="Sounds" />
          </Row>
        </Card>

        <Card>
          <CardTitle icon={<Glyph name="chip" />} title="Speech engine" desc="How your voice becomes text. Graphics card is the most accurate and fully offline." tone="c3" />
          <EngineSettings s={s} update={update} />
        </Card>

        <Card>
          <CardTitle icon={<Glyph name="window" />} title="Appearance" />
          <div className="lookPick" role="radiogroup" aria-label="Look" onKeyDown={arrowNav}>
            {LOOKS.map((o) => (
              <button key={o.value} role="radio" aria-checked={look === o.value} tabIndex={look === o.value ? 0 : -1} className={`lookTile ${look === o.value ? 'on' : ''}`} onClick={() => update({ look: o.value as unknown as Settings['look'] })}>
                <span className={`lookPrev ${o.value}`} aria-hidden="true">
                  <i className="lpRail"><i /><i /><i /></i>
                  <i className="lpBody"><i className="lpHero" /><i className="lpRow"><i /><i /></i></i>
                </span>
                <b>{o.label}</b>
                <span className="small muted">{o.sub}</span>
              </button>
            ))}
          </div>
          <Row label="Theme">
            <Segmented
              value={st.theme}
              options={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' }
              ]}
              onChange={(v) => update({ theme: v })}
            />
          </Row>
        </Card>

        <Card>
          <CardTitle icon={<Icon name="refresh" size={18} />} title="Updates" desc={`Version ${s.version}`} tone="c4" />
          <Row label="Install automatically" hint="Downloads in the background, installs when you’re not dictating.">
            <Toggle on={st.checkUpdates} onChange={(v) => update({ checkUpdates: v })} label="Install updates automatically" />
          </Row>
          <div className="updNow">
            <button
              className="btn"
              onClick={async () => {
                const r = await api.invoke<{ status: string; version: string }>('update:check')
                setUpd(r.status === 'uptodate' ? 'Up to date' : r.status === 'downloading' ? `Downloading ${r.version}…` : r.status === 'waiting' ? "Will install when you're not dictating" : r.status === 'blocked' ? "Update couldn't install by itself. Restart Murmur to finish." : "Couldn't reach GitHub")
              }}
            >
              <Icon name="refresh" size={15} /> Check now
            </button>
            <span className="muted small" aria-live="polite">{upd}</span>
          </div>
        </Card>

        <Card>
          <CardTitle icon={<Icon name="settings" size={18} />} title="Double-tap and calls" desc="Extra ways to start, on top of your shortcuts." tone="c2" />
          <Row label="Double-tap key" hint="Double-tap to start, hold the second tap to push-to-talk.">
            <select aria-label="Dictation key" value={st.triggerKey} onChange={(e) => update({ triggerKey: e.target.value })}>
              {TRIGGER_KEYS.map((k) => (
                <option key={k} value={k}>
                  {keyName(k)} ×2
                </option>
              ))}
            </select>
          </Row>
          <Row label="Double-tap speed" hint={`Two taps within ${st.doubleTapMs} ms.`}>
            <input aria-label="Double-tap speed" type="range" min={200} max={700} step={25} value={st.doubleTapMs} onChange={(e) => update({ doubleTapMs: Number(e.target.value) })} />
          </Row>
          <Row label="Push-to-talk hold" hint={`Second tap held over ${st.holdMs} ms.`}>
            <input aria-label="Push-to-talk hold" type="range" min={200} max={800} step={25} value={st.holdMs} onChange={(e) => update({ holdMs: Number(e.target.value) })} />
          </Row>
          <Row label="Offer notes on calls" hint="Suggests notes when a call window appears.">
            <Toggle on={st.meetingDetect} onChange={(v) => update({ meetingDetect: v })} label="Offer notes when a call is detected" />
          </Row>
        </Card>

        <Card>
          <CardTitle icon={<Glyph name="chip" />} title="Engine status" desc="English only. Starts with Murmur and stays ready." tone="c3" />
          <Row label="Status" hint={s.engine.state === 'error' ? s.engine.error : undefined}>
            <span className={s.engine.state === 'ready' ? 'okText' : s.engine.state === 'error' ? 'errText' : 'muted'}>
              {s.engine.state === 'ready' ? 'Ready' : s.engine.state === 'error' ? 'Error' : 'Starting…'}
            </span>
          </Row>
          <Row label="Model">{s.engine.model}</Row>
          <Row label="CPU threads" hint="Fewer threads leave more CPU free.">
            <select aria-label="CPU threads" value={st.threads} onChange={(e) => update({ threads: Number(e.target.value) })}>
              {[2, 4, 6, 8, 12].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </Row>
          <Row label="Speed test" hint="Transcribes one second of silence locally.">
            <EngineTest />
          </Row>
          <Row label="Free memory when idle" hint="Unloads the speech model; it reloads in about a second when you press your shortcut.">
            <Segmented
              label="Free memory when idle"
              value={String(st.unloadModelMin)}
              options={[
                { value: '0', label: 'Off' },
                { value: '5', label: '5 min' },
                { value: '10', label: '10 min' },
                { value: '30', label: '30 min' }
              ]}
              onChange={(v) => update({ unloadModelMin: Number(v) })}
            />
          </Row>
          <Row label="Lighter drawing (no GPU)" hint="Uses less memory. Takes effect next time Murmur starts.">
            <Toggle on={st.softwareRender} onChange={(v) => update({ softwareRender: v })} label="Lighter drawing (no GPU)" />
          </Row>
        </Card>

        <Card>
          <CardTitle icon={<Icon name="settings" size={18} />} title="System" />
          <Row label="Launch at login" hint="Starts quietly in the system tray.">
            <Toggle on={st.launchAtLogin} onChange={(v) => update({ launchAtLogin: v })} label="Launch at login" />
          </Row>
          <Row label="Copy to clipboard" hint="Keeps each dictation on your clipboard. Off restores what you had copied.">
            <Toggle on={st.keepClipboard} onChange={(v) => update({ keepClipboard: v })} label="Copy to clipboard" />
          </Row>
          <Row label="Setup" hint="Name, engine, shortcuts and the mic test again.">
            <button className="btn" onClick={() => update({ onboarded: false })}>
              Run setup again
            </button>
            <button className="btn" onClick={() => setSpeed(true)}>
              Compare typing to speaking speed
            </button>
          </Row>
          {speed && <SpeedTest onDone={() => setSpeed(false)} onSkip={() => setSpeed(false)} />}
        </Card>

        <Card>
          <CardTitle icon={<Icon name="shield" size={18} />} title="Privacy" tone="c2" />
          <ul className="privacy">
            <li>
              <b>Offline in Graphics card and Processor modes.</b> Audio and text stay on this PC. In Groq mode, or with AI clean-up on, audio or text goes to Groq. Other connections: the one-off model download and an update check you can turn off.
            </li>
            <li>
              <b>AI clean-up is off by default.</b> Cleanup, dictionary, snippets and styles are plain rules.
            </li>
            <li>
              <b>No hidden recording.</b> The mic opens on your shortcut, shows the recording pill, and closes when you stop.
            </li>
            <li>
              <b>Audio is kept only if you ask.</b> Dictation audio stays in memory so a failed dictation can be retried. Meeting audio is saved only when Keep audio is on.
            </li>
          </ul>
        </Card>
      </div>
    </div>
  )
}
