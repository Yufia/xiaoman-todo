#!/usr/bin/env node
'use strict';

/**
 * 小满待办 3.5.0 · Android APK 直编脚本（不依赖 Gradle / Android Studio）
 * 只要本机有 JDK 17 与 Android SDK（platforms;android-34 + build-tools;34.0.0）即可出包：
 *
 *   ANDROID_SDK_ROOT=D:/android-sdk JAVA_HOME=D:/jdk17 node platforms/scripts/build-android.js
 *
 * 产物默认输出到 out/XiaomanTodo-3.5.0-android.apk，使用脚本生成的调试签名（可直接侧载安装）。
 * 正式上架请用 Android Studio 打开 platforms/android，配置自己的 release 签名。
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const ANDROID = path.join(ROOT, 'platforms', 'android');
const WEB = path.join(ROOT, 'platforms', 'web');
const BUILD = path.join(ANDROID, '.build');

function argValue(name, fallback) {
  const prefix = name + '=';
  const hit = process.argv.slice(2).find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

const SDK = argValue('--sdk', process.env.ANDROID_SDK_ROOT || process.env.ANDROID_HOME || '');
const JAVA_HOME = process.env.JAVA_HOME || '';
const OUT = path.resolve(argValue('--out', path.join(ROOT, 'out', 'XiaomanTodo-3.5.0-android.apk')));
if (!SDK) { console.error('缺少 Android SDK：请设置 ANDROID_SDK_ROOT 或传 --sdk=...'); process.exit(1); }

const BT = path.join(SDK, 'build-tools', '34.0.0');
const ANDROID_JAR = path.join(SDK, 'platforms', 'android-34', 'android.jar');
const exe = process.platform === 'win32' ? '.exe' : '';
const JAVA = JAVA_HOME ? path.join(JAVA_HOME, 'bin', 'java' + exe) : 'java';
const JAVAC = JAVA_HOME ? path.join(JAVA_HOME, 'bin', 'javac' + exe) : 'javac';
const JAR = JAVA_HOME ? path.join(JAVA_HOME, 'bin', 'jar' + exe) : 'jar';
const KEYTOOL = JAVA_HOME ? path.join(JAVA_HOME, 'bin', 'keytool' + exe) : 'keytool';
const AAPT2 = path.join(BT, 'aapt2' + exe);
const ZIPALIGN = path.join(BT, 'zipalign' + exe);
const APKSIGNER = path.join(BT, 'lib', 'apksigner.jar');
const D8 = path.join(BT, 'lib', 'd8.jar');

for (const [label, p] of [['aapt2', AAPT2], ['android.jar', ANDROID_JAR], ['apksigner.jar', APKSIGNER], ['d8.jar', D8]]) {
  if (!fs.existsSync(p)) { console.error('SDK 组件缺失：' + label + ' → ' + p); process.exit(1); }
}

function run(bin, args, opts = {}) {
  const res = spawnSync(bin, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, ...opts });
  if (res.status !== 0) {
    console.error('命令失败：' + path.basename(bin) + ' ' + args.join(' '));
    console.error((res.stderr || '') + (res.stdout || ''));
    process.exit(1);
  }
  return res.stdout || '';
}

function walk(dir, ext, list = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, ext, list);
    else if (ent.name.endsWith(ext)) list.push(full);
  }
  return list;
}

function main() {
  fs.rmSync(BUILD, { recursive: true, force: true });
  fs.mkdirSync(path.join(BUILD, 'gen'), { recursive: true });
  fs.mkdirSync(path.join(BUILD, 'classes'), { recursive: true });
  fs.mkdirSync(path.join(BUILD, 'dex'), { recursive: true });
  fs.mkdirSync(path.dirname(OUT), { recursive: true });

  console.log('[1/7] aapt2 compile 资源…');
  run(AAPT2, ['compile', '--dir', path.join(ANDROID, 'app', 'src', 'main', 'res'), '-o', path.join(BUILD, 'res.zip')]);

  console.log('[2/7] aapt2 link 清单与网页资源…');
  // Gradle 由 namespace 提供包名；直接调 aapt2 时清单里需要 package 属性，这里生成临时的合并清单
  const srcManifest = fs.readFileSync(path.join(ANDROID, 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  const linkManifest = path.join(BUILD, 'AndroidManifest.xml');
  fs.writeFileSync(linkManifest, srcManifest.replace('<manifest xmlns:android="http://schemas.android.com/apk/res/android">', '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.xiaomandesk.todo">'), 'utf8');
  run(AAPT2, [
    'link',
    '-o', path.join(BUILD, 'base.apk'),
    '-I', ANDROID_JAR,
    '--manifest', linkManifest,
    '-R', path.join(BUILD, 'res.zip'),
    '--java', path.join(BUILD, 'gen'),
    '--min-sdk-version', '24',
    '--target-sdk-version', '34',
    '--version-code', '35000',
    '--version-name', '3.5.0',
    '--auto-add-overlay'
  ]);

  console.log('[3/7] javac 编译 Java 源码…');
  const sources = [
    ...walk(path.join(BUILD, 'gen'), '.java'),
    ...walk(path.join(ANDROID, 'app', 'src', 'main', 'java'), '.java')
  ];
  run(JAVAC, [
    '-encoding', 'UTF-8', '-source', '8', '-target', '8',
    '-bootclasspath', ANDROID_JAR, '-classpath', ANDROID_JAR,
    '-d', path.join(BUILD, 'classes'),
    ...sources
  ]);

  console.log('[4/7] d8 转 dex…');
  const classes = walk(path.join(BUILD, 'classes'), '.class');
  run(JAVA, ['-cp', D8, 'com.android.tools.r8.D8', '--lib', ANDROID_JAR, '--min-api', '24', '--output', path.join(BUILD, 'dex'), ...classes]);

  console.log('[5/7] 合并网页资源与 classes.dex 并 zipalign…');
  // 不用 aapt2 -A 直接塞资源目录：Windows 上它会把子目录分隔符写成反斜杠，导致 WebView 找不到 assets/css/app.css。
  // 改为复制到 assets/ 前缀后用 JDK jar 写入（始终使用正斜杠）。
  const assetsRoot = path.join(BUILD, 'assets-root');
  fs.mkdirSync(assetsRoot, { recursive: true });
  fs.cpSync(WEB, path.join(assetsRoot, 'assets'), { recursive: true });
  run(JAR, ['--update', '--file', path.join(BUILD, 'base.apk'), '-C', assetsRoot, 'assets']);
  run(JAR, ['--update', '--file', path.join(BUILD, 'base.apk'), '-C', path.join(BUILD, 'dex'), 'classes.dex']);
  run(ZIPALIGN, ['-f', '4', path.join(BUILD, 'base.apk'), path.join(BUILD, 'aligned.apk')]);

  console.log('[6/7] 生成调试签名并签名…');
  const ks = path.join(BUILD, 'debug.keystore');
  run(KEYTOOL, [
    '-genkeypair', '-keystore', ks, '-storetype', 'PKCS12', '-storepass', 'android', '-keypass', 'android',
    '-alias', 'androiddebugkey', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000',
    '-dname', 'CN=Xiaoman Debug,O=Xiaoman Desk,C=CN'
  ]);
  run(JAVA, ['-jar', APKSIGNER, 'sign', '--ks', ks, '--ks-key-alias', 'androiddebugkey', '--ks-pass', 'pass:android', '--key-pass', 'pass:android', '--out', OUT, path.join(BUILD, 'aligned.apk')]);

  console.log('[7/7] 校验…');
  const verify = run(JAVA, ['-jar', APKSIGNER, 'verify', '--print-certs', OUT]);
  const badging = run(AAPT2, ['dump', 'badging', OUT]);
  const size = fs.statSync(OUT);
  console.log(verify.split('\n').filter(Boolean).slice(0, 4).join('\n'));
  console.log(badging.split('\n').filter((l) => /^package:|^application-label:|^sdkVersion:|^targetSdkVersion:/.test(l)).join('\n'));
  console.log('APK 已生成：' + OUT + '（' + (size.size / 1024).toFixed(1) + ' KB）');
}

main();
