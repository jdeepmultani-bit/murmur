// Shortcut capture, speech-engine choice (local GPU / CPU / Groq) and model downloads. Used by Settings and first-run setup.
import { useState } from 'react'
import { comboLabel } from '../../../shared/hotkeyMachine'
import type { AppState, Settings } from '../../../shared/types'
import { api } from '../api'
import { Icon } from '../icons'
import { Row, Toggle } from './ui'

// Glyphs icons.tsx doesn't have yet (paths from the approved mock).
const GLYPH = {
  sparkle: 'M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10Z',
  mail: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 7l9 6 9-6',
  chip: 'M8 6h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4m-12-5h4v4h-4z',
  cloud: 'M7 19a4 4 0 0 1-1-8 6 6 0 0 1 11-3 5 5 0 0 1 0 11Z',
  keyboard: 'M4.5 6h15a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM6 10h1m4 0h1m4 0h1M6 14h1m4 0h6',
  window: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM4 8h16',
  sliders: 'M3 7h10M17 7h4M3 17h4M11 17h10M15 5a2 2 0 1 0 0 4 2 2 0 1 0 0-4zM9 15a2 2 0 1 0 0 4 2 2 0 1 0 0-4z',
  off: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8'
}
export function Glyph({ name, size = 18 }: { name: keyof typeof GLYPH; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={GLYPH[name]} />
    </svg>
  )
}

type Update = (patch: Partial<Settings>) => void

/** Click, press the keys you want (e.g. Ctrl + Win), release. Esc cancels. */
export function KeyCapture({ value, onChange, label }: { value: string[]; onChange: (k: string[]) => void; label: string }) {
  const [busy, setBusy] = useState(false)
  const grab = async () => {
    setBusy(true)
    const keys = (await api.invoke('hotkey:capture')) as string[]
    setBusy(false)
    if (keys.length) onChange(keys)
  }
  return (
    <div className="keyCap">
      <button className={`btn keyCapBtn ${busy ? 'live' : ''}`} aria-label={`Change ${label}`} onClick={() => void grab()}>
        {busy ? 'Press your keys…' : value.length ? comboLabel(value) : 'Off'}
      </button>
      {value.length > 0 && !busy && (
        <button className="iconBtn" aria-label={`Turn off ${label}`} title="Turn off" onClick={() => onChange([])}>
          <Icon name="x" size={15} />
        </button>
      )}
    </div>
  )
}

type Choice = 'turbo' | 'small' | 'groq'
const SIZE = { turbo: '547 MB', small: '181 MB' }
const STEP: Record<string, string> = { checking: 'Checking…', downloading: 'Downloading…', verifying: 'Verifying download…', testing: 'Testing with real speech…', activating: 'Switching…', cleaning: 'Tidying up…' }

/** Which engine is in charge now. */
export const activeChoice = (st: Settings): Choice => (st.engineMode === 'groq' || st.engineMode === 'groqThenLocal' ? 'groq' : st.localModel)
const switchTo = (mode: Settings['engineMode'], model: 'turbo' | 'small' | null) => void api.invoke('engine:switch', { mode, model })

function ModelStatus({ s, id }: { s: AppState; id: 'turbo' | 'small' }) {
  const d = s.setup.download
  const sw = s.setup.switching
  if (d && d.model === id && !d.error && sw && !sw.error)
    return (
      <span className="dl">
        <span className="dlBar">
          <i style={{ width: `${d.pct}%` }} />
        </span>
        <span className="small muted">{d.pct}%</span>
      </span>
    )
  if (sw && !sw.error && sw.model === id && sw.mode !== 'groq') return <span className="small muted">{STEP[sw.step] ?? 'Working…'}</span>
  if (!s.setup.models[id]) return <span className="small muted">{`Not installed · ${SIZE[id]} download`}</span>
  const active = activeChoice(s.settings) === id || (s.settings.engineMode === 'groqThenLocal' && s.settings.localModel === id)
  if (active) return <span className="small okText">{activeChoice(s.settings) === id ? 'Active' : 'Active as Groq backup'}</span>
  return <span className="small muted">Installed</span>
}

const link = (url: string) => void api.invoke('open:url', url)
/** Step by step: getting a free Groq key. Links open in the browser. */
function GroqHowTo() {
  return (
    <ol className="howTo">
      <li>
        Open{' '}
        <button className="link" onClick={() => link('https://console.groq.com/keys')}>
          console.groq.com/keys
        </button>{' '}
        and sign in (free, Google or email).
      </li>
      <li>
        Click <b>Create API Key</b>, name it “Murmur”, and copy the key (it starts with <code>gsk_</code>). Groq shows it only once.
      </li>
      <li>Paste it below and click Save. It's stored encrypted on this PC and only sent to Groq.</li>
      <li className="small muted">
        Free tier limits apply; see{' '}
        <button className="link" onClick={() => link('https://console.groq.com/settings/limits')}>
          your limits
        </button>
        . Groq hears your audio, so use an offline engine for anything private.
      </li>
    </ol>
  )
}

function GroqKey({ s, update }: { s: AppState; update: Update }) {
  const [k, setK] = useState('')
  const saved = s.settings.groqKey === 'set'
  return (
    <form
      className="groqKey"
      onSubmit={(e) => {
        e.preventDefault()
        if (k.trim()) update({ groqKey: k.trim() })
        setK('')
      }}
    >
      <input type="password" autoComplete="off" spellCheck={false} aria-label="Groq API key" placeholder={saved ? 'Key saved (encrypted). Paste a new one to replace it' : 'gsk_…  (free at console.groq.com/keys)'} value={k} onChange={(e) => setK(e.target.value)} />
      <button className="btn" type="submit" disabled={!k.trim()}>
        Save
      </button>
      {saved && (
        <button className="btn" type="button" disabled={activeChoice(s.settings) === 'groq'} title={activeChoice(s.settings) === 'groq' ? 'Switch to Graphics card or Processor first' : undefined} onClick={() => update({ groqKey: '', groqFormat: false, engineMode: 'local' })}>
          Remove
        </button>
      )}
    </form>
  )
}

const OPTS = [
  { id: 'turbo', title: 'Graphics card', sub: 'Most accurate. Offline, near instant.', g: 'chip' },
  { id: 'small', title: 'Processor', sub: 'Any PC. Offline, a bit slower.', g: 'sliders' },
  { id: 'groq', title: 'Groq cloud', sub: 'Fast anywhere. Audio goes to Groq.', g: 'cloud' }
] as const

/** Shows a failed switch; the previous engine is still running. */
function SwitchError({ s }: { s: AppState }) {
  const e = s.setup.switching?.error
  return e ? <p className="small err" role="alert">Could not switch: {e}. Your previous engine is still active.</p> : null
}

/** Groq key plus the backup engine used when Groq is unreachable. Picking a backup switches to Groq (after a real test). */
export function GroqSetup({ s, update }: { s: AppState; update: Update }) {
  const st = s.settings
  const busy = !!s.setup.switching && !s.setup.switching.error
  const on = (b: 'turbo' | 'small' | null) => activeChoice(st) === 'groq' && (b ? st.engineMode === 'groqThenLocal' && st.localModel === b : st.engineMode === 'groq')
  const BACKUPS = [
    { b: 'turbo', title: 'Graphics card', sub: `${s.setup.models.turbo ? 'Installed' : SIZE.turbo + ' download'}.`, g: 'chip' },
    { b: 'small', title: 'Processor', sub: `${s.setup.models.small ? 'Installed' : SIZE.small + ' download'}.`, g: 'sliders' },
    { b: null, title: 'No backup', sub: 'If Groq is down you get a clear error.', g: 'off' }
  ] as const
  return (
    <>
      {st.groqKey !== 'set' && <GroqHowTo />}
      <GroqKey s={s} update={update} />
      <p className="small muted">Backup engine, used only when Groq is offline or busy. A rejected key never falls back silently.</p>
      <div className="choiceGrid">
        {BACKUPS.map((o) => (
          <button key={o.title} className="choice" disabled={busy || st.groqKey !== 'set'} aria-pressed={on(o.b)} onClick={() => switchTo(o.b ? 'groqThenLocal' : 'groq', o.b)}>
            <Glyph name={o.g} />
            <b>{o.title}</b>
            <span>{o.sub}</span>
          </button>
        ))}
      </div>
      {st.groqKey !== 'set' && <p className="small muted">Save your key first.</p>}
      {busy && s.setup.switching?.mode.startsWith('groq') && <p className="small muted">{STEP[s.setup.switching.step] ?? 'Working…'}</p>}
      <SwitchError s={s} />
    </>
  )
}

/** The three ways to run speech recognition. Picking a local card switches safely (download, verify, test, then switch). */
export function EngineChooser({ s, update, picked, onPick }: { s: AppState; update: Update; picked?: Choice; onPick?: (c: Choice) => void }) {
  const st = s.settings
  const [groqOpen, setGroqOpen] = useState(false)
  const busy = !!s.setup.switching && !s.setup.switching.error
  const sel = picked ?? (groqOpen ? 'groq' : activeChoice(st))
  const pick = (c: Choice) => {
    onPick?.(c)
    if (c === 'groq') return setGroqOpen(true)
    setGroqOpen(false)
    if (activeChoice(st) !== c || !s.setup.models[c]) switchTo(st.engineMode === 'localThenGroq' ? 'localThenGroq' : 'local', c)
  }
  return (
    <>
      <p className="small muted gpuNote">
        {s.setup.gpu ? (
          <>
            Graphics card found: <b>{s.setup.gpu}</b>. {s.setup.strongGpu ? 'Graphics card mode is recommended.' : 'It looks like a built-in one, so Processor or Groq may be faster.'}
          </>
        ) : (
          'Checking your graphics card…'
        )}
      </p>
      <div className="choiceGrid">
        {OPTS.map((o) => (
          <button key={o.id} className="choice" disabled={busy} onClick={() => pick(o.id)} aria-pressed={sel === o.id}>
            <Glyph name={o.g} />
            <b>{o.title}</b>
            <span>{o.sub}</span>
            <em className="engineFoot">{o.id !== 'groq' ? <ModelStatus s={s} id={o.id} /> : <span className={`small ${activeChoice(st) === 'groq' ? 'okText' : 'muted'}`}>{activeChoice(st) === 'groq' ? 'Active' : st.groqKey === 'set' ? 'Key saved' : 'Needs a key'}</span>}</em>
          </button>
        ))}
      </div>
      {!onPick && sel === 'groq' ? <GroqSetup s={s} update={update} /> : <SwitchError s={s} />}
      {!onPick && sel !== 'groq' && (
        <Row label="Groq backup" hint="If this PC's engine fails, use Groq instead. Needs a key.">
          <Toggle on={st.engineMode === 'localThenGroq'} onChange={(v) => update({ engineMode: v ? 'localThenGroq' : 'local' })} label="Use Groq as a backup" />
        </Row>
      )}
    </>
  )
}

function AiTest() {
  const [r, setR] = useState<{ busy?: boolean; ok?: boolean; ms?: number; raw?: string; text?: string; error?: string } | null>(null)
  const run = async () => {
    setR({ busy: true })
    setR((await api.invoke('ai:test')) as typeof r)
  }
  return (
    <div className="aiTest">
      <button className="btn small" disabled={!!r?.busy} onClick={() => void run()}>
        {r?.busy ? 'Testing…' : 'Test AI cleanup'}
      </button>
      {r && !r.busy && (
        <p className="small" aria-live="polite">
          {r.ok ? <><span className="okText">Works, {r.ms} ms.</span> “{r.raw}” → <b>“{r.text}”</b></> : <span className="err">{r.error}</span>}
        </p>
      )}
    </div>
  )
}

/** Settings card: engine, Groq key and Groq formatting. */
export function EngineSettings({ s, update }: { s: AppState; update: Update }) {
  const st = s.settings
  return (
    <>
      <EngineChooser s={s} update={update} />
      {st.groqKey !== 'set' && activeChoice(st) !== 'groq' && st.engineMode !== 'localThenGroq' && (
        <Row label="Groq key" hint="Optional. For Groq cloud, the backup or AI clean-up.">
          <GroqKey s={s} update={update} />
        </Row>
      )}
      {st.groqKey !== 'set' && activeChoice(st) !== 'groq' && (
        <details className="howToWrap">
          <summary className="small">How to get a free Groq key</summary>
          <GroqHowTo />
        </details>
      )}
      <Row label="AI clean-up" hint="Uses Groq to polish dictation: false starts, punctuation, lists, emails. Sends text only, adds about 0.3 s. Falls back to Murmur's own rules if Groq is slow or adds words.">
        <Toggle on={st.groqFormat} onChange={(v) => update({ groqFormat: v })} label="AI cleanup with Groq" />
      </Row>
      {st.groqFormat && st.groqKey !== 'set' && <p className="small err">Add a Groq key above to use this.</p>}
      {st.groqKey === 'set' && <AiTest />}
    </>
  )
}
