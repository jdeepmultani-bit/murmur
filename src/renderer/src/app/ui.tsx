import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../icons'

const reduced = matchMedia('(prefers-reduced-motion: reduce)')

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button role="switch" aria-checked={on} aria-label={label} className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)} />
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

/** Puts the sliding pill (::before, or a child .pill for vertical lists) under the chosen item: writes --x/--y/--w/--h on the container. */
export function useSlider<T extends HTMLElement>(dep: unknown, selector = '.on,[aria-current="page"]') {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return
    const place = () => {
      const el = box.querySelector<HTMLElement>(selector)
      box.classList.toggle('noPill', !el)
      if (!el) return
      box.style.setProperty('--x', `${el.offsetLeft}px`)
      box.style.setProperty('--y', `${el.offsetTop}px`)
      box.style.setProperty('--w', `${el.offsetWidth}px`)
      box.style.setProperty('--h', `${el.offsetHeight}px`)
    }
    place()
    requestAnimationFrame(() => box.classList.add('ready')) // no slide-in from 0 on first paint
    const ro = new ResizeObserver(place)
    ro.observe(box)
    return () => ro.disconnect()
  }, [dep, selector])
  return ref
}

/** Pill-style choice. `tabs` makes it a tablist (Style page apps, Notetaker tabs); otherwise a radio group. */
export function Segmented<T extends string>({ value, options, onChange, tabs, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; tabs?: boolean; label?: string }) {
  const ref = useSlider<HTMLDivElement>(value)
  return (
    <div ref={ref} className={`seg${tabs ? ' tabs' : ''}`} role={tabs ? 'tablist' : 'radiogroup'} aria-label={label} onKeyDown={arrowNav}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <button key={o.value} role={tabs ? 'tab' : 'radio'} {...(tabs ? { 'aria-selected': on } : { 'aria-checked': on })} tabIndex={on ? 0 : -1} className={on ? 'on' : ''} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** Rounded square with a line icon. tone: '' = accent tint, c2/c3/c4 = mint/peach/rose (all tint-greens in calm). */
export function Chip({ icon, tone = '', small }: { icon: string; tone?: string; small?: boolean }) {
  return (
    <span className={`chipIcon ${tone}${small ? ' sm' : ''}`}>
      <Icon name={icon} size={small ? 15 : 19} />
    </span>
  )
}

export function Card({ title, desc, icon, tone, children, actions, className = '' }: { title?: string; desc?: ReactNode; icon?: string; tone?: string; children?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {title && (
        <header className="cardHead">
          {icon && <Chip icon={icon} tone={tone} />}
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
      <div className="grow">
        <h1>{title}</h1>
        <p className="muted">{sub}</p>
      </div>
      {children}
    </header>
  )
}

/** Counts up from 0 over 700 ms (cubic ease-out) the first time it shows; later changes (state pushes) jump straight to the value. */
let counted = false // numbers count up once per app open; later page visits show them at once (no lag feel)
export function useCountUp(target: number): number {
  const [v, setV] = useState(reduced.matches || counted ? target : 0)
  const done = useRef(reduced.matches || counted)
  useEffect(() => () => void (counted = true), [])
  useEffect(() => {
    if (done.current) return setV(target)
    const start = performance.now()
    let raf = 0
    const frame = (now: number) => {
      const f = Math.min(1, (now - start) / 700)
      setV(target * (1 - Math.pow(1 - f, 3)))
      if (f < 1) raf = requestAnimationFrame(frame)
      else done.current = true
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [target])
  return v
}

/** A big counted-up number with an optional small unit, e.g. <Num value={144} unit="wpm" />. */
export function Num({ value, unit, fmt = (n) => Math.round(n).toLocaleString('en-GB') }: { value: number; unit?: string; fmt?: (n: number) => string }) {
  const v = useCountUp(value)
  return (
    <span className="metric">
      <span>{fmt(v)}</span>
      {unit && <span className="unit">{unit}</span>}
    </span>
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
