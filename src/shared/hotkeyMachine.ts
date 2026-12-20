// Double-tap trigger state machine. Pure: callers pass timestamps (ms).
// Double-tap = start on the 2nd press. Held past holdMs = push-to-talk (release stops).
// Released quickly = hands-free (next double-tap stops). Esc cancels. A first tap while idle is 'prime' (the model wakes; the mic may open early, see primesMic).
export type HotkeyAction = 'start' | 'stop' | 'cancel' | 'handsfree' | 'prime' | null

/** A first tap opens the mic early, except on CapsLock: every normal CapsLock press would open the mic (and drop Bluetooth headsets to call audio). */
/** Windows saw recent input (keys, mouse moves) that the key hook missed for 3 s: the hook was dropped. */
export const hookLooksDead = (osIdleMs: number, hookIdleMs: number): boolean => osIdleMs < 5000 && hookIdleMs > osIdleMs + 3000
export const primesMic = (triggerKey: string): boolean => triggerKey !== 'CapsLock'

export class HotkeyMachine {
  private lastDown = -Infinity
  private held = false
  private pressStart = 0
  private startedOnThisPress = false
  recording = false

  constructor(public doubleTapMs = 400, public holdMs = 350) {}

  /** Recording started/stopped from elsewhere (overlay buttons). */
  sync(recording: boolean): void {
    this.recording = recording
    this.lastDown = -Infinity
    this.startedOnThisPress = false
  }

  triggerDown(t: number): HotkeyAction {
    if (this.held) return null // OS key auto-repeat
    this.held = true
    this.pressStart = t
    if (t - this.lastDown <= this.doubleTapMs) {
      this.lastDown = -Infinity
      if (!this.recording) {
        this.recording = true
        this.startedOnThisPress = true
        return 'start'
      }
      this.recording = false
      return 'stop'
    }
    this.lastDown = t
    return this.recording ? null : 'prime'
  }

  triggerUp(t: number): HotkeyAction {
    this.held = false
    if (!this.startedOnThisPress) return null
    this.startedOnThisPress = false
    if (t - this.pressStart >= this.holdMs) {
      this.recording = false
      return 'stop'
    }
    return 'handsfree'
  }

  otherDown(isEscape: boolean): HotkeyAction {
    this.lastDown = -Infinity // any other key breaks a double-tap
    if (isEscape && this.recording) {
      this.sync(false)
      return 'cancel'
    }
    return null
  }
}

// ---- key combos: hands-free toggle (press to start, press again to stop) and hold-to-talk (release any key to stop)
export type ComboAction = 'toggle' | 'holdStart' | 'holdStop' | 'holdCancel'
/** Left/right variants count as one key: CtrlRight -> Ctrl, MetaRight -> Meta. */
export const keyGroup = (k: string): string => k.replace(/Right$/, '')
const same = (held: Set<string>, combo: string[]) => combo.length > 0 && held.size === combo.length && combo.every((k) => held.has(k))

export class ComboMachine {
  private held = new Set<string>()
  private holding = false
  constructor(public handsfree: string[] = [], public hold: string[] = []) {}

  down(key: string): ComboAction[] {
    const k = keyGroup(key)
    if (this.held.has(k)) return [] // OS auto-repeat
    this.held.add(k)
    const out: ComboAction[] = []
    // another key joined the hold combo: it was a shortcut like Ctrl+Alt+T, not dictation
    if (this.holding) (this.holding = false), out.push('holdCancel')
    if (same(this.held, this.hold)) (this.holding = true), out.push('holdStart')
    else if (same(this.held, this.handsfree)) out.push('toggle')
    return out
  }

  up(key: string): ComboAction[] {
    const k = keyGroup(key)
    this.held.delete(k)
    if (this.holding && this.hold.includes(k)) return (this.holding = false), ['holdStop']
    return []
  }

  /** Recording ended by another route (button, toggle): drop the hold but keep the held keys, so key repeat cannot re-fire a combo. */
  endHold(): void {
    this.holding = false
  }

  has(key: string): boolean {
    return this.held.has(keyGroup(key))
  }

  /** Recording ended elsewhere, the hook restarted, or a key-up was lost: forget every held key and the hold. */
  reset(): void {
    this.holding = false
    this.held.clear()
  }
}

/** Hold-to-talk timing: recording starts only if the combo is still held after delay ms (Ctrl+Alt is also the start of other shortcuts). Never leaves a timer pending. */
export class PushToTalk {
  private timer: ReturnType<typeof setTimeout> | undefined
  active = false
  constructor(private begin: () => boolean, private end: () => void, private abort: () => void, private delay = 150) {}

  get pending(): boolean {
    return this.timer !== undefined
  }

  on(a: ComboAction): void {
    if (a === 'holdStart') {
      if (this.timer !== undefined || this.active) return // repeat or second start: never a duplicate recording
      this.timer = setTimeout(() => {
        this.timer = undefined
        this.active = this.begin()
      }, this.delay)
      return
    }
    if (a !== 'holdStop' && a !== 'holdCancel') return
    const wasActive = this.active
    this.reset()
    if (wasActive) (a === 'holdStop' ? this.end : this.abort)()
  }

  reset(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    this.active = false
  }
}

/** ['Ctrl', 'Meta'] -> "Ctrl + Win". Modifiers first, in a fixed order. */
export function comboLabel(keys: string[]): string {
  const order = ['Ctrl', 'Meta', 'Alt', 'Shift']
  const names: Record<string, string> = { Meta: 'Win', CapsLock: 'Caps Lock', Escape: 'Esc' }
  return [...keys].sort((a, b) => (order.indexOf(a) + 1 || 9) - (order.indexOf(b) + 1 || 9)).map((k) => names[k] ?? k).join(' + ')
}
