import { contextBridge, ipcRenderer } from 'electron'

const INVOKE = new Set([
  'state:get', 'settings:set', 'engine:test', 'history:delete', 'history:clear', 'clipboard:copy', 'retry',
  'win:minimise', 'win:close', 'open:url', 'dictate:toggle', 'dictate:stop', 'dictate:cancel', 'vault:pick', 'vault:rescan', 'notes:toggle', 'notes:delete', 'notes:save', 'notes:ask', 'notes:actionDone', 'notes:regen', 'notes:audioGet', 'notes:audioDelete', 'hotkey:capture', 'engine:switch', 'setup:test', 'ai:test', 'update:check'
])
const SEND = new Set(['overlay:drag', 'overlay:lost', 'overlay:audio', 'dictate:chunk', 'overlay:micError', 'overlay:rect', 'notes:chunk', 'notes:audio', 'notes:error', 'overlay:ready'])
const ON = new Set(['state', 'cmd', 'navigate'])

contextBridge.exposeInMainWorld('murmur', {
  invoke: (ch: string, ...args: unknown[]) => (INVOKE.has(ch) ? ipcRenderer.invoke(ch, ...args) : Promise.reject(new Error(`blocked: ${ch}`))),
  send: (ch: string, ...args: unknown[]) => SEND.has(ch) && ipcRenderer.send(ch, ...args),
  on: (ch: string, cb: (payload: unknown) => void) => {
    if (!ON.has(ch)) return () => {}
    const fn = (_e: unknown, p: unknown) => cb(p)
    ipcRenderer.on(ch, fn)
    return () => ipcRenderer.removeListener(ch, fn)
  }
})
