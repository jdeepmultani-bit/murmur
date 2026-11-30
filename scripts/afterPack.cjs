// Drops Chromium parts Murmur never uses (WebGPU shader compiler, software WebGL) to shrink the install by ~30 MB.
const fs = require('fs')
const path = require('path')
exports.default = async ({ appOutDir }) => {
  for (const f of ['dxcompiler.dll', 'dxil.dll', 'vk_swiftshader.dll', 'vk_swiftshader_icd.json']) fs.rmSync(path.join(appOutDir, f), { force: true })
}
