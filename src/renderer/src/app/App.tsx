import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { AppState, Settings } from '../../../shared/types'
import { api, getState } from '../api'
import { Icon, Logo } from '../icons'
import { Dictionary, History, Home, keyName, Snippets } from './pages'
import { SettingsPage, StylePage } from './settings'
import { activeChoice, EngineChooser, GroqSetup, KeyCapture } from './setup'
import { comboLabel } from '../../../shared/hotkeyMachine'
import { Notetaker } from './notetaker'
import { Insights } from './insights'
import { SpeedTest } from './speedtest'
import { MicTest, useSlider } from './ui'

// The OS theme: Electron's nativeTheme follows the Theme setting, so prefers-color-scheme already holds light/dark.
const dark = matchMedia('(prefers-color-scheme: dark)')
const applyTheme = () => document.documentElement.setAttribute('data-theme', dark.matches ? 'dark' : 'light')
applyTheme()
dark.addEventListener('change', applyTheme)

const NAV = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'notes', label: 'Notetaker', icon: 'rec' },
  { id: 'insights', label: 'Insights', icon: 'chart' },
  { id: 'history', label: 'History', icon: 'history' },
  { id: 'dictionary', label: 'Dictionary', icon: 'book' },
  { id: 'snippets', label: 'Snippets', icon: 'zap' },
  { id: 'style', label: 'Style', icon: 'pen' },
  { id: 'settings', label: 'Settings', icon: 'settings' }
]

export function App() {
  const [s, setS] = useState<AppState | null>(null)
  const [page, setPage] = useState(location.hash.slice(1) || 'home')
  useEffect(() => {
    void getState().then(setS)
    const offs = [api.on('state', setS), api.on('navigate', (p: string) => setPage(p))]
    return () => offs.forEach((f) => f())
  }, [])
  const look = s?.settings.look
  useEffect(() => {
    if (look) document.documentElement.setAttribute('data-look', look)
  }, [look])
  const navRef = useSlider<HTMLElement>(`${page}${!!s?.settings.onboarded}`)
  const mainRef = useRef<HTMLElement>(null)
  // page entrance: cards rise in one after another (48 ms apart, first 7 only)
  useLayoutEffect(() => mainRef.current?.querySelectorAll<HTMLElement>('.card').forEach((c, i) => c.style.setProperty('--order', String(Math.min(6, i)))), [page, !s])
  if (!s) return <div className="boot" />
  const cloud = s.settings.engineMode !== 'local' || s.settings.groqFormat
  const update = (patch: Partial<Settings>) => {
    setS({ ...s, settings: { ...s.settings, ...patch } })
    void api.invoke('settings:set', patch)
  }
  const props = { s, update }

  return (
    <div className="shell">
      <TitleBar />
      {!s.settings.onboarded ? (
        <Onboarding s={s} update={update} />
      ) : (
        <div className="frame">
          <aside className={`side ${s.settings.paused ? 'paused' : ''}`}>
            <div className="brand">
              <Logo size={31} />
              <span>Murmur</span>
            </div>
            <nav className="nav" aria-label="Main" ref={navRef}>
              <i className="pill" aria-hidden="true" />
              {NAV.map((n) => (
                <button key={n.id} className="navItem" aria-current={page === n.id ? 'page' : undefined} onClick={() => setPage(n.id)}>
                  <Icon name={n.icon} size={17} />
                  <span>{n.label}</span>
                </button>
              ))}
            </nav>
            <div className="sideStatus" title={(s.settings.paused ? 'Shortcut is off. ' : s.settings.handsfreeKeys.length ? `${comboLabel(s.settings.handsfreeKeys)} to dictate. ` : `Double-tap ${keyName(s.settings.triggerKey)} to dictate. `) + (cloud ? 'Speech or text is sent to Groq for the features you switched on. Everything else stays on this PC.' : 'Murmur makes no network requests. Speech is transcribed on this PC.')}>
              <b>
                <i className="statusDot" />
                {s.settings.paused ? 'Dictation paused' : 'Ready to dictate'}
              </b>
              <p className="netNote">{cloud ? 'Groq cloud in use' : 'Offline speech engine'}</p>
              <button className="btn ghost" onClick={() => update({ paused: !s.settings.paused })}>
                <Icon name={s.settings.paused ? 'play' : 'pause'} size={16} />
                <span>{s.settings.paused ? 'Resume' : 'Pause'}</span>
              </button>
            </div>
          </aside>
          <main className={`content ${page === 'home' || page === 'notes' ? page : ''}`} key={page} ref={mainRef}>
            {s.engine.state !== 'ready' && page !== 'settings' && (
              <div className={`banner ${s.engine.state === 'error' ? 'warn' : ''}`}>
                <Icon name="shield" size={16} />
                <span className="grow">{s.engine.state === 'error' ? s.engine.error : 'Speech engine is starting…'}</span>
                {s.engine.state === 'error' && (
                  <button className="btn small" onClick={() => setPage('settings')}>
                    Open settings
                  </button>
                )}
              </div>
            )}
            {page === 'home' && <Home {...props} go={setPage} />}
            {page === 'notes' && <Notetaker s={s} />}
            {page === 'insights' && <Insights s={s} />}
            {page === 'history' && <History {...props} />}
            {page === 'dictionary' && <Dictionary {...props} />}
            {page === 'snippets' && <Snippets {...props} />}
            {page === 'style' && <StylePage {...props} />}
            {page === 'settings' && <SettingsPage {...props} />}
          </main>
        </div>
      )}
    </div>
  )
}

function TitleBar() {
  return (
    <div className="titlebar">
      <span>Murmur</span>
      <button className="winBtn" aria-label="Minimise" onClick={() => void api.invoke('win:minimise')}>
        <Icon name="minus" size={16} stroke={1.6} />
      </button>
      <button className="winBtn" aria-label="Close to tray" onClick={() => void api.invoke('win:close')}>
        <Icon name="x" size={16} stroke={1.6} />
      </button>
    </div>
  )
}

/** Real pipeline check: records with the line, transcribes with the chosen engine, shows the text here. Never pasted anywhere. */
function PipelineTest() {
  const [st, setSt] = useState<{ busy?: boolean; text?: string; error?: string }>({})
  const run = async () => {
    setSt({ busy: true })
    const r = (await api.invoke('setup:test')) as { text?: string; error?: string }
    setSt(r)
  }
  return (
    <div className="pipeTest">
      {st.busy ? (
        <button className="btn primary" onClick={() => void api.invoke('dictate:stop')}>
          Listening… click to stop
        </button>
      ) : (
        <button className="btn" onClick={() => void run()}>
          Try a real dictation
        </button>
      )}
      <p className="small muted" aria-live="polite">
        {st.busy ? 'Say a sentence, then click stop.' : st.error ? <span className="err">{st.error}</span> : st.text !== undefined ? (st.text ? <>Heard: <b>“{st.text}”</b></> : "Didn't catch anything. Try again a bit louder.") : 'Not typed anywhere: the text only shows here.'}
      </p>
    </div>
  )
}

const ENGINE_NAME = { turbo: 'Graphics card (offline)', small: 'Processor (offline)', groq: 'Groq cloud' }

function Onboarding({ s, update }: { s: AppState; update: (p: Partial<Settings>) => void }) {
  const st = s.settings
  const [name, setName] = useState(st.userName)
  const [picked, setPicked] = useState(activeChoice(st))
  const [i, setI] = useState(0)
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => head.current?.focus(), [i])
  const busy = !!s.setup.switching && !s.setup.switching.error
  const active = activeChoice(st)
  // engine step: local pick must be active and running; Groq goes on to its backup page
  const engineOk = !busy && (picked === 'groq' || (active === picked && s.engine.state === 'ready'))
  const backupName = st.engineMode === 'groqThenLocal' ? ENGINE_NAME[st.localModel].replace(' (offline)', '') : 'none'

  const steps: { id: string; title: ReactNode; body: ReactNode; ok?: boolean }[] = [
    {
      id: 'welcome',
      title: <>Your voice, <em>beautifully written.</em></>,
      body: (
        <>
          <p className="lead">Murmur turns speech into clean text in any app: email, WhatsApp, ChatGPT, Docs. Speak, and it’s typed where your cursor is.</p>
          <ul className="privacy">
            <li><b>Where your audio goes:</b> with Graphics card or Processor it never leaves this PC. Only Groq mode sends audio, to Groq.</li>
            <li><b>The mic opens only when you ask</b>, and the line on screen always shows it.</li>
            <li><b>AI cleanup is off by default.</b> Cleanup is local rules unless you turn on Groq later.</li>
          </ul>
        </>
      )
    },
    {
      id: 'name',
      title: 'What should we call you?',
      body: (
        <>
          <p className="lead">Used to sign off your emails, like &quot;Kind regards, {name.trim() || 'your name'}&quot;. Optional, change it any time.</p>
          <input className="nameInput" aria-label="Your name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => update({ userName: name.trim() })} />
        </>
      )
    },
    {
      id: 'engine',
      title: 'How should Murmur listen?',
      body: (
        <>
          <EngineChooser s={s} update={update} picked={picked} onPick={setPicked} />
          <p className="small muted">{picked !== 'groq' && !s.setup.models[picked] ? 'Click a card to download its model (once). ' : ''}Murmur checks the download and tests it on a real sentence before it takes over.</p>
        </>
      ),
      ok: engineOk
    },
    ...(picked === 'groq'
      ? [{ id: 'groq', title: 'Groq key and backup', body: <GroqSetup s={s} update={update} />, ok: !busy && active === 'groq' }]
      : []),
    {
      id: 'keys',
      title: 'Your shortcuts',
      body: (
        <>
          <p className="lead">Two ways to dictate. Click one to change it, press your keys, let go.</p>
          <div className="keyRows">
            <div><b>Push to talk</b><span className="small muted">Hold, speak, let go.</span><KeyCapture value={st.holdKeys} onChange={(k) => update({ holdKeys: k })} label="push to talk" /></div>
            <div><b>Hands-free</b><span className="small muted">Press once to start, again to stop.</span><KeyCapture value={st.handsfreeKeys} onChange={(k) => update({ handsfreeKeys: k })} label="hands-free" /></div>
          </div>
        </>
      )
    },
    {
      id: 'mic',
      title: 'Check your microphone',
      body: (
        <>
          <p className="lead">Watch the bars move, then try a real dictation. You can skip this.</p>
          <MicTest deviceId={st.micDeviceId} />
          <PipelineTest />
          <p className="small muted">
            Nothing moving?{' '}
            <button className="link" onClick={() => void api.invoke('open:url', 'ms-settings:privacy-microphone')}>
              Allow desktop apps to use the microphone
            </button>
          </p>
        </>
      )
    },
    { id: 'speed', title: 'How fast do you speak?', body: <SpeedTest onDone={() => next()} onSkip={() => next()} /> },
    {
      id: 'done',
      title: "You're all set",
      body: (
        <ul className="summary">
          {name.trim() && <li><span>Name</span><b>{name.trim()}</b></li>}
          <li><span>Engine</span><b>{ENGINE_NAME[active]}</b></li>
          {active === 'groq' && <li><span>Backup</span><b>{backupName}</b></li>}
          <li><span>Push to talk</span><b>{st.holdKeys.length ? comboLabel(st.holdKeys) : 'Off'}</b></li>
          <li><span>Hands-free</span><b>{st.handsfreeKeys.length ? comboLabel(st.handsfreeKeys) : 'Off'}</b></li>
        </ul>
      )
    }
  ]
  const step = Math.min(i, steps.length - 1)
  const cur = steps[step]
  const last = step === steps.length - 1
  const ok = cur.ok !== false
  const next = () => {
    if (!ok) return
    if (cur.id === 'name') update({ userName: name.trim() })
    if (last) update({ onboarded: true })
    else setI(step + 1)
  }
  return (
    <div className="onboard">
      <div
        className="onboardCard"
        key={cur.id}
        onKeyDown={(e) => {
          const t = e.target as HTMLElement
          if (e.key === 'Enter' && !(t instanceof HTMLButtonElement) && !(t instanceof HTMLTextAreaElement) && !(t instanceof HTMLInputElement && t.type === 'password')) (e.preventDefault(), next())
        }}
      >
        <Logo size={44} />
        <h1 ref={head} tabIndex={-1}>{cur.title}</h1>
        {cur.body}
        <div className="onboardNav">
          <div className="dots" aria-label={`Step ${step + 1} of ${steps.length}`}>
            {steps.map((x, n) => (
              <span key={x.id} className={n === step ? 'on' : ''} />
            ))}
          </div>
          {step > 0 && (
            <button className="btn" onClick={() => setI(step - 1)}>
              Back
            </button>
          )}
          <button className="btn primary" disabled={!ok} onClick={next}>
            {last ? 'Start using Murmur' : cur.id === 'mic' || cur.id === 'speed' ? 'Continue (or skip)' : 'Continue'} <Icon name="arrow" size={15} />
          </button>
        </div>
      </div>
    </div>
  )
}
