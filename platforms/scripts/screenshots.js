#!/usr/bin/env node
'use strict';

/**
 * 重新生成 3.5.0 全平台版 README 截图（390×844 @2x，真实页面 + 演示数据）。
 * 用法：NODE_PATH=<repo>/node_modules node platforms/scripts/screenshots.js
 * 输出：screenshots/final/26-mobile-note.png … 31-mobile-spring.png
 */

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..', '..');
const WEB = path.join(ROOT, 'platforms', 'web');
const OUT = path.join(ROOT, 'screenshots', 'final');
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

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const file = path.join(WEB, p);
      if (!file.startsWith(WEB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404); res.end('not found'); return;
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function pad(n) { return String(n).padStart(2, '0'); }
function key(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function nowHM() {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

(async () => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'zh-CN' });
  const page = await ctx.newPage();
  page.on('pageerror', (err) => console.log('[pageerror]', err.message));
  await page.goto(base, { waitUntil: 'networkidle' });

  const nowIso = new Date().toISOString();
  const seed = {
    version: 1,
    settings: { skin: 'default', notify: false },
    fired: [],
    tasks: [
      { id: 'a', title: '把年度总结的提纲列出来', note: '先写三个重点：产品、增长、复盘', basePriority: 3, date: key(0), time: '18:00', remindMode: 'at', completed: false, createdAt: nowIso, updatedAt: nowIso },
      { id: 'b', title: '整理周一开会的材料', note: '', basePriority: 2, date: key(0), time: null, remindMode: 'morning', completed: false, createdAt: nowIso, updatedAt: nowIso },
      { id: 'c', title: '预约周末的牙齿复查', note: '上次医生说半年复查一次', basePriority: 2, date: key(5), time: '10:30', remindMode: '15m', completed: false, createdAt: nowIso, updatedAt: nowIso },
      { id: 'd', title: '把书桌收拾干净', note: '', basePriority: 1, date: null, time: null, remindMode: 'none', completed: false, createdAt: nowIso, updatedAt: nowIso },
      { id: 'e', title: '给阳台的绿萝浇水', note: '', basePriority: 0, date: null, time: null, remindMode: 'none', completed: false, createdAt: nowIso, updatedAt: nowIso },
      { id: 'f', title: '回复设计稿的修改意见', note: '', basePriority: 2, date: key(-1), time: null, remindMode: 'prev20', completed: false, createdAt: nowIso, updatedAt: nowIso },
      { id: 'g', title: '买牛奶和面包', note: '', basePriority: 0, date: key(0), time: null, remindMode: 'none', completed: true, completedAt: nowIso, createdAt: nowIso, updatedAt: nowIso }
    ]
  };
  await page.evaluate((s) => localStorage.setItem('xiaoman.mobile.v1', JSON.stringify(s)), seed);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '26-mobile-note.png') });

  await page.click('.tab[data-tab="calendar"]');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '27-mobile-calendar.png') });

  await page.click('.tab[data-tab="mine"]');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '28-mobile-mine.png') });

  await page.click('.tab[data-tab="note"]');
  await page.waitForTimeout(350);
  await page.click('#fab');
  await page.waitForTimeout(400);
  await page.fill('#tm-title', '周五下班前把周报发出去');
  await page.fill('#tm-note', '写清楚本周进展、下周计划和需要协调的事');
  await page.fill('#tm-time', '17:30');
  await page.dispatchEvent('#tm-time', 'change');
  await page.waitForTimeout(150);
  await page.selectOption('#tm-remind', '30m');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, '29-mobile-sheet.png') });
  await page.click('.sheet-head .icon-btn');
  await page.waitForTimeout(300);

  // 注入一条此刻到点的提醒并触发，拍提醒卡片
  await page.evaluate((hm) => {
    const s = JSON.parse(localStorage.getItem('xiaoman.mobile.v1'));
    const now = new Date().toISOString();
    s.tasks.push({
      id: 'rem-1', title: '喝一杯水，起来走一走', note: '久坐超过两小时啦', basePriority: 2,
      date: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`,
      time: hm, remindMode: 'at', completed: false, createdAt: now, updatedAt: now
    });
    localStorage.setItem('xiaoman.mobile.v1', JSON.stringify(s));
  }, nowHM());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await page.evaluate(() => window.XiaomanMobile.checkReminders());
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '30-mobile-reminder.png') });
  await page.click('[data-action="rem-dismiss"]');
  await page.waitForTimeout(300);

  // 春节皮肤：用独立的干净上下文，避免上一轮的提醒卡片与 toast 入镜
  const springCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'zh-CN' });
  const springPage = await springCtx.newPage();
  const springSeed = JSON.parse(JSON.stringify(seed));
  springSeed.settings.skin = 'spring';
  await springPage.goto(base, { waitUntil: 'networkidle' });
  await springPage.evaluate((s) => localStorage.setItem('xiaoman.mobile.v1', JSON.stringify(s)), springSeed);
  await springPage.reload({ waitUntil: 'networkidle' });
  await springPage.waitForTimeout(600);
  await springPage.screenshot({ path: path.join(OUT, '31-mobile-spring.png') });
  await springCtx.close();

  console.log('截图已输出到 screenshots/final/26…31');
  await browser.close();
  server.close();
})().catch((err) => { console.error(err); process.exit(1); });
