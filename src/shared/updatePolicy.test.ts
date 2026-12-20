import { describe, expect, it } from 'vitest'
import { afterFailure, canInstall, onDownloaded, shouldCheck, tickAction } from './updatePolicy'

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

describe('afterFailure', () => {
  it('offline: poll for the connection, no timed retry', () => expect(afterFailure({ enabled: true, online: false, retried: false })).toEqual({ pending: true, retryLater: false }))
  it('online: one delayed retry, then none', () => {
    expect(afterFailure({ enabled: true, online: true, retried: false })).toEqual({ pending: false, retryLater: true })
    expect(afterFailure({ enabled: true, online: true, retried: true })).toEqual({ pending: false, retryLater: false })
  })
  it('toggle off: nothing automatic', () => expect(afterFailure({ enabled: false, online: false, retried: false })).toEqual({ pending: false, retryLater: false }))
})

describe('onDownloaded', () => {
  it('installs a new version', () => expect(onDownloaded({ version: '2.0.1', tried: '', current: '2.0.0' })).toBe('install'))
  it('does not loop on a version whose silent install already failed', () => expect(onDownloaded({ version: '2.0.1', tried: '2.0.1', current: '2.0.0' })).toBe('blocked'))
  it('a newer release than the failed one installs', () => expect(onDownloaded({ version: '2.0.2', tried: '2.0.1', current: '2.0.0' })).toBe('install'))
})

describe('tickAction', () => {
  it('ready and allowed: try to install', () => expect(tickAction({ ready: true, allowed: true, pending: false })).toBe('install'))
  it('ready but not allowed: stop the timer', () => expect(tickAction({ ready: true, allowed: false, pending: true })).toBe('stop'))
  it('pending check: check', () => expect(tickAction({ ready: false, allowed: true, pending: true })).toBe('check'))
  it('nothing pending: stop', () => expect(tickAction({ ready: false, allowed: true, pending: false })).toBe('stop'))
})
