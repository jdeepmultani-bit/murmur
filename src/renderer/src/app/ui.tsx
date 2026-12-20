import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../icons'

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)}>
      <span />
    </button>
  )
}

/** Arrow-key handler for a row of tabs or radios (put on the container): Left/Right wrap, Home/End jump; focus moves and the item is chosen. */
export function arrowNav(e: React.KeyboardEvent<HTMLElement>): void {
  const i = ['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(e.key)
  if (i < 0) return
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=tab],[role=radio]')]
  const at = all.indexOf(document.activeElement as HTMLElement)
  if (at < 0) return
  e.preventDefault()
  const to = all[i === 2 ? 0 : i === 3 ? all.length - 1 : (at + (i ? 1 : -1) + all.length) % all.length]
  to.focus()
  to.click()
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="radiogroup" onKeyDown={arrowNav}>
      {options.map((o) => (
        <button key={o.value} role="radio" aria-checked={o.value === value} tabIndex={o.value === value ? 0 : -1} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Card({ title, desc, children, actions }: { title?: string; desc?: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <section className="card">
      {title && (
        <header className="cardHead">
          <div className="grow">
            <h3>{title}</h3>
            {desc && <p className="muted">{desc}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  )
}

export function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="row">
      <div className="grow">
        <div className="rowLabel">{label}</div>
        {hint && <div className="muted small">{hint}</div>}
      </div>
      <div className="rowCtl" role="group" aria-label={label}>{children}</div>
    </div>
  )
}

export function PageHead({ title, sub, children }: { title: string; sub: ReactNode; children?: ReactNode }) {
  return (
    <header className="pageHead">
      <div>
        <h1>{title}</h1>
        <p className="muted">{sub}</p>
      </div>
      {children}
    </header>
  )
}

/** Text input that commits on blur / Enter, so typing doesn't write settings on every keystroke. */
export function CommitInput({ value, onCommit, ...rest }: { value: string; onCommit: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return <input {...rest} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onCommit(v)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
}

export function CommitArea({ value, onCommit, ...rest }: { value: string; onCommit: (v: string) => void } & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return <textarea {...rest} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onCommit(v)} />
}

/** Opens the mic only while the user is testing; stops after 10 s or on click. */
export function MicTest({ deviceId }: { deviceId: string }) {
  const [on, setOn] = useState(false)
  const [level, setLevel] = useState(0)
  const [err, setErr] = useState('')
  const stopRef = useRef<() => void>(() => {})
  useEffect(() => () => stopRef.current(), [])
  const start = async () => {
    setErr('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true })
      const ctx = new AudioContext()
      const an = ctx.createAnalyser()
      an.fftSize = 512
      ctx.createMediaStreamSource(stream).connect(an)
      const buf = new Float32Array(an.fftSize)
      let raf = 0
      const tick = () => {
        an.getFloatTimeDomainData(buf)
        let s = 0
        for (const x of buf) s += x * x
        setLevel(Math.min(1, Math.sqrt(s / buf.length) * 7))
        raf = requestAnimationFrame(tick)
      }
      tick()
      const t = setTimeout(() => stopRef.current(), 10_000)
      stopRef.current = () => {
        cancelAnimationFrame(raf)
        clearTimeout(t)
        stream.getTracks().forEach((x) => x.stop())
        void ctx.close()
        setOn(false)
        setLevel(0)
        stopRef.current = () => {}
      }
      setOn(true)
    } catch (e) {
      setErr((e as Error).name === 'NotAllowedError' ? 'Microphone blocked by Windows privacy settings' : 'No microphone found')
    }
  }
  return (
    <div className="micTest">
      <div className="meter" role="img" aria-label="Microphone level">
        {Array.from({ length: 24 }, (_, i) => (
          <span key={i} className={level * 24 > i ? 'lit' : ''} />
        ))}
      </div>
      <button className="btn" onClick={() => (on ? stopRef.current() : void start())}>
        <Icon name={on ? 'pause' : 'mic'} size={14} />
        {on ? 'Stop test' : 'Test mic'}
      </button>
      {err && <span className="errText small">{err}</span>}
    </div>
  )
}
