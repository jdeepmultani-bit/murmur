import { useEffect, useState } from 'react'
import { CATEGORIES, heatmap, milestone, streaks } from '../../../shared/insights'
import type { AppState } from '../../../shared/types'
import { Card, PageHead } from './ui'

const n = (v: number) => Math.round(v).toLocaleString('en-GB')
const TYPING_WPM = 40

function Gauge({ wpm }: { wpm: number }) {
  const [on, setOn] = useState(false)
  useEffect(() => void requestAnimationFrame(() => setOn(true)), [])
  const R = 80
  const L = Math.PI * R // half-circle length
  const frac = (v: number) => Math.min(1, v / 200)
  const arc = `M ${100 - R} 100 A ${R} ${R} 0 0 1 ${100 + R} 100`
  const tick = (v: number) => {
    const a = Math.PI * (1 - frac(v))
    return [100 + (R - 12) * Math.cos(a), 100 - (R - 12) * Math.sin(a), 100 + (R + 8) * Math.cos(a), 100 - (R + 8) * Math.sin(a)]
  }
  const [x1, y1, x2, y2] = tick(TYPING_WPM)
  return (
    <div className="gauge">
      <svg viewBox="0 0 200 118" role="img" aria-label={`${wpm} words per minute`}>
        <path d={arc} className="gTrack" />
        <path d={arc} className="gFill" strokeDasharray={L} strokeDashoffset={on ? L * (1 - frac(wpm)) : L} />
        <line x1={x1} y1={y1} x2={x2} y2={y2} className="gTick" />
        <text x="100" y="92" className="gNum">{wpm || '—'}</text>
        <text x="100" y="110" className="gSub">words per minute</text>
      </svg>
      <p className="small muted">
        {wpm ? `${(wpm / TYPING_WPM).toFixed(1)}x the average typing speed (${TYPING_WPM} wpm, marked on the dial).` : 'Dictate once to see your pace.'}
      </p>
    </div>
  )
}

export function Insights({ s }: { s: AppState }) {
  const { stats, meetings } = s
  const wpm = stats.seconds > 0 ? Math.round(stats.words / (stats.seconds / 60)) : 0
  const saved = Math.max(0, stats.words / TYPING_WPM - stats.seconds / 60)
  const { current, longest } = streaks(stats.byDay)
  const ms = milestone(stats.words)
  const grid = heatmap(stats.byDay)
  const fx = stats.fixes
  const catTotal = CATEGORIES.reduce((a, c) => a + (stats.byCategory[c] ?? 0), 0)
  const apps = Object.entries(stats.byApp).sort((a, b) => b[1] - a[1]).slice(0, 5)
  const hourMax = Math.max(1, ...stats.byHour)
  const meetMin = meetings.reduce((a, m) => a + (m.endedAt ? (m.endedAt - m.startedAt) / 6e4 : 0), 0)
  const months = grid.map((w, i) => (i === 0 || w[0].date.slice(5, 7) !== grid[i - 1][0].date.slice(5, 7) ? new Date(w[0].date + 'T12:00').toLocaleString('en-GB', { month: 'short' }) : ''))

  return (
    <div className="page">
      <PageHead title="Insights" sub="How you use your voice. All worked out on this PC, nothing is uploaded." />

      <div className="insTop">
        <Card title="Speaking pace" icon="mic">
          <Gauge wpm={wpm} />
        </Card>
        <Card title="Fixes made by Murmur" icon="sparkle" desc="Done for you, the same way every time.">
          <div className="fixes">
            {[
              ['Words corrected', fx.corrections + fx.dictionary + fx.spelling],
              ['Dictionary fixes', fx.dictionary],
              ['Fillers removed', fx.fillers],
              ['British spellings', fx.spelling],
              ['Voice commands', fx.commands]
            ].map(([k, v]) => (
              <div key={k as string} className="fixRow">
                <span>{k}</span>
                <b>{n(v as number)}</b>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="insTop">
        <Card title="Total words dictated" icon="pen">
          <div className="bigNum">{n(stats.words)}</div>
          <p>
            That is about <b>{ms.name}</b>.
          </p>
          {ms.next && (
            <>
              <div className="bar slim"><i style={{ width: `${Math.min(100, (stats.words / ms.next.at) * 100)}%` }} /></div>
              <p className="small muted">{n(ms.next.at - stats.words)} more words to reach {ms.next.name}.</p>
            </>
          )}
        </Card>
        <Card title="Time saved" icon="history" desc={`Compared with typing at ${TYPING_WPM} wpm.`}>
          <div className="bigNum">
            {saved >= 60 ? `${Math.floor(saved / 60)}h ${Math.round(saved % 60)}m` : `${Math.round(saved)} min`}
          </div>
          <p className="small muted">
            {n(stats.dictations)} dictations · longest {n(stats.longest)} words · {meetings.length} meeting notes ({n(meetMin)} min)
          </p>
        </Card>
      </div>

      <Card title="Where you dictate" icon="monitor" desc="Words by type of app.">
        <div className="bars">
          {CATEGORIES.map((c) => {
            const v = stats.byCategory[c] ?? 0
            const pct = catTotal ? (v / catTotal) * 100 : 0
            return (
              <div className="barRow" key={c}>
                <span>{c}</span>
                <div className="bar"><i style={{ width: `${pct}%` }} /></div>
                <b>{Math.round(pct)}%</b>
              </div>
            )
          })}
        </div>
        {apps.length > 0 && (
          <p className="small muted">
            Top apps: {apps.map(([a, w]) => `${a} (${n(w)})`).join(', ')}
          </p>
        )}
      </Card>

      <div className="insTop">
        <Card title="Streak" icon="zap">
          <div className="hstack">
            <div><div className="bigNum">{current}</div><span className="small muted">current days</span></div>
            <div><div className="bigNum dim">{longest}</div><span className="small muted">longest</span></div>
          </div>
        </Card>
        <Card title="Time of day" icon="sun" desc="Words by hour.">
          <div className="hours" role="img" aria-label="Words dictated by hour of day">
            {stats.byHour.map((v, h) => (
              <i key={h} title={`${String(h).padStart(2, '0')}:00, ${n(v)} words`} style={{ height: `${Math.max(4, (v / hourMax) * 100)}%`, opacity: v ? 1 : 0.25 }} />
            ))}
          </div>
          <div className="hourAxis small muted"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
        </Card>
      </div>

      <Card title="Last 26 weeks" icon="chart">
        <div className="heat">
          <div className="heatMonths">{months.map((m, i) => <span key={i}>{m}</span>)}</div>
          <div className="heatGrid">
            {grid.map((w, i) => (
              <div key={i}>
                {w.map((c) => (
                  <i key={c.date} data-l={c.level} className={c.future ? 'fut' : ''} title={`${c.date}: ${n(c.words)} words`} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </Card>
    </div>
  )
}
