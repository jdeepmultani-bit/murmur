// Pure decisions for auto-update: when to ask GitHub, and when it is safe to restart into the new version.
export const shouldCheck = (o: { enabled: boolean; online: boolean; manual: boolean }): boolean => o.manual || (o.enabled && o.online)

export const canInstall = (o: { ready: boolean; allowed: boolean; dictating: boolean; meeting: boolean; dashFocused: boolean }): boolean =>
  o.ready && o.allowed && !o.dictating && !o.meeting && !o.dashFocused
