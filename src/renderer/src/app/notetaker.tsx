import { useEffect, useMemo, useState } from 'react'
import { comboLabel } from '../../../shared/hotkeyMachine'
import { notesMarkdown, speakerLabel, stamp, summarise } from '../../../shared/notes'
import type { AppState, Meeting } from '../../../shared/types'
import { api, meetingAsk } from '../api'
import { Icon } from '../icons'
import { PageHead } from './ui'

const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
const clock = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const mins = (m: Meeting) => (m.endedAt ? Math.max(1, Math.round((m.endedAt - m.startedAt) / 60000)) : 0)

function useNow(on: boolean): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [on])
  return now
}

function Section({ title, items, empty, check }: { title: string; items: { text: string; meta?: string }[]; empty: string; check?: boolean }) {
  return (
    <section className="ntSec">
      <h4>{title}</h4>
      {items.length ? (
        <ul className={check ? 'ntList check' : 'ntList'}>
          {items.map((x, i) => (
            <li key={i}>
              {check && <span className="ntBox" />}
              <span>
                {x.text}
                {x.meta && <em className="ntMeta">{x.meta}</em>}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">{empty}</p>
      )}
    </section>
  )
}

function Detail({ m, live, vaultOk }: { m: Meeting; live: boolean; vaultOk: boolean }) {
  const sm = useMemo(() => m.summary ?? summarise(m.transcript), [m])
  const [msg, setMsg] = useState('')
  const [copied, setCopied] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [q, setQ] = useState('')
  const [answer, setAnswer] = useState('')
  useEffect(() => (setMsg(''), setConfirmDel(false), setQ(''), setAnswer('')), [m.id])
  const ask = async () => {
    setAnswer('Asking…')
    const r = await meetingAsk(m.id, q)
    setAnswer(r.ok ? r.answer ?? '' : r.error ?? 'No answer')
  }
  const save = async () => {
    const r = await api.invoke<{ ok: boolean; path?: string; error?: string }>('notes:save', m.id)
    setMsg(r.ok ? `Saved to ${r.path}` : r.error ?? 'Could not save')
  }
  return (
    <div className="ntDetail">
      <header className="ntDetailHead">
        <div className="grow">
          <h2>{m.title}</h2>
          <p className="muted small">
            {day(m.startedAt)} · {clock(m.startedAt)}
            {mins(m) ? ` · ${mins(m)} min` : ''} · {m.app}
          </p>
        </div>
        {!live && (
          <div className="hstack">
            <button className="btn ghost small" onClick={() => (void api.invoke('clipboard:copy', notesMarkdown(m)), setCopied(true), setTimeout(() => setCopied(false), 1200))}>
              <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'Copied' : 'Copy Markdown'}
            </button>
            <button className="btn ghost small" disabled={!vaultOk} title={vaultOk ? 'Writes into the Meetings folder of your vault' : 'Set an Obsidian vault in Dictionary first'} onClick={() => void save()}>
              <Icon name="book" size={14} /> Save to Obsidian
            </button>
            <button className={`btn small ${confirmDel ? 'danger' : 'ghost'}`} onClick={() => (confirmDel ? void api.invoke('notes:delete', m.id) : setConfirmDel(true))}>
              <Icon name="trash" size={14} /> {confirmDel ? 'Really delete?' : 'Delete'}
            </button>
          </div>
        )}
      </header>
      {msg && <p className="muted small ntMsg">{msg}</p>}
      {m.audioPath && !live && (
        <p className="muted small">
          Audio kept on this PC.{' '}
          <button className="btn ghost small" onClick={() => void api.invoke('notes:audioDelete', m.id)}>
            Delete audio
          </button>
        </p>
      )}

      {live ? (
        <p className="muted">Notes are written when you stop. Live transcript is below.{m.backlogSec ? ` Transcribing ${m.backlogSec} s of audio still waiting…` : ''}</p>
      ) : (
        <>
          {sm.terms.length > 0 && (
            <div className="ntTags">
              {sm.terms.map((t) => (
                <span key={t} className="appTag">
                  {t}
                </span>
              ))}
            </div>
          )}
          {m.aiFailed && <p className="muted small">AI notes unavailable, showing offline notes.</p>}
          {Object.values(m.speakers ?? {}).length > 0 && <p className="muted small">Participants: {Object.values(m.speakers ?? {}).join(', ')}</p>}
          <Section title="Summary" items={sm.summary.map((text) => ({ text }))} empty="Too little was said to summarise." />
          {(m.topics?.length ?? 0) > 0 && <Section title="Topics" items={m.topics!.map((t) => ({ text: [t.title, ...t.points].join(' · '), meta: `${stamp(t.from)}-${stamp(t.to)}` }))} empty="" />}
          <Section title="Action items" check items={sm.actions.map((a) => ({ text: a.text, meta: [a.owner, a.due].filter(Boolean).join(' · ') }))} empty="No action items heard." />
          <Section title="Decisions" items={sm.decisions.map((text) => ({ text }))} empty="No decisions heard." />
          <Section title="Open questions" items={sm.questions.map((text) => ({ text }))} empty="No unanswered questions." />
          <section className="ntSec">
            <h4>Ask this meeting</h4>
            <div className="hstack">
              <input className="grow" value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && q.trim() && void ask()} placeholder="What did we decide about…?" aria-label="Ask this meeting" />
              <button className="btn ghost small" disabled={!q.trim()} onClick={() => void ask()}>
                Ask
              </button>
            </div>
            {answer && <p className="small">{answer}</p>}
          </section>
        </>
      )}

      <details className="ntSec ntTx" open={live}>
        <summary>
          <h4>Full transcript</h4>
        </summary>
        {m.transcript.length ? (
          <div className="ntTranscript">
            {m.transcript.map((l, i) => (
              <p key={i}>
                <span className="ntStamp">{stamp(l.t)}</span>
                {speakerLabel(m, l) && <b>{speakerLabel(m, l)}: </b>}
                {l.text}
              </p>
            ))}
          </div>
        ) : (
          <p className="muted small">{live ? 'Listening… the first lines appear after about 20 seconds of speech.' : 'No speech was transcribed.'}</p>
        )}
      </details>
    </div>
  )
}

export function Notetaker({ s }: { s: AppState }) {
  const meetings = s.meetings
  const live = meetings.find((m) => !m.endedAt) ?? null
  const now = useNow(!!live)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState('')
  const needle = q.trim().toLowerCase()
  const past = meetings.filter((m) => m.endedAt && (!needle || (m.title + ' ' + m.transcript.map((l) => l.text).join(' ')).toLowerCase().includes(needle)))
  const groups = useMemo(() => {
    const g = new Map<string, Meeting[]>()
    for (const m of past) g.set(day(m.startedAt), [...(g.get(day(m.startedAt)) ?? []), m])
    return [...g]
  }, [past])
  const shown = live && (!sel || sel === live.id) ? live : meetings.find((m) => m.id === sel) ?? past[0] ?? live
  const elapsed = live ? stamp(now - live.startedAt) : ''
  const vaultOk = !!s.settings.vaultPath

  return (
    <div className="page ntPage">
      <PageHead title="Notetaker" sub="Local meeting notes for Zoom, Meet, Teams and more. Audio is transcribed on this PC.">
        <button className={`btn ${live ? 'danger' : 'primary'}`} onClick={() => void api.invoke('notes:toggle')}>
          <Icon name={live ? 'x' : 'rec'} size={15} /> {live ? `Stop notes · ${elapsed}` : 'Start notes'}
        </button>
      </PageHead>

      <section className={`ntNow ${live ? 'live' : ''}`}>
        <span className="ntPulse" />
        <div className="grow">
          <b>{live ? `Taking notes: ${live.app}` : s.settings.meetingDetect ? 'Watching for calls' : 'Call detection is off'}</b>
          <p className="muted small">
            {live
              ? 'Your mic and the sound from this PC are being transcribed. Both stop when you stop.'
              : s.settings.meetingDetect
                ? 'When a Zoom, Meet, Teams, Slack, Discord or Webex call opens, Murmur offers to take notes. It never records until you say so.'
                : 'Start notes yourself any time, or turn detection on below.'}
          </p>
        </div>
        {s.settings.notesKeys.length > 0 && <kbd>{comboLabel(s.settings.notesKeys)}</kbd>}
        <label className="ntDetect">
          <input type="checkbox" checked={s.settings.meetingDetect} onChange={(e) => void api.invoke('settings:set', { meetingDetect: e.target.checked })} />
          Detect calls
        </label>
        <label className="ntDetect">
          <input type="checkbox" checked={s.settings.keepMeetingAudio} onChange={(e) => void api.invoke('settings:set', { keepMeetingAudio: e.target.checked })} />
          Keep audio
        </label>
      </section>

      <div className="ntCols">
        <aside className="ntList2">
          <div className="search">
            <Icon name="search" size={15} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search past notes" aria-label="Search past notes" />
          </div>
          <div className="ntTab">Past notes</div>
          {live && (
            <button className={`ntItem ${shown?.id === live.id ? 'on' : ''}`} onClick={() => setSel(live.id)}>
              <b>
                <i className="ntLive" /> {live.title}
              </b>
              <span className="muted small">Recording · {elapsed}</span>
            </button>
          )}
          {groups.map(([d, items]) => (
            <div key={d}>
              <div className="ntDay">{d}</div>
              {items.map((m) => (
                <button key={m.id} className={`ntItem ${shown?.id === m.id ? 'on' : ''}`} onClick={() => setSel(m.id)}>
                  <b>{m.title}</b>
                  <span className="muted small">
                    {clock(m.startedAt)} · {mins(m)} min · {m.app}
                  </span>
                </button>
              ))}
            </div>
          ))}
          {!past.length && !live && <p className="empty">{needle ? 'No notes match.' : 'No notes yet. Press Start notes or your notes shortcut when a call begins.'}</p>}
        </aside>
        <div className="ntPane">{shown ? <Detail m={shown} live={shown === live} vaultOk={vaultOk} /> : <p className="empty big">Pick a note to read it here.</p>}</div>
      </div>
    </div>
  )
}
