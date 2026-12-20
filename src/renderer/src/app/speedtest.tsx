// Optional "Compare typing to speaking speed" test: used by the setup wizard and Settings.
import { Fragment, useEffect, useRef, useState } from 'react'
import { api, getState } from '../api'
import { comboLabel } from '../../../shared/hotkeyMachine'
import { SPEED_TEXT, hoursSaved, words, wpm } from '../../../shared/speed'
import type { AppState, Stats } from '../../../shared/types'
import './speedtest.css'

type Phase = 'type' | 'speak' | 'result'
const TARGET = words(SPEED_TEXT)
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** 700 ms cubic ease-out count-up; jumps straight to the value under reduced motion. */
function useCountUp(to: number, decimals = 0): string {
  const [v, setV] = useState(reduced() ? to : 0)
  useEffect(() => {
    if (reduced()) return setV(to)
    let raf = 0
    const t0 = performance.now()
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 700)
      setV(to * (1 - (1 - k) ** 3))
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to])
  return v.toFixed(decimals)
}

function Words({ done }: { done: number }) {
  const parts = SPEED_TEXT.split(' ')
  return (
    <p className="stText" aria-label={SPEED_TEXT}>
      {parts.map((w, i) => (
        <Fragment key={i}><span className={i < done ? 'done' : i === done ? 'now' : ''}>{w}</span> </Fragment>
      ))}
    </p>
  )
}

function Result({ typing, accuracy, speaking, again, done }: { typing: number; accuracy: number; speaking: number; again: () => void; done: () => void }) {
  const ratio = typing > 0 ? speaking / typing : 0
  const t = useCountUp(typing)
  const s = useCountUp(speaking)
  const r = useCountUp(ratio, 1)
  const h = hoursSaved(typing, speaking)
  const note = h <= 0 ? 'Typing won this round. Try speaking at your natural pace.'
    : h < 1 ? `That's about ${Math.round(h * 60)} minutes saved per 10,000 words.`
    : `That's about ${h < 10 ? h.toFixed(1).replace(/\.0$/, '') : Math.round(h)} hours saved per 10,000 words.`
  return (
    <div className="stPane" key="result">
      <div className="stNums">
        <div className="stNum"><small>Typing</small><strong>{t}<em>wpm</em></strong><span>{accuracy}% accurate</span></div>
        <div className="stNum"><small>Speaking</small><strong>{s}<em>wpm</em></strong><span>with Murmur</span></div>
        <div className="stNum win"><small>Speaking is</small><strong>{r}<em>×</em></strong><span>{ratio >= 1 ? 'faster' : 'as fast'}</span></div>
      </div>
      <p className="stNote">{note}</p>
      <div className="stActions">
        <button className="btn" onClick={again}>Try again</button>
        <button className="btn primary" onClick={done}>Done</button>
      </div>
    </div>
  )
}

export function SpeedTest({ onDone, onSkip }: { onDone?: (r: { typing: number; speaking: number }) => void; onSkip?: () => void }) {
  const [phase, setPhase] = useState<Phase>('type')
  const [typed, setTyped] = useState('')
  const [score, setScore] = useState({ wpm: 0, accuracy: 0, correct: 0 })
  const [said, setSaid] = useState({ words: 0, wpm: 0 })
  const [keys, setKeys] = useState('your shortcut')
  const [miss, setMiss] = useState('')
  const t0 = useRef(0)
  const base = useRef<Stats | null>(null)

  const keyLabel = (st: AppState) => {
    const k = st.settings.holdKeys.length ? st.settings.holdKeys : st.settings.handsfreeKeys
    setKeys(k.length ? comboLabel(k) : 'your shortcut')
  }

  // Speaking: stats grow on every finished dictation (history may be off), so diff them against the start of the step.
  useEffect(() => {
    if (phase !== 'speak') return
    base.current = null
    void getState().then((st) => ((base.current = st.stats), keyLabel(st)))
    return api.on('state', (st: AppState) => {
      const b = base.current
      if (!b || st.stats.dictations <= b.dictations) return
      const w = st.stats.words - b.words
      const sec = st.stats.seconds - b.seconds
      setSaid({ words: w, wpm: sec > 0 ? Math.round(w / (sec / 60)) : 0 })
    })
  }, [phase])
  useEffect(() => {
    if (phase === 'speak' && said.words >= TARGET.length * 0.6 && said.wpm > 0) {
      const id = setTimeout(() => setPhase('result'), 900) // let the pasted text land first
      return () => clearTimeout(id)
    }
    return undefined
  }, [phase, said])

  const finishTyping = (text = typed) => {
    const r = wpm(text, SPEED_TEXT, t0.current ? performance.now() - t0.current : 0)
    if (!r.correct) return setMiss('Type the sentences above, then press Enter.')
    setMiss('')
    setScore(r)
    setPhase('speak')
  }
  const restart = () => {
    setTyped('')
    setSaid({ words: 0, wpm: 0 })
    setMiss('')
    t0.current = 0
    setPhase('type')
  }
  const done = () => {
    void api.invoke('settings:set', { typingWpm: score.wpm })
    onDone?.({ typing: score.wpm, speaking: said.wpm })
  }
  const typedN = words(typed).length
  const step = phase === 'type' ? 0 : phase === 'speak' ? 1 : 2

  return (
    <section className="speedTest" aria-label="Compare typing to speaking speed">
      <header className="stHead">
        <ol className="stSteps" aria-label={`Step ${step + 1} of 3`}>
          {['Type', 'Speak', 'Result'].map((x, i) => (
            <li key={x} className={i === step ? 'on' : i < step ? 'past' : ''}>{x}</li>
          ))}
        </ol>
        {onSkip && <button className="btn ghost" onClick={onSkip}>Skip</button>}
      </header>

      {phase === 'type' && (
        <div className="stPane" key="type">
          <h3>Type this as fast as you comfortably can</h3>
          <p className="stHint">The timer starts on your first key. Press Enter when you finish.</p>
          <Words done={typedN} />
          <textarea
            className="stBox"
            rows={3}
            autoFocus
            spellCheck={false}
            value={typed}
            placeholder="Start typing…"
            aria-label="Type the sentences"
            onPaste={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              if (!t0.current && e.key.length === 1) t0.current = performance.now()
              if (e.key === 'Enter') (e.preventDefault(), e.stopPropagation(), finishTyping())
            }}
            onChange={(e) => {
              const v = e.target.value
              setTyped(v)
              const w = words(v)
              if (w.length >= TARGET.length && w[w.length - 1] === TARGET[TARGET.length - 1]) finishTyping(v)
            }}
          />
          <div className="stBar" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, typedN / TARGET.length)})` }} /></div>
          <div className="stActions">
            {miss && <span className="stMiss" role="status">{miss}</span>}
            <button className="btn primary" disabled={!typedN} onClick={() => finishTyping()}>Done typing</button>
          </div>
        </div>
      )}

      {phase === 'speak' && (
        <div className="stPane" key="speak">
          <h3>Now say it</h3>
          <p className="stHint">Click the box, use {keys} and read the sentences aloud at your normal pace.</p>
          <Words done={-1} />
          <textarea className="stBox" rows={3} autoFocus spellCheck={false} placeholder="Your words appear here…" aria-label="Dictate the sentences here" onKeyDown={(e) => e.key === 'Enter' && e.stopPropagation()} />
          <div className="stActions">
            <span className="stMiss" role="status">
              {said.words > 0 && said.words < TARGET.length * 0.6 ? `Heard ${said.words} words. Keep going, or see your result.` : ''}
            </span>
            <button className="btn" onClick={restart}>Back</button>
            <button className="btn primary" disabled={!said.wpm} onClick={() => setPhase('result')}>See result</button>
          </div>
        </div>
      )}

      {phase === 'result' && <Result typing={score.wpm} accuracy={score.accuracy} speaking={said.wpm} again={restart} done={done} />}
    </section>
  )
}
