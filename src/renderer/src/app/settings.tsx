import { useEffect, useState } from 'react'
import { cleanup } from '../../../shared/cleanup'
import { TRIGGER_KEYS, type AppState, type Settings, type Style } from '../../../shared/types'
import { api } from '../api'
import { Icon } from '../icons'
import { Card, CommitInput, MicTest, PageHead, Row, Segmented, Toggle, arrowNav } from './ui'
import { EngineSettings, KeyCapture } from './setup'

import { type Update, keyName } from './pages'

interface P { s: AppState; update: Update }

const STYLE_OPTS: { value: Style; label: string; sub: string }[] = [
  { value: 'neutral', label: 'Formal', sub: 'Caps + Punctuation' },
  { value: 'casual', label: 'Casual', sub: 'Caps + Less punctuation' },
  { value: 'veryCasual', label: 'Very casual', sub: 'No caps + Less punctuation' }
]
const CATS = [
  { id: 'personal', label: 'Personal messages', title: 'This style applies in personal messengers', apps: 'WhatsApp, Telegram, Discord, Signal, Messenger, Instagram' },
  { id: 'work', label: 'Work messages', title: 'This style applies in work chat', apps: 'Slack, Teams, Zoom, Webex, Notion, Linear' },
  { id: 'email', label: 'Email', title: 'This style applies in email and documents', apps: 'Outlook, Thunderbird, Mailspring, Word' },
  { id: 'other', label: 'Other', title: 'This style applies everywhere else', apps: 'Browsers, editors, notes and every other app' }
] as const
const BUBBLE = 'hey are you free for lunch tomorrow? let’s do 12 if that works for you.'

// ------------------------------------------------------------------ Style
const SAMPLE = "um so i think we should, uh, meet on tuesday no wait wednesday to finalise the colour scheme. i don't think it's ready yet"
export function StylePage({ s, update }: P) {
  const st = s.settings
  const [sample, setSample] = useState(SAMPLE)
  const [previewStyle, setPreviewStyle] = useState<Style>(st.styles.personal)
  
  const out = cleanup(sample, { british: st.british, rewrite: st.rewrite, style: previewStyle, vocabulary: st.vocabulary, replacements: st.replacements, snippets: st.snippets, customRules: st.customRules })
  const [tab, setTab] = useState<(typeof CATS)[number]['id']>('personal')
  const cat = CATS.find((c) => c.id === tab)!
  const bubble = (style: Style) => cleanup(BUBBLE, { british: st.british, rewrite: st.rewrite, style, vocabulary: st.vocabulary, replacements: [], snippets: [], customRules: [] })
  const [find, setFind] = useState('')
  const [repl, setRepl] = useState('')
  const [rx, setRx] = useState(false)
  return (
    <div className="page">
      <PageHead title="Style" sub="Deterministic rules: the same words and settings always give the same text." />
      <Card title="Live preview" desc="Type messy speech to see exactly what Murmur will write.">
        <div className="preview">
          <textarea rows={3} value={sample} onChange={(e) => setSample(e.target.value)} aria-label="Sample speech" />
          <div className="previewOut">
            <div className="hstack">
              <span className="small muted grow">Output</span>
              <Segmented value={previewStyle} options={STYLE_OPTS} onChange={setPreviewStyle} />
            </div>
            <p>{out || <span className="muted">Nothing to insert</span>}</p>
          </div>
        </div>
      </Card>
      <Card title="Writing">
        <Row label="Rewrite words" hint="Off (recommended): your words are kept, apart from um/uh and 'scratch that' corrections. On: also removes 'you know' / 'like' fillers and repeated words, and applies British English.">
          <Toggle on={st.rewrite} onChange={(v) => update({ rewrite: v })} label="Rewrite words" />
        </Row>
        <Row label="British English" hint="colour, organise, centre, travelled… needs Rewrite words on.">
          <Toggle on={st.british} onChange={(v) => update({ british: v })} label="British English" />
        </Row>
        <Row label="Lists" hint="Say three or more items with commas and they become bullet points. Saying &quot;bullet point&quot; always works.">
          <select aria-label="Lists" value={st.lists} onChange={(e) => update({ lists: e.target.value as Settings['lists'] })}>
            <option value="autoNoChat">Automatic, except in chats</option>
            <option value="auto">Automatic everywhere</option>
            <option value="spoken">Only when I say &quot;bullet point&quot;</option>
          </select>
        </Row>
        <Row label="Email layout" hint="Greeting, body and sign-off on their own lines, like a real email.">
          <select aria-label="Email layout" value={st.emailLayout} onChange={(e) => update({ emailLayout: e.target.value as Settings['emailLayout'] })}>
            <option value="emailApps">In email apps (Gmail, Outlook…)</option>
            <option value="anyApp">Any app, when it sounds like an email</option>
            <option value="off">Off</option>
          </select>
        </Row>
        <Row label="Your name" hint="Used after your sign-off, e.g. Kind regards, then your name.">
          <CommitInput aria-label="Your name" placeholder="Your name" value={st.userName} onCommit={(v) => update({ userName: v.trim() })} />
        </Row>
      </Card>
      <Card title="Style" desc="Murmur detects the app you are in and writes to match. Nothing to set up.">
        <div className="styleTabs" role="tablist" aria-label="App type" onKeyDown={arrowNav}>
          {CATS.map((c) => (
            <button key={c.id} id={`styleTab-${c.id}`} role="tab" aria-selected={tab === c.id} aria-controls="stylePanel" tabIndex={tab === c.id ? 0 : -1} className={tab === c.id ? 'on' : ''} onClick={() => setTab(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
        <div id="stylePanel" role="tabpanel" aria-labelledby={`styleTab-${tab}`}>
        <div className="styleBanner">
          <h4>{cat.title}</h4>
          <p>{cat.apps}</p>
        </div>
        <div className="styleCards" role="radiogroup">
          {STYLE_OPTS.map((o) => (
            <button key={o.value} role="radio" aria-checked={st.styles[tab] === o.value} className={`styleCard ${st.styles[tab] === o.value ? 'on' : ''}`} onClick={() => update({ styles: { ...st.styles, [tab]: o.value } })}>
              <b>{o.label}</b>
              <span>{o.sub}</span>
              <i className="bubble">{bubble(o.value)}</i>
            </button>
          ))}
        </div>
        </div>
      </Card>
      <Card title="Custom rules" desc="Your own find → replace, run on every dictation. Tick regex for patterns ($1 works in the replacement).">
        <div className="pairs">
          {st.customRules.map((r, i) => (
            <div className="pair" key={i}>
              <CommitInput value={r.find} onCommit={(v) => update({ customRules: st.customRules.map((x, j) => (j === i ? { ...x, find: v } : x)) })} />
              <Icon name="arrow" size={16} />
              <CommitInput value={r.replace} onCommit={(v) => update({ customRules: st.customRules.map((x, j) => (j === i ? { ...x, replace: v } : x)) })} />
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
            <input placeholder="Find" value={find} onChange={(e) => setFind(e.target.value)} />
            <Icon name="arrow" size={16} />
            <input placeholder="Replace with" value={repl} onChange={(e) => setRepl(e.target.value)} />
            <label className="hstack small muted">
              <input type="checkbox" checked={rx} onChange={(e) => setRx(e.target.checked)} /> regex
            </label>
            <button className="btn small" disabled={!find}>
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

export function SettingsPage({ s, update }: P) {
  const [upd, setUpd] = useState('')
  const st = s.settings
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])
  useEffect(() => {
    const load = () => navigator.mediaDevices.enumerateDevices().then((d) => setMics(d.filter((x) => x.kind === 'audioinput' && x.deviceId !== 'default' && x.deviceId !== 'communications')))
    void load()
    navigator.mediaDevices.addEventListener('devicechange', load)
    return () => navigator.mediaDevices.removeEventListener('devicechange', load)
  }, [])
  return (
    <div className="page">
      <PageHead title="Settings" sub="Everything is stored on this PC. Murmur works offline unless you turn on Groq." />
      <div className="settingsGrid">
        <div>
        <Card title="Shortcuts" desc="Click a shortcut, press the keys you want together, then let go. Esc cancels.">
          <Row label="Hands-free" hint="Press once to start dictating, press again to finish.">
            <KeyCapture label="hands-free shortcut" value={st.handsfreeKeys} onChange={(k) => update({ handsfreeKeys: k })} />
          </Row>
          <Row label="Hold to talk" hint="Hold while you speak; let go to finish.">
            <KeyCapture label="hold-to-talk shortcut" value={st.holdKeys} onChange={(k) => update({ holdKeys: k })} />
          </Row>
          <Row label="Meeting notes" hint="Starts and stops notes.">
            <KeyCapture label="notes shortcut" value={st.notesKeys} onChange={(k) => update({ notesKeys: k })} />
          </Row>
          <Row label="Double-tap key" hint="Also works: double-tap to start, hold the second tap for push-to-talk.">
            <select aria-label="Dictation key" value={st.triggerKey} onChange={(e) => update({ triggerKey: e.target.value })}>
              {TRIGGER_KEYS.map((k) => (
                <option key={k} value={k}>
                  {keyName(k)} ×2
                </option>
              ))}
            </select>
          </Row>
          <Row label="Double-tap speed" hint={`Two taps within ${st.doubleTapMs} ms count as a double-tap.`}>
            <input aria-label="Double-tap speed" type="range" min={200} max={700} step={25} value={st.doubleTapMs} onChange={(e) => update({ doubleTapMs: Number(e.target.value) })} />
          </Row>
          <Row label="Push-to-talk hold" hint={`Holding the second tap longer than ${st.holdMs} ms means push-to-talk.`}>
            <input aria-label="Push-to-talk hold" type="range" min={200} max={800} step={25} value={st.holdMs} onChange={(e) => update({ holdMs: Number(e.target.value) })} />
          </Row>
          <Row label="Offer notes on calls" hint="Suggests notes when a call window appears.">
            <Toggle on={st.meetingDetect} onChange={(v) => update({ meetingDetect: v })} label="Offer notes when a call is detected" />
          </Row>
          <Row label="Pause shortcut" hint="Murmur ignores the key until you resume.">
            <Toggle on={st.paused} onChange={(v) => update({ paused: v })} label="Pause shortcut" />
          </Row>
        </Card>

        <Card title="Microphone" desc="Opened only while you dictate. The Windows mic indicator shows exactly when.">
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
          <Row label="Level check" hint={<button className="link" onClick={() => void api.invoke('open:url', 'ms-settings:privacy-microphone')}>Windows microphone privacy settings</button>}>
            <MicTest deviceId={st.micDeviceId} />
          </Row>
          <Row label="Start and stop sounds">
            <Toggle on={st.sounds} onChange={(v) => update({ sounds: v })} label="Sounds" />
          </Row>
        </Card>

        <Card title="Appearance & system">
          <Row label="Look" hint="Apple calm or ColorOS fresh.">
            <Segmented
              value={st.look}
              options={[
                { value: 'calm', label: 'Apple calm' },
                { value: 'fresh', label: 'ColorOS fresh' }
              ]}
              onChange={(v) => update({ look: v })}
            />
          </Row>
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
          <Row label="Launch at login" hint="Starts quietly in the system tray.">
            <Toggle on={st.launchAtLogin} onChange={(v) => update({ launchAtLogin: v })} label="Launch at login" />
          </Row>
          <Row label="Copy to clipboard" hint="Every dictation stays on your clipboard so you can paste it again. Off puts back whatever you had copied before.">
            <Toggle on={st.keepClipboard} onChange={(v) => update({ keepClipboard: v })} label="Copy to clipboard" />
          </Row>
          <Row label="Setup" hint="Walk through name, engine, shortcuts and the mic test again.">
            <button className="btn small" onClick={() => update({ onboarded: false })}>
              Run setup again
            </button>
          </Row>
        </Card>
        </div>
        <div>
        <Card title="Speech engine" desc="How your voice becomes text. Graphics card mode is the most accurate and runs fully offline.">
          <EngineSettings s={s} update={update} />
        </Card>

        <Card title="Engine status" desc="The speech engine running on this PC.">
          <Row label="Status" hint={s.engine.state === 'error' ? s.engine.error : 'English only. Starts with Murmur and stays ready.'}>
            <span className={s.engine.state === 'ready' ? 'okText' : s.engine.state === 'error' ? 'errText' : 'muted'}>
              {s.engine.state === 'ready' ? 'Ready' : s.engine.state === 'error' ? 'Error' : 'Starting…'}
            </span>
          </Row>
          <Row label="Model">{s.engine.model}</Row>
          <Row label="CPU threads" hint="Matches your CPU by default. Fewer threads leave more CPU free.">
            <select aria-label="CPU threads" value={st.threads} onChange={(e) => update({ threads: Number(e.target.value) })}>
              {[2, 4, 6, 8, 12].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </Row>
          <Row label="Speed test" hint="Transcribes one second of silence locally.">
            <EngineTest />
          </Row>
        </Card>

        <Card title="Updates">
          <Row label="Update automatically" hint={`Murmur downloads new versions in the background and installs them when you're not dictating.`}>
            <Toggle on={st.checkUpdates} onChange={(v) => update({ checkUpdates: v })} label="Update automatically" />
          </Row>
          <Row label="Version">
            <b className="numbers">{s.version}</b>
            <button
              className="btn small"
              onClick={async () => {
                const r = await api.invoke<{ status: string; version: string }>('update:check')
                setUpd(r.status === 'uptodate' ? 'Up to date' : r.status === 'downloading' ? `Downloading ${r.version}…` : r.status === 'waiting' ? "Will install when you're not dictating" : r.status === 'blocked' ? "Update couldn't install by itself. Restart Murmur to finish." : "Couldn't reach GitHub")
              }}
            >
              Check now
            </button>
            {upd && <span className="muted small">{upd}</span>}
          </Row>
        </Card>

        <Card title="Privacy">
          <ul className="privacy">
            <li>
              <b>Offline in Graphics card and Processor modes.</b> Audio and text stay on this PC. In Groq mode, or with AI cleanup on, the audio or text is sent to Groq. Other connections: the one-off model download and an update check you can turn off.
            </li>
            <li>
              <b>AI cleanup is off by default.</b> Cleanup, dictionary, snippets and styles are plain rules; AI cleanup (Groq) only runs if you turn it on.
            </li>
            <li>
              <b>No hidden recording.</b> The mic opens on your shortcut, shows the recording pill, and closes the moment you stop.
            </li>
            <li>
              <b>Audio is kept only if you ask.</b> Dictation audio stays in memory so a failed dictation can be retried. Meeting audio is saved only when Keep audio is on.
            </li>
          </ul>
        </Card>

        </div>
      </div>
    </div>
  )
}
