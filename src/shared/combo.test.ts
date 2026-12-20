import { describe, expect, it } from 'vitest'
import { ComboMachine, HotkeyMachine, hookLooksDead } from './hotkeyMachine'

describe('ComboMachine', () => {
  const m = () => new ComboMachine(['Ctrl', 'Meta'], ['Ctrl', 'Alt'])
  it('hands-free toggles on the full combo, either key order, left or right keys', () => {
    const c = m()
    expect(c.down('Meta')).toEqual([])
    expect(c.down('CtrlRight')).toEqual(['toggle'])
    expect(c.down('Meta')).toEqual([]) // auto-repeat
    expect(c.up('Meta')).toEqual([])
    expect(c.up('CtrlRight')).toEqual([])
  })
  it('hold starts on the combo and stops when either key is released', () => {
    const c = m()
    c.down('Ctrl')
    expect(c.down('Alt')).toEqual(['holdStart'])
    expect(c.up('Alt')).toEqual(['holdStop'])
    expect(c.up('Ctrl')).toEqual([])
  })
  it('a third key cancels the hold (it was a normal shortcut)', () => {
    const c = m()
    c.down('Ctrl'); c.down('Alt')
    expect(c.down('T')).toEqual(['holdCancel'])
    expect(c.up('Alt')).toEqual([])
  })
  it('empty combos never fire', () => {
    const c = new ComboMachine([], [])
    expect(c.down('Ctrl')).toEqual([])
  })
})

import { vi, afterEach } from 'vitest'
import { PushToTalk } from './hotkeyMachine'
describe('PushToTalk', () => {
  afterEach(() => vi.useRealTimers())
  const make = () => {
    const log: string[] = []
    const p = new PushToTalk(() => (log.push('start'), true), () => log.push('stop'), () => log.push('cancel'))
    return { p, log }
  }
  it('exactly one recording per valid hold, even with repeated holdStart', () => {
    vi.useFakeTimers()
    const { p, log } = make()
    p.on('holdStart'); p.on('holdStart'); vi.advanceTimersByTime(200); p.on('holdStart')
    p.on('holdStop')
    expect(log).toEqual(['start', 'stop'])
    expect(p.pending).toBe(false)
  })
  it('release under 150 ms gives no recording and no pending timer', () => {
    vi.useFakeTimers()
    const { p, log } = make()
    p.on('holdStart'); vi.advanceTimersByTime(100); p.on('holdStop'); vi.advanceTimersByTime(500)
    expect(log).toEqual([])
    expect(p.pending).toBe(false)
  })
  it('a third key cancels an active hold; reset clears a pending start', () => {
    vi.useFakeTimers()
    const { p, log } = make()
    p.on('holdStart'); vi.advanceTimersByTime(200); p.on('holdCancel')
    p.on('holdStart'); p.reset(); vi.advanceTimersByTime(500)
    expect(log).toEqual(['start', 'cancel'])
    expect(p.pending).toBe(false)
  })
})

describe('ComboMachine safety', () => {
  it('right Ctrl + right Alt hold works; reset forgets stuck keys', () => {
    const c = new ComboMachine(['Ctrl', 'Meta'], ['Ctrl', 'Alt'])
    c.down('CtrlRight')
    expect(c.down('AltRight')).toEqual(['holdStart'])
    c.reset() // key-ups lost (e.g. lock screen)
    c.down('Ctrl')
    expect(c.down('Alt')).toEqual(['holdStart'])
  })
})

describe('HotkeyMachine short taps', () => {
  it('quick double tap then a short hold stays hands-free, a hold past holdMs is push-to-talk', () => {
    const m = new HotkeyMachine(400, 350)
    m.triggerDown(0); m.triggerUp(80)
    expect(m.triggerDown(300)).toBe('start')
    expect(m.triggerUp(380)).toBe('handsfree')
    const p = new HotkeyMachine(400, 350)
    p.triggerDown(0); p.triggerUp(80)
    expect(p.triggerDown(300)).toBe('start')
    expect(p.triggerUp(700)).toBe('stop')
  })
})

describe('hookLooksDead', () => {
  it('flags a hook that missed recent input', () => expect(hookLooksDead(500, 8000)).toBe(true))
  it('ignores a live hook', () => expect(hookLooksDead(500, 600)).toBe(false))
  it('ignores an idle PC', () => expect(hookLooksDead(60_000, 90_000)).toBe(false))
  it('ignores a failed OS read', () => expect(hookLooksDead(Infinity, 90_000)).toBe(false))
})
