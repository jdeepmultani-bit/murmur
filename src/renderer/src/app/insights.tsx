import { CATEGORIES, dayStr, heatmap, milestone, streaks } from '../../../shared/insights'
import type { AppState } from '../../../shared/types'
import { PageHead } from './ui'

const n = (v: number) => Math.round(v).toLocaleString('en-GB')
const TYPING_WPM = 40

function Gauge({ wpm }: { wpm: number }) {
  const frac = (v: number) => Math.min(1, v / 200)
  const pt = (v: number, r: number) => {
    const a = Math.PI * (1 - frac(v))
    return [(50 + r * Math.cos(a)).toFixed(1), (51 - r * Math.sin(a)).toFixed(1)]
  }
  const [nx, ny] = pt(wpm, 32)
  const [t1x, t1y] = pt(TYPING_WPM, 37)
  const [t2x, t2y] = pt(TYPING_WPM, 48)
  const arc = 'M8 51a42 42 0 0 1 84 0'
  return (
    <div className="pace">
      <svg viewBox="0 0 100 60" role="img" aria-label={`${wpm} words per minute`} fill="none" strokeWidth="6" strokeLinecap="round">
        <path d={arc} stroke="var(--soft)" />
        <path d={arc} pathLength="100" stroke="var(--accent)" strokeDasharray={`${frac(wpm) * 100} 100`} />
        <path d={`M${t1x} ${t1y} L${t2x} ${t2y}`} className="gTick" strokeWidth="2">
          <title>Average typing speed, {TYPING_WPM} wpm</title>
        </path>
        {wpm > 0 && <path d={`M50 51 L${nx} ${ny}`} stroke="var(--muted)" strokeWidth="2" />}
        <circle cx="50" cy="51" r="4" fill="var(--accent)" stroke="none" />
      </svg>
      <div>
        <strong className="bigNum">{wpm ? `${wpm} wpm` : '—'}</strong>
        <small className="muted">{wpm ? `${(wpm / TYPING_WPM).toFixed(1)}× typing speed` : 'Dictate once to see your pace.'}</small>
      </div>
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
  const peak = stats.byHour.indexOf(Math.max(...stats.byHour))
  const meetMin = meetings.reduce((a, m) => a + (m.endedAt ? (m.endedAt - m.startedAt) / 6e4 : 0), 0)
  const months = grid.map((w, i) => (i === 0 || w[0].date.slice(5, 7) !== grid[i - 1][0].date.slice(5, 7) ? new Date(w[0].date + 'T12:00').toLocaleString('en-GB', { month: 'short' }) : ''))
  const streakFrom = current ? dayStr(new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() - current + (stats.byDay[dayStr(new Date())] ? 1 : 0))) : ''
  const hh = (h: number) => `${String(h).padStart(2, '0')}:00`

  return (
    <div className="page tight">
      <PageHead title="Insights" sub="How you use your voice. All worked out on this PC, nothing is uploaded." />

      <div>
        <div className="insTop">
          <div>
            <h4>Speaking pace</h4>
            <Gauge wpm={wpm} />
          </div>
          <div className="totals">
            <div>
              <strong className="bigNum">{n(stats.words)}</strong>
              <small className="muted">Total words</small>
            </div>
            <div>
              <strong className="bigNum">{saved >= 60 ? `${Math.floor(saved / 60)}h ${Math.round(saved % 60)}m` : `${Math.round(saved)} min`}</strong>
              <small className="muted">Time saved vs typing at {TYPING_WPM} wpm</small>
            </div>
          </div>
          <div className="fixes" title="Done for you, the same way every time.">
            <h4>Fixes made</h4>
            {[
              ['Words corrected', fx.corrections + fx.dictionary + fx.spelling],
              ['Dictionary fixes', fx.dictionary],
              ['Fillers removed', fx.fillers],
              ['British spellings', fx.spelling],
              ['Voice commands', fx.commands]
            ].map(([k, v]) => (
              <span key={k as string}>
                {k} <b>{n(v as number)}</b>
              </span>
            ))}
          </div>
        </div>
        <div className="insMeta small muted">
          <span>
            That is about <b>{ms.name}</b>.{ms.next && ` ${n(ms.next.at - stats.words)} more words to reach ${ms.next.name}.`}
          </span>
          <span>
            {n(stats.dictations)} dictations · longest {n(stats.longest)} words · {meetings.length} meeting notes ({n(meetMin)} min)
          </span>
        </div>
      </div>

      <div className="insMid">
        <div>
          <h4>Where you dictate</h4>
          {CATEGORIES.map((c) => {
            const pct = catTotal ? ((stats.byCategory[c] ?? 0) / catTotal) * 100 : 0
            return (
              <div className="barLine" key={c}>
                <span>{c}</span>
                <span className="barTrack" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
                <b>{Math.round(pct)}%</b>
              </div>
            )
          })}
          {apps.length > 0 && (
            <p className="small muted" style={{ marginTop: 12 }}>
              Top apps: {apps.map(([a, w]) => `${a} (${n(w)})`).join(', ')}
            </p>
          )}
        </div>
        <div>
          <div className="chartHead">
            <h4>{current} day streak</h4>
            <small className="muted">Last 26 weeks · longest {longest}</small>
          </div>
          <div className="heatWrap">
            <div className="months muted">{months.map((m, i) => <small key={i}>{m}</small>)}</div>
            <div className="weekdays muted" aria-hidden="true"><span>Mon</span><span>Wed</span><span>Fri</span></div>
            <div className="heatmap" role="img" aria-label={`26 weeks of dictation activity. The ${current} most recent days form the current streak.`}>
              {grid.flat().map((c) => (
                <i key={c.date} data-l={c.level} data-streak={current && !c.future && c.date >= streakFrom ? '' : undefined} className={c.future ? 'fut' : ''} title={`${c.date}: ${n(c.words)} words`} />
              ))}
            </div>
          </div>
          <small className="key muted">Less <i /><i /><i /><i /><i /> More</small>
        </div>
      </div>

      <div className="hourly">
        <div className="chartHead">
          <h4>Words by hour of day</h4>
          <small className="muted">{stats.byHour[peak] ? `Peak at ${hh(peak)} · ${n(stats.byHour[peak])} words` : 'No dictations yet'}</small>
        </div>
        <div className="hourPlot">
          <div className="yAxis"><small>{n(hourMax)}</small><small>{n(hourMax / 2)}</small><small>0</small></div>
          <div className="hourBars" role="img" aria-label="Words dictated by hour of day">
            {stats.byHour.map((v, h) => (
              <i key={h} className={v === 0 ? 'none' : h === peak ? 'peak' : ''} title={`${hh(h)} · ${n(v)} words`} style={{ height: `${(v / hourMax) * 100}%` }} />
            ))}
          </div>
          <div className="hourLabels"><small>00:00</small><small>06:00</small><small>12:00</small><small>18:00</small><small>23:00</small></div>
        </div>
      </div>
    </div>
  )
}
