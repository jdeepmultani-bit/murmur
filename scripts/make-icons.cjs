// Renders resources/icon.svg with Electron itself (no image deps) into icon.png (512), tray.png (32) and a multi-size icon.ico. Run: npx electron scripts/make-icons.cjs
const { app, BrowserWindow } = require('electron')
const fs = require('fs'), path = require('path')
app.commandLine.appendSwitch('force-device-scale-factor', '1')
const out = (f) => path.join(__dirname, '../resources', f)
// the same mark on a 16 px grid (bars 2 px wide, 1 px apart): lands on whole pixels at 16 and 32 px, so the tray icon stays crisp
const SMALL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" rx="2.5" fill="#963c24"/><path fill="#fff" d="M1 9h2v2H1zM4 7h2v4H4zM7 5h2v6H7zM10 6h2v5h-2zM13 8h2v3h-2z"/></svg>'
async function render(svg, size) {
  const w = new BrowserWindow({ width: size, height: size, show: false, transparent: true, frame: false, useContentSize: true, webPreferences: { offscreen: true } })
  await w.loadURL('data:text/html,' + encodeURIComponent(`<style>html,body{margin:0;background:transparent;overflow:hidden}</style><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="${size}" height="${size}">`))
  await new Promise((r) => setTimeout(r, 300))
  const img = await w.webContents.capturePage({ x: 0, y: 0, width: size, height: size })
  w.destroy()
  await new Promise((r) => setTimeout(r, 300)) // a window opened right after another one's destroy fails to load
  return img.toPNG()
}
const ico = (pngs) => { // ICONDIR + one ICONDIRENTRY per PNG, PNG data after the directory (Vista+ format)
  const head = Buffer.alloc(6 + 16 * pngs.length)
  head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4)
  let off = head.length
  pngs.forEach(([size, png], i) => {
    const e = 6 + 16 * i
    head[e] = head[e + 1] = size >= 256 ? 0 : size
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6)
    head.writeUInt32LE(png.length, e + 8); head.writeUInt32LE(off, e + 12)
    off += png.length
  })
  return Buffer.concat([head, ...pngs.map((p) => p[1])])
}
app.on('window-all-closed', () => {}) // keep running between renders
app.whenReady().then(async () => {
  const svg = fs.readFileSync(out('icon.svg'), 'utf8')
  const make = (size) => render(size <= 32 && size !== 24 ? SMALL : svg, size).then((png) => [size, png])
  fs.writeFileSync(out('icon.png'), (await make(512))[1])
  fs.writeFileSync(out('tray.png'), (await make(32))[1])
  const pngs = []
  for (const n of [16, 24, 32, 48, 64, 256]) pngs.push(await make(n)) // one window at a time
  fs.writeFileSync(out('icon.ico'), ico(pngs))
  app.quit()
})
