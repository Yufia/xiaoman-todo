#!/usr/bin/env node
'use strict';

/**
 * 小满待办 3.5.0 全平台版 · 浏览器端到端测试
 * 用本机 Edge/Chrome（playwright-core）跑真实页面：便签、日历、我的、提醒、导入导出、离线 PWA、响应式。
 * 用法：NODE_PATH=<repo>/node_modules node platforms/tests/web-e2e.js
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright-core');

const WEB = path.resolve(__dirname, '..', 'web');
const OUT = path.join(os.tmpdir(), 'xiaoman-web-e2e');
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

let passed = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) {
    passed += 1;
    console.log('  ok  ' + name);
  } else {
    failures.push(name + (extra ? ' — ' + extra : ''));
    console.log('FAIL  ' + name + (extra ? ' — ' + extra : ''));
  }
}
function pad2(n) { return String(n).padStart(2, '0'); }
function key(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function nowHM() {
  const d = new Date();
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const file = path.join(WEB, p);
      if (!file.startsWith(WEB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function main() {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port + '/index.html';
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    locale: 'zh-CN',
    acceptDownloads: true,
    permissions: ['notifications']
  });
  const page = await context.newPage();
  const errors = [];
  let offlinePhase = false;
  page.on('pageerror', (err) => errors.push('pageerror: ' + err.message));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    if (offlinePhase) return; // 离线阶段网络请求失败属预期
    errors.push('console: ' + msg.text());
  });

  const T = key(0);
  const Y = key(-1);
  const TM = key(1);
  const F5 = key(5);

  const taskCard = (title) => page.locator('#view-note article.task', { hasText: title });
  const toastText = async () => (await page.locator('#toast').innerText()).replace(/\s+/g, ' ').trim();

  console.log('— 首次打开与基础信息 —');
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  check('页面标题为小满待办', (await page.title()).includes('小满待办'), await page.title());
  check('版本号 3.5.0', (await page.evaluate(() => window.XiaomanMobile.version)) === '3.5.0');
  check('便签页默认可见', await page.locator('#view-note').isVisible());
  check('空态提示出现', await page.locator('#empty-state').isVisible());
  check('空态不遮挡标题', (await page.locator('#brand-tag').innerText()).includes('把今天'));
  check('手机宽度无横向溢出', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  const manifest = await page.evaluate(async () => {
    const res = await fetch('manifest.webmanifest');
    return res.ok ? res.json() : null;
  });
  check('manifest 可读取且名称正确', manifest && manifest.name === '小满待办' && manifest.icons.length === 3 && manifest.display === 'standalone');
  check('manifest 图标文件都存在', await page.evaluate(async () => {
    const m = await (await fetch('manifest.webmanifest')).json();
    const res = await Promise.all(m.icons.map((i) => fetch(i.src).then((r) => r.ok)));
    return res.every(Boolean);
  }));
  const swReady = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg && reg.active);
  });
  check('Service Worker 已激活（离线可用基础）', swReady === true);

  console.log('— 快速添加与自动升级 —');
  await page.fill('#quick-input', '买牛奶和面包');
  await page.press('#quick-input', 'Enter');
  await page.waitForTimeout(250);
  check('快速添加后计数为 1', (await page.locator('#pending-count').innerText()) === '1');
  check('快速添加的待办渲染出来', (await taskCard('买牛奶和面包').count()) === 1);
  check('今天的待办自动升级为重要且紧急', await page.locator('#view-note article.task', { hasText: '买牛奶和面包' }).evaluate((el) => el.classList.contains('prio-3') && !!el.querySelector('.escalate-chip')));
  check('添加后 toast 提示今天', (await toastText()).includes('已记下 · 今天'), await toastText());
  check('空态已隐藏', !(await page.locator('#empty-state').isVisible()));

  await page.selectOption('#quick-prio', '0');
  await page.waitForTimeout(80);
  check('快速添加的优先级样式跟随选择', await page.locator('#quick-prio-wrap').evaluate((el) => el.classList.contains('prio-0')));
  await page.fill('#quick-date', TM);
  await page.dispatchEvent('#quick-date', 'change');
  await page.waitForTimeout(80);
  check('日期快捷选项显示明天', (await page.locator('#quick-date-label').innerText()) === '明天');
  await page.fill('#quick-input', '给绿萝浇水');
  await page.click('#quick-add-btn');
  await page.waitForTimeout(250);
  check('第二件事添加成功', (await page.locator('#pending-count').innerText()) === '2');
  await page.selectOption('#quick-prio', '2');
  await page.fill('#quick-date', T);
  await page.dispatchEvent('#quick-date', 'change');

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  check('刷新后数据仍在（localStorage 持久化）', (await page.locator('#pending-count').innerText()) === '2');

  console.log('— 完整新建抽屉 —');
  await page.click('#fab');
  await page.waitForTimeout(350);
  check('新建抽屉打开', await page.locator('#task-sheet').isVisible());
  check('抽屉标题为新建待办', (await page.locator('#sheet-title').innerText()) === '新建待办');
  await page.click('#tm-save');
  await page.waitForTimeout(150);
  check('空标题不能保存', (await page.locator('#task-sheet').isVisible()) && (await toastText()).includes('先写下要做什么'));
  await page.fill('#tm-title', '整理周一开会的材料');
  await page.fill('#tm-note', '带上季度数据');
  await page.click('[data-action="tm-prio"][data-level="2"]');
  await page.fill('#tm-date', F5);
  await page.dispatchEvent('#tm-date', 'change');
  await page.waitForTimeout(120);
  await page.fill('#tm-time', '10:30');
  await page.dispatchEvent('#tm-time', 'change');
  await page.waitForTimeout(120);
  const remindOptions = await page.locator('#tm-remind option').allInnerTexts();
  check('设置时间后出现带时间偏移的提醒选项', remindOptions.includes('提前 15 分钟') && remindOptions.includes('准时提醒'), remindOptions.join('/'));
  await page.selectOption('#tm-remind', '15m');
  await page.waitForTimeout(120);
  const hint = await page.locator('#tm-rule-hint').innerText();
  check('规则提示实时计算生效优先级', hint.includes('重要不紧急') && hint.includes('距截止超过 3 天'), hint);
  check('规则提示预告提醒时间', hint.includes('提醒你'), hint);
  await page.click('#tm-save');
  await page.waitForTimeout(350);
  check('保存后抽屉关闭', !(await page.locator('#task-sheet').isVisible()));
  const futureCard = taskCard('整理周一开会的材料');
  check('新待办出现在列表', (await futureCard.count()) === 1);
  check('远期待办保持基础优先级', await futureCard.evaluate((el) => el.classList.contains('prio-2') && !el.querySelector('.escalate-chip')));
  const futureText = await futureCard.innerText();
  check('卡片显示时间与提醒', futureText.includes('10:30') && futureText.includes('提前 15 分钟'), futureText.replace(/\n/g, ' | '));

  console.log('— 编辑 —');
  await futureCard.locator('.task-body').click();
  await page.waitForTimeout(300);
  check('编辑抽屉打开并带出内容', (await page.locator('#sheet-title').innerText()) === '编辑待办' && (await page.inputValue('#tm-title')) === '整理周一开会的材料');
  check('编辑时删除按钮可见', await page.locator('#tm-delete').isVisible());
  await page.fill('#tm-title', '整理周一开会的材料（终稿）');
  await page.click('#tm-save');
  await page.waitForTimeout(300);
  check('编辑保存后标题更新', (await taskCard('整理周一开会的材料（终稿）').count()) === 1);
  check('编辑保存 toast', (await toastText()).includes('已保存修改'), await toastText());

  console.log('— 完成、已完成折叠 —');
  await taskCard('买牛奶和面包').locator('.check').click();
  await page.waitForTimeout(350);
  check('完成后待办计数减少', (await page.locator('#pending-count').innerText()) === '2');
  check('已完成区域出现', await page.locator('#done-head').isVisible());
  check('已完成计数为 1', (await page.locator('#done-count').innerText()) === '1');
  check('完成 toast 鼓励语（今天的事全做完了）', (await toastText()).includes('全部完成啦'), await toastText());
  check('今日进度更新为全部完成', (await page.locator('#progress-text').innerText()).includes('都完成啦') && (await page.locator('#progress-percent').innerText()) === '100%', await page.locator('#progress-text').innerText());
  await page.click('#done-toggle');
  await page.waitForTimeout(200);
  check('展开已完成列表', (await page.locator('#done-list .task').count()) === 1 && (await page.locator('#done-list .task').first().evaluate((el) => el.classList.contains('is-done'))));

  console.log('— 二次确认删除与撤销 —');
  const pendingBefore = await page.locator('#pending-count').innerText();
  const del = taskCard('给绿萝浇水').locator('.task-del');
  await del.click();
  await page.waitForTimeout(200);
  check('第一次点删除变为再点一次', (await taskCard('给绿萝浇水').locator('.task-del').innerText()).includes('再点一次'));
  check('第一次点删除不会真的删除', (await page.locator('#pending-count').innerText()) === pendingBefore);
  await taskCard('给绿萝浇水').locator('.task-del').click();
  await page.waitForTimeout(300);
  check('第二次点删除生效', (await taskCard('给绿萝浇水').count()) === 0);
  check('删除 toast 带撤销', (await page.locator('#toast button').innerText()) === '撤销');
  await page.locator('#toast button').click();
  await page.waitForTimeout(300);
  check('撤销后待办恢复', (await taskCard('给绿萝浇水').count()) === 1 && (await page.locator('#pending-count').innerText()) === pendingBefore);

  console.log('— 到点提醒卡片 —');
  await page.click('#fab');
  await page.waitForTimeout(250);
  await page.fill('#tm-title', '喝一杯水');
  await page.fill('#tm-date', T);
  await page.dispatchEvent('#tm-date', 'change');
  await page.fill('#tm-time', nowHM());
  await page.dispatchEvent('#tm-time', 'change');
  await page.waitForTimeout(100);
  await page.selectOption('#tm-remind', 'at');
  await page.waitForTimeout(100);
  await page.click('#tm-save');
  await page.waitForTimeout(300);
  await page.evaluate(() => window.XiaomanMobile.checkReminders());
  await page.waitForTimeout(300);
  check('到点提醒卡片弹出', (await page.locator('#reminder-host .reminder-card').count()) === 1);
  const remText = await page.locator('#reminder-host .reminder-card').innerText();
  check('提醒卡片显示标题与到点提醒', remText.includes('到点提醒') && remText.includes('喝一杯水'), remText.replace(/\n/g, ' | '));
  await page.click('[data-action="rem-dismiss"]');
  await page.waitForTimeout(200);
  check('知道了可关闭提醒', (await page.locator('#reminder-host .reminder-card').count()) === 0);
  await page.evaluate(() => window.XiaomanMobile.checkReminders());
  await page.waitForTimeout(150);
  check('同一提醒不会重复弹出', (await page.locator('#reminder-host .reminder-card').count()) === 0);

  // 稍后 10 分钟 + 再次到点完成
  await page.click('#fab');
  await page.waitForTimeout(250);
  await page.fill('#tm-title', '站起来活动一下');
  await page.fill('#tm-date', T);
  await page.dispatchEvent('#tm-date', 'change');
  await page.fill('#tm-time', nowHM());
  await page.dispatchEvent('#tm-time', 'change');
  await page.waitForTimeout(100);
  await page.selectOption('#tm-remind', 'at');
  await page.waitForTimeout(100);
  await page.click('#tm-save');
  await page.waitForTimeout(300);
  await page.evaluate(() => window.XiaomanMobile.checkReminders());
  await page.waitForTimeout(250);
  await page.click('[data-action="rem-snooze"]');
  await page.waitForTimeout(250);
  const snoozeInfo = await page.evaluate(() => {
    const s = window.XiaomanMobile.getState();
    const t = s.tasks.find((x) => x.title === '站起来活动一下');
    return { until: t.snoozeUntil, now: Date.now(), queueEmpty: !document.querySelector('#reminder-host .reminder-card') };
  });
  check('稍后 10 分钟：提醒卡片收起并写入 snoozeUntil', snoozeInfo.queueEmpty && snoozeInfo.until > snoozeInfo.now + 9 * 60000 && snoozeInfo.until < snoozeInfo.now + 11 * 60000, JSON.stringify(snoozeInfo));
  check('稍后 10 分钟 toast', (await toastText()).includes('10 分钟后再提醒你'), await toastText());
  await page.evaluate(() => {
    const s = window.XiaomanMobile.getState();
    const t = s.tasks.find((x) => x.title === '站起来活动一下');
    t.snoozeUntil = Date.now() - 1000;
  });
  await page.evaluate(() => window.XiaomanMobile.checkReminders());
  await page.waitForTimeout(300);
  check('稍后时间到再次提醒', (await page.locator('#reminder-host .reminder-card').count()) === 1 && (await page.locator('#reminder-host .reminder-title').innerText()) === '站起来活动一下');
  await page.click('[data-action="rem-done"]');
  await page.waitForTimeout(350);
  check('在提醒卡片里点完成：提醒消失且任务完成', (await page.locator('#reminder-host .reminder-card').count()) === 0 && await page.evaluate(() => {
    const t = window.XiaomanMobile.getState().tasks.find((x) => x.title === '站起来活动一下');
    return t && t.completed === true;
  }));

  console.log('— 日历 —');
  await page.click('.tab[data-tab="calendar"]');
  await page.waitForTimeout(400);
  const nowD = new Date();
  check('日历标题为当前年月', (await page.locator('#cal-title').innerText()) === nowD.getFullYear() + '年' + (nowD.getMonth() + 1) + '月', await page.locator('#cal-title').innerText());
  check('月历共 42 格', (await page.locator('#cal-grid .cal-cell').count()) === 42);
  check('今天被选中且高亮', await page.locator('#cal-grid .cal-cell.is-today.is-selected').count() === 1);
  const todayCellDots = await page.locator('#cal-grid .cal-cell.is-today .cal-dots i').count();
  check('今天格子有待办圆点', todayCellDots >= 1, String(todayCellDots));
  const detailToday = await page.locator('#cal-detail').innerText();
  check('详情面板显示今天与统计', detailToday.includes('今天') && detailToday.includes('待办') && detailToday.includes('已完成'), detailToday.slice(0, 80));
  await page.click('[data-action="cal-next"]');
  await page.waitForTimeout(250);
  const nextD = new Date(nowD.getFullYear(), nowD.getMonth() + 1, 1);
  check('下一月按钮切月', (await page.locator('#cal-title').innerText()) === nextD.getFullYear() + '年' + (nextD.getMonth() + 1) + '月', await page.locator('#cal-title').innerText());
  await page.click('#cal-today');
  await page.waitForTimeout(250);
  check('回今天按钮恢复', (await page.locator('#cal-title').innerText()) === nowD.getFullYear() + '年' + (nowD.getMonth() + 1) + '月' && (await page.locator('#cal-grid .cal-cell.is-today.is-selected').count()) === 1);
  await page.click('[data-action="cal-add"]');
  await page.waitForTimeout(300);
  check('日历详情加一条默认选中今天', (await page.locator('#task-sheet').isVisible()) && (await page.inputValue('#tm-date')) === T, await page.inputValue('#tm-date'));
  await page.click('.sheet-head .icon-btn');
  await page.waitForTimeout(250);

  console.log('— 跨天顺延 —');
  await page.evaluate(({ y, t }) => {
    const s = JSON.parse(localStorage.getItem('xiaoman.mobile.v1'));
    const now = new Date().toISOString();
    s.tasks.push({ id: 'past-1', title: '昨天没做完的事', note: '', basePriority: 2, date: y, time: null, remindMode: 'none', completed: false, createdAt: now, updatedAt: now });
    localStorage.setItem('xiaoman.mobile.v1', JSON.stringify(s));
  }, { y: Y, t: T });
  await page.click('.tab[data-tab="note"]');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  const pastCard = taskCard('昨天没做完的事');
  check('过期未完成出现在便签列表', (await pastCard.count()) === 1);
  const pastText = await pastCard.innerText();
  check('过期卡片显示顺延天数与原定日期', pastText.includes('顺延 1 天') && pastText.includes('自动升级'), pastText.replace(/\n/g, ' | '));
  await page.click('.tab[data-tab="calendar"]');
  await page.waitForTimeout(350);
  await page.click('[data-action="cal-select"][data-key="' + Y + '"]');
  await page.waitForTimeout(350);
  const detailPast = await page.locator('#cal-detail').innerText();
  check('点过去日期可见已顺延至今天分组', detailPast.includes('已顺延至今天') && detailPast.includes('昨天没做完的事'), detailPast.slice(0, 140));

  console.log('— 我的：外观、通知、统计 —');
  await page.click('.tab[data-tab="mine"]');
  await page.waitForTimeout(350);
  check('平台标识显示浏览器', (await page.locator('#platform-chip').innerText()).includes('浏览器'), await page.locator('#platform-chip').innerText());
  check('外观有 4 款皮肤', (await page.locator('#skin-grid .skin-opt').count()) === 4);
  await page.click('#skin-grid [data-skin="spring"]');
  await page.waitForTimeout(250);
  check('切换春节皮肤立即生效', (await page.evaluate(() => document.body.dataset.skin)) === 'spring');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(350);
  check('刷新后春节皮肤保持', (await page.evaluate(() => document.body.dataset.skin)) === 'spring');
  await page.click('.tab[data-tab="mine"]');
  await page.waitForTimeout(250);
  await page.click('#skin-grid [data-skin="default"]');
  await page.waitForTimeout(200);
  check('可切回默认皮肤', (await page.evaluate(() => document.body.dataset.skin)) === 'default');

  check('系统通知按钮初始为开启系统通知', (await page.locator('#notify-btn').innerText()) === '开启系统通知');
  await page.click('#notify-btn');
  await page.waitForTimeout(400);
  check('点击后开启系统通知', (await page.locator('#notify-btn').innerText()) === '关闭系统通知' && await page.evaluate(() => window.XiaomanMobile.getState().settings.notify === true), await page.locator('#notify-btn').innerText());
  check('测试通知按钮出现', await page.locator('#notify-test-btn').isVisible());
  await page.click('#notify-test-btn');
  await page.waitForTimeout(500);
  check('测试通知给出反馈', (await toastText()).includes('测试通知') || (await toastText()).includes('通知'), await toastText());
  await page.click('#notify-btn');
  await page.waitForTimeout(300);
  check('可关闭系统通知', (await page.locator('#notify-btn').innerText()) === '开启系统通知');

  const stats = await page.locator('#stat-grid .stat-box').allInnerTexts();
  check('统计卡片有 4 项且数字已填充', stats.length === 4 && stats[3].includes('2'), stats.join(' | ').replace(/\n/g, ' '));

  console.log('— 导出备份 —');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 8000 }),
    page.click('#export-btn')
  ]);
  const exportPath = path.join(OUT, 'export.json');
  await download.saveAs(exportPath);
  const exported = JSON.parse(fs.readFileSync(exportPath, 'utf8'));
  check('导出文件名带日期', download.suggestedFilename() === 'xiaoman-backup-' + T + '.json', download.suggestedFilename());
  check('导出内容包含全部待办与版本', exported.app === 'xiaoman-todo' && exported.appVersion === '3.5.0' && Array.isArray(exported.tasks) && exported.tasks.length === await page.evaluate(() => window.XiaomanMobile.getState().tasks.length), JSON.stringify({ n: exported.tasks && exported.tasks.length, v: exported.appVersion }));

  console.log('— 导入备份 —');
  const backupFile = path.join(OUT, 'import.json');
  fs.writeFileSync(backupFile, JSON.stringify({
    app: 'xiaoman-todo',
    platform: 'mobile-pwa',
    tasks: [
      { title: '导入的待办 A', basePriority: 1, date: T, time: null, remindMode: 'none', completed: false },
      { title: '   ' },
      { title: '导入的待办 B', note: '来自备份', basePriority: 2, date: null, completed: false }
    ],
    settings: { skin: 'winter' }
  }), 'utf8');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.click('#import-btn')
  ]);
  await chooser.setFiles(backupFile);
  await page.waitForTimeout(450);
  check('导入前弹出确认抽屉', (await page.locator('#confirm-sheet').isVisible()) && (await page.locator('#confirm-text').innerText()).includes('2 条待办'), await page.locator('#confirm-text').innerText());
  await page.click('#confirm-ok');
  await page.waitForTimeout(450);
  check('确认后导入 2 条（空标题被丢弃）', (await page.locator('#pending-count').innerText()) === '2');
  check('导入同时应用备份里的皮肤', (await page.evaluate(() => document.body.dataset.skin)) === 'winter');
  await page.click('.tab[data-tab="note"]');
  await page.waitForTimeout(300);
  check('导入的待办渲染正确', (await taskCard('导入的待办 A').count()) === 1 && (await taskCard('导入的待办 B').innerText()).includes('来自备份'));

  await page.evaluate(() => window.XiaomanMobile.importBackupText('{bad json'));
  await page.waitForTimeout(120);
  check('非法 JSON 给出提示', (await toastText()).includes('JSON 解析失败'), await toastText());
  await page.evaluate(() => window.XiaomanMobile.importBackupText(JSON.stringify({ foo: 1 })));
  await page.waitForTimeout(120);
  check('缺少 tasks 给出提示', (await toastText()).includes('没有待办数据'), await toastText());

  console.log('— 离线 PWA —');
  await page.waitForTimeout(400);
  const controllerOk = await page.evaluate(() => Boolean(navigator.serviceWorker && navigator.serviceWorker.controller));
  check('页面已被 Service Worker 接管', controllerOk === true);
  offlinePhase = true;
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(700);
  check('离线刷新后页面仍可打开', (await page.title()).includes('小满待办'));
  check('离线时数据仍在（2 条导入的待办）', (await page.locator('#pending-count').innerText()) === '2', await page.locator('#pending-count').innerText());
  offlinePhase = false;
  await context.setOffline(false);

  console.log('— 响应式 —');
  await page.setViewportSize({ width: 320, height: 568 });
  await page.waitForTimeout(250);
  check('320 宽便签无横向溢出', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await page.click('.tab[data-tab="calendar"]');
  await page.waitForTimeout(300);
  check('320 宽日历无横向溢出', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await page.click('.tab[data-tab="mine"]');
  await page.waitForTimeout(300);
  check('320 宽我的无横向溢出', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(250);
  const appBox = await page.evaluate(() => {
    const app = document.querySelector('.app').getBoundingClientRect();
    return { width: Math.round(app.width), center: Math.round(app.left + app.width / 2), sw: document.documentElement.scrollWidth, iw: window.innerWidth };
  });
  check('桌面宽屏居中呈现为 540 列', appBox.width === 540 && Math.abs(appBox.center - appBox.iw / 2) <= 1 && appBox.sw <= appBox.iw + 1, JSON.stringify(appBox));

  console.log('— 控制台错误 —');
  check('全程无脚本报错', errors.length === 0, errors.slice(0, 3).join(' ; '));

  await browser.close();
  server.close();

  console.log('\n结果：' + passed + ' 项通过，' + failures.length + ' 项失败');
  if (failures.length) {
    console.log('失败列表：');
    failures.forEach((f) => console.log(' - ' + f));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('测试脚本异常：', err);
  process.exit(1);
});
