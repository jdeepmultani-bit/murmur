// Renders resources/icon.svg to PNGs using Electron itself (no image deps). Run: npx electron scripts/make-icons.cjs
const { app, BrowserWindow } = require('electron')
const fs = require('fs'), path = require('path')
app.whenReady().then(async () => {
  for (const [file, size, name] of [['icon.svg', 512, 'icon.png']]) {
    const svg = fs.readFileSync(path.join(__dirname, '../resources', file), 'utf8')
    const w = new BrowserWindow({ width: size, height: size, show: false, transparent: true, frame: false, useContentSize: true, webPreferences: { offscreen: true } })
    await w.loadURL('data:text/html,' + encodeURIComponent(`<style>html,body{margin:0;background:transparent;overflow:hidden}</style><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="${size}" height="${size}">`))
    await new Promise((r) => setTimeout(r, 300))
    const img = await w.webContents.capturePage({ x: 0, y: 0, width: size, height: size })
    fs.writeFileSync(path.join(__dirname, '../resources', name), img.toPNG())
    w.destroy()
  }
  app.quit()
})
