// Offline lockdown for every page Murmur loads. Pure so it is unit-testable.
// Packaged: only bundled files and in-memory data/blob URLs. Dev: also the electron-vite server (exact host + port) and devtools.
// The whisper server is called from the main process (Node fetch), never from a page, so it needs no entry here.
export function allowedUrl(raw: string, devOrigin?: string): boolean {
  let u: URL
  try { u = new URL(raw) } catch { return false }
  if (u.username || u.password) return false
  if (u.protocol === 'file:' || u.protocol === 'data:' || u.protocol === 'blob:') return true
  if (!devOrigin) return false
  if (u.protocol === 'devtools:') return true
  const dev = new URL(devOrigin)
  const loopback = u.hostname === 'localhost' || u.hostname === '127.0.0.1'
  return loopback && (u.protocol === 'http:' || u.protocol === 'ws:') && u.hostname === dev.hostname && u.port === dev.port
}
