import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AppState, Settings } from '../../../shared/types'
import { api, getState } from '../api'
import { Icon, Logo } from '../icons'
import { Dictionary, History, Home, keyName, SettingsPage, Snippets, StylePage } from './pages'
import { activeChoice, EngineChooser, GroqSetup, KeyCapture } from './setup'
import { comboLabel } from '../../../shared/hotkeyMachine'
import { Notetaker } from './notetaker'
import { Insights } from './insights'
import { MicTest } from './ui'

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
  if (!s) return <div className="boot" />
  const update = (patch: Partial<Settings>) => {
    setS({ ...s, settings: { ...s.settings, ...patch } })
    void api.invoke('settings:set', patch)
  }
  const props = { s, update }

  return (
    <div className="shell">
      <TitleBar s={s} />
      {!s.settings.onboarded ? (
        <Onboarding s={s} update={update} />
      ) : (
        <div className="frame">
          <nav className="side" aria-label="Main">
            <div className="brand">
              <Logo size={30} />
              <span>Murmur</span>
            </div>
            {NAV.map((n) => (
              <button key={n.id} className={`navItem ${page === n.id ? 'on' : ''}`} aria-current={page === n.id ? 'page' : undefined} onClick={() => setPage(n.id)}>
                <Icon name={n.icon} size={17} />
                {n.label}
              </button>
            ))}
            <div className="grow" />
            <div className={`statusCard ${s.settings.paused ? 'paused' : ''}`}>
              <div className="hstack">
                <span className="dot" />
                <b>{s.settings.paused ? 'Paused' : 'Ready'}</b>
              </div>
              <p className="small muted">
                {s.settings.paused ? 'Shortcut is off.' : (
                  <>
                    {s.settings.handsfreeKeys.length ? <>Press <kbd>{comboLabel(s.settings.handsfreeKeys)}</kbd> to dictate</> : <>Double-tap <kbd>{keyName(s.settings.triggerKey)}</kbd> to dictate</>}
                  </>
                )}
              </p>
              <p className="offlineBadge" title="Murmur makes no network requests. Speech is transcribed on this PC.">
                <Icon name="shield" size={12} /> Offline · 0 network requests
              </p>
              <button className="btn ghost small full" onClick={() => update({ paused: !s.settings.paused })}>
                <Icon name={s.settings.paused ? 'play' : 'pause'} size={13} />
                {s.settings.paused ? 'Resume' : 'Pause'}
              </button>
            </div>
          </nav>
          <main className="content" key={page}>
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
            {page === 'home' && <Home {...props} />}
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

function TitleBar({ s }: { s: AppState }) {
  const u = s.update
  const label = !u ? '' : u.state === 'downloading' ? `Downloading ${u.pct}%` : u.state === 'installing' ? 'Restarting…' : u.state === 'error' ? 'Update failed. Retry' : `Update to ${u.version}`
  return (
    <div className="titlebar">
      <div className="drag" />
      {u && (
        <button className="updateBtn" title={u.error} disabled={u.state === 'downloading' || u.state === 'installing'} onClick={() => void api.invoke('update:install')}>
          <Icon name="refresh" size={13} />
          {label}
        </button>
      )}
      <button className="winBtn" aria-label="Minimise" onClick={() => void api.invoke('win:minimise')}>
        <Icon name="minus" size={14} />
      </button>
      <button className="winBtn close" aria-label="Close to tray" onClick={() => void api.invoke('win:close')}>
        <Icon name="x" size={14} />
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
            <li><b>No AI rewriting.</b> Cleanup is local rules that give the same result every time.</li>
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
      <div className="onboardGlow" />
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
            <button className="btn ghost" onClick={() => setI(step - 1)}>
              Back
            </button>
          )}
          <button className="btn primary" disabled={!ok} onClick={next}>
            {last ? 'Start using Murmur' : cur.id === 'mic' ? 'Continue (or skip)' : 'Continue'} <Icon name="arrow" size={15} />
          </button>
        </div>
      </div>
    </div>
  )
}
