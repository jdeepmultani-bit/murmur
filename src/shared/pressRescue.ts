// Electron can stop passing mouse presses from the overlay's window to its page (seen after hours of use, until a restart): Windows delivers
// the press, the page never gets it, so the pill cannot be dragged or clicked. Main sees the real button, asks the page whether the press
// arrived, and sends it again if not.
export interface Point { x: number; y: number }
interface Io {
  ask: (since: number) => void // the page answers through lost() if it saw no press after `since`
  send: (type: 'mouseDown' | 'mouseUp', at: Point) => void
}
const OUTSIDE: Point = { x: -50, y: -50 } // a release here ends the press without a click

export class PressRescue {
  private press: { at: Point; since: number; asked: boolean; sent: boolean; up: boolean; dragged: boolean } | null = null
  private lastUp = Infinity // no press counts until the button was seen up once
  private wasDown = true
  constructor(private io: Io) {}

  /** Every poll. `at` = cursor relative to the window, `on` = the window takes the mouse and the cursor is on the pill. */
  poll(down: boolean, at: Point, on: boolean, dragging: boolean, now: number): void {
    const p = this.press
    if (down && !this.wasDown) this.press = on ? { at, since: this.lastUp, asked: false, sent: false, up: false, dragged: false } : null
    else if (p) {
      p.dragged ||= dragging
      if (!p.asked) (p.asked = true), this.io.ask(p.since) // one poll later: a press that works has arrived by now
      if (!down && !p.up) {
        p.up = true
        if (p.sent) this.release(p.dragged ? OUTSIDE : at)
      }
    }
    if (!down) this.lastUp = now
    this.wasDown = down
  }

  /** The page did not get the press. True if it was sent again. */
  lost(): boolean {
    const p = this.press
    if (!p || p.sent) return false
    p.sent = true
    this.io.send('mouseDown', p.at)
    if (p.up) this.release(p.at)
    return true
  }

  private release(at: Point): void {
    this.press = null
    this.io.send('mouseUp', at)
  }
}
