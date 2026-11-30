// Speech models. The GPU model ships inside the installer (read-only, never deleted); others download into the user's data folder.
// Downloads resume after a drop, check free space first, and only get their final name once the SHA-256 matches the trusted value below.
import { app } from 'electron'
import { execFile } from 'child_process'
import { createHash } from 'crypto'
import fs from 'fs'
import path from 'path'

export type ModelId = 'turbo' | 'small'
const HF = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/'
// sha256 checked against Hugging Face's published X-Linked-ETag for each file
export const MODELS: Record<ModelId, { file: string; bytes: number; sha256: string; label: string }> = {
  turbo: { file: 'ggml-large-v3-turbo-q5_0.bin', bytes: 574_041_195, sha256: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2', label: 'Graphics card' },
  small: { file: 'ggml-small.en-q5_1.bin', bytes: 190_098_681, sha256: 'bfdff4894dcb76bbf647d56263ea2a96645423f1669176f4844a1bf8e478ad30', label: 'Processor' }
}

const dir = () => path.join(app.getPath('userData'), 'models')
const userFile = (id: ModelId) => path.join(dir(), MODELS[id].file)
const okSize = (p: string, id: ModelId) => fs.existsSync(p) && fs.statSync(p).size === MODELS[id].bytes

/** First existing copy: downloaded one, then the bundled one. '' if none. (Downloads were hash-checked before getting this name.) */
export function modelPath(id: ModelId, bundled: (file: string) => string): string {
  return [userFile(id), bundled(MODELS[id].file)].find((p) => okSize(p, id)) ?? ''
}
/** True only for a copy in the user data folder: the only kind Murmur ever deletes. */
export const userDownloaded = (id: ModelId): boolean => okSize(userFile(id), id)
export function remove(id: ModelId): void {
  fs.rmSync(userFile(id), { force: true })
  fs.rmSync(userFile(id) + '.part', { force: true })
}

export function sha256(file: string): Promise<string> {
  return new Promise((done, fail) => {
    const h = createHash('sha256')
    fs.createReadStream(file).on('data', (c) => h.update(c)).on('end', () => done(h.digest('hex'))).on('error', fail)
  })
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let active: Promise<void> | null = null
/** Downloads with progress, resuming from the .part file (3 retries with backoff), then verifies SHA-256 before renaming. */
export function download(id: ModelId, onPct: (pct: number) => void, onVerify: () => void = () => {}): Promise<void> {
  if (active) return active
  active = (async () => {
    const m = MODELS[id]
    fs.mkdirSync(dir(), { recursive: true })
    const part = userFile(id) + '.part'
    const have = () => (fs.existsSync(part) ? fs.statSync(part).size : 0)
    if (have() > m.bytes) fs.rmSync(part)
    const free = Number(fs.statfsSync(dir()).bavail) * Number(fs.statfsSync(dir()).bsize)
    const need = m.bytes - have() + 50_000_000
    if (free < need) throw new Error(`Not enough disk space: ${Math.ceil(need / 1e6)} MB needed, ${Math.floor(free / 1e6)} MB free`)
    let last = -1
    for (let attempt = 0; have() < m.bytes; attempt++) {
      try {
        const from = have()
        const r = await fetch(HF + m.file, { headers: from ? { Range: `bytes=${from}-` } : {}, signal: AbortSignal.timeout(30 * 60_000) })
        if (!r.ok || !r.body) throw new Error(`Download failed (${r.status})`)
        const out = fs.createWriteStream(part, { flags: r.status === 206 ? 'a' : 'w' }) // 200 = server ignored Range: start over
        let got = r.status === 206 ? from : 0
        try {
          for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
            got += chunk.length
            if (!out.write(chunk)) await new Promise((res) => out.once('drain', res))
            const pct = Math.min(99, Math.floor((got / m.bytes) * 100))
            if (pct !== last) onPct((last = pct))
          }
        } finally {
          await new Promise((res) => out.end(res))
        }
      } catch (e) {
        if (attempt >= 3) throw new Error(`Download failed after 4 tries: ${(e as Error).message}`)
        await sleep(2000 * 2 ** attempt)
      }
    }
    onVerify()
    if (have() !== m.bytes || (await sha256(part)) !== m.sha256) {
      fs.rmSync(part, { force: true })
      throw new Error('Downloaded model failed its checksum and was deleted. Try again.')
    }
    fs.renameSync(part, userFile(id))
    onPct(100)
  })().finally(() => (active = null))
  return active
}

/** Name of the best graphics card and whether it is a dedicated one fast enough for the large model. */
export function detectGpu(): Promise<{ gpu: string; strong: boolean }> {
  return new Promise((done) => {
    execFile('powershell.exe', ['-NoProfile', '-Command', '(Get-CimInstance Win32_VideoController).Name'], { timeout: 8000, windowsHide: true }, (_e, out) => {
      const names = String(out ?? '').split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !/virtual|basic display|parsec|remote/i.test(s))
      const strong = names.find((n) => /nvidia|geforce|rtx|gtx|radeon rx|radeon pro|arc a|arc b/i.test(n))
      done({ gpu: strong ?? names[0] ?? '', strong: !!strong })
    })
  })
}
