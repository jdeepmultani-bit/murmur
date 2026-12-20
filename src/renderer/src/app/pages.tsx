import { useMemo, useRef, useState } from 'react'
import { type AppState, type HistoryItem, type Settings } from '../../../shared/types'
import { categoryOf, dayStr, streaks, timeSavedMin } from '../../../shared/insights'
import { comboLabel } from '../../../shared/hotkeyMachine'
import { wordDiff } from '../../../shared/diff'
import { api } from '../api'
import { Icon } from '../icons'
import { Card, Chip, CommitArea, CommitInput, Num, PageHead, Row, Toggle } from './ui'

export type Update = (patch: Partial<Settings>) => void
interface P { s: AppState; update: Update }

const KEY_NAMES: Record<string, string> = { CapsLock: 'Caps Lock', CtrlRight: 'Right Ctrl', AltRight: 'Right Alt' }
export const keyName = (k: string) => KEY_NAMES[k] ?? k
const fmtTime = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const appName = (exe: string) => exe.replace(/\.exe$/i, '') || 'Unknown app'

const CAT_ICON: Record<string, string> = { 'AI prompts': 'sparkle', Messages: 'people', Emails: 'mail', Documents: 'text', Code: 'code', Other: 'pen' }
const appIcon = (exe: string) => CAT_ICON[categoryOf(exe)]
const dayLabel = (t: number) => {
  const d = dayStr(new Date(t))
  return d === dayStr(new Date()) ? 'Today' : d === dayStr(new Date(Date.now() - 864e5)) ? 'Yesterday' : new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}

function Entry({ h, showRaw, onLearn }: { h: HistoryItem; showRaw?: boolean; onLearn?: (w: string) => void }) {
  const [copied, setCopied] = useState(false)
  const [diff, setDiff] = useState(false)
  const parts = useMemo(() => (diff ? wordDiff(h.raw, h.text) : []), [diff, h.raw, h.text])
  const changed = h.raw !== h.text
  return (
    <article className="card entry">
      <div className="entryHead">
        <Chip icon={appIcon(h.app)} />
        <div className="grow">
          <h3 className="appTag">{appName(h.app)}</h3>
          <p className="entryMeta"><time>{fmtTime(h.at)}</time> · {h.words} words</p>
        </div>
        <div className="entryActions">
          {changed && (
            <button className={`iconBtn ${diff ? 'on' : ''}`} aria-label="What changed" aria-pressed={diff} title="What changed" onClick={() => setDiff(!diff)}>
              <Icon name="refresh" size={16} />
            </button>
          )}
          <button
            className="iconBtn"
            aria-label="Copy"
            title="Copy"
            onClick={() => (void api.invoke('clipboard:copy', h.text), setCopied(true), setTimeout(() => setCopied(false), 1200))}
          >
            <Icon name={copied ? 'check' : 'copy'} size={16} />
          </button>
          <button className="iconBtn" aria-label="Delete" title="Delete" onClick={() => void api.invoke('history:delete', h.id)}>
            <Icon name="trash" size={16} />
          </button>
        </div>
      </div>
      <p className="entryText">{h.text}</p>
      {showRaw && changed && <p className="entryRaw">Heard: {h.raw}</p>}
      {diff && (
        <p className="entryDiff" aria-label="What changed">
          {parts.map((p, i) =>
            p.kind === 'add' && onLearn ? (
              <button key={i} className="df add" title="Add to dictionary" onClick={() => onLearn(p.t.replace(/^\W+|\W+$/g, ''))}>
                {p.t}
              </button>
            ) : (
              <span key={i} className={`df ${p.kind}`}>
                {p.t}
              </span>
            )
          )}
        </p>
      )}
    </article>
  )
}

// ------------------------------------------------------------------ Home
const WAVE = [5, 11, 16, 11, 22, 34, 56, 78, 54, 37, 66, 112, 136, 103, 70, 47, 63, 88, 65, 35, 21, 29, 19, 10, 6]

export function Home({ s, go }: P & { go: (page: string) => void }) {
  const { stats, settings, history } = s
  const today = stats.byDay[dayStr(new Date())] ?? 0
  const saved = Math.round(timeSavedMin(stats, settings.typingWpm))
  const wpm = stats.seconds > 0 ? Math.round(stats.words / (stats.seconds / 60)) : 0
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const [retry, setRetry] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const hands = settings.handsfreeKeys.length > 0
  return (
    <div className="page">
      <section className="card hero" aria-label="Home greeting">
        <div className="heroCopy">
          <p className="greeting">{greet}{settings.userName.trim() ? `, ${settings.userName.trim()}` : ''}.</p>
          <h1 className="heroTitle">Speak it. It’s written.</h1>
          <p className="heroSub">
            {hands ? <>Press <kbd>{comboLabel(settings.handsfreeKeys)}</kbd> to dictate</> : <>Double-tap <kbd>{keyName(settings.triggerKey)}</kbd> to dictate</>}
          </p>
        </div>
        <svg className="waveArt" viewBox="0 0 310 148" aria-hidden="true">
          {WAVE.map((h, i) => (
            <rect key={i} x={7 + i * 12} y={74 - h / 2} width="4" height={h} rx="2" fill="currentColor" opacity={i < 5 || i > 20 ? 0.5 : 0.82} style={{ '--i': i } as React.CSSProperties} />
          ))}
        </svg>
      </section>

      {s.hasFailed && (
        <div className="banner">
          <Icon name="refresh" size={16} />
          <span className="grow">Your last dictation didn’t go through. Murmur kept the audio.</span>
          <button
            className="btn small"
            onClick={async () => {
              const r = await api.invoke<{ ok: boolean; error?: string }>('retry')
              setRetry(r.ok ? 'Done. The text is in History and on your clipboard.' : r.error ?? 'Failed')
            }}
          >
            Retry
          </button>
        </div>
      )}
      {retry && <p className="muted small">{retry}</p>}

      <section className="card stats" aria-label="Dictation stats">
        {([
          [today, '', 'Words today'],
          [stats.words, '', 'Total words'],
          [saved, 'm', 'Minutes saved'],
          [wpm, 'wpm', 'Speaking pace'],
          [streaks(stats.byDay).current, 'days', 'Day streak']
        ] as const).map(([v, unit, k]) => (
          <div className="stat" key={k}>
            <Num value={v} unit={unit || undefined} />
            <small className="muted">{k}</small>
          </div>
        ))}
      </section>

      <div className="grid2 homeLower">
        <Card title="Try it here" desc="A place to practise dictating." icon="mic" className="try">
          <textarea id="tryBox" ref={box} aria-label="Try dictation" placeholder="Your words will appear here…" />
          <button className="btn primary" onClick={() => (box.current?.focus(), void api.invoke('dictate:toggle'))}>
            <Icon name="mic" size={16} /> Try dictation
          </button>
        </Card>
        <Card title="Recent dictations" desc={settings.historyDays === 0 ? 'History is turned off.' : undefined} icon="history" tone="c2" className="recent">
          {history.slice(0, 2).map((h) => (
            <div className="recentRow" key={h.id}>
              <Chip icon={appIcon(h.app)} tone="c2" small />
              <span className="grow">
                <strong>{h.text}</strong>
                <span className="small muted">{appName(h.app)} · {dayLabel(h.at)}, {fmtTime(h.at)}</span>
              </span>
            </div>
          ))}
          {!history.length && <p className="empty">Nothing yet. Your words will appear here.</p>}
          <button className="btn ghost viewAll" onClick={() => go('history')}>
            <Icon name="arrow" size={16} /> View history
          </button>
        </Card>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ History
export function History({ s, update }: P) {
  const [q, setQ] = useState('')
  const [raw, setRaw] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const learn = (w: string) => {
    const v = s.settings.vocabulary
    if (w && !v.some((x) => x.toLowerCase() === w.toLowerCase())) update({ vocabulary: [...v, w] })
  }
  const items = useMemo(() => s.history.filter((h) => !q || h.text.toLowerCase().includes(q.toLowerCase())), [s.history, q])
  const groups = useMemo(() => {
    const g = new Map<string, HistoryItem[]>()
    for (const h of items) {
      const k = new Date(h.at).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
      g.set(k, [...(g.get(k) ?? []), h])
    }
    return [...g]
  }, [items])
  return (
    <div className="page">
      <PageHead title="History" sub="Find and reuse what you dictated. Stored only on this PC, never uploaded.">
        <div className="hstack">
          <select value={s.settings.historyDays} onChange={(e) => update({ historyDays: Number(e.target.value) })} aria-label="Keep history for">
            <option value={0}>Don’t keep history</option>
            <option value={7}>Keep 7 days</option>
            <option value={30}>Keep 30 days</option>
            <option value={-1}>Keep forever</option>
          </select>
          {confirm ? (
            <>
              <button className="btn danger" onClick={() => (void api.invoke('history:clear'), setConfirm(false))}>
                Delete all
              </button>
              <button className="btn" onClick={() => setConfirm(false)}>
                Keep
              </button>
            </>
          ) : (
            <button className="btn" disabled={!s.history.length} onClick={() => setConfirm(true)}>
              <Icon name="trash" size={16} /> Clear
            </button>
          )}
        </div>
      </PageHead>
      <div className="toolbar">
        <label className="search">
          <Icon name="search" size={17} />
          <input placeholder="Search your dictations" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="hstack small muted">
          <Toggle on={raw} onChange={setRaw} label="Show what Murmur heard" /> Show what Murmur heard
        </label>
      </div>
      {groups.map(([day, hs]) => (
        <section key={day} className="dayGroup">
          <h4 className="dayTitle">{day}</h4>
          {hs.map((h) => (
            <Entry key={h.id} h={h} showRaw={raw} onLearn={learn} />
          ))}
        </section>
      ))}
      {!items.length && <section className="card empty big">{q ? 'No matches.' : 'Dictations will appear here after you use the shortcut.'}</section>}
    </div>
  )
}

// ------------------------------------------------------------------ Dictionary
const EXAMPLES = ['Murmur', 'GitHub', 'Jaideep', 'iPhone', 'Obsidian', 'TypeScript']
const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`
}

function VaultSection({ s, update }: P) {
  const { vaultSync, vaultPath, vaultHidden } = s.settings
  const v = s.vault
  const [q, setQ] = useState('')
  const hidden = new Set(vaultHidden.map((x) => x.toLowerCase()))
  const terms = useMemo(() => v.terms.filter((t) => t.toLowerCase().includes(q.trim().toLowerCase())), [v.terms, q])
  const pick = async () => {
    const p = await api.invoke<string>('vault:pick')
    if (p) update({ vaultPath: p })
  }
  const toggle = (t: string) => update({ vaultHidden: hidden.has(t.toLowerCase()) ? vaultHidden.filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...vaultHidden, t] })
  return (
    <Card icon="folder" tone="c3" title="Obsidian vault" desc="Murmur reads your notes on this computer and learns the names, acronyms and jargon you actually write. Nothing leaves your machine." actions={<Toggle on={vaultSync} onChange={(x) => update({ vaultSync: x })} label="Learn from my vault" />}>
      {vaultSync && (
        <>
          <Row label="Vault folder" hint={v.error ? <span className="errText">{v.error}</span> : v.scanning ? 'Scanning…' : v.syncedAt ? `${v.files} notes, ${v.terms.length} terms, synced ${ago(v.syncedAt)}` : 'Not scanned yet'}>
            <div className="vaultPath">
              <code title={vaultPath}>{vaultPath || 'No folder chosen'}</code>
              <button className="btn small" onClick={pick}>Choose</button>
              <button className="btn small" disabled={v.scanning} onClick={() => api.invoke('vault:rescan')}>
                <Icon name="refresh" size={14} /> Rescan
              </button>
            </div>
          </Row>
          {v.terms.length > 0 && (
            <>
              <div className="vaultSearch">
                <Icon name="search" size={15} />
                <input placeholder={`Search ${v.terms.length} learned terms`} value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <div className="chips vaultChips">
                {terms.slice(0, 200).map((t) => (
                  <span className={`chip${hidden.has(t.toLowerCase()) ? ' off' : ''}`} key={t}>
                    {t}
                    <button aria-label={hidden.has(t.toLowerCase()) ? `Use ${t}` : `Hide ${t}`} title={hidden.has(t.toLowerCase()) ? 'Use this term again' : 'Hide this term'} onClick={() => toggle(t)}>
                      <Icon name={hidden.has(t.toLowerCase()) ? 'plus' : 'x'} size={12} stroke={2.4} />
                    </button>
                  </span>
                ))}
                {terms.length === 0 && <span className="muted">No matching terms.</span>}
                {terms.length > 200 && <span className="muted">Showing 200 of {terms.length}. Search to narrow down.</span>}
              </div>
            </>
          )}
        </>
      )}
    </Card>
  )
}

export function Dictionary({ s, update }: P) {
  const { vocabulary, replacements } = s.settings
  const [term, setTerm] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const addWord = (w: string) => {
    const t = w.trim()
    if (t && !vocabulary.some((x) => x.toLowerCase() === t.toLowerCase())) update({ vocabulary: [...vocabulary, t] })
  }
  return (
    <div className="page">
      <PageHead title="Dictionary" sub="Teach Murmur the names, brands and jargon you use. Remembered on this computer." />
      <Card icon="book" title="Your words" desc="Spelling hints for Whisper; their capitalisation is enforced afterwards.">
        <div className="words">
          {vocabulary.map((v) => (
            <span className="word" key={v}>
              {v}
              <button aria-label={`Remove ${v}`} onClick={() => update({ vocabulary: vocabulary.filter((x) => x !== v) })}>
                <Icon name="x" size={13} stroke={2.2} />
              </button>
            </span>
          ))}
          {EXAMPLES.filter((e) => !vocabulary.some((v) => v.toLowerCase() === e.toLowerCase())).map((e) => (
            <button key={e} className="word suggest" onClick={() => addWord(e)} title="Add to your dictionary">
              <Icon name="plus" size={13} stroke={2.2} /> {e}
            </button>
          ))}
        </div>
        <form className="formLine" onSubmit={(e) => (e.preventDefault(), addWord(term), setTerm(''))}>
          <input aria-label="New word" placeholder="Add a word, e.g. Jaideep" value={term} onChange={(e) => setTerm(e.target.value)} />
          <button className="btn primary" disabled={!term.trim()}>
            <Icon name="plus" size={16} /> Add word
          </button>
        </form>
      </Card>
      <Card icon="refresh" tone="c2" title="Replacements" desc="When Whisper writes the left side, Murmur types the right. Whole words, any case. These win over learned terms.">
        <div className="pairs">
          <div className="pair head"><span>Heard</span><span /><span>Written</span></div>
          {replacements.map((r, i) => (
            <div className="pair" key={i}>
              <CommitInput value={r.from} onCommit={(v) => update({ replacements: replacements.map((x, j) => (j === i ? { ...x, from: v } : x)) })} />
              <Icon name="arrow" size={16} />
              <CommitInput value={r.to} onCommit={(v) => update({ replacements: replacements.map((x, j) => (j === i ? { ...x, to: v } : x)) })} />
              <button className="iconBtn" aria-label="Remove replacement" onClick={() => update({ replacements: replacements.filter((_, j) => j !== i) })}>
                <Icon name="trash" size={15} />
              </button>
            </div>
          ))}
          <form
            className="pair new"
            onSubmit={(e) => {
              e.preventDefault()
              if (from.trim() && to.trim()) update({ replacements: [...replacements, { from: from.trim(), to: to.trim() }] })
              setFrom('')
              setTo('')
            }}
          >
            <input placeholder="Heard, e.g. jay deep" value={from} onChange={(e) => setFrom(e.target.value)} />
            <Icon name="arrow" size={16} />
            <input placeholder="Written, e.g. Jaideep" value={to} onChange={(e) => setTo(e.target.value)} />
            <button className="btn primary iconOnly" aria-label="Add replacement" disabled={!from.trim() || !to.trim()}>
              <Icon name="plus" size={16} />
            </button>
          </form>
        </div>
      </Card>
      <VaultSection s={s} update={update} />
    </div>
  )
}

// ------------------------------------------------------------------ Snippets
export function Snippets({ s, update }: P) {
  const { snippets } = s.settings
  const [trigger, setTrigger] = useState('')
  const [text, setText] = useState('')
  return (
    <div className="page">
      <PageHead title="Snippets" sub="Say the trigger phrase and Murmur types the full text, word for word." />
      <div className="grid2">
        {snippets.map((sn, i) => (
          <section className="card snip" key={i}>
            <label className="field">
              When I say
              <CommitInput value={sn.trigger} onCommit={(v) => update({ snippets: snippets.map((x, j) => (j === i ? { ...x, trigger: v } : x)) })} />
            </label>
            <label className="field">
              Type
              <CommitArea rows={4} value={sn.text} onCommit={(v) => update({ snippets: snippets.map((x, j) => (j === i ? { ...x, text: v } : x)) })} />
            </label>
            <button className="btn ghost end" onClick={() => update({ snippets: snippets.filter((_, j) => j !== i) })}>
              <Icon name="trash" size={16} /> Remove
            </button>
          </section>
        ))}
        <form
          className="card snip addCard"
          onSubmit={(e) => {
            e.preventDefault()
            if (trigger.trim() && text) update({ snippets: [...snippets, { trigger: trigger.trim(), text }] })
            setTrigger('')
            setText('')
          }}
        >
          <header className="cardHead">
            <Chip icon="plus" />
            <div className="grow"><h3>New snippet</h3></div>
          </header>
          <label className="field">
            When I say
            <input placeholder="e.g. my calendar link" value={trigger} onChange={(e) => setTrigger(e.target.value)} />
          </label>
          <label className="field">
            Type
            <textarea rows={4} placeholder="https://cal.com/…" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button className="btn primary end" disabled={!trigger.trim() || !text}>
            <Icon name="plus" size={16} /> Add snippet
          </button>
        </form>
      </div>
      <Card icon="folder" tone="c3" title="From your Obsidian vault" desc={s.settings.vaultSync ? 'Make a note called "Murmur Snippets". Each ## heading is what you say; the text under it is what gets typed. Updates a few seconds after you save. Snippets above win if the phrase is the same.' : 'Turn on "Learn from my vault" on the Dictionary page, then make a note called "Murmur Snippets" with a ## heading per phrase.'}>
        {s.settings.vaultSync && (s.vault.snippets?.length ? (
          <ul className="vaultSnips">
            {s.vault.snippets.map((v, i) => (
              <li key={i}>
                <b>{v.trigger}</b>
                <span>{v.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small muted">No vault snippets yet.</p>
        ))}
      </Card>
    </div>
  )
}

