import { useEffect, useMemo, useRef, useState } from 'react'
import { comboLabel } from '../../../shared/hotkeyMachine'
import { notesMarkdown, speakerLabel, stamp, summarise } from '../../../shared/notes'
import type { AppState, Meeting, NotesSummary } from '../../../shared/types'
import { api, meetingAsk } from '../api'
import { Icon } from '../icons'
import { arrowNav } from './ui'
import './notetaker.css'

const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
const dayShort = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const clock = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const mins = (m: Meeting) => (m.endedAt ? Math.max(1, Math.round((m.endedAt - m.startedAt) / 60000)) : 0)
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The ticking clock lives here so only this text re-renders each second. */
function Elapsed({ start }: { start: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  return <>{stamp(now - start)}</>
}

const Chevron = () => (
  <svg className="nxChev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m6 9 6 6 6-6" />
  </svg>
)

function hl(text: string, q: string) {
  if (!q) return text
  return text.split(new RegExp(`(${esc(q)})`, 'ig')).map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))
}

function NotesTab({ m, sm }: { m: Meeting; sm: NotesSummary }) {
  const topics = m.topics ?? []
  const people = Object.values(m.speakers ?? {})
  const lists: [string, string[]][] = [['Decisions', sm.decisions], ['Open questions', sm.questions]]
  return (
    <>
      {m.aiFailed && <p className="nxHint">AI notes unavailable, showing offline notes.</p>}
      <h4>{topics.length && !m.aiFailed ? m.title : 'Summary'}</h4>
      {sm.summary.length ? (
        <ul className="nxSummary">
          {sm.summary.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      ) : (
        <p className="nxMuted nxGap">Too little was said to summarise.</p>
      )}
      {topics.length > 0 && (
        <>
          <h4>Topics</h4>
          <div>
            {topics.map((t, i) => (
              <details key={i} className="nxTopic" open={i === 0}>
                <summary>
                  <span>{t.title}</span>
                  <span>
                    <time>
                      {stamp(t.from)}–{stamp(t.to)}
                    </time>
                    <Chevron />
                  </span>
                </summary>
                <ul>
                  {t.points.map((p, j) => (
                    <li key={j}>{p}</li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </>
      )}
      {people.length > 0 && (
        <>
          <h4 className="nxAfter">Participants</h4>
          <p className="nxPeople">{people.join(', ')}</p>
        </>
      )}
      {sm.terms.length > 0 && (
        <>
          <h4 className="nxAfter">Key terms</h4>
          <ul className="nxTerms">
            {sm.terms.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </>
      )}
      {lists.map(([title, items]) =>
        items.length ? (
          <div key={title}>
            <h4 className="nxAfter">{title}</h4>
            <ul className="nxSummary">
              {items.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </div>
        ) : null
      )}
    </>
  )
}

function TranscriptTab({ m, live, seek }: { m: Meeting; live: boolean; seek?: (ms: number) => void }) {
  const [q, setQ] = useState('')
  const [copied, setCopied] = useState(false)
  const needle = q.trim()
  const lines = m.transcript.filter((l) => !needle || l.text.toLowerCase().includes(needle.toLowerCase()))
  const copy = () => {
    const txt = m.transcript.map((l) => `${stamp(l.t)} ${speakerLabel(m, l) ? speakerLabel(m, l) + ': ' : ''}${l.text}`).join('\n')
    void api.invoke('clipboard:copy', txt)
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }
  return (
    <>
      <div className="nxTxTop">
        <div className="nxSearch">
          <Icon name="search" size={14} />
          <input className="nxInput" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search transcript" aria-label="Search transcript" />
        </div>
        <button className="nxBtn" onClick={copy} disabled={!m.transcript.length}>
          {copied ? 'Copied' : 'Copy transcript'}
        </button>
      </div>
      {lines.map((l, i) => {
        const who = speakerLabel(m, l)
        return (
          <div className="nxLine" key={i}>
            <header>
              {who && (
                <>
                  <span className={`nxAvatar ${l.speaker === 'me' ? '' : 'other'}`} aria-hidden="true">
                    {who[0]}
                  </span>
                  <strong>{who}</strong>
                </>
              )}
              {seek && !live ? (
                <button className="nxStamp" title="Play from here" onClick={() => seek(l.t)}>
                  {stamp(l.t)}
                </button>
              ) : (
                <time className="nxStamp">{stamp(l.t)}</time>
              )}
            </header>
            <p>{hl(l.text, needle)}</p>
          </div>
        )
      })}
      {!lines.length && <p className="nxMuted">{needle ? 'No matching transcript lines.' : live ? 'Listening… the first lines appear after about 20 seconds of speech.' : 'No speech was transcribed.'}</p>}
    </>
  )
}

function ActionsTab({ m, sm }: { m: Meeting; sm: NotesSummary }) {
  const acts = sm.actions
  return (
    <>
      <h4>Next steps</h4>
      {acts.length ? (
        acts.map((a, i) => (
          <label className="nxCheck" key={i}>
            <input type="checkbox" checked={!!a.done} onChange={(e) => void api.invoke('notes:actionDone', m.id, i, a.text, e.target.checked)} />
            <span>{a.text}</span>
            <small>{[a.owner, a.due].filter(Boolean).join(' · ')}</small>
          </label>
        ))
      ) : (
        <p className="nxMuted">No action items heard.</p>
      )}
    </>
  )
}

function AskTab({ m, aiOn }: { m: Meeting; aiOn: boolean }) {
  const [q, setQ] = useState('')
  const [log, setLog] = useState<{ q: string; a: string; err?: boolean }[]>([])
  const [busy, setBusy] = useState(false)
  const ask = async () => {
    const question = q.trim()
    if (!question || busy) return
    setBusy(true)
    setQ('')
    const r = await meetingAsk(m.id, question)
    setLog((l) => [...l, { q: question, a: r.ok ? r.answer ?? '' : r.error ?? 'No answer', err: !r.ok }])
    setBusy(false)
  }
  return (
    <>
      <h4>Ask about this meeting</h4>
      {!aiOn && <p className="nxHint">Add a Groq key and turn on AI cleanup in Settings to ask questions about your notes.</p>}
      <div className="nxChat" role="log" aria-label="Meeting chat">
        {log.map((x, i) => (
          <div key={i}>
            <p className="question">
              <strong>You</strong>
              <br />
              {x.q}
            </p>
            <p className={x.err ? 'err' : ''}>
              <strong>Murmur</strong>
              <br />
              {x.a}
            </p>
          </div>
        ))}
        {busy && <p className="nxMuted">Asking…</p>}
      </div>
      <form className="nxAsk" onSubmit={(e) => (e.preventDefault(), void ask())}>
        <input className="nxInput" value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} placeholder="What did we decide about…?" aria-label="Question about the meeting" disabled={!aiOn} />
        <button className="nxBtn primary" type="submit" disabled={!aiOn || busy || !q.trim()}>
          Ask
        </button>
      </form>
    </>
  )
}

/** Playback of the kept audio plus a talk-time strip per speaker. Words per speaker stand in for talk time (lines only carry a start time).
 *  The file is read from disk on the first Play or timestamp click, not when the meeting is opened. */
type AudioCtl = { current: { seek: (ms: number) => void } | null }
function AudioBar({ m, ctl, onMissing }: { m: Meeting; ctl: AudioCtl; onMissing: () => void }) {
  const audio = useRef<HTMLAudioElement | null>(null)
  const loading = useRef<Promise<boolean> | null>(null)
  const want = useRef<{ s: number; play: boolean } | null>(null) // seek asked for before the browser knew the length
  const url = useRef('')
  const alive = useRef(true)
  const [state, setState] = useState<'idle' | 'ready' | 'missing'>('idle')
  const [playing, setPlaying] = useState(false)
  const [t, setT] = useState(0)
  const [dur, setDur] = useState(Math.max(1, (m.endedAt - m.startedAt) / 1000))
  const [confirm, setConfirm] = useState(false)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (url.current) URL.revokeObjectURL(url.current)
    }
  }, [])
  const load = (): Promise<boolean> =>
    (loading.current ??= api.invoke<Uint8Array | null>('notes:audioGet', m.id).then((b) => {
      if (!alive.current || !audio.current) return false
      if (!b) return (setState('missing'), onMissing(), false)
      url.current = URL.createObjectURL(new Blob([b as BlobPart], { type: 'audio/webm' }))
      audio.current.src = url.current
      setState('ready')
      return true
    }))
  const settle = (a: HTMLAudioElement) => {
    const w = want.current
    want.current = null
    if (!w) return
    if (w.s >= 0) a.currentTime = w.s
    if (w.play) void a.play()
  }
  /** s < 0 keeps the position; loads first if needed, then seeks and plays */
  const go = async (s: number, play: boolean) => {
    if (!(await load()) || !audio.current) return
    const a = audio.current
    want.current = { s, play }
    if (a.readyState >= 1 && isFinite(a.duration)) settle(a)
  }
  useEffect(() => {
    ctl.current = { seek: (ms) => void go(ms / 1000, true) }
    return () => { ctl.current = null }
  })
  const strips = useMemo(() => {
    const w = new Map<string, number>()
    for (const l of m.transcript) {
      const who = speakerLabel(m, l)
      if (who) w.set(who, (w.get(who) ?? 0) + l.text.split(/\s+/).length)
    }
    const total = [...w.values()].reduce((a, b) => a + b, 0)
    return [...w].map(([name, n]) => ({ name, share: n / total }))
  }, [m])
  const on = (a: HTMLAudioElement) => {
    // a recorded webm has no length in its header: jump far ahead once so the browser works it out, then rewind
    if (a.duration === Infinity) {
      a.currentTime = 1e101
      a.ontimeupdate = () => ((a.ontimeupdate = null), (a.currentTime = 0), settle(a))
    } else {
      if (a.duration) setDur(a.duration)
      settle(a)
    }
  }
  const fmt = (s: number) => stamp(s * 1000)
  const ready = state === 'ready'
  return (
    <div className="nxAudio" aria-label="Meeting audio">
      <audio
        ref={audio}
        preload="metadata"
        onLoadedMetadata={(e) => on(e.currentTarget)}
        onDurationChange={(e) => isFinite(e.currentTarget.duration) && setDur(e.currentTarget.duration)}
        onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <div className="nxAudioTop">
        <button className="nxBtn primary nxPlay" aria-label={playing ? 'Pause audio' : 'Play audio'} disabled={state === 'missing'} onClick={() => (playing ? audio.current?.pause() : void go(-1, true))}>
          <Icon name={playing ? 'pause' : 'play'} size={13} />
        </button>
        <small className="nxNum">
          {fmt(t)} / {fmt(dur)}
        </small>
        {state === 'missing' && <small className="nxErr" role="status">Audio file missing</small>}
        <input type="range" aria-label="Audio position" min={0} max={dur} step={0.1} value={Math.min(t, dur)} disabled={!ready} onChange={(e) => audio.current && (audio.current.currentTime = Number(e.target.value))} />
        {confirm ? (
          <>
            <button className="nxBtn danger" onClick={() => void api.invoke('notes:audioDelete', m.id)}>
              Delete audio?
            </button>
            <button className="nxBtn" onClick={() => setConfirm(false)}>
              Keep
            </button>
          </>
        ) : (
          <button className="nxIcon" title="Delete audio" aria-label="Delete audio" onClick={() => setConfirm(true)}>
            <Icon name="trash" size={14} />
          </button>
        )}
      </div>
      {strips.length > 0 && (
        <div className="nxStrips">
          {strips.map((s) => (
            <span key={s.name} style={{ flex: s.share * 100 }}>
              {s.name} · {Math.round(s.share * 100)}% <i />
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

type Tab = 'notes' | 'transcript' | 'actions' | 'ask'

function Detail({ m, live, vaultOk, aiOn }: { m: Meeting; live: boolean; vaultOk: boolean; aiOn: boolean }) {
  const [tab, setTab] = useState<Tab>('notes')
  const [msg, setMsg] = useState('')
  const [copied, setCopied] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const ctl: AudioCtl = useRef<AudioCtl['current']>(null)
  const [noAudio, setNoAudio] = useState(false)
  useEffect(() => (setMsg(''), setConfirmDel(false), setNoAudio(false), setTab('notes')), [m.id])
  const sm = useMemo(() => m.summary ?? summarise(m.transcript), [m])
  const save = async () => {
    const r = await api.invoke<{ ok: boolean; path?: string; error?: string }>('notes:save', m.id)
    setMsg(r.ok ? `Saved to ${r.path}` : r.error ?? 'Could not save')
  }
  const open = live ? 'transcript' : tab
  const nActs = sm.actions.length
  const tabs: [Tab, string][] = [['notes', 'Notes'], ['transcript', 'Transcript'], ['actions', `Action items (${nActs})`], ['ask', 'Ask AI']]
  return (
    <article className="nxDetail">
      <header className="nxHead">
        <div className="nxTitle">
          <h3>{m.title}</h3>
          {!live && (
            <div className="nxTools">
              <button className="nxBtn small" onClick={() => (void api.invoke('clipboard:copy', notesMarkdown(m)), setCopied(true), setTimeout(() => setCopied(false), 1200))}>
                <Icon name={copied ? 'check' : 'copy'} size={13} /> {copied ? 'Copied' : 'Copy Markdown'}
              </button>
              <button className="nxBtn small" disabled={!vaultOk} title={vaultOk ? 'Writes into the Meetings folder of your vault' : 'Set an Obsidian vault in Dictionary first'} onClick={() => void save()}>
                <Icon name="book" size={13} /> Save to Obsidian
              </button>
              <button className={`nxBtn small ${confirmDel ? 'danger' : ''}`} onClick={() => (confirmDel ? void api.invoke('notes:delete', m.id) : setConfirmDel(true))}>
                <Icon name="trash" size={13} /> {confirmDel ? 'Really delete?' : 'Delete'}
              </button>
            </div>
          )}
        </div>
        <p className="nxMeta">
          {m.app} · {dayShort(m.startedAt)} · {clock(m.startedAt)}
          {live ? ' · recording' : mins(m) ? ` · ${mins(m)} min` : ''}
        </p>
        {msg && <p className="nxMeta nxMsg">{msg}</p>}
        {!live && (
          <div className="nxTabs" role="tablist" aria-label="Meeting views" onKeyDown={arrowNav}>
            {tabs.map(([k, label]) => (
              <button key={k} id={`nxTab-${k}`} role="tab" aria-selected={tab === k} aria-controls="nxPanel" tabIndex={tab === k ? 0 : -1} onClick={() => setTab(k)}>
                {label}
              </button>
            ))}
          </div>
        )}
      </header>
      <section className="nxPane" id="nxPanel" role={live ? undefined : 'tabpanel'} aria-labelledby={live ? undefined : `nxTab-${tab}`}>
        {live && <p className="nxHint">Notes are written when you stop. Live transcript is below.{m.backlogSec ? ` Transcribing ${m.backlogSec} s of audio still waiting…` : ''}</p>}
        {open === 'notes' && <NotesTab m={m} sm={sm} />}
        {open === 'transcript' && <TranscriptTab m={m} live={live} seek={m.audioPath && !noAudio ? (ms) => ctl.current?.seek(ms) : undefined} />}
        {open === 'actions' && <ActionsTab m={m} sm={sm} />}
        {open === 'ask' && <AskTab key={m.id} m={m} aiOn={aiOn} />}
      </section>
      {m.audioPath && !live && <AudioBar key={m.id} m={m} ctl={ctl} onMissing={() => setNoAudio(true)} />}
    </article>
  )
}

export function Notetaker({ s }: { s: AppState }) {
  const meetings = s.meetings
  const live = meetings.find((m) => !m.endedAt) ?? null
  const [q, setQ] = useState('')
  const [sel, setSel] = useState('')
  const needle = q.trim().toLowerCase()
  const past = useMemo(() => meetings.filter((m) => m.endedAt && (!needle || (m.title + ' ' + m.transcript.map((l) => l.text).join(' ')).toLowerCase().includes(needle))), [meetings, needle])
  const groups = useMemo(() => {
    const g = new Map<string, Meeting[]>()
    for (const m of past) g.set(day(m.startedAt), [...(g.get(day(m.startedAt)) ?? []), m])
    return [...g]
  }, [past])
  const shown = live && (!sel || sel === live.id) ? live : meetings.find((m) => m.id === sel) ?? past[0] ?? live
  const vaultOk = !!s.settings.vaultPath

  return (
    <div className="nxRoot">
      <aside className="nxIndex">
        <h3>Meetings</h3>
        <button className={`nxBtn ${live ? 'danger' : 'primary'} nxRec`} onClick={() => void api.invoke('notes:toggle')}>
          <Icon name={live ? 'x' : 'rec'} size={14} /> {live ? <>Stop notes · <Elapsed start={live.startedAt} /></> : 'Start notes'}
        </button>
        <p className="nxMuted nxShort">
          {live ? `Taking notes: ${live.app}` : s.settings.meetingDetect ? 'Watching for calls' : 'Call detection is off'}
          {s.settings.notesKeys.length > 0 && (
            <>
              {' '}
              <kbd>{comboLabel(s.settings.notesKeys)}</kbd>
            </>
          )}
        </p>
        <div className="nxSearch">
          <Icon name="search" size={14} />
          <input className="nxInput" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search meetings" aria-label="Search meetings" />
        </div>
        {live && (
          <button className="nxItem" aria-current={shown?.id === live.id} onClick={() => setSel(live.id)}>
            <strong>
              <i className="nxLive" /> {live.title}
            </strong>
            <small className="nxNum">Recording · <Elapsed start={live.startedAt} /></small>
          </button>
        )}
        {groups.map(([d, items]) => (
          <div className="nxGroup" key={d}>
            <small>{d}</small>
            {items.map((m) => (
              <button key={m.id} className="nxItem" aria-current={shown?.id === m.id} onClick={() => setSel(m.id)}>
                <strong>{m.title}</strong>
                <small className="nxNum">
                  {clock(m.startedAt)} · {mins(m)} min
                </small>
              </button>
            ))}
          </div>
        ))}
        {!past.length && !live && <p className="nxMuted">{needle ? 'No matching meetings.' : 'No notes yet. Press Start notes or your notes shortcut when a call begins.'}</p>}
        <div className="nxOpts">
          <label>
            <input type="checkbox" checked={s.settings.meetingDetect} onChange={(e) => void api.invoke('settings:set', { meetingDetect: e.target.checked })} /> Detect calls
          </label>
          <label>
            <input type="checkbox" checked={s.settings.keepMeetingAudio} onChange={(e) => void api.invoke('settings:set', { keepMeetingAudio: e.target.checked })} /> Keep audio
          </label>
        </div>
      </aside>
      {shown ? <Detail m={shown} live={shown === live} vaultOk={vaultOk} aiOn={!!s.settings.groqKey && s.settings.groqFormat} /> : <p className="nxMuted nxEmpty">Pick a note to read it here.</p>}
    </div>
  )
}
