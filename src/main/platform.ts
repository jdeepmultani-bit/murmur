// OS glue: foreground app name, text insertion, global key hook.
import { clipboard, ClipboardItem } from 'electron'
import path from 'path'
import koffi from 'koffi'
import { sleep } from './stt'
import { uIOhook, UiohookKey } from 'uiohook-napi'
import { hasSubjectBox } from '../shared/appCategory'
import { hookLooksDead, type ComboAction, type ComboMachine, type HotkeyAction, type HotkeyMachine } from '../shared/hotkeyMachine'

type Native = { foreground: () => string; title: () => string; noop: () => void; down: (vk: number) => boolean; windows: () => { title: string; exe: string }[]; primaryDown: () => boolean; idleMs: () => number; fgElevated: () => boolean }
let native: Native | null | undefined
function win32(): Native | null {
  if (native !== undefined) return native
  try {
    const user32 = koffi.load('user32.dll')
    const kernel32 = koffi.load('kernel32.dll')
    const GetForegroundWindow = user32.func('void* __stdcall GetForegroundWindow()')
    const GetWindowThreadProcessId = user32.func('uint32_t __stdcall GetWindowThreadProcessId(void* hWnd, _Out_ uint32_t* pid)')
    const OpenProcess = kernel32.func('void* __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)')
    const QueryName = kernel32.func('bool __stdcall QueryFullProcessImageNameW(void* h, uint32_t flags, void* buf, _Inout_ uint32_t* size)')
    const CloseHandle = kernel32.func('bool __stdcall CloseHandle(void* h)')
    koffi.proto('bool __stdcall WNDENUMPROC(void* hwnd, intptr_t lparam)')
    const EnumWindows = user32.func('bool __stdcall EnumWindows(WNDENUMPROC* cb, intptr_t lparam)')
    const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(void* h)')
    const GetWindowTextW = user32.func('int __stdcall GetWindowTextW(void* h, void* buf, int max)')
    const GetAsyncKeyState = user32.func('int16_t __stdcall GetAsyncKeyState(int vk)')
    const GetSystemMetrics = user32.func('int __stdcall GetSystemMetrics(int i)')
    const keybd_event = user32.func('void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint32_t flags, uintptr_t extra)')
    const advapi32 = koffi.load('advapi32.dll')
    const OpenProcessToken = advapi32.func('bool __stdcall OpenProcessToken(void* h, uint32_t access, _Out_ void** tok)')
    const GetTokenInformation = advapi32.func('bool __stdcall GetTokenInformation(void* tok, int cls, _Out_ uint32_t* info, uint32_t len, _Out_ uint32_t* ret)')
    koffi.struct('LASTINPUTINFO', { cbSize: 'uint32_t', dwTime: 'uint32_t' })
    const GetLastInputInfo = user32.func('bool __stdcall GetLastInputInfo(_Inout_ LASTINPUTINFO* p)')
    const GetTickCount = kernel32.func('uint32_t __stdcall GetTickCount()')
    const exeOf = (hwnd: unknown): string => {
      const pid = [0]
      GetWindowThreadProcessId(hwnd, pid)
      const h = OpenProcess(0x1000 /* QUERY_LIMITED_INFORMATION */, false, pid[0])
      if (!h) return ''
      try {
        const buf = Buffer.alloc(2048)
        const size = [1024]
        return QueryName(h, 0, buf, size) ? path.basename(buf.toString('utf16le', 0, size[0] * 2)) : ''
      } finally {
        CloseHandle(h)
      }
    }
    native = {
      foreground: () => {
        const hwnd = GetForegroundWindow()
        return hwnd ? exeOf(hwnd) : ''
      },
      title: () => {
        const hwnd = GetForegroundWindow()
        if (!hwnd) return ''
        const buf = Buffer.alloc(1024)
        const n = GetWindowTextW(hwnd, buf, 512)
        return n > 0 ? buf.toString('utf16le', 0, n * 2) : ''
      },
      // an unassigned virtual key (0xE8): Windows then treats the Win key as part of a shortcut and does not open Start on release
      noop: () => (keybd_event(0xe8, 0, 0, 0), keybd_event(0xe8, 0, 2, 0)),
      down: (vk) => (GetAsyncKeyState(vk) & 0x8000) !== 0,
      primaryDown: () => (GetAsyncKeyState(GetSystemMetrics(23 /* SM_SWAPBUTTON */) ? 0x02 : 0x01) & 0x8000) !== 0,
      // a process we may not inspect counts as elevated (an admin app's token is closed to normal apps)
      fgElevated: () => {
        const hwnd = GetForegroundWindow()
        if (!hwnd) return false
        const pid = [0]
        GetWindowThreadProcessId(hwnd, pid)
        const h = OpenProcess(0x1000 /* QUERY_LIMITED_INFORMATION */, false, pid[0])
        if (!h) return true
        try {
          const t = [null]
          if (!OpenProcessToken(h, 0x8 /* TOKEN_QUERY */, t)) return true
          try {
            const v = [0]
            return GetTokenInformation(t[0], 20 /* TokenElevation */, v, 4, [0]) ? v[0] !== 0 : false
          } finally { CloseHandle(t[0]) }
        } finally { CloseHandle(h) }
      },
      idleMs: () => {
        const li = { cbSize: 8, dwTime: 0 }
        return GetLastInputInfo(li) ? (GetTickCount() - li.dwTime) >>> 0 : Infinity
      },
      windows: () => {
        const out: { title: string; exe: string }[] = []
        const buf = Buffer.alloc(1024)
        EnumWindows((hwnd: unknown) => {
          if (IsWindowVisible(hwnd)) {
            const n = GetWindowTextW(hwnd, buf, 512)
            if (n > 0) out.push({ title: buf.toString('utf16le', 0, n * 2), exe: exeOf(hwnd) })
          }
          return true
        }, 0)
        return out
      }
    }
  } catch {
    native = null
  }
  return native
}

/** Executable name of the focused window, e.g. "WhatsApp.exe". '' if unknown. */
export function foregroundApp(): string {
  if (process.platform !== 'win32') return '' // shortcut: macOS needs NSWorkspace.frontmostApplication, add with the mac build
  try {
    return win32()?.foreground() ?? ''
  } catch {
    native = null
    return ''
  }
}

/** Title of the focused window, e.g. "Inbox - me@gmail.com - Gmail". Lets browser tabs be told apart. */
export function foregroundTitle(): string {
  if (process.platform !== 'win32') return ''
  try {
    return win32()?.title() ?? ''
  } catch {
    return ''
  }
}

/** Visible top-level windows (title + exe). Empty off Windows. Used by meeting detection. */
export function listWindows(): { title: string; exe: string }[] {
  if (process.platform !== 'win32') return [] // shortcut: macOS needs CGWindowListCopyWindowInfo, add with the mac build
  try {
    return win32()?.windows() ?? []
  } catch {
    return []
  }
}

let inserting = Promise.resolve()

/** Paste text at the cursor of whatever app has focus. keep: the text stays on the clipboard; otherwise the user's previous clipboard is put back. */
export function insertText(text: string, keep = true, subject = ''): Promise<void> {
  inserting = inserting.then(async () => {
    // shortcut: restores what clipboard.read() exposes (text/html/rtf/images); copied files may not survive
    // items from read() can't be written back directly: snapshot each type's payload into a fresh ClipboardItem
    const saved = keep ? [] : await clipboard
      .read()
      .then((items) => Promise.all(items.map(async (i) => new ClipboardItem(Object.fromEntries(await Promise.all(i.types.map(async (t) => [t, await i.getType(t)])))))))
      .catch(() => [] as ClipboardItem[])
    const mod = process.platform === 'darwin' ? UiohookKey.Meta : UiohookKey.Ctrl
    if (subject) {
      // shortcut: subject box is assumed to be one Shift+Tab before the body (Gmail, Outlook); upgrade to UI Automation if other mail apps need it
      uIOhook.keyTap(UiohookKey.Tab, [UiohookKey.Shift])
      await sleep(150)
      await clipboard.writeText(subject)
      uIOhook.keyTap(UiohookKey.V, [mod])
      await sleep(250)
      uIOhook.keyTap(UiohookKey.Tab)
      await sleep(150)
    }
    if (text) {
      await clipboard.writeText(text)
      uIOhook.keyTap(UiohookKey.V, [mod])
      await sleep(keep ? 150 : 350) // Electron/Chromium apps read the clipboard asynchronously
    }
    if (keep || (await clipboard.readText()) !== (text || subject)) return // kept on purpose, or something else wrote the clipboard meanwhile: leave it
    if (saved.length) await clipboard.write(saved).catch(() => clipboard.clear())
    else clipboard.clear()
  })
  return inserting
}

/** Email with a subject: Gmail/Outlook get it in the subject box (only if the window is still the one dictation started in), everywhere else it is the first line. */
export function insertEmail(text: string, subject: string, app: string, title: string, keep = true): Promise<void> {
  if (!subject) return insertText(text, keep)
  if (sameNewCompose(app, title)) return insertText(text, keep, subject)
  return insertText(`Subject: ${subject}\n\n${text}`, keep)
}
/** After the body is in: fills the empty subject box of a new compose window and returns to the body. Does nothing if the window changed. */
export const insertSubject = (subject: string, app: string, title: string, keep = true): Promise<void> => (sameNewCompose(app, title) ? insertText('', keep, subject) : Promise.resolve())
const sameNewCompose = (app: string, title: string) => hasSubjectBox(app, title) && foregroundApp() === app && foregroundTitle() === title

const KEY_NAME = new Map<number, string>()
for (const [name, code] of Object.entries(UiohookKey)) if (!KEY_NAME.has(code as number)) KEY_NAME.set(code as number, name)
const nameOf = (code: number) => KEY_NAME.get(code) ?? `Key${code}`

let capture: { held: Set<string>; best: string[]; done: (keys: string[]) => void } | null = null
/** Records the next key combination the user presses (resolves when every key is released). Dictation keys are ignored meanwhile. */
export function captureCombo(): Promise<string[]> {
  capture?.done([])
  return new Promise((done) => {
    capture = { held: new Set(), best: [], done: (k) => ((capture = null), done(k)) }
    setTimeout(() => capture?.done(capture.best), 10_000)
  })
}

/** Date.now() of the last key or mouse button press (includes our own injected Ctrl+V, so compare against a time taken after a paste). */
export let lastInput = 0

/** Called on every Esc press (e.g. to cancel a drag of the line). */
export let onEscape: () => void = () => {}
export const setOnEscape = (fn: () => void): void => {
  onEscape = fn
}

export function startKeyHook(
  machine: HotkeyMachine,
  combos: ComboMachine,
  triggerKey: () => string,
  enabled: () => boolean,
  on: (a: HotkeyAction) => void,
  onCombo: (a: ComboAction) => void
): void {
  const code = () => (UiohookKey as Record<string, number>)[triggerKey()] ?? UiohookKey.CapsLock
  const isWin = (k: number) => k === UiohookKey.Meta || k === UiohookKey.MetaRight
  let winCombo = false // a combo with Win fired: on Win key-up send the no-op so Start does not open
  uIOhook.on('keydown', (e) => {
    if (!KEY_NAME.has(e.keycode)) return // injected or unmapped keys (e.g. our own VK 0xE8 no-op) never count as part of a combo
    lastInput = Date.now()
    if (capture) {
      capture.held.add(nameOf(e.keycode).replace(/Right$/, ''))
      if (capture.held.size > capture.best.length) capture.best = [...capture.held]
      if (e.keycode === UiohookKey.Escape) capture.done([])
      return
    }
    if (e.keycode === UiohookKey.Escape) onEscape()
    if (!enabled()) return
    const acts = combos.down(nameOf(e.keycode))
    if (acts.length && combos.has('Meta')) winCombo = true
    acts.forEach(onCombo)
    if (acts.length) return
    const a = e.keycode === code() ? machine.triggerDown(performance.now()) : machine.otherDown(e.keycode === UiohookKey.Escape)
    if (a) on(a)
  })
  uIOhook.on('keyup', (e) => {
    if (!KEY_NAME.has(e.keycode)) return
    if (capture) {
      capture.held.delete(nameOf(e.keycode).replace(/Right$/, ''))
      if (!capture.held.size && capture.best.length) capture.done(capture.best)
      return
    }
    if (!enabled()) return
    if (isWin(e.keycode) && winCombo) (native?.noop(), (winCombo = false))
    combos.up(nameOf(e.keycode)).forEach(onCombo)
    if (e.keycode !== code()) return
    const a = machine.triggerUp(performance.now())
    if (a) on(a)
  })
  uIOhook.on('mousedown', (e) => ((lastInput = Date.now()), Number(e.button) <= 2 && ((hookButton = true), (hookButtonAt = Date.now()))))
  uIOhook.on('mouseup', (e) => Number(e.button) <= 2 && (hookButton = false))
  uIOhook.on('input', () => (hookSeen = Date.now()))
  uIOhook.start()
}
let hookButton = false // left or right mouse button down, as the hook saw it
let hookButtonAt = 0
let lastRestart = 0
let hookSeen = Date.now() // last event of any kind (mouse moves too) the hook delivered

/** Windows silently removes a low-level key hook whose callback is late (PC under heavy load): keys then do nothing until Murmur restarts. Restarts the hook when Windows saw input it did not. */
export function watchKeyHook(onRestart: () => void): void {
  if (process.platform !== 'win32' || !win32()) return
  setInterval(() => {
    // at most once a minute: while an app running as administrator has focus, Windows withholds its keys from every
    // normal app's hook, so a restart cannot help and repeated restarts would only churn
    if (Date.now() - lastRestart < 60_000 || !hookLooksDead(native!.idleMs(), Date.now() - hookSeen) || native!.fgElevated()) return
    uIOhook.stop()
    uIOhook.start()
    hookSeen = lastRestart = Date.now()
    hookButton = false // a release during the restart was missed
    onRestart()
  }, 2000).unref()
}

export const stopKeyHook = (): void => uIOhook.stop()

const VK: Record<string, number[]> = { Ctrl: [0x11], Alt: [0x12], Shift: [0x10], Meta: [0x5b, 0x5c], Space: [0x20], CapsLock: [0x14], Escape: [0x1b], Enter: [0x0d], Tab: [0x09] }
const vkOf = (k: string): number[] | null =>
  VK[k] ?? (/^[A-Z0-9]$/.test(k) ? [k.charCodeAt(0)] : /^F(\d{1,2})$/.test(k) ? [0x6f + Number(k.slice(1))] : null)
/** Whether the left mouse button is physically down (the drag follows the real button, not the page's pointer events). */
export function leftButtonDown(): boolean {
  // the key hook's own button state too: Windows hides GetAsyncKeyState while an app running as administrator (e.g. Task Manager) has focus
  const hb = hookButton && Date.now() - hookButtonAt < 15_000 // a release the hook missed must not hold the button down forever
  if (process.platform !== 'win32' || !win32()) return hb
  return hb || native!.down(0x01) || native!.down(0x02) // either physical button: covers swapped mouse buttons
}
/** Whether the main mouse button is down right now. Only that one: a right-click must never be passed on as a click. */
export const primaryDown = (): boolean => process.platform === 'win32' && !!win32()?.primaryDown()
/** Whether every key of a combo is physically down right now (catches key-ups the hook never saw). Unknown keys count as down. */
export function keysDown(keys: string[]): boolean {
  if (process.platform !== 'win32' || !win32()) return true
  return keys.every((k) => {
    const v = vkOf(k)
    return !v || v.some((x) => native!.down(x))
  })
}
