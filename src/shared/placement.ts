// Where the line sits: middle of the chosen edge of the work area of the monitor under the cursor. Pure, so multi-monitor cases are unit-tested.
export type Dock = 'right' | 'left' | 'top' | 'bottom'
export interface Rect { x: number; y: number; width: number; height: number }
export interface Disp { id: number; workArea: Rect }

const SIDE: [number, number] = [300, 260] // window size docked left/right (DIP)
const FLAT: [number, number] = [420, 140] // docked top/bottom

const inside = (r: Rect, p: { x: number; y: number }) => p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height
const dist = (r: Rect, p: { x: number; y: number }) => Math.hypot(Math.max(r.x - p.x, 0, p.x - (r.x + r.width - 1)), Math.max(r.y - p.y, 0, p.y - (r.y + r.height - 1)))

/** Monitor containing the point, else the nearest one (cursor in a gap between monitors). Works with negative coordinates. */
export function displayAt(displays: Disp[], p: { x: number; y: number }): Disp {
  return displays.find((d) => inside(d.workArea, p)) ?? displays.reduce((a, d) => (dist(d.workArea, p) < dist(a.workArea, p) ? d : a))
}

/** Window bounds for a dock edge, always fully inside the work area (never stranded off-screen). */
export function dockBounds(wa: Rect, dock: Dock): Rect {
  const [w0, h0] = dock === 'top' || dock === 'bottom' ? FLAT : SIDE
  const w = Math.min(w0, wa.width)
  const h = Math.min(h0, wa.height)
  const cx = Math.round(wa.x + (wa.width - w) / 2)
  const cy = Math.round(wa.y + (wa.height - h) / 2)
  if (dock === 'left') return { x: wa.x, y: cy, width: w, height: h }
  if (dock === 'top') return { x: cx, y: wa.y, width: w, height: h }
  if (dock === 'bottom') return { x: cx, y: wa.y + wa.height - h, width: w, height: h }
  return { x: wa.x + wa.width - w, y: cy, width: w, height: h }
}

/** Edge of the work area nearest to the point, for snapping after a drag. */
export function nearestEdge(wa: Rect, p: { x: number; y: number }): Dock {
  const d: Record<Dock, number> = { left: p.x - wa.x, right: wa.x + wa.width - p.x, top: p.y - wa.y, bottom: wa.y + wa.height - p.y }
  return (Object.keys(d) as Dock[]).reduce((a, k) => (d[k] < d[a] ? k : a))
}

/** True if the rect overlaps at least one monitor. */
export const onAnyDisplay = (r: Rect, displays: Disp[]): boolean =>
  displays.some(({ workArea: a }) => r.x < a.x + a.width && r.x + r.width > a.x && r.y < a.y + a.height && r.y + r.height > a.y)
