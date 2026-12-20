import { CATEGORIES, dayStr, heatmap, milestone, streaks, timeSavedMin, TYPING_WPM } from '../../../shared/insights'
import type { AppState } from '../../../shared/types'
import { Icon } from '../icons'
import { Card, Num, PageHead } from './ui'

const n = (v: number) => Math.round(v).toLocaleString('en-GB')
const hm = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, '0')}m` : `${Math.round(min)} min`)
const SHADES = [0, 23, 43, 68, 90] // heat level → % of chart colour over the field colour

function Gauge({ wpm, typing }: { wpm: number; typing: number }) {
  const frac = (v: number) => Math.min(1, v / 200)
  const pt = (v: number, r: number) => {
    const a = Math.PI * (1 - frac(v))
    return `${(130 + r * Math.cos(a)).toFixed(1)} ${(124 - r * Math.sin(a)).toFixed(1)}`
  }
  const arc = 'M23 124a107 107 0 0 1 214 0'
  return (
    <>
      <div className="gauge">
        <svg viewBox="0 0 260 142" role="img" aria-label={`${wpm} words per minute`} fill="none" strokeWidth="14" strokeLinecap="round">
          <path className="track" d={arc} />
          <path className="arc" d={arc} pathLength="100" style={{ '--arc': frac(wpm) * 100 } as React.CSSProperties} />
          <path className="tickMark" d={`M${pt(typing, 96)} L${pt(typing, 118)}`} strokeWidth="2.5">
            <title>Average typing speed, {typing} wpm</title>
          </path>
        </svg>
        <div className="gaugeValue">
          {wpm ? <Num value={wpm} /> : <span className="metric">—</span>}
          <span className="small muted">words per minute</span>
        </div>
      </div>
      <p className="gaugeNote">{wpm ? `${(wpm / typing).toFixed(1)}× average typing speed · marker at ${typing} wpm` : 'Dictate once to see your pace.'}</p>
    </>
  )
}

export function Insights({ s }: { s: AppState }) {
  const { stats, meetings } = s
  const wpm = stats.seconds > 0 ? Math.round(stats.words / (stats.seconds / 60)) : 0
  const typing = s.settings.typingWpm || TYPING_WPM
  const saved = timeSavedMin(stats, typing)
  const { current, longest } = streaks(stats.byDay)
  const ms = milestone(stats.words)
  const grid = heatmap(stats.byDay)
  const fx = stats.fixes
  const catTotal = CATEGORIES.reduce((a, c) => a + (stats.byCategory[c] ?? 0), 0)
  const apps = Object.entries(stats.byApp).sort((a, b) => b[1] - a[1]).slice(0, 3)
  const hourMax = Math.max(1, ...stats.byHour)
  const peak = stats.byHour.indexOf(Math.max(...stats.byHour))
  const meetMin = meetings.reduce((a, m) => a + (m.endedAt ? (m.endedAt - m.startedAt) / 6e4 : 0), 0)
  const months = grid.map((w, i) => (i === 0 || w[0].date.slice(5, 7) !== grid[i - 1][0].date.slice(5, 7) ? new Date(w[0].date + 'T12:00').toLocaleString('en-GB', { month: 'short' }) : ''))
  const streakFrom = current ? dayStr(new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() - current + (stats.byDay[dayStr(new Date())] ? 1 : 0))) : ''
  const hh = (h: number) => `${String(h).padStart(2, '0')}:00`

  return (
    <div className="page">
      <PageHead title="Insights" sub="Your dictation activity. All worked out on this PC, nothing is uploaded.">
        <span className="tag"><Icon name="shield" size={15} /> On-device stats</span>
      </PageHead>

      <div className="insTop">
        <Card icon="mic" title="Speaking pace" className="paceCard">
          <Gauge wpm={wpm} typing={typing} />
        </Card>
        <Card icon="sparkle" tone="c2" title="Fixes made by Murmur" desc="Done for you, the same way every time.">
          <dl className="fixes">
            {([
              ['Words corrected', fx.corrections + fx.dictionary + fx.spelling],
              ['Dictionary fixes', fx.dictionary],
              ['Fillers removed', fx.fillers],
              ['British spellings', fx.spelling],
              ['Voice commands', fx.commands]
            ] as const).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{n(v)}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <div className="grid2">
        <Card icon="pen" tone="c3" title="Total words dictated" className="insMetric">
          <Num value={stats.words} />
          <p className="muted">
            That’s about <b>{ms.name}</b>.{ms.next && ` ${n(ms.next.at - stats.words)} more words to reach ${ms.next.name}.`}
          </p>
        </Card>
        <Card icon="clock" tone="c4" title="Time saved" desc={`Compared with typing at ${typing} wpm.`} className="insMetric">
          <Num value={saved} fmt={hm} />
          <p className="muted small">
            {n(stats.dictations)} dictations · longest {n(stats.longest)} words · {meetings.length} meeting notes ({n(meetMin)} min)
          </p>
        </Card>
      </div>

      <div className="grid2 charts">
        <Card icon="chart" title="Where you dictate">
          <div className="bars">
            {CATEGORIES.map((c) => {
              const pct = catTotal ? ((stats.byCategory[c] ?? 0) / catTotal) * 100 : 0
              return (
                <div className="barRow" key={c}>
                  <span>{c}</span>
                  <span className="barTrack" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
                  <b>{Math.round(pct)}%</b>
                </div>
              )
            })}
          </div>
          {apps.length > 0 && <p className="small muted topApps">Top apps: {apps.map(([a, w]) => `${a.replace(/\.exe$/i, '')} (${n(w)})`).join(', ')}</p>}
        </Card>
        <Card icon="flame" tone="c3" title={`${current}-day streak`} desc={`Last 26 weeks · longest ${longest} days`}>
          <div className="heat">
            <div className="heatMonths">{months.map((m, i) => <span key={i}>{m}</span>)}</div>
            <div className="heatBody">
              <div className="heatDays" aria-hidden="true"><span>M</span><span /><span>W</span><span /><span>F</span><span /><span /></div>
              <div className="heatGrid" role="img" aria-label={`26 weeks of dictation activity. The ${current} most recent days form the current streak.`}>
                {grid.flat().map((c) => (
                  <i key={c.date} className={`${c.future ? 'fut' : ''}${current && !c.future && c.date >= streakFrom ? ' streak' : ''}`} style={{ '--heat': `${SHADES[c.level]}%` } as React.CSSProperties} title={`${c.date}: ${n(c.words)} words`} />
                ))}
              </div>
            </div>
            <div className="heatLegend">Less{SHADES.map((v) => <i key={v} style={{ '--heat': `${v}%` } as React.CSSProperties} />)}More</div>
          </div>
        </Card>
      </div>

      <Card icon="clock" tone="c4" title="Words by hour" desc={stats.byHour[peak] ? `Peak at ${hh(peak)} · ${n(stats.byHour[peak])} words` : 'No dictations yet'}>
        <div className="hours" role="img" aria-label="Words dictated by hour of day">
          {stats.byHour.map((v, h) => (
            <i key={h} className={v && h === peak ? 'peak' : ''} title={`${hh(h)} · ${n(v)} words`} style={{ height: `${Math.max(2, (v / hourMax) * 100)}%` }} />
          ))}
        </div>
        <div className="hourLabels"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div>
      </Card>
    </div>
  )
}
