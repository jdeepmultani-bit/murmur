import { useEffect, useMemo, useState } from 'react'
import { cleanup } from '../../../shared/cleanup'
import { TRIGGER_KEYS, type AppState, type HistoryItem, type Settings, type Style } from '../../../shared/types'
import { dayStr, streaks } from '../../../shared/insights'
import { wordDiff } from '../../../shared/diff'
import { api } from '../api'
import { Icon } from '../icons'
import { Card, CommitArea, CommitInput, MicTest, PageHead, Row, Segmented, Toggle, arrowNav } from './ui'
import { EngineSettings, KeyCapture } from './setup'

export type Update = (patch: Partial<Settings>) => void
interface P { s: AppState; update: Update }

const KEY_NAMES: Record<string, string> = { CapsLock: 'Caps Lock', CtrlRight: 'Right Ctrl', AltRight: 'Right Alt' }
export const keyName = (k: string) => KEY_NAMES[k] ?? k
const STYLE_OPTS: { value: Style; label: string; sub: string }[] = [
  { value: 'neutral', label: 'Formal', sub: 'Caps + Punctuation' },
  { value: 'casual', label: 'Casual', sub: 'Caps + Less punctuation' },
  { value: 'veryCasual', label: 'Very casual', sub: 'No caps + Less punctuation' }
]
const CATS = [
  { id: 'personal', label: 'Personal messages', title: 'This style applies in personal messengers', apps: 'WhatsApp, Telegram, Discord, Signal, Messenger, Instagram' },
  { id: 'work', label: 'Work messages', title: 'This style applies in work chat', apps: 'Slack, Teams, Zoom, Webex, Notion, Linear' },
  { id: 'email', label: 'Email', title: 'This style applies in email and documents', apps: 'Outlook, Thunderbird, Mailspring, Word' },
  { id: 'other', label: 'Other', title: 'This style applies everywhere else', apps: 'Browsers, editors, notes and every other app' }
] as const
const BUBBLE = 'hey are you free for lunch tomorrow? let’s do 12 if that works for you.'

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

// ------------------------------------------------------------------ Style
const SAMPLE = "um so i think we should, uh, meet on tuesday no wait wednesday to finalise the colour scheme. i don't think it's ready yet"
export function StylePage({ s, update }: P) {
  const st = s.settings
  const [sample, setSample] = useState(SAMPLE)
  const [previewStyle, setPreviewStyle] = useState<Style>(st.styles.personal)
  
  const out = cleanup(sample, { british: st.british, rewrite: st.rewrite, style: previewStyle, vocabulary: st.vocabulary, replacements: st.replacements, snippets: st.snippets, customRules: st.customRules })
  const [tab, setTab] = useState<(typeof CATS)[number]['id']>('personal')
  const cat = CATS.find((c) => c.id === tab)!
  const bubble = (style: Style) => cleanup(BUBBLE, { british: st.british, rewrite: st.rewrite, style, vocabulary: st.vocabulary, replacements: [], snippets: [], customRules: [] })
  const [find, setFind] = useState('')
  const [repl, setRepl] = useState('')
  const [rx, setRx] = useState(false)
  return (
    <div className="page">
      <PageHead title="Style" sub="Deterministic rules: the same words and settings always give the same text." />
      <Card title="Live preview" desc="Type messy speech to see exactly what Murmur will write.">
        <div className="preview">
          <textarea rows={3} value={sample} onChange={(e) => setSample(e.target.value)} aria-label="Sample speech" />
          <div className="previewOut">
            <div className="hstack">
              <span className="small muted grow">Output</span>
              <Segmented value={previewStyle} options={STYLE_OPTS} onChange={setPreviewStyle} />
            </div>
            <p>{out || <span className="muted">Nothing to insert</span>}</p>
          </div>
        </div>
      </Card>
      <Card title="Writing">
        <Row label="Rewrite words" hint="Off (recommended): your words are kept, apart from um/uh and 'scratch that' corrections. On: also removes 'you know' / 'like' fillers and repeated words, and applies British English.">
          <Toggle on={st.rewrite} onChange={(v) => update({ rewrite: v })} label="Rewrite words" />
        </Row>
        <Row label="British English" hint="colour, organise, centre, travelled… needs Rewrite words on.">
          <Toggle on={st.british} onChange={(v) => update({ british: v })} label="British English" />
        </Row>
        <Row label="Lists" hint="Say three or more items with commas and they become bullet points. Saying &quot;bullet point&quot; always works.">
          <select aria-label="Lists" value={st.lists} onChange={(e) => update({ lists: e.target.value as Settings['lists'] })}>
            <option value="autoNoChat">Automatic, except in chats</option>
            <option value="auto">Automatic everywhere</option>
            <option value="spoken">Only when I say &quot;bullet point&quot;</option>
          </select>
        </Row>
        <Row label="Email layout" hint="Greeting, body and sign-off on their own lines, like a real email.">
          <select aria-label="Email layout" value={st.emailLayout} onChange={(e) => update({ emailLayout: e.target.value as Settings['emailLayout'] })}>
            <option value="emailApps">In email apps (Gmail, Outlook…)</option>
            <option value="anyApp">Any app, when it sounds like an email</option>
            <option value="off">Off</option>
          </select>
        </Row>
        <Row label="Your name" hint="Used after your sign-off, e.g. Kind regards, then your name.">
          <CommitInput aria-label="Your name" placeholder="Your name" value={st.userName} onCommit={(v) => update({ userName: v.trim() })} />
        </Row>
      </Card>
      <Card title="Style" desc="Murmur detects the app you are in and writes to match. Nothing to set up.">
        <div className="styleTabs" role="tablist" aria-label="App type" onKeyDown={arrowNav}>
          {CATS.map((c) => (
            <button key={c.id} id={`styleTab-${c.id}`} role="tab" aria-selected={tab === c.id} aria-controls="stylePanel" tabIndex={tab === c.id ? 0 : -1} className={tab === c.id ? 'on' : ''} onClick={() => setTab(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
        <div id="stylePanel" role="tabpanel" aria-labelledby={`styleTab-${tab}`}>
        <div className="styleBanner">
          <h4>{cat.title}</h4>
          <p>{cat.apps}</p>
        </div>
        <div className="styleCards" role="radiogroup">
          {STYLE_OPTS.map((o) => (
            <button key={o.value} role="radio" aria-checked={st.styles[tab] === o.value} className={`styleCard ${st.styles[tab] === o.value ? 'on' : ''}`} onClick={() => update({ styles: { ...st.styles, [tab]: o.value } })}>
              <b>{o.label}</b>
              <span>{o.sub}</span>
              <i className="bubble">{bubble(o.value)}</i>
            </button>
          ))}
        </div>
        </div>
      </Card>
      <Card title="Custom rules" desc="Your own find → replace, run on every dictation. Tick regex for patterns ($1 works in the replacement).">
        <div className="pairs">
          {st.customRules.map((r, i) => (
            <div className="pair" key={i}>
              <CommitInput value={r.find} onCommit={(v) => update({ customRules: st.customRules.map((x, j) => (j === i ? { ...x, find: v } : x)) })} />
              <Icon name="arrow" size={16} />
              <CommitInput value={r.replace} onCommit={(v) => update({ customRules: st.customRules.map((x, j) => (j === i ? { ...x, replace: v } : x)) })} />
              <span className="tag">{r.regex ? 'regex' : 'phrase'}</span>
              <button className="iconBtn" aria-label="Remove" onClick={() => update({ customRules: st.customRules.filter((_, j) => j !== i) })}>
                <Icon name="trash" size={15} />
              </button>
            </div>
          ))}
          <form
            className="pair new"
            onSubmit={(e) => {
              e.preventDefault()
              if (find) update({ customRules: [...st.customRules, { find, replace: repl, regex: rx }] })
              setFind('')
              setRepl('')
            }}
          >
            <input placeholder="Find" value={find} onChange={(e) => setFind(e.target.value)} />
            <Icon name="arrow" size={16} />
            <input placeholder="Replace with" value={repl} onChange={(e) => setRepl(e.target.value)} />
            <label className="hstack small muted">
              <input type="checkbox" checked={rx} onChange={(e) => setRx(e.target.checked)} /> regex
            </label>
            <button className="btn small" disabled={!find}>
              <Icon name="plus" size={14} />
            </button>
          </form>
        </div>
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ Settings
function EngineTest() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    const r = await api.invoke<{ ok: boolean; ms?: number; error?: string }>('engine:test')
    setBusy(false)
    setMsg(r.ok ? { ok: true, text: `Works offline: 1 s of audio in ${r.ms} ms` } : { ok: false, text: r.error ?? 'Failed' })
  }
  return (
    <div className="hstack">
      <button className="btn" disabled={busy} onClick={() => void run()}>
        {busy ? 'Testing…' : 'Run test'}
      </button>
      {msg && <span className={msg.ok ? 'okText' : 'errText'}>{msg.text}</span>}
    </div>
  )
}

export function SettingsPage({ s, update }: P) {
  const [upd, setUpd] = useState('')
  const st = s.settings
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])
  useEffect(() => {
    const load = () => navigator.mediaDevices.enumerateDevices().then((d) => setMics(d.filter((x) => x.kind === 'audioinput' && x.deviceId !== 'default' && x.deviceId !== 'communications')))
    void load()
    navigator.mediaDevices.addEventListener('devicechange', load)
    return () => navigator.mediaDevices.removeEventListener('devicechange', load)
  }, [])
  return (
    <div className="page">
      <PageHead title="Settings" sub="Everything is stored on this PC. Murmur works offline unless you turn on Groq." />
      <div className="settingsGrid">
        <div>
        <Card title="Shortcuts" desc="Click a shortcut, press the keys you want together, then let go. Esc cancels.">
          <Row label="Hands-free" hint="Press once to start dictating, press again to finish.">
            <KeyCapture label="hands-free shortcut" value={st.handsfreeKeys} onChange={(k) => update({ handsfreeKeys: k })} />
          </Row>
          <Row label="Hold to talk" hint="Hold while you speak; let go to finish.">
            <KeyCapture label="hold-to-talk shortcut" value={st.holdKeys} onChange={(k) => update({ holdKeys: k })} />
          </Row>
          <Row label="Meeting notes" hint="Starts and stops notes.">
            <KeyCapture label="notes shortcut" value={st.notesKeys} onChange={(k) => update({ notesKeys: k })} />
          </Row>
          <Row label="Double-tap key" hint="Also works: double-tap to start, hold the second tap for push-to-talk.">
            <select aria-label="Dictation key" value={st.triggerKey} onChange={(e) => update({ triggerKey: e.target.value })}>
              {TRIGGER_KEYS.map((k) => (
                <option key={k} value={k}>
                  {keyName(k)} ×2
                </option>
              ))}
            </select>
          </Row>
          <Row label="Double-tap speed" hint={`Two taps within ${st.doubleTapMs} ms count as a double-tap.`}>
            <input aria-label="Double-tap speed" type="range" min={200} max={700} step={25} value={st.doubleTapMs} onChange={(e) => update({ doubleTapMs: Number(e.target.value) })} />
          </Row>
          <Row label="Push-to-talk hold" hint={`Holding the second tap longer than ${st.holdMs} ms means push-to-talk.`}>
            <input aria-label="Push-to-talk hold" type="range" min={200} max={800} step={25} value={st.holdMs} onChange={(e) => update({ holdMs: Number(e.target.value) })} />
          </Row>
          <Row label="Offer notes on calls" hint="Suggests notes when a call window appears.">
            <Toggle on={st.meetingDetect} onChange={(v) => update({ meetingDetect: v })} label="Offer notes when a call is detected" />
          </Row>
          <Row label="Pause shortcut" hint="Murmur ignores the key until you resume.">
            <Toggle on={st.paused} onChange={(v) => update({ paused: v })} label="Pause shortcut" />
          </Row>
        </Card>

        <Card title="Microphone" desc="Opened only while you dictate. The Windows mic indicator shows exactly when.">
          <Row label="Input device">
            <select aria-label="Input device" value={st.micDeviceId} onChange={(e) => update({ micDeviceId: e.target.value })}>
              <option value="">System default</option>
              {mics.map((m) => (
                <option key={m.deviceId} value={m.deviceId}>
                  {m.label || 'Microphone'}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Level check" hint={<button className="link" onClick={() => void api.invoke('open:url', 'ms-settings:privacy-microphone')}>Windows microphone privacy settings</button>}>
            <MicTest deviceId={st.micDeviceId} />
          </Row>
          <Row label="Start and stop sounds">
            <Toggle on={st.sounds} onChange={(v) => update({ sounds: v })} label="Sounds" />
          </Row>
        </Card>

        <Card title="Appearance & system">
          <Row label="Look" hint="Copper Ink or Field Notes.">
            <Segmented
              value={st.look}
              options={[
                { value: 'copper', label: 'Copper Ink' },
                { value: 'field', label: 'Field Notes' }
              ]}
              onChange={(v) => update({ look: v })}
            />
          </Row>
          <Row label="Theme">
            <Segmented
              value={st.theme}
              options={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' }
              ]}
              onChange={(v) => update({ theme: v })}
            />
          </Row>
          <Row label="Launch at login" hint="Starts quietly in the system tray.">
            <Toggle on={st.launchAtLogin} onChange={(v) => update({ launchAtLogin: v })} label="Launch at login" />
          </Row>
          <Row label="Copy to clipboard" hint="Every dictation stays on your clipboard so you can paste it again. Off puts back whatever you had copied before.">
            <Toggle on={st.keepClipboard} onChange={(v) => update({ keepClipboard: v })} label="Copy to clipboard" />
          </Row>
          <Row label="Setup" hint="Walk through name, engine, shortcuts and the mic test again.">
            <button className="btn small" onClick={() => update({ onboarded: false })}>
              Run setup again
            </button>
          </Row>
        </Card>
        </div>
        <div>
        <Card title="Speech engine" desc="How your voice becomes text. Graphics card mode is the most accurate and runs fully offline.">
          <EngineSettings s={s} update={update} />
        </Card>

        <Card title="Engine status" desc="The speech engine running on this PC.">
          <Row label="Status" hint={s.engine.state === 'error' ? s.engine.error : 'English only. Starts with Murmur and stays ready.'}>
            <span className={s.engine.state === 'ready' ? 'okText' : s.engine.state === 'error' ? 'errText' : 'muted'}>
              {s.engine.state === 'ready' ? 'Ready' : s.engine.state === 'error' ? 'Error' : 'Starting…'}
            </span>
          </Row>
          <Row label="Model">{s.engine.model}</Row>
          <Row label="CPU threads" hint="Matches your CPU by default. Fewer threads leave more CPU free.">
            <select aria-label="CPU threads" value={st.threads} onChange={(e) => update({ threads: Number(e.target.value) })}>
              {[2, 4, 6, 8, 12].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </Row>
          <Row label="Speed test" hint="Transcribes one second of silence locally.">
            <EngineTest />
          </Row>
        </Card>

        <Card title="Updates">
          <Row label="Update automatically" hint={`Murmur downloads new versions in the background and installs them when you're not dictating.`}>
            <Toggle on={st.checkUpdates} onChange={(v) => update({ checkUpdates: v })} label="Update automatically" />
          </Row>
          <Row label="Version">
            <b className="numbers">{s.version}</b>
            <button
              className="btn small"
              onClick={async () => {
                const r = await api.invoke<{ status: string; version: string }>('update:check')
                setUpd(r.status === 'uptodate' ? 'Up to date' : r.status === 'downloading' ? `Downloading ${r.version}…` : r.status === 'waiting' ? "Will install when you're not dictating" : r.status === 'blocked' ? "Update couldn't install by itself. Restart Murmur to finish." : "Couldn't reach GitHub")
              }}
            >
              Check now
            </button>
            {upd && <span className="muted small">{upd}</span>}
          </Row>
        </Card>

        <Card title="Privacy">
          <ul className="privacy">
            <li>
              <b>Offline in Graphics card and Processor modes.</b> Audio and text stay on this PC. In Groq mode, or with AI cleanup on, the audio or text is sent to Groq. Other connections: the one-off model download and an update check you can turn off.
            </li>
            <li>
              <b>AI cleanup is off by default.</b> Cleanup, dictionary, snippets and styles are plain rules; AI cleanup (Groq) only runs if you turn it on.
            </li>
            <li>
              <b>No hidden recording.</b> The mic opens on your shortcut, shows the recording pill, and closes the moment you stop.
            </li>
            <li>
              <b>Audio is kept only if you ask.</b> Dictation audio stays in memory so a failed dictation can be retried. Meeting audio is saved only when Keep audio is on.
            </li>
          </ul>
        </Card>

        </div>
      </div>
    </div>
  )
}
