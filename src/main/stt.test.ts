import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { joinSegments, padShortWav, silentWav, WhisperEngine } from './stt'

const exeDir = path.resolve(__dirname, '../../vendor/whisper/Release')
const model = path.resolve(__dirname, '../../vendor/models/ggml-small.en-q5_1.bin')
const wav = process.env.MURMUR_TEST_WAV ?? ''
const have = fs.existsSync(path.join(exeDir, 'whisper-server.exe')) && fs.existsSync(model)

describe('stt helpers', () => {
  it('joins whisper segments', () => expect(joinSegments(' Hello there.\n Please go.\n')).toBe('Hello there. Please go.'))
  it('builds a valid silent WAV', () => {
    const w = silentWav(1000)
    expect(w.length).toBe(44 + 32000)
    expect(Buffer.from(w).toString('ascii', 0, 4)).toBe('RIFF')
  })
})

describe.skipIf(!have)('local whisper.cpp', () => {
  it('transcribes offline', async () => {
    const eng = new WhisperEngine(exeDir, model, 8)
    try {
      await eng.start()
      expect(eng.status.state).toBe('ready')
      const silence = await eng.transcribe(silentWav(1000), 'audio/wav', { language: 'en', vocabulary: [] })
      expect(typeof silence.text).toBe('string')
      eng.setThreads(6) // relaunch: a request during the restart must wait, not fail
      expect(eng.status.state).toBe('starting')
      expect(typeof (await eng.transcribe(silentWav(500), 'audio/wav', { language: 'en', vocabulary: [] })).text).toBe('string')
      if (wav && fs.existsSync(wav)) {
        const t0 = Date.now()
        const r = await eng.transcribe(new Uint8Array(fs.readFileSync(wav)), 'audio/wav', { language: 'en', vocabulary: ['Murmur'] })
        console.log(`[stt] ${Date.now() - t0} ms: ${r.text}`)
        expect(r.text.length).toBeGreaterThan(10)
        expect(r.text).not.toMatch(/\n|^\s|\s{2}/)
      }
    } finally {
      eng.stop()
    }
  }, 60_000)
})

describe('padShortWav', () => {
  it('pads a short clip to 1.2 s with a valid header, leaves long clips alone', () => {
    const p = padShortWav(silentWav(500))
    expect(p.length).toBe(44 + 32 * 1200)
    const v = new DataView(p.buffer)
    expect(v.getUint32(40, true)).toBe(32 * 1200)
    expect(v.getUint32(4, true)).toBe(36 + 32 * 1200)
    const long = silentWav(2000)
    expect(padShortWav(long)).toBe(long)
  })
})
