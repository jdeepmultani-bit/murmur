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
