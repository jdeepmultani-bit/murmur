import { type CSSProperties, type ReactNode, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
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
  <svg className="nxChev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m6 9 6 6 6-6" />
  </svg>
)

// card icons (outline, same stroke as the shell's Icon set)
const CHIP: Record<string, string> = {
  spark: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  flag: 'M4 22V4M4 4h13l-2.5 4.5L17 13H4',
  help: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  todo: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9',
  chat: 'M21 12a8 8 0 0 1-11.6 7.2L4 21l1.8-5.4A8 8 0 1 1 21 12z',
  text: 'M4 6h16M4 10h16M4 14h10M4 18h7'
}

/** One boxed section: tinted icon chip, title, optional muted line, then its content. */
function Card({ icon, title, sub, children, className = '' }: { icon: string; title: string; sub?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <section className={`nxCard ${className}`}>
      <header className="nxCardHead">
        <span className="nxChip" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d={CHIP[icon]} />
          </svg>
        </span>
        <div>
          <h4>{title}</h4>
          {sub && <p className="nxSub">{sub}</p>}
        </div>
      </header>
      {children}
    </section>
  )
}

function hl(text: string, q: string) {
  if (!q) return text
  return text.split(new RegExp(`(${esc(q)})`, 'ig')).map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))
}

/** 'busy' while Groq writes, or why the last try failed. */
type Regen = { state?: string; run: () => void; aiOn: boolean }

/** Shown above notes that were not written by the AI: what they are, and the way to better ones. */
function OfflineBar({ m, regen }: { m: Meeting; regen: Regen }) {
  const busy = regen.state === 'busy'
  return (
    <section className="nxCard nxOffline" aria-live="polite">
      <div className="nxOffTop">
        <div>
          <span className="nxTag">Quick notes (offline)</span>
          <p className="nxSub">{busy ? 'Writing notes…' : m.aiFailed ? 'AI notes could not be written when this meeting ended.' : 'Picked from the transcript without AI, so some lines may be off.'}</p>
        </div>
        {regen.aiOn && !busy && (
          <button className="nxBtn primary" onClick={regen.run}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
              <path d={CHIP.spark} />
            </svg>
            Create AI notes
          </button>
        )}
      </div>
      {busy && <div className="nxShimmer" role="progressbar" aria-label="Writing notes" />}
      {!busy && regen.state && <p className="nxSub nxWhy" role="status">{regen.state}</p>}
      {!regen.aiOn && !busy && <p className="nxSub nxWhy">Add a Groq key and turn on AI cleanup in Settings to create AI notes.</p>}
    </section>
  )
}

const Bullets = ({ items }: { items: string[] }) => (
  <ul className="nxBullets">
    {items.map((t, i) => (
      <li key={i}>{t}</li>
    ))}
  </ul>
)

function NotesTab({ m, sm, regen }: { m: Meeting; sm: NotesSummary; regen: Regen }) {
  const ai = Array.isArray(m.topics)
  const topics = m.topics ?? []
  const people = Object.values(m.speakers ?? {})
  return (
    <>
      {!ai && <OfflineBar m={m} regen={regen} />}
      <Card icon="spark" title="Summary" sub={ai ? 'Written by AI from the transcript.' : 'Sentences picked from the transcript.'}>
        {sm.summary.length ? <Bullets items={sm.summary} /> : <p className="nxMuted">Too little was said to summarise.</p>}
      </Card>
      {topics.length > 0 && (
        <Card icon="list" title="Topics" sub={`${topics.length} ${topics.length === 1 ? 'topic' : 'topics'}, in the order they came up.`}>
          <div className="nxRows">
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
        </Card>
      )}
      {sm.decisions.length > 0 && (
        <Card icon="flag" title="Decisions">
          <Bullets items={sm.decisions} />
        </Card>
      )}
      {sm.questions.length > 0 && (
        <Card icon="help" title="Open questions">
          <Bullets items={sm.questions} />
        </Card>
      )}
      {people.length > 0 && (
        <Card icon="users" title="Participants" sub="Names the transcript made clear.">
          <ul className="nxPeople">
            {people.map((p, i) => (
              <li key={i}>
                <span className="nxAvatar" aria-hidden="true">{p[0]}</span>
                {p}
              </li>
            ))}
          </ul>
        </Card>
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
    <Card icon="text" title="Transcript" sub={live ? 'Live: new lines appear as they are transcribed.' : `${m.transcript.length} ${m.transcript.length === 1 ? 'line' : 'lines'}${seek ? '. Click a time to play from there.' : '.'}`}>
      <div className="nxTxTop">
        <div className="nxSearch">
          <Icon name="search" size={14} />
          <input className="nxInput" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search transcript" aria-label="Search transcript" />
        </div>
        <button className="nxBtn" onClick={copy} disabled={!m.transcript.length}>
          <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="nxRows">
        {lines.map((l, i) => {
          const who = speakerLabel(m, l)
          return (
            <div className="nxLine" key={i}>
              <header>
                {who && (
                  <span className={`nxWho ${l.speaker === 'me' ? '' : 'other'}`}>
                    <span className="nxAvatar" aria-hidden="true">{who[0]}</span>
                    {who}
                  </span>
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
      </div>
      {!lines.length && <p className="nxMuted">{needle ? 'No matching transcript lines.' : live ? 'Listening… the first lines appear after about 20 seconds of speech.' : 'No speech was transcribed.'}</p>}
    </Card>
  )
}

function ActionsTab({ m, sm, regen }: { m: Meeting; sm: NotesSummary; regen: Regen }) {
  const acts = sm.actions
  const done = acts.filter((a) => a.done).length
  return (
    <>
      {!Array.isArray(m.topics) && <OfflineBar m={m} regen={regen} />}
      <Card icon="todo" title="Action items" sub={acts.length ? `${done} of ${acts.length} done` : undefined}>
        {acts.length ? (
          <div className="nxRows">
            {acts.map((a, i) => (
              <label className="nxCheck" key={i}>
                <span className="nxBox">
                  <input type="checkbox" checked={!!a.done} onChange={(e) => void api.invoke('notes:actionDone', m.id, i, a.text, e.target.checked)} />
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path pathLength={1} d="M6 12.5l4 4 8-9" />
                  </svg>
                </span>
                <span className="nxTask">
                  {a.text}
                  {a.due && <small> · {a.due}</small>}
                </span>
                {a.owner && <span className="nxPill">{a.owner}</span>}
              </label>
            ))}
          </div>
        ) : (
          <p className="nxMuted">No action items heard.</p>
        )}
      </Card>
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
      <Card icon="chat" title="Ask AI" sub={aiOn ? 'Answers come only from this meeting.' : 'Add a Groq key and turn on AI cleanup in Settings to ask questions about your notes.'}>
        <form className="nxAsk" onSubmit={(e) => (e.preventDefault(), void ask())}>
          <input className="nxInput" value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} placeholder="What did we decide about…?" aria-label="Question about the meeting" disabled={!aiOn} />
          <button className="nxBtn primary" type="submit" disabled={!aiOn || busy || !q.trim()}>
            Ask
          </button>
        </form>
      </Card>
      <div className="nxChat" role="log" aria-label="Meeting chat">
        {log.map((x, i) => (
          <section className="nxCard nxAnswer" key={i}>
            <p className="nxQ">{x.q}</p>
            <p className={x.err ? 'nxMuted' : ''}>{x.a}</p>
          </section>
        ))}
        {busy && (
          <section className="nxCard nxAnswer">
            <p className="nxSub">Asking…</p>
            <div className="nxShimmer" />
          </section>
        )}
      </div>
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

/** Position of the selected child (tab pill, list highlight) as CSS variables, so one element can glide between them. Re-measured each render and on resize. */
function useGlide(box: RefObject<HTMLElement | null>, sel: string, axis: 'x' | 'y') {
  const [g, setG] = useState({ a: 0, b: 0, n: 0 })
  const [, bump] = useState(0)
  useEffect(() => {
    const on = () => bump((x) => x + 1)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  useLayoutEffect(() => {
    const c = box.current
    const r = c?.querySelector<HTMLElement>(sel)?.getBoundingClientRect()
    const o = c?.getBoundingClientRect()
    const a = r && o && c ? Math.round(axis === 'x' ? r.left - o.left + c.scrollLeft : r.top - o.top + c.scrollTop) : 0
    const b = r ? Math.round(axis === 'x' ? r.width : r.height) : 0
    if (a !== g.a || b !== g.b) setG({ a, b, n: g.n + 1 })
  })
  // the first placement jumps, later ones glide
  return { style: { '--ga': `${g.a}px`, '--gb': `${g.b}px` } as CSSProperties, cls: `nxGlide${g.b ? ' shown' : ''}${g.n > 1 ? ' on' : ''}` }
}

function Detail({ m, live, vaultOk, aiOn, regen }: { m: Meeting; live: boolean; vaultOk: boolean; aiOn: boolean; regen: Regen }) {
  const [tab, setTab] = useState<Tab>('notes')
  const [msg, setMsg] = useState('')
  const [copied, setCopied] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const ctl: AudioCtl = useRef<AudioCtl['current']>(null)
  const [noAudio, setNoAudio] = useState(false)
  const tabsRef = useRef<HTMLDivElement>(null)
  const pill = useGlide(tabsRef, '[aria-selected="true"]', 'x')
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
          <div>
            <h3>{m.title}</h3>
            <p className="nxMeta">
              {m.app} · {dayShort(m.startedAt)} · {clock(m.startedAt)}
              {live ? ' · recording' : mins(m) ? ` · ${mins(m)} min` : ''}
            </p>
          </div>
          {!live && (
            <div className="nxTools">
              <button className="nxBtn quiet" onClick={() => (void api.invoke('clipboard:copy', notesMarkdown(m)), setCopied(true), setTimeout(() => setCopied(false), 1200))}>
                <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'Copied' : 'Copy Markdown'}
              </button>
              <button className="nxBtn quiet" disabled={!vaultOk} title={vaultOk ? 'Writes into the Meetings folder of your vault' : 'Set an Obsidian vault in Dictionary first'} onClick={() => void save()}>
                <Icon name="book" size={14} /> Save to Obsidian
              </button>
              <button className={`nxBtn quiet ${confirmDel ? 'danger' : ''}`} onClick={() => (confirmDel ? void api.invoke('notes:delete', m.id) : setConfirmDel(true))}>
                <Icon name="trash" size={14} /> {confirmDel ? 'Really delete?' : 'Delete'}
              </button>
            </div>
          )}
        </div>
        {msg && <p className="nxMeta nxMsg">{msg}</p>}
        {!live && (
          <div className="nxTabs" role="tablist" aria-label="Meeting views" onKeyDown={arrowNav} ref={tabsRef} style={pill.style}>
            <span className={pill.cls} aria-hidden="true" />
            {tabs.map(([k, label]) => (
              <button key={k} id={`nxTab-${k}`} role="tab" aria-selected={tab === k} aria-controls="nxPanel" tabIndex={tab === k ? 0 : -1} onClick={() => setTab(k)}>
                {label}
              </button>
            ))}
          </div>
        )}
      </header>
      <section className="nxPane" id="nxPanel" role={live ? undefined : 'tabpanel'} aria-labelledby={live ? undefined : `nxTab-${tab}`}>
        {/* keyed so the cards rise in again when the meeting or tab changes, not on every state push */}
        <div className="nxStack" key={`${m.id}-${open}`}>
          {live && <p className="nxHint">Notes are written when you stop. Live transcript is below.{m.backlogSec ? ` Transcribing ${m.backlogSec} s of audio still waiting…` : ''}</p>}
          {open === 'notes' && <NotesTab m={m} sm={sm} regen={regen} />}
          {open === 'transcript' && <TranscriptTab m={m} live={live} seek={m.audioPath && !noAudio ? (ms) => ctl.current?.seek(ms) : undefined} />}
          {open === 'actions' && <ActionsTab m={m} sm={sm} regen={regen} />}
          {open === 'ask' && <AskTab key={m.id} m={m} aiOn={aiOn} />}
        </div>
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
  const [regen, setRegen] = useState<Record<string, string>>({}) // meeting id -> 'busy' or the last error; kept here so it survives switching meetings
  const needle = q.trim().toLowerCase()
  const past = useMemo(() => meetings.filter((m) => m.endedAt && (!needle || (m.title + ' ' + m.transcript.map((l) => l.text).join(' ')).toLowerCase().includes(needle))), [meetings, needle])
  const groups = useMemo(() => {
    const g = new Map<string, Meeting[]>()
    for (const m of past) g.set(day(m.startedAt), [...(g.get(day(m.startedAt)) ?? []), m])
    return [...g]
  }, [past])
  const shown = live && (!sel || sel === live.id) ? live : meetings.find((m) => m.id === sel) ?? past[0] ?? live
  const vaultOk = !!s.settings.vaultPath
  const aiOn = !!s.settings.groqKey && s.settings.groqFormat
  const listRef = useRef<HTMLElement>(null)
  const glide = useGlide(listRef, '.nxItem[aria-current="true"]', 'y')
  const runRegen = (id: string) => {
    setRegen((r) => ({ ...r, [id]: 'busy' }))
    void api.invoke<{ ok: boolean; error?: string }>('notes:regen', id).then(
      (r) => setRegen((x) => ({ ...x, [id]: r.ok ? '' : r.error ?? 'Could not write AI notes' })),
      () => setRegen((x) => ({ ...x, [id]: 'Could not write AI notes' }))
    )
  }

  return (
    <div className="nxRoot">
      <aside className="nxIndex" ref={listRef} style={glide.style}>
        <span className={glide.cls} aria-hidden="true" />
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
                  {regen[m.id] === 'busy' && ' · writing notes…'}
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
      {shown ? <Detail m={shown} live={shown === live} vaultOk={vaultOk} aiOn={aiOn} regen={{ state: regen[shown.id], aiOn, run: () => runRegen(shown.id) }} /> : <p className="nxMuted nxEmpty">Pick a note to read it here.</p>}
    </div>
  )
}
