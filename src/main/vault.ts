// Obsidian vault -> spelling dictionary. Read-only local scan; never blocks dictation (async, yields between files).
import fs from 'fs'
import path from 'path'
import { TermCollector } from '../shared/vaultTerms'
import { parseSnippetNote, SNIPPET_NOTE } from '../shared/vaultSnippets'
import type { Snippet } from '../shared/types'
import { db, saveVault } from './store'

const MAX_FILE = 1_000_000
const MAX_FILES = 20_000
// 'Meetings' holds Murmur's own exported transcripts: indexing them would feed misheard words back into the dictionary
const SKIP = new Set(['node_modules', 'graphify-out', 'Meetings'])
let watcher: fs.FSWatcher | null = null
let timer: NodeJS.Timeout | null = null
let running = false
let again = false
let onChange: () => void = () => {}

async function* walk(dir: string): AsyncGenerator<string> {
  let ents: fs.Dirent[]
  try { ents = await fs.promises.readdir(dir, { withFileTypes: true }) } catch { return }
  for (const e of ents) {
    if (e.name.startsWith('.') || SKIP.has(e.name)) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) yield* walk(p)
    else if (e.isFile() && e.name.toLowerCase().endsWith('.md')) yield p
  }
}

export async function scan(): Promise<void> {
  if (!db.settings.vaultSync) return
  if (running) return void (again = true)
  running = true
  db.vault = { ...db.vault, scanning: true, error: undefined }
  onChange()
  try {
    const root = db.settings.vaultPath
    if (!root || !fs.existsSync(root)) throw new Error('Vault folder not found')
    const c = new TermCollector()
    let files = 0
    const snippets: Snippet[] = []
    for await (const f of walk(root)) {
      if (++files > MAX_FILES) break
      try {
        if ((await fs.promises.stat(f)).size > MAX_FILE) continue
        const name = path.basename(f, '.md')
        const md = await fs.promises.readFile(f, 'utf8')
        if (name.toLowerCase() === SNIPPET_NOTE) snippets.push(...parseSnippetNote(md))
        else c.add(name, md)
      } catch { /* unreadable note: skip */ }
    }
    db.vault = { terms: c.result(), syncedAt: Date.now(), files, scanning: false, snippets }
    saveVault()
  } catch (e) {
    db.vault = { ...db.vault, scanning: false, error: (e as Error).message }
  } finally {
    running = false
    onChange()
    if (again) { again = false; void scan() }
  }
}

/** (Re)start watching according to current settings. */
export function applyVault(cb?: () => void): void {
  if (cb) onChange = cb
  watcher?.close()
  watcher = null
  if (timer) clearTimeout(timer)
  const { vaultSync, vaultPath } = db.settings
  if (!vaultSync || !vaultPath) return
  timer = setTimeout(() => void scan(), 3000)
  try {
    watcher = fs.watch(vaultPath, { recursive: true }, (_ev, name) => {
      if (name && (name.endsWith('.md') || !path.extname(name)) && !/(^|[\\/])\./.test(name)) {
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => void scan(), 3000)
      }
    })
    watcher.on('error', () => { watcher?.close(); watcher = null })
  } catch { /* folder missing: scan() reports it */ }
}

export const stopVault = (): void => { watcher?.close(); watcher = null; if (timer) clearTimeout(timer) }
