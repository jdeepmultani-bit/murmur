import fs from 'fs'
import path from 'path'
import { expect, it } from 'vitest'
import { WhisperEngine } from './stt'

const exeDir = path.resolve(__dirname, '../../vendor/whisper/Release')
const model = path.resolve(__dirname, '../../vendor/models/ggml-small.en-q5_1.bin')
const have = fs.existsSync(path.join(exeDir, 'whisper-server.exe')) && fs.existsSync(model)

it.skipIf(!have)('unloads the model when idle and reloads it on the next request', async () => {
  const e = new WhisperEngine(exeDir, model, 4)
  try {
    await e.start()
    expect(e.pid).toBeTypeOf('number')
    e.unload()
    expect(e.pid).toBeUndefined()
    expect(e.status.state).toBe('ready') // looks ready: the next request loads it
    const wav = new Uint8Array(fs.readFileSync(path.resolve(__dirname, '../../resources/test-phrase.wav')))
    const t = await e.transcribe(wav, 'audio/wav', { language: 'en', vocabulary: [] })
    expect(t.text.toLowerCase()).toContain('fox')
    expect(e.pid).toBeTypeOf('number')
  } finally {
    e.stop()
  }
}, 60_000)
