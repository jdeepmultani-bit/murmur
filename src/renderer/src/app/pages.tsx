import { useMemo, useState } from 'react'
import { type AppState, type HistoryItem, type Settings } from '../../../shared/types'
import { dayStr, streaks } from '../../../shared/insights'
import { wordDiff } from '../../../shared/diff'
import { api } from '../api'
import { Icon } from '../icons'
import { Card, CommitArea, CommitInput, PageHead, Row, Toggle } from './ui'

export type Update = (patch: Partial<Settings>) => void
interface P { s: AppState; update: Update }

const KEY_NAMES: Record<string, string> = { CapsLock: 'Caps Lock', CtrlRight: 'Right Ctrl', AltRight: 'Right Alt' }
export const keyName = (k: string) => KEY_NAMES[k] ?? k
const fmtTime = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const appName = (exe: string) => exe.replace(/\.exe$/i, '') || 'Unknown app'

function Entry({ h, showRaw, onLearn }: { h: HistoryItem; showRaw?: boolean; onLearn?: (w: string) => void }) {
  const [copied, setCopied] = useState(false)
  const [diff, setDiff] = useState(false)
  const parts = useMemo(() => (diff ? wordDiff(h.raw, h.text) : []), [diff, h.raw, h.text])
  const changed = h.raw !== h.text
  return (
    <article className="entry">
      <div className="entryMeta">
        <span className="appTag">{appName(h.app)}</span>
        <time>{fmtTime(h.at)}</time> · {h.words} words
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
      <div className="entryActions">
        {changed && (
          <button className={`iconBtn ${diff ? 'on' : ''}`} aria-label="What changed" aria-pressed={diff} title="What changed" onClick={() => setDiff(!diff)}>
            <Icon name="refresh" size={15} />
          </button>
        )}
        <button
          className="iconBtn"
          aria-label="Copy"
          title="Copy"
          onClick={() => (void api.invoke('clipboard:copy', h.text), setCopied(true), setTimeout(() => setCopied(false), 1200))}
        >
          <Icon name={copied ? 'check' : 'copy'} size={15} />
        </button>
        <button className="iconBtn" aria-label="Delete" title="Delete" onClick={() => void api.invoke('history:delete', h.id)}>
          <Icon name="trash" size={15} />
        </button>
      </div>
    </article>
  )
}

// ------------------------------------------------------------------ Home
export function Home({ s }: P) {
  const { stats, settings, history } = s
  const today = stats.byDay[dayStr(new Date())] ?? 0
  const saved = Math.max(0, Math.round(stats.words / 40 - stats.seconds / 60))
  const wpm = stats.seconds > 0 ? Math.round(stats.words / (stats.seconds / 60)) : 0
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const [retry, setRetry] = useState('')
  return (
    <div className="page tight">
      <section className="hero">
        <p className="greeting">{greet}{settings.userName.trim() ? `, ${settings.userName.trim()}` : ''}</p>
        <h1 className="heroTitle">Speak it. It’s written.</h1>
        <p className="heroSub">
          Double-tap <kbd>{keyName(settings.triggerKey)}</kbd> anywhere, talk, then double-tap again. Hold the second tap for push-to-talk. <kbd>Esc</kbd> cancels.
        </p>
        <svg className="signal" viewBox="0 0 152 96" fill="none" aria-hidden="true" stroke="currentColor" strokeLinecap="round">
          <path d="M1 84h150" strokeDasharray="2 5" opacity=".46" />
          {[[24, 14], [39, 30], [54, 52], [69, 65], [84, 45], [99, 34], [114, 21], [129, 12]].map(([x, h]) => (
            <path key={x} d={`M${x} 74v-${h}`} strokeWidth="3" />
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

      <div className="stats">
        {[
          ['Words today', today.toLocaleString('en-GB')],
          ['Total words', stats.words.toLocaleString('en-GB')],
          ['Minutes saved', saved.toLocaleString('en-GB')],
          ['Speaking pace', wpm ? `${wpm} wpm` : '—'],
          ['Day streak', String(streaks(stats.byDay).current)]
        ].map(([k, v]) => (
          <div className="stat" key={k}>
            <strong className="statVal">{v}</strong>
            <small className="muted">{k}</small>
          </div>
        ))}
      </div>

      <div className="split">
        <div className="try">
          <h4 className="paneTitle">
            <Icon name="mic" size={16} stroke={1.6} />
            <label htmlFor="tryBox">Try it here</label>
          </h4>
          <p className="muted">Click in the box, then double-tap your shortcut and speak.</p>
          <textarea id="tryBox" placeholder={`Double-tap ${keyName(settings.triggerKey)} and say something…`} />
        </div>
        <div>
          <h4 className="paneTitle">
            <Icon name="history" size={16} stroke={1.6} /> Recent
          </h4>
          <p className="muted">{settings.historyDays === 0 ? 'History is turned off.' : 'Your latest dictations.'}</p>
          <div>
            {history.slice(0, 4).map((h) => (
              <Entry key={h.id} h={h} />
            ))}
            {!history.length && <p className="empty">Nothing yet. Your words will appear here.</p>}
          </div>
        </div>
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
      <PageHead title="History" sub="Stored only on this PC. Never uploaded.">
        <div className="hstack">
          <select value={s.settings.historyDays} onChange={(e) => update({ historyDays: Number(e.target.value) })} aria-label="Keep history for">
            <option value={0}>Don’t keep history</option>
            <option value={7}>Keep 7 days</option>
            <option value={30}>Keep 30 days</option>
            <option value={-1}>Keep forever</option>
          </select>
          {confirm ? (
            <>
              <button className="btn danger small" onClick={() => (void api.invoke('history:clear'), setConfirm(false))}>
                Delete all
              </button>
              <button className="btn small" onClick={() => setConfirm(false)}>
                Keep
              </button>
            </>
          ) : (
            <button className="btn small" disabled={!s.history.length} onClick={() => setConfirm(true)}>
              <Icon name="trash" size={14} /> Clear
            </button>
          )}
        </div>
      </PageHead>
      <div className="toolbar">
        <label className="search">
          <Icon name="search" size={16} />
          <input placeholder="Search your dictations" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="hstack small muted">
          <Toggle on={raw} onChange={setRaw} label="Show what Murmur heard" /> Show what Murmur heard
        </label>
      </div>
      {groups.map(([day, hs]) => (
        <section key={day} className="dayGroup">
          <h4 className="dayTitle">{day}</h4>
          <div>
            {hs.map((h) => (
              <Entry key={h.id} h={h} showRaw={raw} onLearn={learn} />
            ))}
          </div>
        </section>
      ))}
      {!items.length && <p className="empty big">{q ? 'No matches.' : 'No dictations yet.'}</p>}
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
    <Card title="Obsidian vault" desc="Murmur reads your notes on this computer and learns the names, acronyms and jargon you actually write. Nothing leaves your machine." actions={<Toggle on={vaultSync} onChange={(x) => update({ vaultSync: x })} label="Learn from my vault" />}>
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
      <div className="intro">
        <h1>Murmur spells the way <em>you</em> do.</h1>
        <p>Names, brands and jargon, remembered on this computer. Add your own or let Murmur learn them from your notes.</p>
        <div className="pills">
          {EXAMPLES.map((e) => (
            <button key={e} className="pill" onClick={() => addWord(e)} title="Add to your dictionary">{e}</button>
          ))}
        </div>
      </div>
      <Card title="Your words" desc="Given to Whisper as spelling hints, and their capitalisation is enforced afterwards.">
        <div className="chips">
          {vocabulary.map((v) => (
            <span className="chip" key={v}>
              {v}
              <button aria-label={`Remove ${v}`} onClick={() => update({ vocabulary: vocabulary.filter((x) => x !== v) })}>
                <Icon name="x" size={12} stroke={2.4} />
              </button>
            </span>
          ))}
          <form className="chipAdd" onSubmit={(e) => (e.preventDefault(), addWord(term), setTerm(''))}>
            <input placeholder="Add a word, e.g. Jaideep" value={term} onChange={(e) => setTerm(e.target.value)} />
            <button className="btn small" disabled={!term.trim()}>
              <Icon name="plus" size={14} /> Add
            </button>
          </form>
        </div>
      </Card>
      <Card title="Replacements" desc="When Whisper writes the left side, Murmur types the right side. Whole words, any case. These always win over learned terms.">
        <div className="pairs">
          {replacements.map((r, i) => (
            <div className="pair" key={i}>
              <CommitInput value={r.from} onCommit={(v) => update({ replacements: replacements.map((x, j) => (j === i ? { ...x, from: v } : x)) })} />
              <Icon name="arrow" size={16} />
              <CommitInput value={r.to} onCommit={(v) => update({ replacements: replacements.map((x, j) => (j === i ? { ...x, to: v } : x)) })} />
              <button className="iconBtn" aria-label="Remove" onClick={() => update({ replacements: replacements.filter((_, j) => j !== i) })}>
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
            <button className="btn small" disabled={!from.trim() || !to.trim()}>
              <Icon name="plus" size={14} />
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
      <PageHead title="Snippets" sub="Say a trigger phrase and Murmur types the full text. Exact phrase match, inserted word for word." />
      <div className="snipGrid">
        {snippets.map((sn, i) => (
          <div key={i}>
            <div className="snip">
              <label className="small muted">When I say</label>
              <CommitInput aria-label="When I say" value={sn.trigger} onCommit={(v) => update({ snippets: snippets.map((x, j) => (j === i ? { ...x, trigger: v } : x)) })} />
              <label className="small muted">Type</label>
              <CommitArea aria-label="Text to type" rows={4} value={sn.text} onCommit={(v) => update({ snippets: snippets.map((x, j) => (j === i ? { ...x, text: v } : x)) })} />
              <button className="btn small end" onClick={() => update({ snippets: snippets.filter((_, j) => j !== i) })}>
                <Icon name="trash" size={14} /> Remove
              </button>
            </div>
          </div>
        ))}
        <div>
          <form
            className="snip"
            onSubmit={(e) => {
              e.preventDefault()
              if (trigger.trim() && text) update({ snippets: [...snippets, { trigger: trigger.trim(), text }] })
              setTrigger('')
              setText('')
            }}
          >
            <label className="small muted">When I say</label>
            <input aria-label="When I say" placeholder="e.g. my calendar link" value={trigger} onChange={(e) => setTrigger(e.target.value)} />
            <label className="small muted">Type</label>
            <textarea aria-label="Text to type" rows={4} placeholder="https://cal.com/…" value={text} onChange={(e) => setText(e.target.value)} />
            <button className="btn end" disabled={!trigger.trim() || !text}>
              <Icon name="plus" size={14} /> Add snippet
            </button>
          </form>
        </div>
      </div>
      <Card title="From your Obsidian vault" desc={s.settings.vaultSync ? 'Make a note called "Murmur Snippets". Each ## heading is what you say; the text under it is what gets typed. Updates a few seconds after you save. Snippets above win if the phrase is the same.' : 'Turn on "Learn from my vault" on the Dictionary page, then make a note called "Murmur Snippets" with a ## heading per phrase.'}>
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

