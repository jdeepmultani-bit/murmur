import { describe, expect, it } from 'vitest'
import { isNewer } from './version'

describe('isNewer', () => {
  it('compares numerically, not as text', () => {
    expect(isNewer('v1.10.0', '1.9.9')).toBe(true)
    expect(isNewer('1.3.2', '1.3.1')).toBe(true)
    expect(isNewer('2.0.0', '1.99.99')).toBe(true)
  })
  it('is false for equal, older and unparseable versions', () => {
    expect(isNewer('1.3.1', '1.3.1')).toBe(false)
    expect(isNewer('v1.3.0', '1.3.1')).toBe(false)
    expect(isNewer('1.4.0-beta', '1.3.1')).toBe(false)
    expect(isNewer('', '1.3.1')).toBe(false)
    expect(isNewer('1.4.0', 'dev')).toBe(false)
  })
})
