// Offline speech-to-text: a resident whisper.cpp server (Vulkan GPU build, falls back to CPU) bound to 127.0.0.1. Electron-free so it is unit-testable.
import { spawn, type ChildProcess } from 'child_process'
import fs from 'fs'
import net from 'net'
import path from 'path'

/** beam: beam-search width for this request (server default is greedy, 1). */
export interface TranscribeOptions { language: string; vocabulary: string[]; beam?: number }
export interface Transcript { text: string; language: string }
/** Swap-in point so engines stay swappable. audio must be 16 kHz mono 16-bit WAV. */
export interface Transcriber { transcribe(audio: Uint8Array, mime: string, o: TranscribeOptions): Promise<Transcript> }
export type EngineStatus = { state: 'starting' | 'ready' | 'error'; model: string; threads: number; error?: string }

/** whisper-server joins segments with "\n " and a leading space. */
export const joinSegments = (t: string): string => t.replace(/\s+/g, ' ').trim()

/** whisper.cpp returns no text for audio under 1 s ("input is too short"), so a quick 2-word phrase is padded with silence. */
export function padShortWav(wav: Uint8Array, minMs = 1200): Uint8Array {
  const need = 32 * minMs
  if (wav.length <= 44 || wav.length - 44 >= need) return wav
  const b = new Uint8Array(44 + need)
  b.set(wav)
  const v = new DataView(b.buffer)
  v.setUint32(4, 36 + need, true)
  v.setUint32(40, need, true)
  return b
}

export function silentWav(ms = 1000): Uint8Array {
  const n = 16 * ms * 2
  const b = Buffer.alloc(44 + n)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28)
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40)
  return new Uint8Array(b)
}

const freePort = () =>
  new Promise<number>((res, rej) => {
    const s = net.createServer()
    s.once('error', rej)
    s.listen(0, '127.0.0.1', () => {
      const p = (s.address() as net.AddressInfo).port
      s.close(() => res(p))
    })
  })
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class WhisperEngine implements Transcriber {
  private proc: ChildProcess | null = null
  private port = 0
  private stopping = false
  private crashes = 0
  private chain: Promise<unknown> = Promise.resolve() // one model context = one request at a time
  private ready: Promise<void> = Promise.reject(new Error('Speech engine not started'))
  status: EngineStatus
  onStatus: (s: EngineStatus) => void = () => {}
  onTime: (ms: number, audioMs: number, text: string) => void = () => {}

  /** exeDir holds whisper-server.exe + dlls; the server loads the model from modelPath. */
  constructor(private exeDir: string, private modelPath: string, public threads = 8) {
    this.ready.catch(() => {})
    this.status = { state: 'starting', model: path.basename(modelPath), threads }
  }

  private set(s: Partial<EngineStatus>): void {
    this.status = { ...this.status, ...s }
    if (s.state !== 'error') delete this.status.error
    this.onStatus(this.status)
  }

  start(): Promise<void> {
    this.stopping = false
    this.asleep = false
    this.ready = this.launch()
    this.ready.catch(() => {})
    return this.ready
  }

  /** Switch model (setup download or Settings). Restarts the server if it was running or failed. */
  setModel(p: string): void {
    if (p === this.modelPath && this.status.state !== 'error') return
    this.modelPath = p
    this.set({ model: path.basename(p) })
    this.kill()
    this.proc = null
    void this.start()
  }

  setThreads(n: number): void {
    if (n === this.threads) return
    this.threads = n
    this.set({ threads: n })
    if (!this.proc) return // not running yet: the next start() uses the new count
    this.kill()
    this.proc = null // detach so the exit handler does not count it as a crash
    void this.start() // replaces ready at once, so requests wait for the relaunch
  }

  private async launch(): Promise<void> {
    const exe = path.join(this.exeDir, 'whisper-server.exe')
    if (!fs.existsSync(exe) || !this.modelPath || !fs.existsSync(this.modelPath)) {
      const e = fs.existsSync(exe) ? 'Speech model not downloaded yet: open Murmur to finish setup.' : 'Speech engine files are missing. Reinstall Murmur.'
      this.set({ state: 'error', error: e })
      throw new Error(e)
    }
    this.set({ state: 'starting' })
    this.port = await freePort()
    if (this.stopping) throw new Error('Speech engine stopped') // stop() during the wait: do not leave a server nobody will kill
    const args = ['-m', this.modelPath, '--host', '127.0.0.1', '--port', String(this.port), '-t', String(this.threads), '-bs', '1', '-bo', '1', '-sns', '-fa'] // full 30 s context: a shortened -ac window cost accuracy; callers keep each clip under 30 s
    const p = spawn(exe, args, { cwd: this.exeDir, windowsHide: true, stdio: 'ignore' })
    this.proc = p
    p.once('exit', () => {
      if (this.proc !== p) return
      this.proc = null
      if (this.stopping) return
      // crashed or killed: restart with backoff, give up after 5 quick failures
      this.crashes++
      if (this.crashes > 5) return this.set({ state: 'error', error: 'Speech engine keeps stopping' })
      this.set({ state: 'starting' })
      // replace the old (resolved) ready promise at once so transcribe() waits for the relaunch instead of failing
      this.ready = sleep(Math.min(5000, 500 * this.crashes)).then(() => (this.stopping ? Promise.reject(new Error('Speech engine stopped')) : this.launch()))
      this.ready.catch(() => {})
    })
    for (let i = 0; i < 100; i++) {
      if (this.proc !== p) throw new Error('Speech engine exited while starting')
      try {
        if ((await fetch(`http://127.0.0.1:${this.port}/`, { signal: AbortSignal.timeout(1000) })).ok) {
          this.crashes = 0
          this.set({ state: 'ready' })
          return
        }
      } catch { /* not listening yet */ }
      await sleep(150)
    }
    this.set({ state: 'error', error: 'Speech engine did not start' })
    this.kill()
    throw new Error('Speech engine did not start')
  }

  private kill(): void {
    try { this.proc?.kill() } catch { /* already gone */ }
  }

  stop(): void {
    this.stopping = true
    this.kill()
    this.proc = null
  }

  // ---- tray RAM (memory.ts): the server's pid for trimming, and optional unload when idle
  private asleep = false
  get pid(): number | undefined { return this.proc?.pid }
  /** Frees the model (process, RAM, VRAM). Status stays 'ready': wake() or the next transcribe() loads it again (~1.1 s on a GPU). */
  unload(): void {
    if (!this.proc || this.status.state !== 'ready') return
    this.stop()
    this.asleep = true
  }
  /** Reloads an unloaded model; true if it started a reload. */
  wake(): boolean {
    if (!this.asleep) return false
    void this.start()
    return true
  }

  transcribe(audio: Uint8Array, mime: string, o: TranscribeOptions): Promise<Transcript> {
    if (!mime.includes('wav')) return Promise.reject(new Error('Speech engine needs 16 kHz WAV audio'))
    const run = async (): Promise<Transcript> => {
      this.wake()
      if (this.status.state === 'error' && !this.stopping) {
        this.crashes = 0 // recover from a crash loop or failed launch on the next request
        void this.start()
      }
      await Promise.race([this.ready, sleep(45_000).then(() => { throw new Error('Speech engine is still starting, try again in a moment') })])
      if (this.status.state !== 'ready') throw new Error(this.status.error ?? 'Speech engine is not ready')
      const t0 = performance.now()
      const fd = new FormData()
      fd.append('file', new Blob([padShortWav(audio) as Uint8Array<ArrayBuffer>], { type: 'audio/wav' }), 'audio.wav')
      fd.append('response_format', 'json')
      fd.append('temperature', '0.0')
      fd.append('language', 'en')
      if ((o.beam ?? 1) > 1) fd.append('beam_size', String(o.beam))
      const prompt = o.vocabulary.filter(Boolean).join(', ').slice(0, 800)
      if (prompt) fd.append('prompt', prompt)
      let r: Response
      try {
        r = await fetch(`http://127.0.0.1:${this.port}/inference`, { method: 'POST', body: fd, signal: AbortSignal.timeout(20_000) })
      } catch (e) {
        throw new Error((e as Error).name === 'TimeoutError' ? 'Transcription timed out' : 'Speech engine stopped responding, restarting')
      }
      if (!r.ok) throw new Error(`Speech engine error ${r.status}`)
      const j = (await r.json()) as { text?: string }
      this.onTime(Math.round(performance.now() - t0), Math.round((audio.length - 44) / 32), j.text ?? '')
      return { text: joinSegments(j.text ?? ''), language: 'en' }
    }
    const p = this.chain.then(run, run)
    this.chain = p.catch(() => {})
    return p
  }
}
