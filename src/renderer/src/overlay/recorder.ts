// Microphone capture (dictation) and mic + system-audio capture (meeting notes). The dictation mic stays open briefly after use (see Mic below), then is fully released.
import { silenceCut } from '../../../shared/silence'
import { SPEECH_FLOOR } from '../../../shared/phantom'

export interface Recording { data: Uint8Array; mime: string; durationMs: number; peak: number }

/** Thrown when stop/cancel arrived while the mic was still opening; the just-opened tracks are already closed. */
export class Superseded extends Error {}
const closeStream = (s: MediaStream) => s.getTracks().forEach((t) => t.stop())

/** 16 kHz mono 16-bit PCM WAV. */
function encodeWav(chunks: Float32Array[]): Uint8Array {
  const n = chunks.reduce((a, c) => a + c.length, 0)
  const out = new DataView(new ArrayBuffer(44 + n * 2))
  const str = (o: number, t: string) => [...t].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF'); out.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); out.setUint32(16, 16, true)
  out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, 16000, true); out.setUint32(28, 32000, true)
  out.setUint16(32, 2, true); out.setUint16(34, 16, true); str(36, 'data'); out.setUint32(40, n * 2, true)
  let o = 44
  for (const c of chunks) for (const v of c) (out.setInt16(o, Math.round(Math.max(-1, Math.min(1, v)) * 32767), true), (o += 2))
  return new Uint8Array(out.buffer)
}

const rms = (x: Float32Array): number => {
  let s = 0
  for (const v of x) s += v * v
  return x.length ? Math.sqrt(s / x.length) : 0
}

/** A block is a pause when it is below a fifth of the segment's loudest block (never below SPEECH_FLOOR, so mic hiss does not count as speech). */
export const pauseBelow = (segPeak: number): number => Math.max(SPEECH_FLOOR, 0.2 * segPeak)

/** Samples (16 kHz) where the start tick can reach the mic: after the running context's output latency (0.05 s when unknown), ~90 ms long plus up to a block of capture lag; null when the tick is off.
 *  Read once audio flows: outputLatency is 0 at construct, and the old 0.2 s guess muted 150-340 ms in, right where a quick "Yes" starts. */
export function tickWindow(outputLatency: number | undefined, tickOn: boolean): [number, number] | null {
  if (!tickOn) return null
  const lat = Math.min(0.26, outputLatency || 0.05)
  return [Math.round(Math.max(0, lat - 0.02) * 16000), Math.round((lat + 0.2) * 16000)]
}
/** The tick is quiet (gain 0.1 through the speakers): audio in its window this loud is speech and is kept. */
export const TICK_MAX = 0.02

/** Recorder events for main's timing log (set from the overlay entry; the recorder itself never talks IPC). liveAt = Date.now() of the first kept sample. */
export const recorderHooks = { onset: (_liveAt: number, _preMs: number, _warm: boolean) => {}, keepWarm: () => true }

// ---- warm mic (pre-roll)
// Opening the mic takes 60-200 ms (measured), so a quick "Yes please" lost its first word. The mic is therefore kept open after a dictation
// (and opened on the first tap of the double-tap, except with the CapsLock trigger: see primesMic), holding only the last ~320 ms (never
// recorded or sent unless a dictation starts), which becomes the dictation's pre-roll. It is closed 3 s after a lone tap and 20 s after a
// dictation: Windows shows the mic-in-use icon and Bluetooth headsets drop to call audio while it is open. Cancel closes it at once.
const PRE_BLOCKS = 5 // 5 x 64 ms
export const KEEP_MS = 20_000
export const PRIME_MS = 3_000
interface Mic { stream: MediaStream; ctx: AudioContext; src: MediaStreamAudioSourceNode; deviceId: string; ring: Float32Array[]; onBlock: ((x: Float32Array) => void) | null; timer?: ReturnType<typeof setTimeout>; until: number }
let mic: Mic | null = null
let opening: { deviceId: string; p: Promise<Mic> } | null = null
const live = (m: Mic) => m.ctx.state !== 'closed' && m.stream.getAudioTracks().some((t) => t.readyState === 'live')

async function openMic(deviceId: string): Promise<Mic> {
  if (mic && mic.deviceId === deviceId && live(mic)) return mic
  if (opening?.deviceId === deviceId) return opening.p
  closeMic()
  const p = (async () => {
    const constraints = (id?: string): MediaStreamConstraints => ({
      audio: { deviceId: id ? { exact: id } : undefined, channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } // raw mic: browser suppression eats whispers
    })
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints(deviceId || undefined))
    } catch (e) {
      if (!deviceId) throw e
      stream = await navigator.mediaDevices.getUserMedia(constraints()) // chosen mic unplugged: fall back to default
    }
    const ctx = new AudioContext({ sampleRate: 16000 }) // Chromium resamples the mic to 16 kHz for whisper.cpp
    void ctx.resume() // a context born without a user gesture can start suspended and record nothing
    const src = ctx.createMediaStreamSource(stream)
    // shortcut: ScriptProcessor is deprecated but needs no worklet file; swap to AudioWorklet if Chromium removes it
    const node = ctx.createScriptProcessor(1024, 1, 1) // 64 ms blocks: little audio left in flight at key release
    const m: Mic = { stream, ctx, src, deviceId, ring: [], onBlock: null, until: 0 }
    node.onaudioprocess = (e) => {
      const x = new Float32Array(e.inputBuffer.getChannelData(0))
      if (m.onBlock) return m.onBlock(x)
      m.ring.push(x)
      if (m.ring.length > PRE_BLOCKS) m.ring.shift()
    }
    const mute = ctx.createGain()
    mute.gain.value = 0
    src.connect(node)
    node.connect(mute).connect(ctx.destination)
    return m
  })()
  opening = { deviceId, p }
  try {
    const m = await p
    if (opening?.p !== p) throw (m.stream.getTracks().forEach((t) => t.stop()), void m.ctx.close(), new Superseded()) // closed while opening: no mic nobody owns
    mic = m
    return m
  } finally {
    if (opening?.p === p) opening = null
  }
}
/** Keeps the idle mic open for ms more (a prime never shortens an earlier, longer keep). */
function park(m: Mic, ms: number, extend = false): void {
  const until = Date.now() + ms
  if (extend && m.until >= until) return
  m.until = until
  clearTimeout(m.timer)
  m.timer = setTimeout(() => mic === m && closeMic(), ms)
}
/** Releases the mic now (cancel, notes starting, keep time over). */
export function closeMic(): void {
  opening = null
  if (!mic) return
  clearTimeout(mic.timer)
  mic.onBlock = null
  closeStream(mic.stream)
  void mic.ctx.close()
  mic = null
}
/** Notes starting: releases the warm mic only when no dictation is recording with it or opening it (that one closes itself at stop, see keepWarm). */
export function closeIdleMic(): void {
  if (!mic?.onBlock && !opening) closeMic()
}
/** First tap of a double-tap (or a hold combo going down): open the mic so the dictation that likely follows starts with audio already flowing. */
export function primeMic(deviceId: string): void {
  // notes started while it opened: release it at once unless a dictation took it (that clears the timer first)
  void openMic(deviceId).then((m) => !m.onBlock && park(m, recorderHooks.keepWarm() ? PRIME_MS : 0, true)).catch(() => {}) // errors are reported by the real start
}

/** Stop waits for at least 3 blocks (~190 ms, also flushes the processor's pending block) and ends at 2 quiet blocks or 6 blocks at most. */
export const tailDone = (n: number, quiet: number): boolean => n >= 6 || (n >= 3 && quiet >= 2)

export class Recorder {
  private mic: Mic | null = null
  private analyser: AnalyserNode | null = null
  private chunks: Float32Array[] = []
  private startedAt = 0
  private raf = 0
  private gen = 0 // bumped by every start/stop/cancel so a slow getUserMedia can tell it was superseded
  peak = 0
  // The speech is cut into segments at natural pauses and handed over while the user is still talking, so only the last bit is left to transcribe at the end.
  private segLen = 0
  private quietRun = 0
  private segPeak = 0
  private onSegment: (wav: Uint8Array) => void = () => {}
  private onTail: ((r: number) => void) | null = null
  private pos = 0 // samples seen since the mic went live
  private mute: [number, number] | null = null // start tick window, zeroed (not dropped) so speech before it is kept
  private tickOn = false
  private liveAt = 0

  /** atCap: no pause came (noisy room), so cut at the quietest moment of 20-28 s instead of mid-word at the buffer end. */
  private cut(atCap = false): void {
    let seg = this.chunks
    let rest = new Float32Array(0)
    if (atCap) {
      const all = new Float32Array(this.segLen)
      let o = 0
      for (const c of this.chunks) (all.set(c, o), (o += c.length))
      const i = silenceCut(all, 16000, 20, 28)
      if (i > 0 && i < all.length) (seg = [all.subarray(0, i)], (rest = all.subarray(i)))
    }
    if (this.segPeak >= SPEECH_FLOOR) this.onSegment(encodeWav(seg))
    this.chunks = rest.length ? [rest] : []
    this.segLen = rest.length
    this.quietRun = this.segPeak = 0
    for (let k = 0; k < rest.length; k += 1024) {
      let s = 0
      const e = Math.min(rest.length, k + 1024)
      for (let j = k; j < e; j++) s += rest[j] * rest[j]
      this.segPeak = Math.max(this.segPeak, Math.sqrt(s / (e - k)))
    }
  }

  async start(deviceId: string, onBands: (bands: number[], rms: number) => void, onSegment: (wav: Uint8Array) => void = () => {}, startSound = false): Promise<void> {
    this.onSegment = onSegment
    const g = ++this.gen
    const warm = !!mic && mic.deviceId === deviceId && live(mic)
    const m = await openMic(deviceId)
    if (g !== this.gen) throw (closeMic(), new Superseded()) // stop/cancel came while the mic was opening
    clearTimeout(m.timer)
    this.mic = m
    const pre = m.ring.splice(0)
    const preMs = (pre.length * 1024) / 16
    this.chunks = pre
    this.segLen = pre.reduce((a, c) => a + c.length, 0)
    this.quietRun = this.segPeak = 0
    for (const x of pre) this.segPeak = Math.max(this.segPeak, rms(x))
    this.pos = 0
    this.mute = null
    this.tickOn = startSound && !warm // measured on Sir's PC: the tick never showed above the mic's noise floor, while the mute window sat on the onset of quick speech; a warm start has no room to spare
    this.liveAt = warm ? Date.now() - preMs : 0
    this.onTail = null
    m.onBlock = (x) => {
      if (!this.liveAt) this.liveAt = Date.now() - 64 // a block holds the 64 ms before its callback
      if (this.pos === 0) (this.mute = tickWindow(m.ctx.outputLatency, this.tickOn), recorderHooks.onset(this.liveAt, preMs, warm)) // the context is running now, so its latency is real
      if (this.mute && this.pos < this.mute[1] && this.pos + x.length > this.mute[0]) {
        const a = Math.max(0, this.mute[0] - this.pos), b = Math.min(x.length, this.mute[1] - this.pos)
        if (rms(x.subarray(a, b)) < TICK_MAX) x.fill(0, a, b) // speech in the window is kept
      }
      this.pos += x.length
      this.chunks.push(x)
      const r = rms(x)
      this.segLen += x.length
      this.segPeak = Math.max(this.segPeak, r)
      this.quietRun = r < pauseBelow(this.segPeak) ? this.quietRun + x.length : 0
      // long dictations only: cut at the first 0.4 s pause after 20 s, never past 28 s (engine window is 30 s). Short ones go whole: whisper is far more accurate with the full sentence (benchmark WER 5.8% whole vs 9.3% cut at short pauses)
      this.onTail?.(r)
      const pause = this.segLen >= 320000 && this.quietRun >= 6400
      if (!this.onTail && (pause || this.segLen >= 448000)) this.cut(!pause)
    }
    const analyser = (this.analyser = m.ctx.createAnalyser())
    analyser.fftSize = 512
    analyser.smoothingTimeConstant = 0.55
    m.src.connect(analyser)
    const time = new Float32Array(analyser.fftSize)
    const freq = new Uint8Array(analyser.frequencyBinCount)
    const tick = () => {
      analyser.getFloatTimeDomainData(time)
      analyser.getByteFrequencyData(freq)
      const level = rms(time)
      this.peak = Math.max(this.peak, level)
      // 6 speech bands (~90 Hz – 3.5 kHz at 16 kHz sample rate)
      const bands = [3, 6, 11, 20, 36, 64, 110].slice(0, 6).map((lo, i, a) => {
        const hi = a[i + 1] ?? 110
        let mx = 0
        for (let k = lo; k < hi; k++) mx = Math.max(mx, freq[k])
        return mx / 255
      })
      onBands(bands, level)
      this.raf = requestAnimationFrame(tick)
    }
    tick()
    this.peak = 0
    this.startedAt = performance.now() // not backdated by the pre-roll: main's too-short guard measures the press itself
  }

  /** Empty recording (durationMs 0) if the mic never finished opening. */
  async stop(): Promise<Recording> {
    this.gen++
    // keep recording ~190-380 ms after the stop so the last word is not clipped
    if (this.mic) await new Promise<void>((done) => {
      let quiet = 0, n = 0
      this.onTail = (r) => { n++; quiet = r < pauseBelow(this.segPeak) ? quiet + 1 : 0; if (tailDone(n, quiet)) done() }
      setTimeout(done, 600) // safety if audio callbacks stall
    })
    this.onTail = null
    const durationMs = this.mic ? performance.now() - this.startedAt : 0
    const peak = this.peak
    const data = encodeWav(this.segPeak >= SPEECH_FLOOR ? this.chunks : [])
    const m = this.mic
    this.release()
    if (m && mic === m) recorderHooks.keepWarm() ? park(m, KEEP_MS) : closeMic() // stays open for the next dictation (see Mic), not beside a notes stream
    return { data, mime: 'audio/wav', durationMs, peak }
  }

  cancel(): void {
    this.gen++
    this.release()
    closeMic() // an explicit cancel closes the mic at once
  }

  private release(): void {
    cancelAnimationFrame(this.raf)
    this.peak = 0
    if (this.mic) this.mic.onBlock = null
    this.analyser?.disconnect()
    this.analyser = null
    this.mic = null
    this.chunks = []
  }
}

/** Tiny soft "tick" (about 70 ms, quiet, low pitch) so the mic state is audible without being a jingle. */
export function chime(up: boolean): void {
  const ctx = new AudioContext()
  const [f0, f1] = up ? [440, 330] : [340, 240]
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  const t = ctx.currentTime
  o.type = 'sine'
  o.frequency.setValueAtTime(f0, t)
  o.frequency.exponentialRampToValueAtTime(f1, t + 0.06)
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(0.1, t + 0.004)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.075)
  o.connect(g).connect(ctx.destination)
  o.start(t)
  o.stop(t + 0.09)
  setTimeout(() => void ctx.close(), 300)
}

type Who = 'me' | 'them' | 'mix' // mix = the only stream (mic alone): nobody can tell who spoke

/** Meeting notes capture: the mic and the system audio ("them") are chunked separately into 8-13 s WAV pieces cut at quiet moments, so every line knows who spoke.
 *  Optionally the mix is also compressed (opus, 24 kbit/s) and handed out in pieces for the app folder; nothing big stays in memory. */
export class NotesRecorder {
  private streams: MediaStream[] = []
  private ctx: AudioContext | null = null
  private nodes: ScriptProcessorNode[] = []
  private flushers: ((final: boolean) => void)[] = []
  private rec: MediaRecorder | null = null
  private gen = 0

  /** Resolves true when system audio is captured too, false for mic only. Throws Superseded if stop() came first. */
  async start(deviceId: string, onChunk: (who: Who, wav: Uint8Array, offsetMs: number, peak: number, final: boolean) => void, onAudio?: (bytes: Uint8Array) => void): Promise<boolean> {
    const g = ++this.gen
    const got: MediaStream[] = []
    const check = () => {
      if (g !== this.gen) throw (got.forEach(closeStream), new Superseded())
    }
    got.push(await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { ideal: deviceId } : undefined, channelCount: 1, echoCancellation: true, noiseSuppression: true } }))
    check()
    try {
      // Windows loopback = everything the PC is playing (the other people on the call). Needs a video track to ask, which is dropped at once.
      const sys = await navigator.mediaDevices.getDisplayMedia({ video: { width: 1, height: 1, frameRate: 1 }, audio: true })
      sys.getVideoTracks().forEach((t) => (t.stop(), sys.removeTrack(t)))
      if (sys.getAudioTracks().length) got.push(sys)
      else closeStream(sys)
    } catch { /* system audio unavailable: carry on with the mic only */ }
    check()
    this.streams = got
    const ctx = (this.ctx = new AudioContext({ sampleRate: 16000 }))
    const mix = ctx.createGain()
    mix.gain.value = 0.7
    this.flushers = this.streams.map((s, i) => {
      const src = ctx.createMediaStreamSource(s)
      src.connect(mix)
      return this.track(ctx, src, this.streams.length === 1 ? 'mix' : i ? 'them' : 'me', onChunk)
    })
    if (onAudio && typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
      const dest = ctx.createMediaStreamDestination()
      mix.connect(dest)
      const rec = (this.rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 24000 }))
      rec.ondataavailable = (e) => e.data.size > 0 && void e.data.arrayBuffer().then((b) => onAudio(new Uint8Array(b)))
      rec.start(5000)
    }
    return got.length > 1
  }

  /** One track: its own buffer, cut with the same quiet-moment rule. Returns the flush that sends what is left. */
  private track(ctx: AudioContext, src: MediaStreamAudioSourceNode, who: Who, onChunk: (who: Who, wav: Uint8Array, offsetMs: number, peak: number, final: boolean) => void): (final: boolean) => void {
    let buf = new Float32Array(0)
    let emitted = 0 // samples already sent
    let n = 0
    // shortcut: ScriptProcessor again (see Recorder); swap to AudioWorklet if Chromium removes it
    const node = ctx.createScriptProcessor(4096, 1, 1)
    const mute = ctx.createGain()
    mute.gain.value = 0
    src.connect(node)
    node.connect(mute).connect(ctx.destination)
    this.nodes.push(node)
    const send = (end: number, final: boolean) => {
      const part = buf.subarray(0, end)
      let peak = 0
      for (let i = 0; i < part.length; i += 16) peak = Math.max(peak, Math.abs(part[i]))
      onChunk(who, encodeWav([part]), (emitted / 16000) * 1000, peak, final)
      emitted += end
      buf = buf.slice(end)
    }
    node.onaudioprocess = (e) => {
      const x = e.inputBuffer.getChannelData(0)
      const next = new Float32Array(buf.length + x.length)
      next.set(buf)
      next.set(x, buf.length)
      buf = next
      if (++n % 4 === 0) {
        const cut = silenceCut(buf, 16000, 8, 13)
        if (cut > 0) send(cut, false)
      }
    }
    return (final) => send(buf.length, final)
  }

  /** Sends what is left of each track (only the last is flagged final, so main closes once), then releases mic and system audio. */
  stop(): void {
    this.gen++
    this.nodes.forEach((n) => (n.onaudioprocess = null))
    // sends are ordered: the mic's tail goes first, the call audio's tail last and final
    const f = this.flushers
    f.forEach((fl, i) => fl(i === f.length - 1))
    this.release()
  }

  private release(): void {
    this.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()))
    const ctx = this.ctx
    const rec = this.rec
    // the recorder's last piece arrives after stop(): close the context only once it is out
    if (rec && rec.state !== 'inactive') (rec.onstop = () => void ctx?.close(), rec.stop())
    else void ctx?.close()
    this.streams = []
    this.ctx = null
    this.rec = null
    this.nodes = []
    this.flushers = []
  }
}
