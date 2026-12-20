// Whether the overlay window takes mouse input is decided in main from the real cursor position, not from renderer mouseenter/leave (those get lost).
export interface Box { x: number; y: number; width: number; height: number }
export interface HoverState { inside: boolean; run: number }

/** Cursor (screen DIP) against a rect given relative to the window origin, with a tolerance around it. */
export const hitBox = (cursor: { x: number; y: number }, origin: { x: number; y: number }, r: Box, tol = 2): boolean => {
  const x = cursor.x - origin.x
  const y = cursor.y - origin.y
  return x >= r.x - tol && x < r.x + r.width + tol && y >= r.y - tol && y < r.y + r.height + tol
}

/** Debounce: flips only after `enter` consecutive hits or `leave` consecutive misses. */
export function stepHover(s: HoverState, hit: boolean, enter: number, leave: number): HoverState {
  if (hit === s.inside) return { inside: s.inside, run: 0 }
  const run = s.run + 1
  return run >= (hit ? enter : leave) ? { inside: hit, run: 0 } : { inside: s.inside, run }
}
