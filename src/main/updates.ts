// Update check: asks GitHub for the newest release and compares versions. It never downloads or runs anything:
// the dashboard shows a banner and the button opens the release page in the browser.
import { isNewer } from '../shared/version'

const REPO = 'jdeepmultani-bit/murmur'
export interface UpdateInfo { version: string; url: string }

/** The newer release, or null when up to date. Throws on a network or server problem. */
export async function checkForUpdate(current: string): Promise<UpdateInfo | null> {
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Murmur' },
    signal: AbortSignal.timeout(8000)
  })
  if (!r.ok) throw new Error(`GitHub ${r.status}`)
  const j = (await r.json()) as { tag_name?: string; html_url?: string; draft?: boolean; prerelease?: boolean }
  const tag = j.tag_name ?? ''
  const url = j.html_url ?? ''
  // only ever hand the UI a link to this project's own releases
  if (j.draft || j.prerelease || !url.startsWith(`https://github.com/${REPO}/releases/`) || !isNewer(tag, current)) return null
  return { version: tag.replace(/^v/, ''), url }
}
