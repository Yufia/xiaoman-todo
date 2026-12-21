/* 小满待办 · 桌宠「满满」 */
(function () {
  'use strict';

  const api = window.xiaoman;
  const L = api.logic;
  const { icon, escapeHtml } = window.XM;
  const $ = (sel) => document.querySelector(sel);

  const stage = $('#stage');
  const bubble = $('#bubble');
  const toolbar = $('#toolbar');
  const petWrap = $('#pet-wrap');
  const fxLayer = $('#fx');
  const btnQuiet = $('#btn-quiet');
  const btnSkin = $('#btn-skin');
  const skinPanel = $('#skin-panel');
  const skinStrip = $('#skin-strip');
  const skinPanelClose = $('#skin-panel-close');

  const firstRun = new URLSearchParams(window.location.search).get('first') === '1';

  let state = null;
  let soundEnabled = true;
  let quietActive = false;
  let firstState = true;
  let ignoring = true;
  let reminderQueue = [];
  let currentReminder = null;
  let bubbleMode = 'none';
  let speechTimer = null;
  let nextTimer = null;
  let audioCtx = null;

  // ---------------------------------------------------------------------------
  // 图标
  // ---------------------------------------------------------------------------
  function hydrateIcons() {
    document.querySelectorAll('[data-icon]').forEach((el) => {
      el.innerHTML = icon(el.dataset.icon, Number(el.dataset.size) || 16);
    });
  }

  // ---------------------------------------------------------------------------
  // 鼠标穿透：只有桌宠、气泡和悬浮工具条可点击
  // ---------------------------------------------------------------------------
  function within(rect, x, y, pad) {
    const p = pad || 0;
    return x >= rect.left - p && x <= rect.right + p && y >= rect.top - p && y <= rect.bottom + p;
  }

  function isInteractiveAt(x, y) {
    if (skinPanel && !skinPanel.hidden) {
      const sr = skinPanel.getBoundingClientRect();
      if (within(sr, x, y, 4)) return true;
    }
    if (bubble.classList.contains('is-show')) {
      const br = bubble.getBoundingClientRect();
      if (within(br, x, y, 3)) return true;
    }
    const pr = petWrap.getBoundingClientRect();
    if (within(pr, x, y, -4)) return true;
    // 悬浮工具条位于桌宠右侧的留白区，指针移过去时也要保持可点击
    const tr = toolbar.getBoundingClientRect();
    if (within(tr, x, y, 3)) return true;
    return false;
  }

  function setIgnoring(next) {
    if (next === ignoring) return;
    ignoring = next;
    stage.classList.toggle('is-interactive', !ignoring);
    api.setPetIgnore(ignoring);
  }

  function onPointerMove(e) {
    const shouldIgnore = !isInteractiveAt(e.clientX, e.clientY);
    setIgnoring(shouldIgnore);
  }

  function releasePointer() {
    setIgnoring(true);
  }

  // ---------------------------------------------------------------------------
  // 气泡
  // ---------------------------------------------------------------------------
  function clearSpeechTimer() {
    if (speechTimer) {
      clearTimeout(speechTimer);
      speechTimer = null;
    }
  }

  function clearNextTimer() {
    if (nextTimer) {
      clearTimeout(nextTimer);
      nextTimer = null;
    }
  }

  function showBubble() {
    bubble.classList.add('is-show');
  }

  function hideBubble() {
    bubble.classList.remove('is-show');
  }

  function showSpeech(text, duration, force) {
    if (quietActive && !force) return;
    clearSpeechTimer();
    bubbleMode = 'speech';
    bubble.innerHTML = `<div class="bubble-card speech"><p class="speech-text">${escapeHtml(text)}</p></div>`;
    showBubble();
    if (duration > 0) {
      speechTimer = setTimeout(() => {
        speechTimer = null;
        if (bubbleMode === 'speech') {
          hideBubble();
          bubbleMode = 'none';
        }
      }, duration);
    }
  }

  function renderReminderBubble(evt) {
    const task = evt.task;
    const p = evt.priority || L.getPriority(task, Date.now());
    const now = Date.now();
    const today = L.toDateKey(new Date(now));
    let meta = L.describeDeadline(task, now);
    if (task.date && task.date < today) meta += ' · 已顺延';
    bubble.innerHTML = `
      <div class="bubble-card reminder">
        <div class="rem-head">
          <span class="rem-tag">${icon('bell', 13)}到点提醒</span>
          <span class="prio-badge prio-${p.level}">${escapeHtml(p.label)}</span>
        </div>
        <div class="rem-title">${escapeHtml(task.title)}</div>
        <div class="rem-meta">${escapeHtml(meta)}</div>
        <div class="rem-actions">
          <button type="button" class="rem-btn ghost" data-rem="snooze">稍后 10 分钟</button>
          <button type="button" class="rem-btn done" data-rem="done">${icon('check', 12)}完成</button>
        </div>
      </div>`;
  }

  // ---------------------------------------------------------------------------
  // 换肤面板
  // ---------------------------------------------------------------------------
  function renderSkinStrip() {
    if (!skinStrip) return;
    const current = L.normalizeSkin(state && state.settings && state.settings.activeSkin);
    skinStrip.innerHTML = window.XM.skinOptions(L.SKINS, current, false);
  }

  function openSkinPanel() {
    if (!skinPanel) return;
    renderSkinStrip();
    if (currentReminder) {
      hideBubble();
    } else {
      clearSpeechTimer();
      if (bubbleMode === 'speech') {
        hideBubble();
        bubbleMode = 'none';
      }
    }
    skinPanel.hidden = false;
    if (btnSkin) btnSkin.classList.add('is-active');
  }

  function closeSkinPanel() {
    if (!skinPanel || skinPanel.hidden) return;
    skinPanel.hidden = true;
    if (btnSkin) btnSkin.classList.remove('is-active');
    if (currentReminder) {
      renderReminderBubble(currentReminder);
      showBubble();
    }
  }

  // ---------------------------------------------------------------------------
  // 第三版：桌宠动作与自动轮换
  // ---------------------------------------------------------------------------
  const ACT_VISUAL_CLASSES = ['act-standing', 'act-jumping', 'act-playing', 'act-bird', 'act-walking'];
  let currentRun = null;
  let autoTimer = null;
  let autoCursor = 0;
  let lastRandomAction = null;
  let behaviorsKey = '';

  function getBehaviorsNow() {
    return L.normalizeBehaviors(state && state.settings ? state.settings.petBehaviors : undefined);
  }

  function clearAutoTimer() {
    if (autoTimer) {
      clearTimeout(autoTimer);
      autoTimer = null;
    }
  }

  function clearActionVisual() {
    ACT_VISUAL_CLASSES.forEach((cls) => stage.classList.remove(cls));
    stage.dataset.action = 'idle';
    petWrap.classList.remove('face-left');
  }

  function applyActionVisual(actionId, visual) {
    ACT_VISUAL_CLASSES.forEach((cls) => stage.classList.remove(cls));
    stage.dataset.action = actionId;
    stage.classList.add(`act-${visual}`);
  }

  function makeRun(meta) {
    const run = { aborted: false, timers: new Set(), moving: false, dragPaused: false, meta: meta || {} };
    currentRun = run;
    return run;
  }

  function waitRun(run, ms) {
    return new Promise((resolve) => {
      if (!run || run.aborted) {
        resolve(false);
        return;
      }
      const timer = setTimeout(() => {
        run.timers.delete(timer);
        resolve(!run.aborted);
      }, ms);
      run.timers.add(timer);
    });
  }

  function stopRunMotion(run) {
    if (!run) return;
    run.aborted = true;
    for (const timer of run.timers) clearTimeout(timer);
    run.timers.clear();
    if (run.moving) {
      run.moving = false;
      try { api.petMoveStop(); } catch (_) { /* ignore */ }
    }
  }

  function interruptAction() {
    clearAutoTimer();
    const run = currentRun;
    currentRun = null;
    if (run) stopRunMotion(run);
    clearActionVisual();
    return Boolean(run);
  }

  async function moveRun(run, payload) {
    if (run.aborted) return { cancelled: true };
    run.moving = true;
    let res;
    try {
      res = await api.petMoveTo(payload);
    } catch (_) {
      res = { ok: false, cancelled: true, reason: 'error' };
    }
    run.moving = false;
    if (run.aborted) return { cancelled: true };
    if (res && res.cancelled && res.reason === 'drag') run.dragPaused = true;
    return res || { ok: true };
  }

  async function travelTo(run, actionId, spot, dwellSec, speed) {
    if (run.aborted) return false;
    const info = await api.getPetMoveInfo().catch(() => null);
    if (!info) return false;
    const target = info.spots && info.spots[spot];
    if (!target) return false;
    const cur = info.bounds;
    const dx = target.x - cur.x;
    if (Math.abs(dx) > 2) petWrap.classList.toggle('face-left', dx < 0);
    const visual = actionId === 'standing' || actionId === 'wandering' || actionId === 'roaming' ? 'walking' : actionId;
    applyActionVisual(actionId, visual);
    const dist = Math.abs(dx) + Math.abs(target.y - cur.y);
    const moveMs = Math.min(3600, Math.max(650, Math.round(dist / (speed || 0.34))));
    const res = await moveRun(run, { spot, durationMs: moveMs });
    if (run.aborted) return false;
    if (res && res.cancelled) return false;
    applyActionVisual(actionId, visual === 'walking' ? 'standing' : visual);
    const totalMs = Math.max(1200, Math.round((Number(dwellSec) || 3) * 1000));
    return waitRun(run, Math.max(400, totalMs - moveMs));
  }

  async function performWandering(run, seconds) {
    const info = await api.getPetMoveInfo().catch(() => null);
    if (!info) return;
    const base = info.bounds;
    const start = Date.now();
    const limit = Math.max(2000, Math.round((Number(seconds) || 5) * 1000));
    const offsets = [-72, 144, -72];
    let idx = 0;
    while (!run.aborted && Date.now() - start < limit) {
      const dx = offsets[idx % offsets.length];
      idx += 1;
      petWrap.classList.toggle('face-left', dx < 0);
      applyActionVisual('wandering', 'walking');
      const res = await moveRun(run, { dx, durationMs: 820 });
      if (run.aborted || (res && res.cancelled)) return;
      applyActionVisual('wandering', 'standing');
      if (!(await waitRun(run, 200))) return;
    }
    if (run.aborted) return;
    const now = await api.getPetMoveInfo().catch(() => null);
    if (!now) return;
    if (Math.abs(now.bounds.x - base.x) + Math.abs(now.bounds.y - base.y) > 2) {
      petWrap.classList.toggle('face-left', base.x < now.bounds.x);
      applyActionVisual('wandering', 'walking');
      await moveRun(run, { dx: base.x - now.bounds.x, dy: base.y - now.bounds.y, durationMs: 760 });
    }
  }

  function tourOrder(bounds, spots) {
    const corners = ['tl', 'tr', 'br', 'bl'];
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < corners.length; i += 1) {
      const s = spots[corners[i]];
      if (!s) continue;
      const d = Math.abs(s.x - bounds.x) + Math.abs(s.y - bounds.y);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return corners.slice(best).concat(corners.slice(0, best)).concat(['center']);
  }

  async function performTour(run, actionId, dwellSec, speed) {
    const info = await api.getPetMoveInfo().catch(() => null);
    if (!info) return;
    const order = tourOrder(info.bounds, info.spots || {});
    for (const spot of order) {
      if (run.aborted) return;
      const ok = await travelTo(run, actionId, spot, dwellSec, speed);
      if (!ok || run.aborted) return;
    }
  }

  async function performAction(run, actionId, seconds) {
    if (run.aborted) return;
    if (actionId === 'wandering') {
      await performWandering(run, seconds);
      return;
    }
    if (actionId === 'roaming') {
      await performTour(run, 'roaming', 0.9, 0.38);
      return;
    }
    applyActionVisual(actionId, actionId);
    const ms = Math.max(1200, Math.round((Number(seconds) || 4) * 1000));
    await waitRun(run, ms);
  }

  async function executeStep(rawStep, behaviors, meta) {
    const step = L.normalizeBehaviorStep(rawStep, 0);
    const run = makeRun(meta);
    try {
      if (step.mode === 'random') {
        const action = L.pickRandomAction(behaviors.enabled, lastRandomAction);
        lastRandomAction = action;
        await performAction(run, action, step.seconds);
      } else if (step.mode === 'single') {
        await performAction(run, step.action, step.seconds);
      } else if (step.mode === 'pair') {
        await performAction(run, step.action, step.seconds);
        if (!run.aborted) await performAction(run, step.actionB, step.seconds);
      } else if (step.mode === 'spot') {
        await travelTo(run, step.action, step.spot, step.seconds, 0.34);
      } else if (step.mode === 'tour') {
        await performTour(run, step.action, step.seconds, 0.34);
      }
    } finally {
      if (currentRun === run) {
        currentRun = null;
        clearActionVisual();
      }
    }
    return run;
  }

  function canAutoRun() {
    if (!state || quietActive || currentReminder || document.hidden) return false;
    const behaviors = getBehaviorsNow();
    return behaviors.auto && behaviors.steps.some((item) => item.enabled !== false);
  }

  function scheduleAuto(delayMs) {
    clearAutoTimer();
    if (!canAutoRun()) return;
    const behaviors = getBehaviorsNow();
    const delay = delayMs != null ? delayMs : behaviors.intervalSec * 1000;
    autoTimer = setTimeout(() => {
      autoTimer = null;
      runAutoCycle();
    }, Math.max(500, delay));
  }

  async function runAutoCycle() {
    if (!canAutoRun() || currentRun) return;
    const behaviors = getBehaviorsNow();
    const steps = behaviors.steps.filter((item) => item.enabled !== false);
    if (!steps.length) return;
    if (autoCursor >= steps.length) autoCursor = 0;
    const step = steps[autoCursor];
    autoCursor = (autoCursor + 1) % steps.length;
    const run = await executeStep(step, behaviors, { source: 'auto' });
    if (!state || quietActive || currentReminder || document.hidden) return;
    const latest = getBehaviorsNow();
    if (run && run.dragPaused) scheduleAuto(Math.max(12000, latest.intervalSec * 1000));
    else scheduleAuto();
  }

  async function previewStep(rawStep, poolOverride) {
    if (quietActive || currentReminder) return;
    const step = L.normalizeBehaviorStep(rawStep, 0);
    let behaviors = getBehaviorsNow();
    if (Array.isArray(poolOverride)) behaviors = L.normalizeBehaviors({ ...behaviors, enabled: poolOverride });
    interruptAction();
    const run = await executeStep(step, behaviors, { source: 'preview' });
    if (!state || quietActive || currentReminder || document.hidden) return;
    const latest = getBehaviorsNow();
    if (run && run.dragPaused) scheduleAuto(Math.max(12000, latest.intervalSec * 1000));
    else scheduleAuto(Math.max(1600, latest.intervalSec * 1000));
  }

  // ---------------------------------------------------------------------------
  // 提醒队列与音效
  // ---------------------------------------------------------------------------
  function playChime() {
    if (!soundEnabled) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const t0 = audioCtx.currentTime + 0.03;
      const notes = [
        [880.0, 0],
        [1174.66, 0.17],
        [1318.51, 0.34]
      ];
      for (const [freq, offset] of notes) {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0 + offset);
        gain.gain.setValueAtTime(0.0001, t0 + offset);
        gain.gain.exponentialRampToValueAtTime(0.07, t0 + offset + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.62);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(t0 + offset);
        osc.stop(t0 + offset + 0.68);
      }
    } catch (_) { /* 音频不可用时静音 */ }
  }

  function celebrate() {
    const colors = ['#E27C67', '#E8B25E', '#6FA28D', '#DD8B79', '#7FAE94', '#E27C67'];
    for (let i = 0; i < 6; i += 1) {
      const heart = document.createElement('span');
      heart.className = 'fx-heart';
      heart.style.color = colors[i % colors.length];
      heart.style.setProperty('--dx', `${Math.round(Math.random() * 124 - 62)}px`);
      heart.style.setProperty('--dy', `${Math.round(-46 - Math.random() * 54)}px`);
      heart.style.setProperty('--sc', (0.8 + Math.random() * 0.55).toFixed(2));
      heart.style.setProperty('--rot', `${Math.round(-28 + Math.random() * 56)}deg`);
      heart.style.animationDelay = `${(i * 0.045).toFixed(2)}s`;
      heart.innerHTML = icon('heart', 12 + Math.floor(Math.random() * 6));
      fxLayer.appendChild(heart);
      setTimeout(() => heart.remove(), 1400);
    }
  }

  function scheduleNext(ms) {
    clearNextTimer();
    nextTimer = setTimeout(() => {
      nextTimer = null;
      processQueue();
    }, ms);
  }

  function processQueue() {
    if (quietActive || currentReminder) return;
    const next = reminderQueue.shift();
    if (!next) {
      scheduleAuto(1600);
      return;
    }
    closeSkinPanel();
    clearNextTimer();
    clearSpeechTimer();
    currentReminder = next;
    bubbleMode = 'reminder';
    interruptAction();
    stage.classList.add('is-alert');
    renderReminderBubble(next);
    showBubble();
    playChime();
  }

  function enqueueReminder(evt) {
    if (!evt || !evt.task || quietActive) return;
    reminderQueue.push(evt);
    processQueue();
  }

  async function resolveReminder(action) {
    const cur = currentReminder;
    if (!cur) return;
    const taskId = cur.task.id;
    const taskTitle = cur.task.title;
    bubble.querySelectorAll('.rem-btn').forEach((btn) => { btn.disabled = true; });
    currentReminder = null;
    stage.classList.remove('is-alert');
    try {
      if (action === 'done') {
        await api.toggleTask(taskId, true);
        celebrate();
        showSpeech('完成啦！真棒～', 1700);
        scheduleNext(1750);
      } else {
        const res = await api.snoozeTask(taskId, 10);
        const until = res && res.until ? new Date(res.until) : new Date(Date.now() + 10 * 60 * 1000);
        showSpeech(`好，${L.formatTime24(until)} 我再来叫你～`, 1900);
        scheduleNext(1950);
      }
    } catch (_) {
      currentReminder = cur;
      bubbleMode = 'reminder';
      stage.classList.add('is-alert');
      renderReminderBubble(cur);
      const meta = bubble.querySelector('.rem-meta');
      if (meta) meta.textContent = '操作没有成功，请再试一次';
      showBubble();
    }
  }

  // ---------------------------------------------------------------------------
  // 状态同步
  // ---------------------------------------------------------------------------
  function updateQuietButton() {
    btnQuiet.innerHTML = icon(quietActive ? 'sun' : 'moon', quietActive ? 16 : 15);
    btnQuiet.classList.toggle('is-active', quietActive);
    btnQuiet.title = quietActive ? '恢复提醒' : '安静 30 分钟';
    btnQuiet.setAttribute('aria-label', btnQuiet.title);
  }

  function applyState(next) {
    if (!next || !next.settings) return;
    state = next;
    const skin = L.normalizeSkin(next.settings.activeSkin);
    document.body.dataset.skin = skin;
    if (skinPanel && !skinPanel.hidden) {
      const active = skinStrip.querySelector('.skin-opt.is-active');
      if (!active || active.dataset.skinOpt !== skin) renderSkinStrip();
    }
    soundEnabled = next.settings.sound !== false;
    const wasQuiet = quietActive;
    quietActive = Boolean(next.settings.quietActive);
    stage.classList.toggle('is-quiet', quietActive);
    updateQuietButton();

    if (quietActive) {
      if (!wasQuiet) {
        interruptAction();
        closeSkinPanel();
        clearSpeechTimer();
        clearNextTimer();
        reminderQueue = [];
        currentReminder = null;
        stage.classList.remove('is-alert');
        bubbleMode = 'none';
        hideBubble();
        if (!firstState) {
          showSpeech('好，我先安静一会儿，30 分钟后见～', 2800, true);
        }
      }
      firstState = false;
      return;
    }

    if (wasQuiet && !firstState) {
      showSpeech('休息好啦，我们继续吧～', 2800);
      scheduleAuto(2400);
    }

    const behaviors = getBehaviorsNow();
    const nextBehKey = JSON.stringify(behaviors);
    if (nextBehKey !== behaviorsKey) {
      const hadKey = behaviorsKey !== '';
      behaviorsKey = nextBehKey;
      autoCursor = 0;
      if (hadKey) {
        if (currentRun && currentRun.meta && currentRun.meta.source === 'auto') interruptAction();
        if (!currentRun && !quietActive && !currentReminder && !document.hidden) scheduleAuto(1500);
      }
    }

    if (currentReminder) {
      const live = state.tasks.find((t) => t.id === currentReminder.task.id);
      if (!live || live.completed) {
        const wasCompleted = Boolean(live && live.completed);
        currentReminder = null;
        stage.classList.remove('is-alert');
        if (wasCompleted) {
          celebrate();
          showSpeech('这件事已经完成啦，真棒～', 1700);
        } else {
          showSpeech('这件事已经不在清单里啦～', 1500);
        }
        scheduleNext(1750);
      }
    }

    firstState = false;
  }

  // ---------------------------------------------------------------------------
  // UI 事件
  // ---------------------------------------------------------------------------
  function bindEvents() {
    hydrateIcons();
    updateQuietButton();

    window.addEventListener('mousemove', onPointerMove);
    document.addEventListener('mouseleave', releasePointer);
    window.addEventListener('blur', releasePointer);

    bubble.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rem]');
      if (!btn || btn.disabled) return;
      resolveReminder(btn.dataset.rem);
    });

    toolbar.addEventListener('click', async (e) => {
      const btn = e.target.closest('.tool-btn');
      if (!btn) return;
      const act = btn.dataset.act;
      try {
        if (act === 'note') await api.openNote();
        else if (act === 'calendar') await api.openCalendar();
        else if (act === 'behaviors') await api.openBehaviors();
        else if (act === 'skin') {
          if (skinPanel.hidden) openSkinPanel();
          else closeSkinPanel();
        } else if (act === 'quiet') {
          if (quietActive) await api.clearQuiet();
          else await api.quiet(30);
        } else if (act === 'hide') {
          interruptAction();
          await api.setPetVisible(false);
        }
      } catch (_) { /* ignore */ }
    });

    if (skinPanel) {
      skinPanel.addEventListener('click', async (e) => {
        if (skinPanelClose && (e.target === skinPanelClose || skinPanelClose.contains(e.target))) {
          closeSkinPanel();
          return;
        }
        const opt = e.target.closest('[data-skin-opt]');
        if (!opt) return;
        const id = opt.dataset.skinOpt;
        if (!state || L.normalizeSkin(state.settings.activeSkin) === id) return;
        try {
          await api.setSkin(id);
        } catch (_) { /* ignore */ }
      });
    }

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && skinPanel && !skinPanel.hidden) closeSkinPanel();
    });

    api.onState(applyState);
    api.onReminder(enqueueReminder);
    api.onPlayStep((payload) => {
      const step = payload && payload.step ? payload.step : payload;
      const pool = payload && Array.isArray(payload.enabled) ? payload.enabled : null;
      previewStep(step, pool);
    });
    api.onUserMoved(() => {
      interruptAction();
      scheduleAuto(12000);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) interruptAction();
      else scheduleAuto(2400);
    });

    api.onPetShown(() => {
      // 主进程重新显示桌宠时会恢复点击穿透，这里同步本地状态
      ignoring = true;
      stage.classList.remove('is-interactive');
      closeSkinPanel();
      if (!quietActive) showSpeech('我回来啦～', 2000);
      scheduleAuto(2600);
    });
  }

  async function init() {
    bindEvents();
    let loaded = false;
    try {
      const s = await api.getState();
      applyState(s);
      loaded = true;
    } catch (err) {
      console.error('桌宠初始化失败', err);
    }
    if (!quietActive && bubbleMode === 'none' && !currentReminder && reminderQueue.length === 0) {
      if (firstRun) {
        showSpeech('嗨，我是满满！把鼠标放到我身上，可以打开便签、日历和我的动作设置；到点我会来提醒你哦。', 7200);
      } else {
        showSpeech(loaded ? '我来啦～今天也一起把小事做好吧。' : '嗨，我是满满～', 4200);
      }
    }
    clearActionVisual();
    scheduleAuto(firstRun ? 9500 : 6800);
  }

  init();
})();
