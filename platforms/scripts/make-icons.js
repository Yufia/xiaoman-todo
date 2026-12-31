#!/usr/bin/env node
'use strict';

/**
 * 由 platforms/web/icon.svg 生成各平台所需的 PNG 图标。
 * 依赖 playwright-core + 本机 Edge/Chrome（仅开发时使用，产物已随仓库提交）。
 * 用法：NODE_PATH=<repo>/node_modules node platforms/scripts/make-icons.js
 */

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..');
const WEB = path.join(ROOT, 'web');
const ROUNDED = fs.readFileSync(path.join(WEB, 'icon.svg'), 'utf8');
const FULL = ROUNDED.replace('rx="116"', 'rx="0"');

const TARGETS = [
  { dir: 'web/icons', name: 'icon-192.png', size: 192, svg: ROUNDED },
  { dir: 'web/icons', name: 'icon-512.png', size: 512, svg: ROUNDED },
  { dir: 'web/icons', name: 'icon-maskable-512.png', size: 512, svg: FULL },
  { dir: 'web/icons', name: 'apple-touch-icon.png', size: 180, svg: FULL },
  { dir: 'web/icons', name: 'favicon-32.png', size: 32, svg: ROUNDED },
  { dir: 'android/app/src/main/res/mipmap-mdpi', name: 'ic_launcher.png', size: 48, svg: ROUNDED },
  { dir: 'android/app/src/main/res/mipmap-hdpi', name: 'ic_launcher.png', size: 72, svg: ROUNDED },
  { dir: 'android/app/src/main/res/mipmap-xhdpi', name: 'ic_launcher.png', size: 96, svg: ROUNDED },
  { dir: 'android/app/src/main/res/mipmap-xxhdpi', name: 'ic_launcher.png', size: 144, svg: ROUNDED },
  { dir: 'android/app/src/main/res/mipmap-xxxhdpi', name: 'ic_launcher.png', size: 192, svg: ROUNDED },
  { dir: 'ios/XiaomanTodo/Assets.xcassets/AppIcon.appiconset', name: 'AppIcon-1024.png', size: 1024, svg: FULL },
  { dir: 'harmony/AppScope/resources/base/media', name: 'app_icon.png', size: 512, svg: ROUNDED },
  { dir: 'harmony/entry/src/main/resources/base/media', name: 'icon.png', size: 512, svg: ROUNDED },
  { dir: 'harmony/entry/src/main/resources/base/media', name: 'startIcon.png', size: 512, svg: ROUNDED }
];

async function main() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1 });
  for (const t of TARGETS) {
    const dir = path.join(ROOT, t.dir);
    fs.mkdirSync(dir, { recursive: true });
    await page.setViewportSize({ width: t.size, height: t.size });
    const html = '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}svg{display:block;width:' + t.size + 'px;height:' + t.size + 'px}</style></head><body>' + t.svg + '</body></html>';
    await page.setContent(html, { waitUntil: 'load' });
    const out = path.join(dir, t.name);
    await page.screenshot({ path: out, omitBackground: true });
    const kb = (fs.statSync(out).size / 1024).toFixed(1);
    console.log('icon ->', path.relative(ROOT, out), t.size + 'x' + t.size, kb + 'KB');
  }
  await browser.close();
}

main().catch((err) => { console.error(err); process.exit(1); });
