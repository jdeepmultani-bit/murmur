import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { Icon } from '../icons'
import { chime, NotesRecorder, Recorder, Superseded } from './recorder'
import { comboLabel } from '../../../shared/hotkeyMachine'

type Phase = 'idle' | 'listening' | 'processing' | 'done' | 'error' | 'empty'
const KEY_LABEL: Record<string, string> = { CapsLock: 'Caps Lock', CtrlRight: 'Right Ctrl', AltRight: 'Right Alt' }
const MAX_MS = 15 * 60_000
const ORDER = [5, 4, 3, 2, 1, 0, 1, 2, 3, 4, 5] // widest bar in the middle

export function Overlay() {
  const [phase, setPhase] = useState<Phase>('idle')
  const [hover, setHover] = useState(false)
  const [note, setNote] = useState('')
  const [trigger, setTrigger] = useState('CapsLock')
  const [handsfreeKeys, setHandsfreeKeys] = useState<string[]>([])
  const [notesKeys, setNotesKeys] = useState<string[]>(['Ctrl', 'Alt', 'N'])
  const [dock, setDock] = useState('right')
  const drag = useRef<{ x: number; y: number; on: boolean } | null>(null)
  const swallowClick = useRef(false)
  const [paused, setPaused] = useState(false)
  const [quiet, setQuiet] = useState(true)
  const rec = useRef(new Recorder())
  const nrec = useRef(new NotesRecorder())
  const [notes, setNotes] = useState(false)
  const session = useRef({ id: 0, sounds: true })
  const timers = useRef<number[]>([])

  const target = useRef(0)
  const cur = useRef(0)
  const wave = useRef<HTMLDivElement | null>(null)
  // Same idea as Wispr's bar: ONE smoothed level drives every bar through a CSS variable (GPU transforms); bars keep a travelling ripple even in silence
  useEffect(() => {
    if (phase !== 'listening') return
    let raf = 0
    let last = performance.now()
    let floor = -50 // adaptive noise floor in dB (Wispr: lowest level seen, 20 dB span above it)
    const tick = (now = performance.now()) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const db = 20 * Math.log10(Math.max(1e-5, target.current))
      floor = Math.max(-65, db < floor ? db : floor + dt * 1.5) // drops at once to the room level, creeps up 1.5 dB/s if the room gets louder
      const t = Math.min(1, Math.max(0, (db - floor - 4) / 22)) // whisper ~10 dB over the floor still moves, normal speech fills it
      // time-based smoothing: same feel at 60 or 144 Hz; ~25 ms attack so it reacts at once, ~110 ms release so it falls naturally
      cur.current += (t - cur.current) * (1 - Math.exp(-dt / (t > cur.current ? 0.025 : 0.11)))
      wave.current?.style.setProperty('--lvl', cur.current.toFixed(3))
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
            setPaused(m.paused)
            break
          case 'start': {
            clearTimers()
            session.current = { id: m.id, sounds: m.sounds }
            setPhase('listening')
            setNote('')
            setQuiet(true)
            try {
              cur.current = 0
              await rec.current.start(
                m.deviceId,
                (_bands, rms) => {
                  target.current = rms
                  setQuiet(rms < 0.004)
                },
                (wav) => api.send('dictate:chunk', m.id, wav)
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
                const sys = await nrec.current.start(m.deviceId, (wav, off, peak, final) => api.send('notes:chunk', m.id, wav, off, peak, final))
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
            flash('done', '', 450) // tick pops in, holds, fades (CSS) and the line returns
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

  const mouse = (inside: boolean) => {
    setHover(inside)
    api.send('overlay:mouse', inside)
  }
  const active = phase === 'listening' || phase === 'processing'
  const showLabel = !!note // transient status only; hover labels live on each button

  return (
    <div className={`stage dock-${dock}`}>
      <div className={`label ${showLabel ? 'on' : ''} ${phase === 'error' ? 'err' : ''}`} role="status" aria-live="polite">
        {note}
      </div>

      <div
        className="dock"
        onMouseEnter={() => mouse(true)}
        onMouseLeave={() => !drag.current?.on && mouse(false)}
        // drag the line to any screen edge (also while recording); a press that moves more than 5 px is a drag, not a click
        onPointerDown={(e) => {
          if (e.button !== 0) return
          drag.current = { x: e.screenX, y: e.screenY, on: false }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || d.on || Math.hypot(e.screenX - d.x, e.screenY - d.y) < 5) return
          d.on = true
          api.send('overlay:drag', 'start')
        }}
        onPointerUp={() => {
          if (drag.current?.on) (swallowClick.current = true), api.send('overlay:drag', 'end')
          drag.current = null
        }}
        onLostPointerCapture={() => {
          if (drag.current?.on) api.send('overlay:drag', 'end')
          drag.current = null
        }}
        onPointerCancel={() => {
          if (drag.current?.on) api.send('overlay:drag', 'cancel')
          drag.current = null
        }}
        onClickCapture={(e) => swallowClick.current && ((swallowClick.current = false), e.stopPropagation())}
      >
        {phase === 'done' ? (
          <div className="doneOnly" aria-label="Inserted">
            <Icon name="check" size={16} stroke={3} />
          </div>
        ) : active ? (
          <div ref={wave} className={`pill ${phase}`}>
            <button className="pbtn cancel" aria-label="Cancel dictation" onClick={() => void api.invoke('dictate:cancel')}>
              <Icon name="x" size={13} stroke={2.6} />
            </button>
            <div className={`wave ${quiet ? 'quiet' : ''}`}>
              {phase === 'processing' ? (
                <div className="spin" />
              ) : (
                ORDER.map((_, i) => <span key={i} style={{ ['--b' as string]: Math.max(0, 1 - (5 - i) ** 2 / 48), animationDelay: `${(i < 6 ? i : i - 11) * 0.1}s` }} />)
              )}
            </div>
            <button
              className="pbtn finish"
              aria-label="Finish and insert text"
              disabled={phase !== 'listening'}
              style={phase === 'listening' ? undefined : { visibility: 'hidden' }}
              onClick={() => void api.invoke('dictate:stop')}
            >
              <Icon name="check" size={13} stroke={3} />
            </button>
          </div>
        ) : hover ? (
          <div className="tools">
            <div className="tip">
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
                <Icon name="mic" size={18} stroke={2} />
              </button>
            </div>
            <div className="tip">
              <span className="tiplabel">
                {notes ? 'Stop notes' : 'Start notes'} {notesKeys.length > 0 && <b>{comboLabel(notesKeys)}</b>}
              </span>
              <button className={`mini ${notes ? 'live' : ''}`} aria-label={notes ? 'Stop meeting notes' : 'Start meeting notes'} onClick={() => void api.invoke('notes:toggle')}>
                <i className="recdot" />
              </button>
            </div>
          </div>
        ) : (
          <div className={`handle ${phase} ${paused ? 'paused' : ''} ${notes ? 'notes' : ''}`} />
        )}
      </div>
    </div>
  )
}
