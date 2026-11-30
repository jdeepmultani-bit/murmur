import { describe, expect, it } from 'vitest'
import { allowedUrl } from './net'

const dev = 'http://localhost:5173'

describe('offline lockdown', () => {
  it('allows bundled and in-memory URLs', () => {
    for (const u of ['file:///C:/app/index.html', 'data:image/png;base64,AA', 'blob:file:///1234']) expect(allowedUrl(u)).toBe(true)
  })
  it('blocks the network in the packaged app', () => {
    for (const u of ['https://api.openai.com/v1', 'http://localhost:5173/', 'http://127.0.0.1:8080/inference', 'ws://localhost:5173', 'devtools://devtools/x', 'nonsense'])
      expect(allowedUrl(u)).toBe(false)
  })
  it('allows only the exact dev server in dev', () => {
    expect(allowedUrl('http://localhost:5173/overlay.html', dev)).toBe(true)
    expect(allowedUrl('ws://localhost:5173/', dev)).toBe(true)
    expect(allowedUrl('devtools://devtools/bundled/x', dev)).toBe(true)
    expect(allowedUrl('http://localhost:6000/', dev)).toBe(false)
    expect(allowedUrl('https://localhost:5173/', dev)).toBe(false)
  })
  it('rejects userinfo tricks', () => {
    expect(allowedUrl('http://localhost:5173@evil.example/', dev)).toBe(false)
    expect(allowedUrl('http://127.0.0.1:1@evil.example/', dev)).toBe(false)
    expect(allowedUrl('http://user:pw@localhost:5173/', dev)).toBe(false)
  })
})
