import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { Icon } from '../icons'
import { chime, NotesRecorder, Recorder, Superseded } from './recorder'
import { comboLabel } from '../../../shared/hotkeyMachine'
import { SPEECH_FLOOR } from '../../../shared/phantom'

type Phase = 'idle' | 'listening' | 'processing' | 'done' | 'error' | 'empty'
const KEY_LABEL: Record<string, string> = { CapsLock: 'Caps Lock', CtrlRight: 'Right Ctrl', AltRight: 'Right Alt' }
const MAX_MS = 15 * 60_000
const BARS = Array.from({ length: 11 }, (_, i) => i)

export function Overlay() {
  const [phase, setPhase] = useState<Phase>('idle')
  const [hover, setHover] = useState(false)
  const [note, setNote] = useState('')
  const [trigger, setTrigger] = useState('CapsLock')
  const [handsfreeKeys, setHandsfreeKeys] = useState<string[]>([])
  const [notesKeys, setNotesKeys] = useState<string[]>(['Ctrl', 'Alt', 'N'])
  const [dock, setDock] = useState('right')
  const [look, setLook] = useState('copper')
  const [theme, setTheme] = useState('system')
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  const drag = useRef<{ x: number; y: number; on: boolean } | null>(null)
  const swallowClick = useRef(false)
  const lastPress = useRef(0)
  useEffect(() => {
    const f = () => void (lastPress.current = Date.now())
    window.addEventListener('pointerdown', f, true) // capture: also presses the buttons keep to themselves
    return () => window.removeEventListener('pointerdown', f, true)
  }, [])
  const [paused, setPaused] = useState(false)
  const [quiet, setQuiet] = useState(true)
  const rec = useRef(new Recorder())
  const nrec = useRef(new NotesRecorder())
  const [notes, setNotes] = useState(false)
  const session = useRef({ id: 0, sounds: true })
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const f = () => setDark(mq.matches)
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [])
  const timers = useRef<number[]>([])

  const bands = useRef<number[]>([0, 0, 0, 0, 0, 0])
  const quietRef = useRef(true)
  const wave = useRef<HTMLDivElement | null>(null)
  // Bars follow the six frequency bands, mirrored around the middle; each bar is smoothed (40 ms attack, 180 ms release) and written straight to a CSS variable (transform only, no React state per frame)
  useEffect(() => {
    if (phase !== 'listening') return
    const bars = wave.current?.children
    if (!bars) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const lvl = new Array(bars.length).fill(0)
    let raf = 0
    let last = performance.now()
    const tick = (now = performance.now()) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      for (let i = 0; i < bars.length; i++) {
        const v = bands.current[Math.abs(i - 5)] ?? 0 // bands are 0-1 over a 70 dB analyser range; 0.3-1 is mapped so normal speech sits mid-range and only loud speech tops out
        const t = Math.min(1, Math.max(0, (v - 0.3) / 0.7))
        lvl[i] += (t - lvl[i]) * (1 - Math.exp(-dt / (t > lvl[i] ? 0.04 : 0.18)))
        const breath = calm ? 0 : 0.05 * Math.sin(now / 550 - i * 0.6) * (1 - lvl[i]) // gentle idle breathing in silence
        ;(bars[i] as HTMLElement).style.setProperty('--s', (0.2 + 0.8 * lvl[i] + breath).toFixed(3))
      }
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [phase])

  const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms))
  const clearTimers = () => (timers.current.forEach(clearTimeout), (timers.current = []))
  const flash = (p: Phase, text: string, ms: number) => {
    clearTimers()
    setPhase(p)
    setNote(text)
    later(ms, () => (setPhase('idle'), setNote('')))
  }

  useEffect(
    () =>
      api.on('cmd', async (m: any) => {
        switch (m.cmd) {
          case 'settings':
            setTrigger(m.triggerKey)
            setHandsfreeKeys(m.handsfreeKeys ?? [])
            setNotesKeys(m.notesKeys ?? [])
            setDock(m.dock ?? 'right')
            setLook(m.look ?? 'copper') // sent from settings once the look setting exists
            setTheme(m.theme ?? 'system')
            drag.current = null // a drag that ended while the window moved never saw its pointer-up; do not leave the window capturing clicks
            swallowClick.current = false
            setPaused(m.paused)
            break
          case 'start': {
            clearTimers()
            session.current = { id: m.id, sounds: m.sounds }
            setPhase('listening')
            setNote('')
            setQuiet(true)
            quietRef.current = true
            try {
              await rec.current.start(
                m.deviceId,
                (b, rms) => {
                  bands.current = b
                  const q = rms < SPEECH_FLOOR
                  if (q !== quietRef.current) setQuiet((quietRef.current = q))
                },
                (wav) => api.send('dictate:chunk', m.id, wav),
                m.sounds
              )
              if (session.current.sounds) chime(true)
              later(MAX_MS, () => void api.invoke('dictate:stop'))
            } catch (e) {
              if (e instanceof Superseded) break // stopped or cancelled while the mic was opening; mic already closed
              api.send('overlay:micError', m.id, (e as Error).name === 'NotAllowedError' ? 'Microphone access is blocked' : 'No microphone found')
            }
            break
          }
          case 'notes':
            if (m.on) {
              setNotes(true)
              try {
                const sys = await nrec.current.start(m.deviceId, (who, wav, off, peak, final) => api.send('notes:chunk', m.id, who, wav, off, peak, final), m.keepAudio ? (b) => api.send('notes:audio', m.id, b) : undefined)
                if (!sys) (setNote('Notes on · microphone only, system audio unavailable'), later(4200, () => setNote('')))
              } catch (e) {
                setNotes(false)
                api.send('notes:error', m.id) // closes the session in main
                if (!(e instanceof Superseded)) flash('error', 'Could not start notes: microphone unavailable', 4200)
              }
            } else {
              nrec.current.stop()
              setNotes(false)
            }
            break
          case 'pressed': // main saw the button go down on the pill: say so if that press never got here
            if (lastPress.current < m.since) api.send('overlay:lost')
            break
          case 'hover': // main owns hover from the real cursor position
            setHover(m.inside)
            if (!m.inside) {
              drag.current = null
              swallowClick.current = false
            }
            break
          case 'handsfree':
            setNote('Hands-free · double-tap to stop')
            later(2600, () => setNote(''))
            break
          case 'stop': {
            clearTimers()
            setNote('')
            setPhase('processing')
            const r = await rec.current.stop()
            if (session.current.sounds) chime(false) // after the mic closes, so the tick is not recorded
            api.send('overlay:audio', session.current.id, r.data, r.mime, r.durationMs, r.peak)
            break
          }
          case 'cancel':
            rec.current.cancel()
            flash('empty', 'Cancelled', 1100)
            break
          case 'processing':
            setPhase('processing')
            break
          case 'done':
            flash('done', '', 1300) // tick pops in, holds about 600 ms, fades (CSS) and the line returns
            break
          case 'empty':
            flash('empty', "Didn't catch that", 1600)
            break
          case 'note': // text was inserted, with a notice (e.g. Groq was down and this PC did it)
            flash('empty', m.message, 2400)
            break
          case 'error':
            rec.current.cancel()
            flash('error', m.message, 4200)
            break
        }
      }),
    []
  )
  // top dock gap scales with the screen: ~0.5% of its height (5 px at 1080p, 7 at 1440p, 11 at 4K)
  useEffect(() => document.documentElement.style.setProperty('--top-gap', `${Math.round(screen.height * 0.005)}px`), [])
  useEffect(() => void api.send('overlay:ready'), []) // after the 'cmd' listener above: main answers with the settings

  const dockEl = useRef<HTMLDivElement | null>(null)
  // main decides when the window takes the mouse, from this rect (window-relative DIP)
  const sendRect = () => {
    const r = dockEl.current?.getBoundingClientRect()
    if (r) api.send('overlay:rect', { x: r.x, y: r.y, width: r.width, height: r.height })
  }
  useEffect(() => {
    sendRect()
    const ro = new ResizeObserver(sendRect)
    dockEl.current && ro.observe(dockEl.current)
    window.addEventListener('resize', sendRect) // the window is resized on a dock change, after this was measured
    return () => (ro.disconnect(), window.removeEventListener('resize', sendRect))
  }, [dock, phase, hover])
  const active = phase === 'listening' || phase === 'processing'
  const showLabel = !!note // transient status only; hover labels live on each button

  return (
    <div className={`stage dock-${dock}`} data-look={look} data-theme={theme === 'system' ? (dark ? 'dark' : 'light') : theme}>
      <div className={`label ${showLabel ? 'on' : ''} ${phase === 'error' ? 'err' : ''}`} role="status" aria-live="polite">
        {note}
      </div>

      <div
        ref={dockEl}
        className="dock"
        // drag the line to any screen edge (also while recording); a press that moves more than 5 px is a drag, not a click
        onPointerDown={(e) => {
          if (e.button !== 0) return
          swallowClick.current = false
          drag.current = { x: e.screenX, y: e.screenY, on: false }
          api.send('overlay:drag', 'arm') // main follows the real mouse button from here
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || d.on || Math.hypot(e.screenX - d.x, e.screenY - d.y) < 5) return
          d.on = true // main starts the drag; this only stops the release from counting as a click
        }}
        onPointerUp={() => {
          if (drag.current?.on) swallowClick.current = true
          drag.current = null
        }}
        onPointerCancel={() => (drag.current = null)}
        onClickCapture={(e) => swallowClick.current && ((swallowClick.current = false), e.stopPropagation())}
      >
        {/* one persistent shape morphs between the line, mic capsule, recording pill and done tick; every state's content stays mounted and fades by class, so nothing pops */}
        <div
          className={`shape ${phase === 'done' ? 'done' : active ? `pill ${phase}` : hover ? 'hover' : `line ${phase} ${paused ? 'paused' : ''} ${notes ? 'notes' : ''}`}`}
          aria-label={phase === 'done' ? 'Inserted' : undefined}
        >
          <span className="tick">
            <Icon name="check" size={11} stroke={2.2} />
          </span>
          <button className="pbtn cancel" aria-label="Cancel dictation" onPointerDown={(e) => e.stopPropagation()} onClick={() => void api.invoke('dictate:cancel')}>
            <Icon name="x" size={10} stroke={2} />
          </button>
          <div ref={wave} className={`wave ${quiet ? 'quiet' : ''}`}>
            {BARS.map((i) => <span key={i} />)}
          </div>
          <div className="dots" role="progressbar" aria-label="Writing your text"><i /><i /><i /></div>
          <button
            className="pbtn finish"
            aria-label="Finish and insert text"
            onPointerDown={(e) => e.stopPropagation()}
            disabled={phase !== 'listening'}
            onClick={() => void api.invoke('dictate:stop')}
          >
            <Icon name="check" size={10} stroke={2.2} />
          </button>
          <div className="tools">
            <div className="tip mictip">
              <span className="tiplabel">
                {paused ? (
                  'Shortcut paused'
                ) : (
                  <>
                    Dictate <b>{handsfreeKeys.length ? comboLabel(handsfreeKeys) : `${KEY_LABEL[trigger] ?? trigger} ×2`}</b>
                  </>
                )}
              </span>
              <button className="mic" aria-label="Start dictation" onClick={() => void api.invoke('dictate:toggle')}>
                <Icon name="mic" size={14} stroke={2} />
              </button>
            </div>
            <div className="tip notetip">
              <span className="tiplabel">
                {notes ? 'Stop notes' : 'Start notes'} {notesKeys.length > 0 && <b>{comboLabel(notesKeys)}</b>}
              </span>
              <button className={`mini ${notes ? 'live' : ''}`} aria-label={notes ? 'Stop meeting notes' : 'Start meeting notes'} onClick={() => void api.invoke('notes:toggle')}>
                <i className="recdot" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
