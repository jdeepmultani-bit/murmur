import { describe, expect, it } from 'vitest'
import { canInstall, shouldCheck } from './updatePolicy'

const idle = { ready: true, allowed: true, dictating: false, meeting: false, dashFocused: false }

describe('shouldCheck', () => {
  it('does not check while offline', () => expect(shouldCheck({ enabled: true, online: false, manual: false })).toBe(false))
  it('checks once back online', () => expect(shouldCheck({ enabled: true, online: true, manual: false })).toBe(true))
  it('does nothing automatic when the toggle is off', () => expect(shouldCheck({ enabled: false, online: true, manual: false })).toBe(false))
  it('Check now works with the toggle off', () => expect(shouldCheck({ enabled: false, online: true, manual: true })).toBe(true))
})

describe('canInstall', () => {
  it('installs when ready and idle', () => expect(canInstall(idle)).toBe(true))
  it('waits while dictating, in a meeting, or with the dashboard focused', () => {
    for (const k of ['dictating', 'meeting', 'dashFocused'] as const) expect(canInstall({ ...idle, [k]: true })).toBe(false)
  })
  it('waits when not downloaded or not allowed', () => {
    expect(canInstall({ ...idle, ready: false })).toBe(false)
    expect(canInstall({ ...idle, allowed: false })).toBe(false)
  })
})
