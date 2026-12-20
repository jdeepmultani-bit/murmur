import { describe, expect, it } from 'vitest'
import { displayAt, dockBounds, nearestEdge, onAnyDisplay, type Disp } from './placement'

// primary 2560x1440 at 150% = 1707x960 DIP; second monitor to the LEFT at 100% (negative x), different height
const P: Disp = { id: 1, workArea: { x: 0, y: 0, width: 1707, height: 912 } }
const L: Disp = { id: 2, workArea: { x: -1920, y: -120, width: 1920, height: 1040 } }
const both = [P, L]
const within = (r: { x: number; y: number; width: number; height: number }, a: { x: number; y: number; width: number; height: number }) =>
  r.x >= a.x && r.y >= a.y && r.x + r.width <= a.x + a.width && r.y + r.height <= a.y + a.height

describe('placement', () => {
  it('follows the cursor to the monitor it is on, including negative coordinates', () => {
    expect(displayAt(both, { x: 500, y: 300 }).id).toBe(1)
    expect(displayAt(both, { x: -10, y: -100 }).id).toBe(2)
    expect(displayAt(both, { x: 5000, y: 10 }).id).toBe(1) // outside every monitor: nearest
  })
  it('keeps the chosen edge on every monitor and stays inside the work area', () => {
    for (const d of both)
      for (const dock of ['right', 'left', 'top', 'bottom'] as const) {
        const b = dockBounds(d.workArea, dock)
        expect(within(b, d.workArea)).toBe(true)
        if (dock === 'right') expect(b.x + b.width).toBe(d.workArea.x + d.workArea.width)
        if (dock === 'left') expect(b.x).toBe(d.workArea.x)
      }
  })
  it('centres the window on its edge', () => {
    const r = dockBounds(P.workArea, 'right')
    expect(r.y + r.height / 2).toBe(P.workArea.y + P.workArea.height / 2)
    const t = dockBounds(P.workArea, 'top')
    expect(t.x + t.width / 2).toBeCloseTo(P.workArea.x + P.workArea.width / 2, -0.1)
  })
  it('never strands the window on a tiny or removed display', () => {
    const tiny = { x: 0, y: 0, width: 200, height: 150 }
    expect(within(dockBounds(tiny, 'right'), tiny)).toBe(true)
    const old = dockBounds(L.workArea, 'right')
    expect(onAnyDisplay(old, [P])).toBe(false) // left monitor unplugged: caller must re-place
    expect(onAnyDisplay(dockBounds(P.workArea, 'right'), [P])).toBe(true)
  })
  it('snaps to the nearest edge', () => {
    expect(nearestEdge(P.workArea, { x: 1700, y: 400 })).toBe('right')
    expect(nearestEdge(L.workArea, { x: -1900, y: 300 })).toBe('left')
    expect(nearestEdge(P.workArea, { x: 800, y: 5 })).toBe('top')
  })
})
