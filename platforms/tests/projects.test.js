#!/usr/bin/env node
'use strict';

/**
 * 3.5.0 全平台工程静态校验：不依赖 IDE，检查各平台工程文件、清单引用、资源与同步副本是否一致。
 * 用法：node platforms/tests/projects.test.js
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const P = (...parts) => path.join(ROOT, 'platforms', ...parts);

let passed = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { passed += 1; console.log('  ok  ' + name); }
  else { failures.push(name + (extra ? ' — ' + extra : '')); console.log('FAIL  ' + name + (extra ? ' — ' + extra : '')); }
}
function exists(p) { return fs.existsSync(p); }
function read(p) { return fs.readFileSync(p, 'utf8'); }
function parseJson5(file) {
  const raw = read(file);
  const stripped = raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:"'])\/\/[^\n]*/g, '$1');
  return JSON.parse(stripped);
}
function pngSize(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}
function walk(dir, base = dir, list = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, base, list);
    else list.push(path.relative(base, full).replace(/\\/g, '/'));
  }
  return list.sort();
}
function hash(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }

console.log('— 版本一致性 —');
const pkg = JSON.parse(read(path.join(ROOT, 'package.json')));
check('package.json version = 3.5.0', pkg.version === '3.5.0', pkg.version);
check('app.js APP_VERSION = 3.5.0', /var APP_VERSION = '3\.5\.0';/.test(read(P('web', 'js', 'app.js'))));
check('web sw 缓存版本 = 3.5.0', /xiaoman-mobile-v3\.5\.0/.test(read(P('web', 'sw.js'))));

console.log('— Web / PWA —');
for (const rel of ['web/index.html', 'web/manifest.webmanifest', 'web/sw.js', 'web/css/app.css', 'web/js/app.js', 'web/js/logic.js', 'web/icon.svg', 'web/icons/icon-192.png', 'web/icons/icon-512.png', 'web/icons/icon-maskable-512.png', 'web/icons/apple-touch-icon.png', 'web/icons/favicon-32.png']) {
  check('存在 ' + rel, exists(P(rel)));
}
const manifest = JSON.parse(read(P('web', 'manifest.webmanifest')));
check('manifest 名称 / 显示模式', manifest.name === '小满待办' && manifest.display === 'standalone' && manifest.start_url === './index.html');
check('manifest 三类图标均存在', manifest.icons.length === 3 && manifest.icons.every((i) => exists(P('web', i.src))));
const iconSize = (rel, w, h) => { const s = pngSize(P('web', rel)); return s && s.w === w && s.h === h; };
check('PWA 图标尺寸正确（192 / 512 / maskable 512 / apple 180 / favicon 32）',
  iconSize('icons/icon-192.png', 192, 192) && iconSize('icons/icon-512.png', 512, 512) && iconSize('icons/icon-maskable-512.png', 512, 512) && iconSize('icons/apple-touch-icon.png', 180, 180) && iconSize('icons/favicon-32.png', 32, 32));
const indexHtml = read(P('web', 'index.html'));
check('index.html 引用的本地资源均存在', ['css/app.css', 'js/logic.js', 'js/app.js', 'manifest.webmanifest', 'icon.svg', 'icons/favicon-32.png', 'icons/apple-touch-icon.png'].every((rel) => indexHtml.includes(rel) && exists(P('web', rel))));
check('index.html 没有外链脚本或样式', !/(src|href)="https?:\/\//.test(indexHtml));
const sw = read(P('web', 'sw.js'));
const swAssets = [...sw.matchAll(/'(\.\/[^']+)'/g)].map((m) => m[1]).filter((u) => u !== './');
check('sw.js 预缓存清单里的文件都存在', swAssets.every((u) => exists(P('web', u.replace(/^\.\//, '')))), swAssets.filter((u) => !exists(P('web', u.replace(/^\.\//, '')))).join(','));
const webFiles = walk(P('web'));
check('web 目录无多余隐藏文件', webFiles.every((f) => !f.startsWith('.')));
const appJs = read(P('web', 'js', 'app.js'));
check('app.js 无 http(s) 外部请求', !/https?:\/\//.test(appJs));
check('移动端逻辑为独立副本且支持浏览器全局导出', /window\.XiaomanLogic = XiaomanLogic/.test(read(P('web', 'js', 'logic.js'))));

console.log('— 同步一致性 —');
for (const [label, dir] of [['iOS 包内 web/', P('ios', 'XiaomanTodo', 'web')], ['鸿蒙 rawfile/www/', P('harmony', 'entry', 'src', 'main', 'resources', 'rawfile', 'www')]]) {
  const files = exists(dir) ? walk(dir) : [];
  const sameList = files.length === webFiles.length && files.every((f, i) => f === webFiles[i]);
  const sameHash = sameList && files.every((f) => hash(path.join(dir, f)) === hash(path.join(P('web'), f)));
  check(label + ' 与 platforms/web 完全一致', sameList && sameHash, sameList ? '内容有差异，请运行 node platforms/scripts/sync-web.js' : '文件清单不同');
}

console.log('— Android 工程 —');
for (const rel of ['android/settings.gradle', 'android/build.gradle', 'android/gradle.properties', 'android/app/build.gradle', 'android/app/src/main/AndroidManifest.xml', 'android/app/src/main/java/com/xiaomandesk/todo/MainActivity.java', 'android/app/src/main/res/values/strings.xml', 'android/app/src/main/res/values/styles.xml', 'android/app/src/main/res/values/colors.xml']) {
  check('存在 ' + rel, exists(P(rel)));
}
const appGradle = read(P('android', 'app', 'build.gradle'));
check('Gradle 引用 ../../web 作为 assets 源', /assets\.srcDirs \+= \['\.\.\/\.\.\/web'\]/.test(appGradle));
check('Gradle 版本 / SDK 配置', /versionCode 35000/.test(appGradle) && /versionName '3\.5\.0'/.test(appGradle) && /compileSdk 34/.test(appGradle) && /targetSdk 34/.test(appGradle) && /minSdk 24/.test(appGradle));
const manifestXml = read(P('android', 'app', 'src', 'main', 'AndroidManifest.xml'));
check('AndroidManifest 引用 .MainActivity 与主题/图标/名称', manifestXml.includes('android:name=".MainActivity"') && manifestXml.includes('@style/AppTheme') && manifestXml.includes('@mipmap/ic_launcher') && manifestXml.includes('@string/app_name'));
const mainJava = read(P('android', 'app', 'src', 'main', 'java', 'com', 'xiaomandesk', 'todo', 'MainActivity.java'));
check('MainActivity 包名与类名正确', /^package com\.xiaomandesk\.todo;/m.test(mainJava) && /class MainActivity extends Activity/.test(mainJava));
check('MainActivity 加载本地离线首页并启用 DOM Storage', mainJava.includes('file:///android_asset/index.html') && mainJava.includes('setDomStorageEnabled(true)') && mainJava.includes('setJavaScriptEnabled(true)'));
check('MainActivity 提供导入文件选择与导出分享桥', mainJava.includes('onShowFileChooser') && mainJava.includes('addJavascriptInterface(new BackupBridge(), "XiaomanBridge")') && mainJava.includes('shareBackup'));
const dens = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
check('Android 各密度启动图标齐全且尺寸正确', Object.entries(dens).every(([d, n]) => { const s = pngSize(P('android', 'app', 'src', 'main', 'res', 'mipmap-' + d, 'ic_launcher.png')); return s && s.w === n && s.h === n; }));

console.log('— iOS 工程 —');
for (const rel of ['ios/project.yml', 'ios/build-unsigned-ipa.sh', 'ios/XiaomanTodo/AppDelegate.swift', 'ios/XiaomanTodo/ViewController.swift', 'ios/XiaomanTodo/Info.plist', 'ios/XiaomanTodo/Assets.xcassets/Contents.json', 'ios/XiaomanTodo/Assets.xcassets/AppIcon.appiconset/Contents.json', 'ios/XiaomanTodo/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png', 'ios/XiaomanTodo/Assets.xcassets/LaunchBackground.colorset/Contents.json', 'ios/XiaomanTodo/web/index.html']) {
  check('存在 ' + rel, exists(P(rel)));
}
const projectYml = read(P('ios', 'project.yml'));
check('project.yml 版本 / 平台 / 包名 / 文件夹引用', projectYml.includes('MARKETING_VERSION: "3.5.0"') && projectYml.includes('platform: iOS') && projectYml.includes('com.xiaomandesk.todo') && /type:\s*folder/.test(projectYml) && /path:\s*XiaomanTodo\/web/.test(projectYml));
check('iOS 1024 图标尺寸正确', (() => { const s = pngSize(P('ios', 'XiaomanTodo', 'Assets.xcassets', 'AppIcon.appiconset', 'AppIcon-1024.png')); return s && s.w === 1024 && s.h === 1024; })());
const plist = read(P('ios', 'XiaomanTodo', 'Info.plist'));
check('Info.plist 含显示名 / 版本变量 / 启动屏 / 方向', plist.includes('<string>小满待办</string>') && plist.includes('$(MARKETING_VERSION)') && plist.includes('<key>UILaunchScreen</key>') && plist.includes('UISupportedInterfaceOrientations'));
const vc = read(P('ios', 'XiaomanTodo', 'ViewController.swift'));
check('ViewController 注册 xiaoman:// 协议并加载 web/index.html', vc.includes('setURLSchemeHandler') && vc.includes('forURLScheme: "xiaoman"') && vc.includes('xiaoman://app/index.html'));
check('ViewController 提供备份分享 / 导入桥', vc.includes('xiaomanBridge') && vc.includes('UIActivityViewController') && vc.includes('UIDocumentPickerViewController') && vc.includes('importBackupText'));
check('iOS web 目录是包内文件夹引用（含全部文件）', walk(P('ios', 'XiaomanTodo', 'web')).length === webFiles.length);

console.log('— 鸿蒙工程 —');
for (const rel of ['harmony/build-profile.json5', 'harmony/hvigorfile.ts', 'harmony/oh-package.json5', 'harmony/hvigor/hvigor-config.json5', 'harmony/AppScope/app.json5', 'harmony/AppScope/resources/base/element/string.json', 'harmony/AppScope/resources/base/media/app_icon.png', 'harmony/entry/build-profile.json5', 'harmony/entry/hvigorfile.ts', 'harmony/entry/oh-package.json5', 'harmony/entry/src/main/module.json5', 'harmony/entry/src/main/ets/entryability/EntryAbility.ets', 'harmony/entry/src/main/ets/pages/Index.ets', 'harmony/entry/src/main/resources/base/element/string.json', 'harmony/entry/src/main/resources/base/element/color.json', 'harmony/entry/src/main/resources/base/profile/main_pages.json', 'harmony/entry/src/main/resources/base/media/icon.png', 'harmony/entry/src/main/resources/base/media/startIcon.png', 'harmony/entry/src/main/resources/rawfile/www/index.html']) {
  check('存在 ' + rel, exists(P(rel)));
}
let buildProfile = null; let appJson = null; let moduleJson = null;
try { buildProfile = parseJson5(P('harmony', 'build-profile.json5')); check('build-profile.json5 可解析（Stage / HarmonyOS / module entry）', buildProfile.app.products[0].runtimeOS === 'HarmonyOS' && buildProfile.modules[0].name === 'entry' && buildProfile.modules[0].srcPath === './entry'); } catch (e) { check('build-profile.json5 可解析', false, e.message); }
try { appJson = parseJson5(P('harmony', 'AppScope', 'app.json5')); check('AppScope/app.json5 版本与包名', appJson.app.bundleName === 'com.xiaomandesk.todo' && appJson.app.versionName === '3.5.0' && appJson.app.versionCode === 3500000); } catch (e) { check('AppScope/app.json5 可解析', false, e.message); }
try { moduleJson = parseJson5(P('harmony', 'entry', 'src', 'main', 'module.json5')); } catch (e) { check('module.json5 可解析', false, e.message); }
if (moduleJson) {
  const mod = moduleJson.module;
  const mainDir = P('harmony', 'entry', 'src', 'main');
  const ability = mod.abilities && mod.abilities[0];
  check('module.json5 主入口 / 页面配置 / abilities 完整', mod.mainElement === 'EntryAbility' && mod.pages === '$profile:main_pages' && ability && ability.name === 'EntryAbility');
  check('EntryAbility 的 srcEntry 文件存在', ability && exists(path.join(mainDir, ability.srcEntry.replace(/^\.\//, ''))));
  const pagesProfile = parseJson5(path.join(mainDir, 'resources', 'base', 'profile', 'main_pages.json'));
  check('main_pages 中的页面文件都存在', Array.isArray(pagesProfile.src) && pagesProfile.src.every((p) => exists(path.join(mainDir, 'ets', p + '.ets'))));
  check('module.json5 与 app.json5 引用的媒体资源都存在', ['icon', 'startIcon'].every((n) => exists(path.join(mainDir, 'resources', 'base', 'media', n + '.png'))) && exists(P('harmony', 'AppScope', 'resources', 'base', 'media', 'app_icon.png')));
  check('module.json5 引用的字符串与颜色资源都有定义', (() => {
    const appStr = parseJson5(P('harmony', 'AppScope', 'resources', 'base', 'element', 'string.json')).string.map((x) => x.name);
    const modStr = parseJson5(path.join(mainDir, 'resources', 'base', 'element', 'string.json')).string.map((x) => x.name);
    const colors = parseJson5(path.join(mainDir, 'resources', 'base', 'element', 'color.json')).color.map((x) => x.name);
    return (appStr.includes('app_name')) && ['module_desc', 'EntryAbility_desc', 'EntryAbility_label'].every((n) => modStr.includes(n)) && colors.includes('start_window_background');
  })());
}
const indexEts = read(P('harmony', 'entry', 'src', 'main', 'ets', 'pages', 'Index.ets'));
check('Index.ets 用 ArkWeb 加载 rawfile/www/index.html 并开启 DOM Storage', /Web\(\{\s*src:\s*\$rawfile\('www\/index\.html'\)/.test(indexEts) && indexEts.includes('domStorageAccess(true)') && indexEts.includes('javaScriptAccess(true)'));
const abilityEts = read(P('harmony', 'entry', 'src', 'main', 'ets', 'entryability', 'EntryAbility.ets'));
check('EntryAbility 加载 pages/Index', abilityEts.includes("loadContent('pages/Index'") && abilityEts.includes('windowStage'));
const harmonyIcon = pngSize(P('harmony', 'AppScope', 'resources', 'base', 'media', 'app_icon.png'));
check('鸿蒙应用图标尺寸正确（512）', harmonyIcon && harmonyIcon.w === 512 && harmonyIcon.h === 512);

console.log('\n结果：' + passed + ' 项通过，' + failures.length + ' 项失败');
if (failures.length) {
  failures.forEach((f) => console.log(' - ' + f));
  process.exit(1);
}
