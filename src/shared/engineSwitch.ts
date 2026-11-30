// Safe engine switching. Order: check -> download -> verify -> real-speech test -> activate -> clean up.
// The active engine and model are untouched until the new one has transcribed real speech; bundled models are never deleted.
export type ModelId = 'turbo' | 'small'
export type EngineMode = 'local' | 'groq' | 'localThenGroq' | 'groqThenLocal'
export interface Target { mode: EngineMode; model: ModelId | null } // model = local engine (local modes) or backup (groqThenLocal); null for Groq only
export type Step = 'checking' | 'downloading' | 'verifying' | 'testing' | 'activating' | 'cleaning' | 'done'

export interface SwitchDeps {
  have(m: ModelId): boolean // present and verified
  download(m: ModelId): Promise<void> // resumable; throws on failure (incl. disk full)
  verify(m: ModelId): Promise<void> // SHA-256 against the trusted checksum; throws on mismatch
  test(t: Target): Promise<void> // real transcription of the bundled test phrase; throws if words are missing
  activate(t: Target): void
  userDownloaded(m: ModelId): boolean // true only for files in the user data folder (never bundled ones)
  remove(m: ModelId): void
  hasGroqKey(): boolean
  onStep(s: Step): void
}

export const usesGroq = (m: EngineMode): boolean => m !== 'local'
export const needsModel = (t: Target): ModelId | null => (t.mode === 'groq' ? null : t.model)

/** Throws with a user-readable message if any step fails; the current engine then stays active. */
export async function switchEngine(target: Target, current: Target, d: SwitchDeps): Promise<void> {
  d.onStep('checking')
  if (usesGroq(target.mode) && !d.hasGroqKey()) throw new Error('Add your Groq key first')
  const m = needsModel(target)
  if (target.mode !== 'groq' && !m) throw new Error('Choose Graphics card or Processor')
  if (m && !d.have(m)) {
    d.onStep('downloading')
    await d.download(m)
    d.onStep('verifying')
    await d.verify(m)
  }
  d.onStep('testing')
  await d.test(target)
  d.onStep('activating')
  d.activate(target)
  d.onStep('cleaning')
  // only now, with the new engine proven on real speech and active: drop user-downloaded models it no longer uses
  for (const old of ['turbo', 'small'] as ModelId[]) if (old !== m && d.userDownloaded(old)) d.remove(old)
  void current
  d.onStep('done')
}
