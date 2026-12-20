import { describe, expect, it } from 'vitest'
import { hitBox, stepHover, type HoverState } from './hover'

const r = { x: 100, y: 50, width: 20, height: 40 }
describe('hover', () => {
  it('tests the cursor against the rect relative to the window, with tolerance', () => {
    expect(hitBox({ x: 1010, y: 520 }, { x: 900, y: 450 }, r)).toBe(true)
    expect(hitBox({ x: 1021, y: 500 }, { x: 900, y: 450 }, r)).toBe(true) // 1 px outside, inside tolerance
    expect(hitBox({ x: 1030, y: 500 }, { x: 900, y: 450 }, r)).toBe(false)
  })
  it('enters after `enter` polls and leaves after 2, a blip resets the run', () => {
    let s: HoverState = { inside: false, run: 0 }
    for (const h of [true, true, false, true, true, true]) s = stepHover(s, h, 3, 2)
    expect(s.inside).toBe(true)
    s = stepHover(s, false, 3, 2)
    expect(s.inside).toBe(true)
    s = stepHover(s, true, 3, 2)
    s = stepHover(stepHover(s, false, 3, 2), false, 3, 2)
    expect(s.inside).toBe(false)
  })
})
