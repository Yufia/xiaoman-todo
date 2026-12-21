'use strict';

/**
 * 小满待办 · 端到端走查
 * 覆盖：桌宠到点提醒（队列、完成、稍后 10 分钟）、悬浮工具条、安静 30 分钟与恢复、
 * 隐藏/重新显示桌宠、工具条打开便签/日历、皮肤切换、第三版桌宠动作（动作库、方案编排、
 * 两个动作、任意池、走到角落、自动轮换、安静/拖动中断）、数据持久化与重启恢复。
 *
 * 运行：npm run test:e2e
 */

const { _electron: electron } = require('playwright-core');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const crypto = require('node:crypto');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];

function check(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === undefined ? '' : `  -> ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
}

async function waitFor(fn, timeout, label, interval) {
  const step = interval || 150;
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try {
      last = await fn();
      if (last) return last;
    } catch (err) {
      last = `ERR ${err.message}`;
    }
    await sleep(step);
  }
  throw new Error(`waitFor 超时：${label}（最后结果 ${JSON.stringify(last)}）`);
}

function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function buildFixture(nowMs) {
  const iso = (ms) => new Date(ms).toISOString();
  const today = dateKey(new Date(nowMs));
  const base = (over) => ({
    id: crypto.randomUUID(),
    title: '',
    note: '',
    date: today,
    time: null,
    basePriority: 0,
    remindMode: 'at',
    remindAt: null,
    lastNotifiedAt: null,
    completed: false,
    completedAt: null,
    originalDate: null,
    createdAt: iso(nowMs),
    updatedAt: iso(nowMs),
    ...over
  });
  const tasks = [
    base({
      id: 'e2e-report',
      title: '把周报发给组长',
      note: '附上本周的进度截图。',
      basePriority: 3,
      remindAt: iso(nowMs + 5000)
    }),
    base({
      id: 'e2e-quote',
      title: '回复客户关于报价的邮件',
      basePriority: 0,
      remindAt: iso(nowMs + 5000)
    }),
    base({
      id: 'e2e-desk',
      title: '整理一下桌面文件',
      basePriority: 0,
      remindAt: iso(nowMs + 20000)
    }),
    base({
      id: 'e2e-water',
      title: '喝够八杯水',
      remindMode: 'none',
      completed: true,
      completedAt: iso(nowMs - 60000),
      lastNotifiedAt: null
    })
  ];
  return {
    version: 1,
    tasks,
    settings: {
      petVisible: true,
      noteAlwaysOnTop: true,
      calendarAlwaysOnTop: false,
      launchAtLogin: false,
      sound: false,
      quietUntil: null,
      petPosition: null,
      noteBounds: null,
      calendarBounds: null,
      petGreeted: true,
      activeSkin: 'default',
      petBehaviors: {
        auto: false,
        intervalSec: 5,
        enabled: ['standing', 'jumping', 'playing', 'bird'],
        steps: [
          { id: 'e2e-step-jump', mode: 'single', action: 'jumping', actionB: 'playing', spot: 'tl', seconds: 3, enabled: true }
        ]
      }
    },
    meta: { createdAt: iso(nowMs), seeded: false, e2e: true }
  };
}

function hookConsole(app, sink) {
  app.on('window', (p) => {
    p.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') sink.push(`[${p.url().split('/').pop()}] ${m.type()}: ${m.text()}`);
    });
    p.on('pageerror', (e) => sink.push(`[${p.url().split('/').pop()}] PAGEERROR: ${e.message}`));
  });
}

async function grabWindows(app) {
  let note = null;
  let pet = null;
  for (let i = 0; i < 40 && !(note && pet); i += 1) {
    await sleep(250);
    const ws = app.windows();
    note = note || ws.find((p) => /note\.html/.test(p.url()));
    pet = pet || ws.find((p) => /pet\.html/.test(p.url()));
  }
  return { note, pet };
}

const petSnapshot = (pet) => pet.evaluate(() => {
  const b = document.querySelector('#bubble');
  const card = b.querySelector('.bubble-card');
  const stage = document.querySelector('#stage');
  const tb = document.querySelector('#toolbar');
  const badge = b.querySelector('.prio-badge');
  return {
    show: b.classList.contains('is-show'),
    card: card ? card.className.replace('bubble-card', '').trim() : null,
    title: b.querySelector('.rem-title') ? b.querySelector('.rem-title').textContent : null,
    speech: b.querySelector('.speech-text') ? b.querySelector('.speech-text').textContent : null,
    tag: b.querySelector('.rem-tag') ? b.querySelector('.rem-tag').textContent.trim() : null,
    badge: badge ? badge.textContent : null,
    meta: b.querySelector('.rem-meta') ? b.querySelector('.rem-meta').textContent : null,
    alert: stage.classList.contains('is-alert'),
    quiet: stage.classList.contains('is-quiet'),
    interactive: stage.classList.contains('is-interactive'),
    toolbarOpacity: Number(getComputedStyle(tb).opacity),
    hearts: document.querySelectorAll('.fx-heart').length,
    quietTitle: document.querySelector('#btn-quiet').title
  };
});

const taskById = async (note, id) => {
  const state = await note.evaluate(() => window.xiaoman.getState());
  return state.tasks.find((t) => t.id === id);
};

async function main() {
  const root = path.resolve(__dirname, '..');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaoman-e2e-'));
  const dataFile = path.join(tmpDir, 'xiaoman-data.json');
  const outDir = path.join(root, 'screenshots', 'e2e');
  fs.mkdirSync(outDir, { recursive: true });

  const startedAt = Date.now();
  fs.writeFileSync(dataFile, JSON.stringify(buildFixture(startedAt), null, 2), 'utf8');

  const env = {
    ...process.env,
    XIAOMAN_DATA_DIR: tmpDir,
    XIAOMAN_DATA_FILE: dataFile,
    XIAOMAN_NO_NATIVE_NOTIFY: '1',
    XIAOMAN_E2E: '1'
  };
  const logs = [];

  const app = await electron.launch({ args: [root], cwd: root, env });
  hookConsole(app, logs);

  const { note, pet } = await grabWindows(app);
  if (!note || !pet) throw new Error(`窗口未就绪：note=${Boolean(note)} pet=${Boolean(pet)}`);

  // 悬停桌宠工具条上的按钮：重新取坐标并等待进入可交互状态，避免过渡动画导致的点击落空
  const hoverTool = async (act) => {
    for (let i = 0; i < 16; i += 1) {
      const box = await pet.locator(`#toolbar [data-act="${act}"]`).boundingBox().catch(() => null);
      if (box) {
        await pet.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await sleep(140);
        const ready = await pet.evaluate(() => document.querySelector('#stage').classList.contains('is-interactive'));
        if (ready) { await sleep(180); return true; }
      }
    }
    return false;
  };
  const clickTool = async (act) => {
    const ok = await hoverTool(act);
    if (!ok) throw new Error(`工具条按钮不可交互：${act}`);
    const box = await pet.locator(`#toolbar [data-act="${act}"]`).boundingBox();
    await pet.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await sleep(130);
    await pet.click(`#toolbar [data-act="${act}"]`);
  };
  await waitFor(() => pet.evaluate(() => document.readyState === 'complete' && Boolean(document.querySelector('#pet-wrap'))), 10000, '桌宠页面就绪');
  console.log(`launch -> windows ready in ${Date.now() - startedAt}ms`);
  await pet.screenshot({ path: path.join(outDir, 'pet_idle.png'), omitBackground: true });

  // -------------------------------------------------------------------------
  // 1. 两件事同时到点：桌宠按队列逐个提醒
  // -------------------------------------------------------------------------
  await waitFor(async () => {
    const s = await petSnapshot(pet);
    return s.show && s.card === 'reminder' && s.title === '把周报发给组长' ? s : null;
  }, 20000, '第一件待办的提醒气泡', 120);
  await sleep(260);
  const rem1 = await petSnapshot(pet);
  check('到点后桌宠弹出提醒气泡', rem1.show && rem1.card === 'reminder' && rem1.title === '把周报发给组长', rem1.title);
  check('提醒气泡显示“到点提醒”与生效优先级', rem1.tag === '到点提醒' && rem1.badge === '重要且紧急', `${rem1.tag} / ${rem1.badge} / ${rem1.meta}`);
  check('提醒时桌宠进入蹦跳举手状态', rem1.alert === true);
  await pet.screenshot({ path: path.join(outDir, 'pet_reminder.png'), omitBackground: true });
  await note.screenshot({ path: path.join(outDir, 'note_reminder.png'), omitBackground: true });
  const noteToast = await note.evaluate(() => {
    const t = document.querySelector('.toast');
    return t ? t.innerText.replace(/\s+/g, ' ').trim() : null;
  });
  check('便签同步弹出到点提醒提示（带“完成”行动按钮）', Boolean(noteToast && noteToast.includes('到点提醒：把周报发给组长') && noteToast.includes('完成')), noteToast);

  // 点“完成”
  await pet.click('.rem-btn.done');
  await sleep(320);
  const afterDone = await petSnapshot(pet);
  const reportAfterDone = await taskById(note, 'e2e-report');
  check('点“完成”后待办被标记完成', reportAfterDone && reportAfterDone.completed === true, reportAfterDone && reportAfterDone.completedAt);
  check('桌宠播放爱心特效并夸奖', afterDone.hearts > 0 && afterDone.speech === '完成啦！真棒～', `hearts=${afterDone.hearts} speech=${afterDone.speech}`);
  await pet.screenshot({ path: path.join(outDir, 'pet_celebrate.png'), omitBackground: true });

  // 队列中的第二件事自动接上
  await waitFor(async () => {
    const s = await petSnapshot(pet);
    return s.show && s.card === 'reminder' && s.title === '回复客户关于报价的邮件' ? s : null;
  }, 8000, '队列中第二件待办的提醒', 120);
  await sleep(240);
  const rem2 = await petSnapshot(pet);
  check('队列中的第二件提醒自动接着出现', rem2.alert === true && rem2.title === '回复客户关于报价的邮件', `${rem2.title} / ${rem2.badge} / ${rem2.meta}`);
  await pet.screenshot({ path: path.join(outDir, 'pet_reminder2.png'), omitBackground: true });

  // 点“稍后 10 分钟”
  const beforeSnooze = Date.now();
  await pet.click('.rem-btn.ghost');
  await sleep(420);
  const afterSnooze = await petSnapshot(pet);
  const quoteAfterSnooze = await taskById(note, 'e2e-quote');
  const snoozeDelta = (Date.parse(quoteAfterSnooze.remindAt) - beforeSnooze) / 60000;
  check('点“稍后 10 分钟”后提醒时间被推迟约 10 分钟', snoozeDelta > 9.5 && snoozeDelta < 10.5 && quoteAfterSnooze.lastNotifiedAt === null, `+${snoozeDelta.toFixed(2)} 分钟`);
  check('桌宠回应新的提醒时间', Boolean(afterSnooze.speech && afterSnooze.speech.includes('我再来叫你')), afterSnooze.speech);
  check('稍后之后桌宠恢复平静', afterSnooze.alert === false);
  await pet.screenshot({ path: path.join(outDir, 'pet_snooze.png'), omitBackground: true });

  // -------------------------------------------------------------------------
  // 2. 悬浮工具条：鼠标靠近桌宠右侧才出现，可点击
  // -------------------------------------------------------------------------
  const hoveredToolbar = await hoverTool('quiet');
  const hover = await petSnapshot(pet);
  check('鼠标移到工具条区域时工具条显现并变为可交互', hover.interactive === true && hover.toolbarOpacity > 0.9, `interactive=${hover.interactive} opacity=${hover.toolbarOpacity}`);
  await pet.screenshot({ path: path.join(outDir, 'pet_toolbar.png'), omitBackground: true });
  const ignoreState = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => /pet\.html/.test(x.webContents.getURL()));
    return w ? { visible: w.isVisible(), bounds: w.getBounds() } : null;
  });
  console.log('pet window:', JSON.stringify(ignoreState));

  // -------------------------------------------------------------------------
  // 3. 安静 30 分钟：期间到点的提醒不打扰，也不进入气泡队列
  // -------------------------------------------------------------------------
  await pet.click('#btn-quiet');
  await sleep(450);
  const quietSnap = await petSnapshot(pet);
  const quietState = await note.evaluate(() => window.xiaoman.getState());
  check('开启安静模式后桌宠闭眼打盹并说明', quietSnap.quiet === true && Boolean(quietSnap.speech && quietSnap.speech.includes('安静一会儿')), quietSnap.speech);
  check('安静模式状态写入设置（约 30 分钟）', quietState.settings.quietActive === true && quietState.settings.quietUntil != null, quietState.settings.quietUntil);
  check('安静模式下按钮变为“恢复提醒”', quietSnap.quietTitle === '恢复提醒', quietSnap.quietTitle);
  await sleep(1300);
  await pet.screenshot({ path: path.join(outDir, 'pet_quiet.png'), omitBackground: true });

  const deskTask = await taskById(note, 'e2e-desk');
  const deskDueIn = Date.parse(deskTask.remindAt) - Date.now();
  if (deskDueIn > 0) await sleep(deskDueIn + 2600);
  const quietNow = await petSnapshot(pet);
  const deskAfterDue = await taskById(note, 'e2e-desk');
  check('安静期间到点的提醒被静默跳过（已记录触发但未弹出）', Boolean(deskAfterDue.lastNotifiedAt) && deskAfterDue.completed === false, deskAfterDue.lastNotifiedAt);
  check('安静期间桌宠不会弹出提醒气泡', quietNow.card !== 'reminder' && quietNow.alert === false && quietNow.quiet === true, `card=${quietNow.card}`);

  // 恢复提醒
  await hoverTool('quiet');
  await pet.click('#btn-quiet');
  await sleep(500);
  const restored = await petSnapshot(pet);
  const restoredState = await note.evaluate(() => window.xiaoman.getState());
  check('恢复提醒后桌宠睁眼并打招呼', restored.quiet === false && Boolean(restored.speech && restored.speech.includes('休息好啦')), restored.speech);
  check('安静模式已清除', restoredState.settings.quietActive === false && restoredState.settings.quietUntil === null);
  await pet.screenshot({ path: path.join(outDir, 'pet_restored.png'), omitBackground: true });

  await sleep(1400);
  const afterRestore = await petSnapshot(pet);
  check('恢复后不会补弹安静期间被跳过的提醒', afterRestore.card !== 'reminder' && afterRestore.alert === false, `card=${afterRestore.card}`);

  // -------------------------------------------------------------------------
  // 4. 工具条：隐藏桌宠、重新显示、打开便签与日历
  // -------------------------------------------------------------------------
  await clickTool('hide');
  await sleep(420);
  const petVisAfterHide = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => /pet\.html/.test(x.webContents.getURL()));
    return w ? w.isVisible() : null;
  });
  const stateAfterHide = await note.evaluate(() => window.xiaoman.getState());
  check('工具条“隐藏桌宠”生效且写入设置', petVisAfterHide === false && stateAfterHide.settings.petVisible === false, `visible=${petVisAfterHide} setting=${stateAfterHide.settings.petVisible}`);

  await note.evaluate(() => window.xiaoman.setPetVisible(true));
  await sleep(650);
  const petVisAfterShow = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => /pet\.html/.test(x.webContents.getURL()));
    return w ? w.isVisible() : null;
  });
  const shownSnap = await petSnapshot(pet);
  check('重新显示桌宠后它会打招呼', petVisAfterShow === true && Boolean(shownSnap.speech && shownSnap.speech.includes('我回来啦')), shownSnap.speech);
  await pet.screenshot({ path: path.join(outDir, 'pet_back.png'), omitBackground: true });

  // 隐藏便签，再用桌宠工具条把它叫出来
  await note.evaluate(() => window.xiaoman.hideWindow('note'));
  await sleep(350);
  await hoverTool('quiet');
  const actSnap = await petSnapshot(pet);
  check('重新显示后工具条仍可唤出', actSnap.interactive === true, `opacity=${actSnap.toolbarOpacity}`);
  await clickTool('note');
  await sleep(450);
  const noteVis = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => /note\.html/.test(x.webContents.getURL()));
    return w ? w.isVisible() : null;
  });
  check('桌宠工具条可以重新打开便签', noteVis === true);

  await clickTool('calendar');
  let cal = null;
  for (let i = 0; i < 30 && !cal; i += 1) {
    await sleep(250);
    cal = app.windows().find((p) => /calendar\.html/.test(p.url()));
  }
  check('桌宠工具条可以打开日历', Boolean(cal));
  if (cal) {
    await sleep(600);
    const calInfo = await cal.evaluate(() => ({
      month: document.querySelector('#month-title') ? document.querySelector('#month-title').textContent.replace(/\s+/g, ' ').trim() : null,
      cells: document.querySelectorAll('.day-cell').length,
      sideDay: document.querySelector('#side-day') ? document.querySelector('#side-day').textContent : null,
      sideList: document.querySelector('#side-list') ? document.querySelector('#side-list').innerText.replace(/\s+/g, ' ').slice(0, 120) : null
    }));
    check('日历窗口正常渲染当月网格', calInfo.cells >= 35 && Boolean(calInfo.month), calInfo);
    await cal.screenshot({ path: path.join(outDir, 'calendar_today.png'), omitBackground: true });
  }

  // -------------------------------------------------------------------------
  // 4.5 皮肤：便签弹层、桌宠面板、三窗口同步与持久化
  // -------------------------------------------------------------------------
  await note.click('#btn-skin');
  await sleep(350);
  const popOpen = await note.evaluate(() => {
    const p = document.querySelector('#skin-pop');
    return {
      open: !p.hidden,
      count: p.querySelectorAll('[data-skin-opt]').length,
      current: p.querySelector('.skin-opt.is-active') ? p.querySelector('.skin-opt.is-active').dataset.skinOpt : null
    };
  });
  check('便签右上角可打开皮肤弹层（4 款皮肤）', popOpen.open && popOpen.count === 4 && popOpen.current === 'default', popOpen);
  await note.screenshot({ path: path.join(outDir, 'note_skin_pop.png'), omitBackground: true });
  await note.click('#skin-pop [data-skin-opt="spring"]');
  await sleep(600);
  const springState = await note.evaluate(async () => {
    const s = await window.xiaoman.getState();
    return { active: document.body.dataset.skin, setting: s.settings.activeSkin };
  });
  check('选择春节皮肤后便签立即换肤并写入设置', springState.active === 'spring' && springState.setting === 'spring', springState);
  await note.keyboard.press('Escape');
  await sleep(250);
  const popClosed = await note.evaluate(() => document.querySelector('#skin-pop').hidden);
  check('Esc 可关闭皮肤弹层', popClosed === true);

  for (const skin of ['winter', 'goat']) {
    await pet.evaluate((id) => window.xiaoman.setSkin(id), skin);
    await sleep(650);
    const sync = {
      note: await note.evaluate(() => document.body.dataset.skin),
      pet: await pet.evaluate(() => document.body.dataset.skin),
      cal: cal ? await cal.evaluate(() => document.body.dataset.skin) : null
    };
    check(`切换「${skin}」后便签 / 日历 / 桌宠三窗口同步换肤`, sync.note === skin && sync.pet === skin && sync.cal === skin, sync);
    await note.screenshot({ path: path.join(outDir, `note_skin_${skin}.png`), omitBackground: true });
    await pet.screenshot({ path: path.join(outDir, `pet_skin_${skin}.png`), omitBackground: true });
  }

  await clickTool('skin');
  await sleep(400);
  const skinPanel = await pet.evaluate(() => {
    const p = document.querySelector('#skin-panel');
    const r = p.getBoundingClientRect();
    return {
      open: !p.hidden,
      count: p.querySelectorAll('[data-skin-opt]').length,
      active: p.querySelector('.skin-opt.is-active') ? p.querySelector('.skin-opt.is-active').dataset.skinOpt : null,
      inView: r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
    };
  });
  check('桌宠工具条可打开皮肤面板并在窗口内完整显示', skinPanel.open && skinPanel.count === 4 && skinPanel.active === 'goat' && skinPanel.inView, skinPanel);
  await pet.screenshot({ path: path.join(outDir, 'pet_skin_panel.png'), omitBackground: true });
  const winterOpt = await pet.locator('#skin-strip [data-skin-opt="winter"]').boundingBox();
  await pet.mouse.move(winterOpt.x + winterOpt.width / 2, winterOpt.y + winterOpt.height / 2);
  await sleep(150);
  await pet.click('#skin-strip [data-skin-opt="winter"]');
  await sleep(650);
  const afterStrip = await pet.evaluate(() => ({
    skin: document.body.dataset.skin,
    active: document.querySelector('#skin-strip .skin-opt.is-active') ? document.querySelector('#skin-strip .skin-opt.is-active').dataset.skinOpt : null
  }));
  check('桌宠面板里点选冬天立即生效', afterStrip.skin === 'winter' && afterStrip.active === 'winter', afterStrip);
  await pet.screenshot({ path: path.join(outDir, 'pet_skin_winter_panel.png'), omitBackground: true });
  await pet.click('#skin-panel-close');
  await sleep(350);
  const panelClosed = await pet.evaluate(() => document.querySelector('#skin-panel').hidden);
  check('皮肤面板可关闭', panelClosed === true);
  await pet.evaluate(() => window.xiaoman.setSkin('winter'));

  // -------------------------------------------------------------------------
  // 4.6 第三版：桌宠动作设置（动作库 / 任意与组合 / 走到角落 / 自动轮换 / 中断）
  // -------------------------------------------------------------------------
  await clickTool('behaviors');
  let beh = null;
  for (let i = 0; i < 30 && !beh; i += 1) {
    await sleep(200);
    beh = app.windows().find((p) => /behaviors\.html/.test(p.url()));
  }
  check('桌宠工具条可打开动作设置窗口', Boolean(beh));
  if (beh) {
    await sleep(700);
    const behUi = await beh.evaluate(() => {
      const body = document.querySelector('.beh-body');
      return {
        skin: document.body.dataset.skin,
        actions: document.querySelectorAll('.action-card').length,
        enabled: [...document.querySelectorAll('.action-card.is-on')].map((x) => x.dataset.actionCard),
        steps: document.querySelectorAll('.step-card').length,
        addModes: [...document.querySelectorAll('.add-chip')].map((x) => x.dataset.addMode),
        auto: document.querySelector('#chk-auto').checked,
        summary: document.querySelector('.step-summary') ? document.querySelector('.step-summary').textContent : null,
        noOverflowX: body.scrollWidth <= body.clientWidth + 1
      };
    });
    check('动作设置：6 个动作、5 种添加模式、默认读取方案并同步皮肤', behUi.actions === 6 && behUi.addModes.join(',') === 'random,single,pair,spot,tour' && behUi.steps === 1 && behUi.summary === '跳跃 · 3 秒' && behUi.auto === false && behUi.skin === 'winter' && behUi.noOverflowX, behUi);

    // 动作库「试一下」跳跃
    await beh.click('[data-try-action="jumping"]');
    const jumpAct = await waitFor(async () => {
      const v = await pet.evaluate(() => ({ action: document.querySelector('#stage').dataset.action, cls: document.querySelector('#stage').className }));
      return v.action === 'jumping' && v.cls.includes('act-jumping') ? v : null;
    }, 4000, '试一下跳跃');
    check('动作库「试一下」立即让满满原地跳跃', jumpAct.action === 'jumping' && jumpAct.cls.includes('act-jumping'), jumpAct);
    await sleep(650);
    await pet.screenshot({ path: path.join(outDir, 'pet_action_jumping.png'), omitBackground: true });

    // 面板「试一下」嬉闹（毛线球出现）
    await beh.click('[data-try-action="playing"]');
    const playAct = await waitFor(async () => {
      const v = await pet.evaluate(() => ({
        action: document.querySelector('#stage').dataset.action,
        yarn: getComputedStyle(document.querySelector('.prop-yarn')).display
      }));
      return v.action === 'playing' && v.yarn !== 'none' ? v : null;
    }, 4000, '试一下嬉闹');
    check('试一下「嬉闹」：动作切换并出现毛线球道具', playAct.action === 'playing' && playAct.yarn === 'block', playAct);
    await sleep(650);
    await pet.screenshot({ path: path.join(outDir, 'pet_action_playing.png'), omitBackground: true });

    // 试一下「捕鸟」
    await beh.click('[data-try-action="bird"]');
    const birdAct = await waitFor(async () => {
      const v = await pet.evaluate(() => ({
        action: document.querySelector('#stage').dataset.action,
        bird: getComputedStyle(document.querySelector('.prop-bird')).display
      }));
      return v.action === 'bird' && v.bird !== 'none' ? v : null;
    }, 4000, '试一下捕鸟');
    check('试一下「捕鸟」：动作切换并出现小鸟道具', birdAct.action === 'bird' && birdAct.bird === 'block', birdAct);
    await sleep(1500);
    await pet.screenshot({ path: path.join(outDir, 'pet_action_bird.png'), omitBackground: true });

    // 两个动作串联：先跳跃，再嬉闹
    await note.evaluate(() => window.xiaoman.previewBehaviorStep({ mode: 'pair', action: 'jumping', actionB: 'playing', seconds: 2 }));
    const pairA = await waitFor(async () => {
      const v = await pet.evaluate(() => document.querySelector('#stage').dataset.action);
      return v === 'jumping' ? v : null;
    }, 3000, '两动作·先跳跃');
    const pairB = await waitFor(async () => {
      const v = await pet.evaluate(() => document.querySelector('#stage').dataset.action);
      return v === 'playing' ? v : null;
    }, 5000, '两动作·再嬉闹');
    check('「两个动作」依次执行：先跳跃再嬉闹', pairA === 'jumping' && pairB === 'playing', `${pairA} → ${pairB}`);

    // 任意动作：只在指定随机池里抽（池中仅捕鸟）
    await note.evaluate(() => window.xiaoman.previewBehaviorStep({ mode: 'random', seconds: 2, enabledPool: ['bird'] }));
    const poolPick = await waitFor(async () => {
      const v = await pet.evaluate(() => document.querySelector('#stage').dataset.action);
      return v === 'bird' ? v : null;
    }, 4000, '任意动作抽中随机池里的捕鸟');
    check('「任意动作」从勾选的随机池里随机抽取（池中只有捕鸟）', poolPick === 'bird', poolPick);

    // 添加「动作 → 角落」环节并试一下：以区域走动走到左上角
    await beh.click('[data-add-mode="spot"]');
    await sleep(300);
    const added = await beh.evaluate(() => ({
      steps: document.querySelectorAll('.step-card').length,
      lastSummary: [...document.querySelectorAll('.step-summary')].pop().textContent,
      fields: [...document.querySelectorAll('.step-card:last-child [data-field]')].map((el) => `${el.dataset.field}:${el.value}`)
    }));
    check('添加「动作 → 角落」环节：默认以区域走动走到左上角', added.steps === 2 && added.lastSummary.includes('区域走动') && added.lastSummary.includes('左上角') && added.fields.join(',') === 'action:wandering,spot:tl,seconds:6', added);

    const infoBeforeMove = await pet.evaluate(() => window.xiaoman.getPetMoveInfo());
    await beh.click('.step-card:last-child [data-step-act="try"]');
    const walkAct = await waitFor(async () => {
      const v = await pet.evaluate(() => ({
        action: document.querySelector('#stage').dataset.action,
        cls: document.querySelector('#stage').className,
        face: document.querySelector('#pet-wrap').classList.contains('face-left')
      }));
      return v.action === 'wandering' && v.cls.includes('act-walking') ? v : null;
    }, 3000, '以走动出发');
    check('「以某动作走到角落」开始执行：进入走动姿态并朝左出发', walkAct.action === 'wandering' && walkAct.cls.includes('act-walking') && walkAct.face === true, walkAct);
    await sleep(600);
    await pet.screenshot({ path: path.join(outDir, 'pet_action_walking.png'), omitBackground: true });
    const arrived = await waitFor(async () => {
      const info = await pet.evaluate(() => window.xiaoman.getPetMoveInfo());
      return info.bounds.x === info.spots.tl.x && info.bounds.y === info.spots.tl.y ? info : null;
    }, 8000, '走到左上角');
    check('满满以走动走到左上角并停在目标位置', arrived.bounds.x === arrived.spots.tl.x && arrived.bounds.y === arrived.spots.tl.y && (arrived.bounds.x !== infoBeforeMove.bounds.x || arrived.bounds.y !== infoBeforeMove.bounds.y), { before: infoBeforeMove.bounds, after: arrived.bounds, target: arrived.spots.tl });
    await sleep(350);
    await pet.screenshot({ path: path.join(outDir, 'pet_action_spot_tl.png'), omitBackground: true });

    // 添加「某一个动作」环节，改成捕鸟，检查摘要实时更新
    await beh.click('[data-add-mode="single"]');
    await sleep(250);
    await beh.selectOption('select[data-step-index="2"][data-field="action"]', 'bird');
    await sleep(200);
    const edited = await beh.evaluate(() => ({
      steps: document.querySelectorAll('.step-card').length,
      summary: document.querySelector('.step-card[data-step-index="2"] .step-summary').textContent,
      birdSelected: document.querySelector('select[data-step-index="2"][data-field="action"]').value
    }));
    check('新增「某一个动作」并改成捕鸟：摘要同步更新', edited.steps === 3 && edited.summary === '捕鸟 · 4 秒' && edited.birdSelected === 'bird', edited);

    // 开启自动轮换 + 间隔 5 秒并保存
    await beh.click('.switch');
    await beh.selectOption('#sel-interval', '5');
    await sleep(200);
    await beh.click('#btn-save');
    await sleep(900);
    const savedBeh = await note.evaluate(async () => {
      const s = await window.xiaoman.getState();
      return s.settings.petBehaviors;
    });
    check('保存并应用：自动轮换开启、新环节写入设置', savedBeh.auto === true && savedBeh.intervalSec === 5 && savedBeh.steps.length === 3 && savedBeh.steps[2].mode === 'single' && savedBeh.steps[2].action === 'bird', savedBeh);
    const autoAct = await waitFor(async () => {
      const v = await pet.evaluate(() => ({ action: document.querySelector('#stage').dataset.action, cls: document.querySelector('#stage').className }));
      return v.action === 'jumping' && v.cls.includes('act-jumping') ? v : null;
    }, 12000, '自动轮换执行第一个环节');
    check('自动轮换按方案自动开始表演（第一个环节：跳跃）', autoAct.action === 'jumping', autoAct);

    // 运行中开启安静模式：动作立即让路并停下
    await note.evaluate(() => window.xiaoman.quiet(30));
    await sleep(450);
    const interrupted = await pet.evaluate(() => ({
      action: document.querySelector('#stage').dataset.action,
      cls: document.querySelector('#stage').className,
      quiet: document.querySelector('#stage').classList.contains('is-quiet')
    }));
    check('动作进行中开启安静模式：动作立即停止、道具隐藏并进入打盹', interrupted.action === 'idle' && interrupted.quiet === true && !/act-(jumping|playing|bird|walking|standing)/.test(interrupted.cls), interrupted);
    const posA = (await pet.evaluate(() => window.xiaoman.getPetMoveInfo())).bounds;
    await sleep(600);
    const posB = (await pet.evaluate(() => window.xiaoman.getPetMoveInfo())).bounds;
    check('安静模式下桌宠窗口保持静止', posA.x === posB.x && posA.y === posB.y, `${posA.x},${posA.y} -> ${posB.x},${posB.y}`);
    await note.evaluate(() => window.xiaoman.clearQuiet());
    await sleep(900);

    // 再次关闭自动轮换并保存
    await beh.click('.switch');
    await sleep(200);
    await beh.click('#btn-save');
    await sleep(3400);
    const behFinal = await beh.evaluate(() => ({
      auto: document.querySelector('#chk-auto').checked,
      steps: document.querySelectorAll('.step-card').length,
      dirty: document.querySelector('#dirty-hint').classList.contains('is-dirty'),
      addChips: document.querySelectorAll('.add-chip').length
    }));
    const stateFinal = await note.evaluate(async () => (await window.xiaoman.getState()).settings.petBehaviors);
    check('关闭自动轮换再保存：设置同步且界面无未保存标记', behFinal.auto === false && stateFinal.auto === false && behFinal.steps === 3 && behFinal.dirty === false && stateFinal.steps.length === 3, { behFinal, stateFinal });

    // 移动过程中被手动挪动窗口：立即让路停下，不和拖动抢位置
    await note.evaluate(() => window.xiaoman.previewBehaviorStep({ mode: 'spot', action: 'wandering', spot: 'br', seconds: 5 }));
    const dragStart = await waitFor(async () => {
      const v = await pet.evaluate(() => ({ action: document.querySelector('#stage').dataset.action, cls: document.querySelector('#stage').className }));
      return v.action === 'wandering' && v.cls.includes('act-walking') ? v : null;
    }, 3000, '拖动测试·出发');
    check('准备拖动测试：以走动前往右下角', dragStart.action === 'wandering' && dragStart.cls.includes('act-walking'), dragStart);
    await sleep(260);
    const posDrag = await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => /pet\.html/.test(x.webContents.getURL()));
      const [x, y] = w.getPosition();
      w.setPosition(x + 130, y + 36, false);
      return { x: x + 130, y: y + 36 };
    });
    await sleep(750);
    const afterDrag = await pet.evaluate(() => ({ action: document.querySelector('#stage').dataset.action, cls: document.querySelector('#stage').className }));
    const dragPos1 = (await pet.evaluate(() => window.xiaoman.getPetMoveInfo())).bounds;
    await sleep(500);
    const dragPos2 = (await pet.evaluate(() => window.xiaoman.getPetMoveInfo())).bounds;
    const dragSaved = await note.evaluate(async () => (await window.xiaoman.getState()).settings.petPosition);
    check('窗口被手动挪动时自动动作立即让路并停下，不会和拖动抢位置',
      afterDrag.action === 'idle' && !/act-(walking|jumping|playing|bird|standing)/.test(afterDrag.cls) &&
      dragPos1.x === dragPos2.x && dragPos1.y === dragPos2.y &&
      Math.abs(dragPos1.x - posDrag.x) <= 2 && Math.abs(dragPos1.y - posDrag.y) <= 2 &&
      Boolean(dragSaved) && Math.abs(dragSaved.x - dragPos1.x) <= 2 && Math.abs(dragSaved.y - dragPos1.y) <= 2,
      { posDrag, dragPos1, dragPos2, dragSaved, afterDrag });

    await beh.evaluate(() => { const b = document.querySelector('.beh-body'); if (b) b.scrollTop = 0; });
    await sleep(250);
    await beh.screenshot({ path: path.join(outDir, 'behaviors_window.png'), omitBackground: true });

    // 关闭按钮收起窗口
    await beh.click('#btn-close');
    await sleep(350);
    const behVis = await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => /behaviors\.html/.test(x.webContents.getURL()));
      return w ? w.isVisible() : null;
    });
    check('动作设置窗口可收起到托盘', behVis === false, `visible=${behVis}`);
  }

  // 关闭前把便签滚动到顶部拍一张收尾图
  await note.evaluate(() => { const l = document.querySelector('#pending-list'); if (l) l.scrollTop = 0; });
  await sleep(300);
  await note.screenshot({ path: path.join(outDir, 'note_after_reminders.png'), omitBackground: true });

  // -------------------------------------------------------------------------
  // 5. 退出并检查持久化
  // -------------------------------------------------------------------------
  await app.close();
  await sleep(500);
  const saved = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  const savedById = (id) => saved.tasks.find((t) => t.id === id);
  check('退出后数据已落盘：完成的待办保持完成', savedById('e2e-report').completed === true);
  const savedQuote = savedById('e2e-quote');
  check('退出后数据已落盘：稍后提醒的时间仍在未来', Date.parse(savedQuote.remindAt) > Date.now() + 8 * 60000, savedQuote.remindAt);
  check('退出后数据已落盘：安静期间跳过的提醒不会重复触发', Boolean(savedById('e2e-desk').lastNotifiedAt) && savedById('e2e-desk').completed === false);
  check('退出后设置已落盘：安静模式已解除、桌宠可见', saved.settings.quietUntil === null && saved.settings.petVisible === true, saved.settings.quietUntil);
  check('退出后设置已落盘：皮肤保持为冬天', saved.settings.activeSkin === 'winter', saved.settings.activeSkin);
  const savedBeh = saved.settings.petBehaviors;
  check('退出后设置已落盘：桌宠动作方案保留（3 个环节 / 自动关闭 / 含捕鸟）',
    Boolean(savedBeh) && savedBeh.auto === false && savedBeh.steps.length === 3 && savedBeh.steps[2].action === 'bird' && savedBeh.steps[1].mode === 'spot' && savedBeh.steps[1].spot === 'tl',
    savedBeh && { auto: savedBeh.auto, steps: savedBeh.steps.length, last: savedBeh.steps[2] });

  // -------------------------------------------------------------------------
  // 6. 重新启动：界面从磁盘恢复
  // -------------------------------------------------------------------------
  const app2 = await electron.launch({ args: [root], cwd: root, env });
  hookConsole(app2, logs);
  const second = await grabWindows(app2);
  if (!second.note) throw new Error('重启后便签窗口未出现');
  await waitFor(() => second.note.evaluate(() => document.readyState === 'complete' && document.querySelectorAll('#pending-list .task, #done-list .task').length > 0), 10000, '重启后便签渲染');
  await sleep(700);
  const reopen = await second.note.evaluate(() => ({
    pending: [...document.querySelectorAll('#pending-list .task')].map((c) => c.querySelector('.task-title').textContent),
    done: [...document.querySelectorAll('#done-list .task')].map((c) => c.querySelector('.task-title').textContent),
    progress: document.querySelector('#progress-label') ? document.querySelector('#progress-label').textContent.replace(/\s+/g, ' ').trim() : null
  }));
  check('重启后未完成待办恢复（含稍后提醒的那件）', reopen.pending.includes('回复客户关于报价的邮件') && reopen.pending.includes('整理一下桌面文件') && !reopen.pending.includes('把周报发给组长'), reopen.pending);
  check('重启后已完成的待办留在已完成区', reopen.done.includes('把周报发给组长') && reopen.done.includes('喝够八杯水'), reopen.done);
  const recal = second.pet ? await petSnapshot(second.pet) : null;
  check('重启后桌宠正常出现且没有误报提醒', Boolean(second.pet) && recal && recal.card !== 'reminder' && recal.quiet === false, recal && recal.card);
  const restartSkin = {
    note: await second.note.evaluate(() => document.body.dataset.skin),
    pet: second.pet ? await second.pet.evaluate(() => document.body.dataset.skin) : null
  };
  check('重启后皮肤从磁盘恢复为冬天', restartSkin.note === 'winter' && restartSkin.pet === 'winter', restartSkin);
  const restartBeh = await second.note.evaluate(async () => (await window.xiaoman.getState()).settings.petBehaviors);
  check('重启后桌宠动作方案从磁盘恢复', restartBeh.steps.length === 3 && restartBeh.steps[2].action === 'bird' && restartBeh.auto === false && restartBeh.intervalSec === 5, { auto: restartBeh.auto, interval: restartBeh.intervalSec, steps: restartBeh.steps.length });
  if (second.pet) await second.pet.screenshot({ path: path.join(outDir, 'pet_restart.png'), omitBackground: true });
  await second.note.screenshot({ path: path.join(outDir, 'note_restart.png'), omitBackground: true });
  await app2.close();

  console.log('\n控制台错误/警告：', logs.length ? `\n${logs.join('\n')}` : '无');
  const failed = results.filter((r) => !r.ok);
  console.log(`\nE2E 结果：${results.length - failed.length} 通过 / ${failed.length} 失败`);
  if (failed.length) {
    for (const f of failed) console.log(`  - ${f.name}: ${JSON.stringify(f.detail)}`);
    process.exitCode = 1;
  }
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) { /* ignore */ }
}

main().catch((err) => {
  console.error('E2E 异常：', err);
  process.exit(1);
});
