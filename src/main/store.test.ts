import fs from 'fs'
import os from 'os'
import path from 'path'
import { describe, expect, it, vi } from 'vitest'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'murmur-store-'))
vi.mock('electron', () => ({ app: { getPath: () => dir } }))
const { db, load } = await import('./store')

const loadWith = (look: unknown) => {
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ look, settingsV: 2 }))
  load()
  return { mem: db.settings.look, disk: JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).look }
}

describe('look migration', () => {
  it('copper becomes calm, field becomes fresh, and it is saved', () => {
    expect(loadWith('copper')).toEqual({ mem: 'calm', disk: 'calm' })
    expect(loadWith('field')).toEqual({ mem: 'fresh', disk: 'fresh' })
  })
  it('keeps the new looks and repairs junk', () => {
    expect(loadWith('fresh').mem).toBe('fresh')
    expect(loadWith('calm').mem).toBe('calm')
    expect(loadWith('neon')).toEqual({ mem: 'calm', disk: 'calm' })
  })
  it('defaults to calm with no settings file', () => {
    fs.rmSync(path.join(dir, 'settings.json'))
    load()
    expect(db.settings.look).toBe('calm')
  })
})

describe('idle unload migration', () => {
  const run = (saved: object) => (fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(saved)), load(), db.settings.unloadModelMin)
  it('a 0 saved before v3 becomes the default, once', () => {
    expect(run({ settingsV: 2, unloadModelMin: 0 })).toBe(3)
    expect(run({ settingsV: 3, unloadModelMin: 0 })).toBe(0) // turned off on purpose after v3: kept
  })
  it('the old 10 min default becomes 3 min, once', () => {
    expect(run({ settingsV: 3, unloadModelMin: 10 })).toBe(3)
    expect(run({ settingsV: 4, unloadModelMin: 10 })).toBe(10) // chosen after v4: kept
  })
  it('keeps a chosen value', () => expect(run({ settingsV: 2, unloadModelMin: 30 })).toBe(30))
})
