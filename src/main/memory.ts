// Tray RAM. When Murmur sits idle its processes hand pages they no longer touch back to Windows (EmptyWorkingSet:
// a page touched again comes back as a soft fault, so dictation speed is unchanged — measured), and the speech model
// can optionally be unloaded after N idle minutes (reloads in ~1.1 s on the hotkey, while the user is still speaking).
import { app } from 'electron'
import koffi from 'koffi'
import v8 from 'v8'
import vm from 'vm'
import { db } from './store'
import { engine, logTo, S } from './state'

let emptyWs: ((pid: number) => void) | null | undefined
function trimmer(): ((pid: number) => void) | null {
  if (emptyWs !== undefined) return emptyWs
  try {
    const k = koffi.load('kernel32.dll')
    const OpenProcess = k.func('void* __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)')
    const EmptyWorkingSet = k.func('bool __stdcall K32EmptyWorkingSet(void* h)')
    const CloseHandle = k.func('bool __stdcall CloseHandle(void* h)')
    emptyWs = (pid) => {
      const h = OpenProcess(0x1100 /* SET_QUOTA | QUERY_LIMITED_INFORMATION */, false, pid)
      if (!h) return
      try { EmptyWorkingSet(h) } finally { CloseHandle(h) }
    }
  } catch {
    emptyWs = null
  }
  return emptyWs
}

let gc: (() => void) | undefined
function collect(): void {
  try {
    if (!gc) { v8.setFlagsFromString('--expose-gc'); gc = vm.runInNewContext('gc') as () => void }
    gc()
  } catch { /* not available: the trim still runs */ }
}

const dashOpen = (): boolean => !!S.dash && !S.dash.isDestroyed()
const quiet = (): boolean => S.phase === 'idle' && !db.meetings.some((m) => !m.endedAt) // an open dashboard no longer blocks the trim: only its own renderer is skipped

/** Frees what idle Murmur does not touch: main-process garbage, then the working sets of the GPU, renderer, utility and
 * whisper processes. The main process (keyboard hook) only on a deep trim, after long idle: a hook page read back under
 * memory pressure can miss Windows' hook timeout, which removes the hook; watchKeyHook (platform.ts) then restarts it. */
export function trimNow(deep = false): void {
  const empty = process.platform === 'win32' ? trimmer() : null
  collect()
  if (!empty) return
  const pids = new Set(app.getAppMetrics().filter((m) => deep || m.type !== 'Browser').map((m) => m.pid))
  if (engine.pid) pids.add(engine.pid)
  if (dashOpen()) pids.delete(S.dash!.webContents.getOSProcessId()) // the window in use keeps its memory, so scrolling stays smooth
  for (const pid of pids) try { empty(pid) } catch { /* process just exited */ }
}

let trimTimer: NodeJS.Timeout | undefined
/** Call after any activity (dictation, engine start, dashboard closed): trims once Murmur has been quiet for 20 s. */
export function idleTrim(ms = 20_000, deep = false): void {
  clearTimeout(trimTimer)
  trimTimer = setTimeout(() => { if (quiet()) trimNow(deep) }, ms)
  trimTimer.unref()
}

let unloadTimer: NodeJS.Timeout | undefined
/** Restarts the idle clock for the "unload model after N minutes" setting (0 = keep it loaded). */
export function armUnload(): void {
  clearTimeout(unloadTimer)
  const min = db.settings.unloadModelMin
  if (!(min > 0)) return
  unloadTimer = setTimeout(() => {
    if (!quiet() || engine.status.state !== 'ready') return armUnload()
    engine.unload()
    logTo('timing.log', `model unloaded (idle ${min} min)`)
    idleTrim(5_000, true) // long idle: the main process too (~60 MB after hours of use)
  }, min * 60_000)
  unloadTimer.unref()
}

/** Hotkey pressed: load the model now if it was unloaded, so it is ready by the time the user stops speaking. */
export function wakeEngine(): void {
  if (engine.wake()) logTo('timing.log', 'model reloading (hotkey)')
  armUnload()
}
