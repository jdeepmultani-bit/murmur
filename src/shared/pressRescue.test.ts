import { describe, expect, it } from 'vitest'
import { PressRescue } from './pressRescue'

const at = { x: 10, y: 10 }
const setup = () => {
  const log: string[] = []
  const r = new PressRescue({ ask: (s) => log.push(`ask ${s}`), send: (t, p) => log.push(`${t} ${p.x}`) })
  r.poll(false, at, true, false, 100)
  return { r, log }
}

describe('PressRescue', () => {
  it('asks once and sends nothing when the page got the press', () => {
    const { r, log } = setup()
    r.poll(true, at, true, false, 130); r.poll(true, at, true, false, 160); r.poll(false, at, true, false, 190)
    expect(log).toEqual(['ask 100'])
  })
  it('sends a lost press, and its release when the button goes up', () => {
    const { r, log } = setup()
    r.poll(true, at, true, false, 130); r.poll(true, at, true, false, 160)
    expect(r.lost()).toBe(true)
    expect(r.lost()).toBe(false)
    r.poll(false, at, true, false, 190); r.poll(false, at, true, false, 220)
    expect(log).toEqual(['ask 100', 'mouseDown 10', 'mouseUp 10'])
  })
  it('a quick click that ended before the answer is sent whole', () => {
    const { r, log } = setup()
    r.poll(true, at, true, false, 130); r.poll(false, at, true, false, 160)
    r.lost()
    expect(log).toEqual(['ask 100', 'mouseDown 10', 'mouseUp 10'])
  })
  it('a drag never ends as a click on the button it started on', () => {
    const { r, log } = setup()
    r.poll(true, at, true, false, 130); r.poll(true, at, true, false, 160); r.lost()
    r.poll(true, at, true, true, 190); r.poll(false, at, false, false, 220)
    expect(log.at(-1)).toBe('mouseUp -50')
  })
  it('ignores a press that began elsewhere, or before the first look', () => {
    const { r, log } = setup()
    r.poll(true, at, false, false, 130); r.poll(true, at, true, false, 160)
    expect(r.lost()).toBe(false)
    const b = new PressRescue({ ask: () => log.push('ask'), send: () => log.push('send') })
    b.poll(true, at, true, false, 1); b.poll(true, at, true, false, 2)
    expect(log).toEqual([])
  })
})
