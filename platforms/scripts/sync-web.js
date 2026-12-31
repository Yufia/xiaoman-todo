#!/usr/bin/env node
'use strict';

/**
 * 把 platforms/web 的静态资源同步进：
 *   - platforms/ios/XiaomanTodo/web（iOS 包内文件夹引用）
 *   - platforms/harmony/entry/src/main/resources/rawfile/www（鸿蒙 rawfile）
 * Android 工程不需要同步：Gradle 直接引用 ../../web 作为 assets。
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'web');
const DESTS = [
  path.join(ROOT, 'ios', 'XiaomanTodo', 'web'),
  path.join(ROOT, 'harmony', 'entry', 'src', 'main', 'resources', 'rawfile', 'www')
];

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

for (const dest of DESTS) {
  fs.rmSync(dest, { recursive: true, force: true });
  copyDir(SRC, dest);
  console.log('synced web ->', path.relative(ROOT, dest).replace(/\\/g, '/'));
}
