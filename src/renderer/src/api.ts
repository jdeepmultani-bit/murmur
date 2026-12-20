import type { AppState } from '../../shared/types'

interface MurmurApi {
  invoke<T = unknown>(channel: string, ...args: unknown[]): Promise<T>
  send(channel: string, ...args: unknown[]): void
  on(channel: string, cb: (payload: any) => void): () => void
}
declare global {
  interface Window { murmur: MurmurApi }
}
export const api = window.murmur
export const meetingAsk = (id: string, question: string) => api.invoke<{ ok: boolean; answer?: string; error?: string }>('notes:ask', id, question)
export const getState = () => api.invoke<AppState>('state:get')
