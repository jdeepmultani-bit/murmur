// Pure decisions for auto-update: when to ask GitHub, when it is safe to restart, and what to do after a failure.
export const shouldCheck = (o: { enabled: boolean; online: boolean; manual: boolean }): boolean => o.manual || (o.enabled && o.online)

export const canInstall = (o: { ready: boolean; allowed: boolean; dictating: boolean; meeting: boolean; dashFocused: boolean }): boolean =>
  o.ready && o.allowed && !o.dictating && !o.meeting && !o.dashFocused

// failed check or download: offline -> poll for the connection; online (DNS/captive portal not ready) -> one delayed retry
export const afterFailure = (o: { enabled: boolean; online: boolean; retried: boolean }): { pending: boolean; retryLater: boolean } =>
  ({ pending: o.enabled && !o.online, retryLater: o.enabled && o.online && !o.retried })

// a second silent install of the version that already failed would restart-loop; leave it to install-on-quit
export const onDownloaded = (o: { version: string; tried: string; current: string }): 'install' | 'blocked' =>
  o.tried === o.version && o.current !== o.version ? 'blocked' : 'install'

// what the 30 s timer does: ready waits for an idle moment (stop if not allowed), otherwise it only runs while a check is pending
export const tickAction = (o: { ready: boolean; allowed: boolean; pending: boolean }): 'install' | 'check' | 'stop' =>
  o.ready ? (o.allowed ? 'install' : 'stop') : o.pending ? 'check' : 'stop'
