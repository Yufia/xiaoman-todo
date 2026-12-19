'use strict';

/**
 * electron-builder afterPack 钩子：裁剪运行时里本应用用不到的 Chromium 组件。
 *
 * 仅移除 dxcompiler.dll / dxil.dll（约 26.5MB，供 WebGPU / D3D12 着色器编译使用）。
 * 小满待办只用 DOM / SVG / CSS 动画与 WebAudio，不涉及 WebGPU；
 * 已实测移除后 GPU 合成、WebGL 状态与界面截图与保留时完全一致，控制台无报错。
 * 其余文件（ANGLE、SwiftShader、ffmpeg、ICU、Chromium 许可声明等）一律保留。
 */
const fs = require('node:fs');
const path = require('node:path');

const PRUNE_FILES = ['dxcompiler.dll', 'dxil.dll'];

async function afterPack(context) {
  const dir = context.appOutDir;
  for (const name of PRUNE_FILES) {
    const target = path.join(dir, name);
    if (!fs.existsSync(target)) continue;
    try {
      fs.rmSync(target, { force: true });
      console.log(`  • [afterPack] pruned ${name}`);
    } catch (err) {
      console.warn(`  • [afterPack] skip ${name}: ${err.message}`);
    }
  }
}

module.exports = afterPack;
module.exports.default = afterPack;
