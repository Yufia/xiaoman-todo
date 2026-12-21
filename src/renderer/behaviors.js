/* 小满待办 · 桌宠动作设置（第三版） */
(function () {
  'use strict';

  const api = window.xiaoman;
  const L = api.logic;
  const { icon, escapeHtml, toast } = window.XM;
  const $ = (sel) => document.querySelector(sel);

  const els = {
    chkAuto: $('#chk-auto'),
    selInterval: $('#sel-interval'),
    autoStatus: $('#auto-status'),
    actionGrid: $('#action-grid'),
    stepList: $('#step-list'),
    addButtons: $('#add-buttons'),
    dirtyHint: $('#dirty-hint'),
    btnSave: $('#btn-save'),
    btnReset: $('#btn-reset'),
    btnRunFirst: $('#btn-run-first'),
    btnClose: $('#btn-close')
  };

  const ACTION_ICONS = {
    standing: 'actStanding',
    jumping: 'actJumping',
    playing: 'actPlaying',
    bird: 'actBird',
    wandering: 'actWandering',
    roaming: 'actRoaming'
  };

  const INTERVAL_PRESETS = [5, 8, 15, 30, 60, 120];

  let state = null;
  let draft = L.normalizeBehaviors(undefined);
  let dirty = false;
  let stepSeq = 0;

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function hydrateIcons() {
    document.querySelectorAll('[data-icon]').forEach((el) => {
      el.innerHTML = icon(el.dataset.icon, Number(el.dataset.size) || 16);
    });
  }

  function intervalLabel(sec) {
    return sec >= 60 ? `${sec / 60} 分钟` : `${sec} 秒`;
  }

  // ---------------------------------------------------------------------------
  // 渲染
  // ---------------------------------------------------------------------------
  function updateStatus() {
    if (!els.autoStatus) return;
    const parts = [];
    const enabledSteps = draft.steps.filter((s) => s.enabled !== false).length;
    if (draft.auto) {
      parts.push(`已开启 · ${enabledSteps} 个启用环节 · 每轮间隔 ${intervalLabel(draft.intervalSec)}`);
    } else {
      parts.push('已关闭 · 满满只会安静待着');
    }
    if (state && state.settings) {
      if (state.settings.quietActive) parts.push('安静模式中，休息结束后继续');
      else if (state.settings.petVisible === false) parts.push('桌宠已隐藏，显示后才会表演');
    }
    els.autoStatus.textContent = parts.join('；');
  }

  function renderAuto() {
    els.chkAuto.checked = Boolean(draft.auto);
    const presets = INTERVAL_PRESETS.slice();
    if (!presets.includes(draft.intervalSec)) presets.push(draft.intervalSec);
    presets.sort((a, b) => a - b);
    els.selInterval.innerHTML = presets
      .map((n) => `<option value="${n}"${n === draft.intervalSec ? ' selected' : ''}>${intervalLabel(n)}</option>`)
      .join('');
    updateStatus();
  }

  function renderActions() {
    const enabled = draft.enabled;
    els.actionGrid.innerHTML = L.PET_ACTIONS.map((action) => {
      const on = enabled.includes(action.id);
      const iconName = ACTION_ICONS[action.id] || 'sparkle';
      return `
        <div class="action-card${on ? ' is-on' : ''}" data-action-card="${action.id}">
          <div class="action-icon">${icon(iconName, 18)}</div>
          <div class="action-info">
            <div class="action-name">${escapeHtml(action.name)}</div>
            <div class="action-hint" title="${escapeHtml(action.hint)}">${escapeHtml(action.hint)}</div>
          </div>
          <div class="action-ops">
            <button type="button" class="btn-try" data-try-action="${action.id}" title="立刻让满满试一下「${escapeHtml(action.name)}」">试一下</button>
            <label class="tiny-check" title="${on ? '已加入「任意动作」随机池，点此移出' : '加入「任意动作」随机池'}">
              <input type="checkbox" data-enable-action="${action.id}"${on ? ' checked' : ''} aria-label="加入任意动作随机池">
              <span class="tiny-box">${icon('check', 9)}</span>
            </label>
          </div>
        </div>`;
    }).join('');
  }

  function actionSelect(index, field, current, label) {
    return `
      <label class="step-field is-grow">
        <span>${escapeHtml(label)}</span>
        <select class="select" data-step-index="${index}" data-field="${field}">
          ${L.PET_ACTIONS.map((a) => `<option value="${a.id}"${a.id === current ? ' selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}
        </select>
      </label>`;
  }

  function spotSelect(index, current) {
    return `
      <label class="step-field is-grow">
        <span>目标角落</span>
        <select class="select" data-step-index="${index}" data-field="spot">
          ${L.PET_SPOTS.map((s) => `<option value="${s.id}"${s.id === current ? ' selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}
        </select>
      </label>`;
  }

  function secondsField(index, value, label) {
    return `
      <label class="step-field is-seconds">
        <span>${escapeHtml(label || '时长（秒）')}</span>
        <input type="number" class="input" min="2" max="30" step="1" value="${value}" data-step-index="${index}" data-field="seconds" aria-label="${escapeHtml(label || '时长秒数')}">
      </label>`;
  }

  function buildEditor(step, index) {
    if (step.mode === 'random') {
      const pool = draft.enabled.length
        ? draft.enabled.map((id) => L.petActionName(id)).join('、')
        : '（还没勾选动作，请先在上面动作库里勾选）';
      return `
        <p class="step-note">从上面勾选的动作里随机挑一个；当前随机池：${escapeHtml(pool)}</p>
        ${secondsField(index, step.seconds)}`;
    }
    if (step.mode === 'single') {
      return `${actionSelect(index, 'action', step.action, '动作')}${secondsField(index, step.seconds)}`;
    }
    if (step.mode === 'pair') {
      return `
        ${actionSelect(index, 'action', step.action, '先做')}
        ${actionSelect(index, 'actionB', step.actionB, '再做')}
        ${secondsField(index, step.seconds, '每个（秒）')}`;
    }
    if (step.mode === 'spot') {
      return `
        ${actionSelect(index, 'action', step.action, '用这个动作')}
        ${spotSelect(index, step.spot)}
        ${secondsField(index, step.seconds, '时长（秒）')}
        <p class="step-note">用这个动作的姿态一路走到目标角落，到达后再停留一会儿；站立 / 走动 / 漫游会迈小碎步走过去。</p>`;
    }
    return `
      ${actionSelect(index, 'action', step.action, '用这个动作')}
      ${secondsField(index, step.seconds, '每处停（秒）')}
      <p class="step-note">从最近的角落出发，顺时针走遍四个角落，最后到屏幕中央转一圈。</p>`;
  }

  function renderSteps() {
    if (!draft.steps.length) {
      els.stepList.innerHTML = '<div class="step-empty">还没有环节～<br>点下面的「添加环节」，让满满先站一站、跳一跳，或走到屏幕的某个角落吧。</div>';
      return;
    }
    els.stepList.innerHTML = draft.steps.map((raw, index) => {
      const step = L.normalizeBehaviorStep(raw, index);
      const summary = L.describeBehaviorStep(step);
      const off = step.enabled === false;
      return `
        <div class="step-card${off ? ' is-off' : ''}" data-step-card="${escapeHtml(step.id)}" data-step-index="${index}">
          <div class="step-top">
            <span class="step-index">${index + 1}</span>
            <span class="step-summary" title="${escapeHtml(summary)}">${escapeHtml(summary)}</span>
            <div class="step-ops">
              <button type="button" class="icon-btn is-try" data-step-act="try" data-step-index="${index}" title="立刻执行这个环节">${icon('play', 10)}试一下</button>
              <button type="button" class="icon-btn" data-step-act="toggle" data-step-index="${index}" title="${off ? '启用这个环节' : '暂时停用这个环节'}" aria-label="${off ? '启用' : '停用'}">${off ? '启' : '停'}</button>
              <button type="button" class="icon-btn" data-step-act="up" data-step-index="${index}" title="上移" aria-label="上移"${index === 0 ? ' disabled' : ''}>↑</button>
              <button type="button" class="icon-btn" data-step-act="down" data-step-index="${index}" title="下移" aria-label="下移"${index === draft.steps.length - 1 ? ' disabled' : ''}>↓</button>
              <button type="button" class="icon-btn is-danger" data-step-act="del" data-step-index="${index}" title="删除这个环节" aria-label="删除">×</button>
            </div>
          </div>
          <div class="step-editor">${buildEditor(step, index)}</div>
        </div>`;
    }).join('');
  }

  function renderAddButtons() {
    els.addButtons.innerHTML = L.PET_STEP_MODES.map((mode) => `
      <button type="button" class="add-chip" data-add-mode="${mode.id}" title="${escapeHtml(mode.hint)}">
        <span class="plus-mark">＋</span>${escapeHtml(mode.name)}
      </button>`).join('');
  }

  function renderAll() {
    renderAuto();
    renderActions();
    renderSteps();
  }

  function markDirty() {
    dirty = true;
    els.dirtyHint.textContent = '有未保存的修改，点「保存并应用」后生效';
    els.dirtyHint.classList.add('is-dirty');
  }

  function markClean() {
    dirty = false;
    els.dirtyHint.textContent = '已与桌宠同步；修改后点「保存并应用」生效';
    els.dirtyHint.classList.remove('is-dirty');
  }

  // ---------------------------------------------------------------------------
  // 交互
  // ---------------------------------------------------------------------------
  async function preview(step, label) {
    const payload = { ...step, enabledPool: draft.enabled.slice() };
    const res = await api.previewBehaviorStep(payload).catch(() => null);
    if (!res || res.ok !== true) {
      const reason = res && res.reason;
      if (reason === 'quiet') {
        toast({ text: '安静模式中，等休息结束再让满满表演吧', tone: 'rose', icon: 'moon' });
      } else if (reason === 'hidden') {
        toast({ text: '桌宠现在被隐藏了，先在托盘或便签底部显示满满', tone: 'rose', icon: 'eyeOff' });
      } else {
        toast({ text: '没能让满满表演，请稍后再试', tone: 'rose' });
      }
      return;
    }
    if (label) toast({ text: `让满满试一下：${label}`, tone: 'dark', icon: 'play', duration: 1700 });
  }

  function addStep(mode) {
    if (draft.steps.length >= L.PET_MAX_STEPS) {
      toast({ text: `最多 ${L.PET_MAX_STEPS} 个环节，先删掉一些再添加吧`, tone: 'rose', icon: 'bell' });
      return;
    }
    const templates = {
      random: { mode: 'random', seconds: 5 },
      single: { mode: 'single', action: 'jumping', seconds: 4 },
      pair: { mode: 'pair', action: 'jumping', actionB: 'playing', seconds: 4 },
      spot: { mode: 'spot', action: 'wandering', spot: 'tl', seconds: 6 },
      tour: { mode: 'tour', action: 'roaming', seconds: 3 }
    };
    const base = templates[mode] || templates.random;
    stepSeq += 1;
    const step = L.normalizeBehaviorStep({
      ...base,
      id: `step-${Date.now().toString(36)}-${stepSeq}`
    }, draft.steps.length);
    draft.steps.push(step);
    markDirty();
    renderSteps();
    const cards = els.stepList.querySelectorAll('.step-card');
    const last = cards[cards.length - 1];
    if (last && last.scrollIntoView) last.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function updateStepSummary(index) {
    draft.steps[index] = L.normalizeBehaviorStep(draft.steps[index], index);
    const card = els.stepList.querySelector(`.step-card[data-step-index="${index}"]`);
    if (!card) return;
    const sum = card.querySelector('.step-summary');
    const text = L.describeBehaviorStep(draft.steps[index]);
    if (sum) {
      sum.textContent = text;
      sum.title = text;
    }
    const secInput = card.querySelector('[data-field="seconds"]');
    if (secInput) secInput.value = draft.steps[index].seconds;
  }

  async function saveDraft() {
    els.btnSave.disabled = true;
    try {
      const res = await api.saveBehaviors(draft);
      if (res && res.behaviors) draft = clone(res.behaviors);
      if (res && res.state) state = res.state;
      markClean();
      renderAll();
      toast({ text: '已保存并应用，满满会按新方案表演～', tone: 'sage', icon: 'check' });
    } catch (_) {
      toast({ text: '保存失败，请再试一次', tone: 'rose' });
    } finally {
      els.btnSave.disabled = false;
    }
  }

  function bindEvents() {
    els.chkAuto.addEventListener('change', () => {
      draft.auto = els.chkAuto.checked;
      markDirty();
      updateStatus();
    });
    els.selInterval.addEventListener('change', () => {
      draft.intervalSec = Number(els.selInterval.value);
      markDirty();
      updateStatus();
    });

    els.actionGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-try-action]');
      if (!btn) return;
      const id = btn.dataset.tryAction;
      preview({ mode: 'single', action: id, seconds: 4 }, `「${L.petActionName(id)}」`);
    });

    els.actionGrid.addEventListener('change', (e) => {
      const cb = e.target.closest('[data-enable-action]');
      if (!cb) return;
      const id = cb.dataset.enableAction;
      const set = new Set(draft.enabled);
      if (cb.checked) set.add(id);
      else set.delete(id);
      draft.enabled = L.PET_ACTIONS.map((a) => a.id).filter((x) => set.has(x));
      markDirty();
      renderActions();
      renderSteps();
      updateStatus();
    });

    els.addButtons.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-add-mode]');
      if (!btn) return;
      addStep(btn.dataset.addMode);
    });

    els.stepList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-step-act]');
      if (!btn || btn.disabled) return;
      const index = Number(btn.dataset.stepIndex);
      const act = btn.dataset.stepAct;
      if (!Number.isFinite(index) || !draft.steps[index]) return;
      if (act === 'try') {
        const step = L.normalizeBehaviorStep(draft.steps[index], index);
        preview(step, L.describeBehaviorStep(step));
      } else if (act === 'toggle') {
        draft.steps[index].enabled = draft.steps[index].enabled === false;
        markDirty();
        renderSteps();
        updateStatus();
      } else if (act === 'up' && index > 0) {
        const arr = draft.steps;
        [arr[index - 1], arr[index]] = [arr[index], arr[index - 1]];
        markDirty();
        renderSteps();
      } else if (act === 'down' && index < draft.steps.length - 1) {
        const arr = draft.steps;
        [arr[index + 1], arr[index]] = [arr[index], arr[index + 1]];
        markDirty();
        renderSteps();
      } else if (act === 'del') {
        draft.steps.splice(index, 1);
        markDirty();
        renderSteps();
        updateStatus();
      }
    });

    els.stepList.addEventListener('change', (e) => {
      const field = e.target.closest('[data-field][data-step-index]');
      if (!field) return;
      const index = Number(field.dataset.stepIndex);
      const key = field.dataset.field;
      if (!Number.isFinite(index) || !draft.steps[index]) return;
      if (key === 'seconds') {
        draft.steps[index].seconds = Number(field.value);
      } else {
        draft.steps[index][key] = field.value;
      }
      updateStepSummary(index);
      markDirty();
    });

    els.btnSave.addEventListener('click', saveDraft);

    els.btnReset.addEventListener('click', () => {
      draft = clone(L.normalizeBehaviors(undefined));
      markDirty();
      renderAll();
      toast({ text: '已填入默认方案，点「保存并应用」后生效', tone: 'sage', icon: 'repeat' });
    });

    els.btnRunFirst.addEventListener('click', () => {
      const steps = draft.steps.filter((s) => s.enabled !== false);
      const step = steps[0] || draft.steps[0];
      if (!step) {
        toast({ text: '方案里还没有环节，先添加一个吧', tone: 'rose' });
        return;
      }
      const norm = L.normalizeBehaviorStep(step, 0);
      preview(norm, L.describeBehaviorStep(norm));
    });

    els.btnClose.addEventListener('click', () => {
      api.hideWindow('behaviors');
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') api.hideWindow('behaviors');
    });
  }

  function onState(next) {
    if (!next || !next.settings) return;
    state = next;
    document.body.dataset.skin = L.normalizeSkin(next.settings.activeSkin);
    if (!dirty) {
      const incoming = L.normalizeBehaviors(next.settings.petBehaviors);
      if (JSON.stringify(incoming) !== JSON.stringify(draft)) {
        draft = clone(incoming);
        renderAll();
      } else {
        updateStatus();
      }
    } else {
      updateStatus();
    }
  }

  async function init() {
    hydrateIcons();
    bindEvents();
    renderAddButtons();
    let loaded = null;
    try {
      loaded = await api.getState();
    } catch (_) { /* 使用默认方案 */ }
    if (loaded && loaded.settings) {
      state = loaded;
      document.body.dataset.skin = L.normalizeSkin(loaded.settings.activeSkin);
      draft = clone(L.normalizeBehaviors(loaded.settings.petBehaviors));
    }
    renderAll();
    markClean();
    api.onState(onState);
  }

  init();
})();
