/* 小满待办 · 任务编辑弹窗（便签与日历共用） */
(function () {
  'use strict';

  const api = window.xiaoman;
  const { icon, escapeHtml } = window.XM;

  function createTaskModal(options) {
    const opts = options || {};
    const notify = opts.notify || function () {};
    const onSaved = opts.onSaved || function () {};

    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.id = 'task-modal';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = `
      <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="tm-heading">
        <div class="modal-head">
          <div class="modal-title" id="tm-heading"></div>
          <button type="button" class="modal-close" data-action="close" aria-label="关闭">${icon('x', 15)}</button>
        </div>
        <div class="field">
          <div class="field-label"><span>要做的事</span><span class="hint">必填</span></div>
          <input type="text" id="tm-title" class="input" maxlength="120" placeholder="写下具体要做的事…" autocomplete="off">
        </div>
        <div class="field">
          <div class="field-label"><span>备注</span><span class="hint">可选</span></div>
          <textarea id="tm-note" class="textarea" maxlength="1000" placeholder="补充一点细节，之后不用再回想…"></textarea>
        </div>
        <div class="field-row">
          <div class="field">
            <div class="field-label"><span>日期</span><button type="button" class="inline-clear" data-action="clear-date">不设日期</button></div>
            <input type="date" id="tm-date" class="input">
          </div>
          <div class="field">
            <div class="field-label"><span>截止时间</span><button type="button" class="inline-clear" data-action="clear-time">全天</button></div>
            <input type="time" id="tm-time" class="input" step="300">
          </div>
        </div>
        <div class="field">
          <div class="field-label"><span>基础重要程度</span><span class="hint">设有时限后会自动升级</span></div>
          <div class="prio-grid" id="tm-prio"></div>
        </div>
        <div class="rule-hint" id="tm-rule"></div>
        <div class="field">
          <div class="field-label"><span>提醒我</span><span class="hint" id="tm-remind-sub"></span></div>
          <select id="tm-remind" class="select"></select>
          <div class="reminder-hint" id="tm-remind-hint"></div>
        </div>
        <div class="modal-foot">
          <div class="left">
            <button type="button" class="btn-text is-danger" id="tm-delete">删除</button>
            <button type="button" class="btn-text" id="tm-postpone">${icon('repeat', 13)} 顺延到明天</button>
          </div>
          <div class="spacer"></div>
          <button type="button" class="btn btn-ghost" data-action="cancel">取消</button>
          <button type="button" class="btn btn-primary" id="tm-save">保存</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    const els = {
      heading: overlay.querySelector('#tm-heading'),
      title: overlay.querySelector('#tm-title'),
      note: overlay.querySelector('#tm-note'),
      date: overlay.querySelector('#tm-date'),
      time: overlay.querySelector('#tm-time'),
      prio: overlay.querySelector('#tm-prio'),
      rule: overlay.querySelector('#tm-rule'),
      remind: overlay.querySelector('#tm-remind'),
      remindSub: overlay.querySelector('#tm-remind-sub'),
      remindHint: overlay.querySelector('#tm-remind-hint'),
      del: overlay.querySelector('#tm-delete'),
      postpone: overlay.querySelector('#tm-postpone'),
      save: overlay.querySelector('#tm-save'),
      clearDate: overlay.querySelector('[data-action="clear-date"]'),
      clearTime: overlay.querySelector('[data-action="clear-time"]')
    };

    let mode = 'create';
    let editTask = null;
    let draft = null;
    let remindTouched = false;
    let deleteArmed = false;
    let deleteTimer = null;
    let isOpen = false;

    function todayKey() {
      return api.logic.toDateKey(new Date());
    }

    function isTimedMode(modeValue) {
      return ['at', '5m', '15m', '30m', '1h', '1d'].includes(modeValue);
    }

    function buildPriorityOptions() {
      els.prio.innerHTML = api.logic.PRIORITY_ORDER.map((level) => {
        const p = api.logic.PRIORITIES[level];
        return `
          <button type="button" class="prio-opt prio-${level}" data-prio="${level}">
            <span class="dot"></span>
            <span class="txt"><b>${p.label}</b><small>${p.short}</small></span>
          </button>
        `;
      }).join('');
    }
    buildPriorityOptions();

    function resetDeleteState() {
      deleteArmed = false;
      if (deleteTimer) {
        clearTimeout(deleteTimer);
        deleteTimer = null;
      }
      els.del.textContent = '删除';
      els.del.classList.remove('is-confirm');
    }

    function updatePrioritySelection() {
      els.prio.querySelectorAll('.prio-opt').forEach((btn) => {
        btn.classList.toggle('is-active', Number(btn.dataset.prio) === draft.basePriority);
      });
    }

    function refreshReminderControl() {
      const hasDate = Boolean(draft.date);
      const hasTime = hasDate && Boolean(draft.time);
      const options = api.logic.reminderOptions(hasDate, hasTime);
      if (!options.some((o) => o.value === draft.remindMode)) {
        draft.remindMode = api.logic.normalizeRemindMode(draft.remindMode, hasTime);
      }
      if (!options.some((o) => o.value === draft.remindMode)) draft.remindMode = 'none';
      els.remind.innerHTML = options.map((o) => `<option value="${o.value}">${escapeHtml(o.label)}</option>`).join('');
      els.remind.value = draft.remindMode;
      els.remind.disabled = !hasDate;
      els.remindSub.textContent = hasDate ? (hasTime ? '按截止时间计算' : '全天任务') : '需要先设置日期';
      updateReminderHint();
    }

    function updateReminderHint() {
      els.remindHint.classList.remove('is-past');
      if (!draft.date) {
        els.remindHint.textContent = '不设日期的事项会留在便签收集箱，不参与日历与提醒。';
        return;
      }
      if (!draft.remindMode || draft.remindMode === 'none') {
        els.remindHint.textContent = '不会发送提醒，但到期后仍会按规则自动升级优先级。';
        return;
      }
      const preview = api.logic.computeRemindPreview(draft, Date.now());
      if (!preview.at) {
        els.remindHint.textContent = '不会发送提醒。';
        return;
      }
      const label = api.logic.formatRelativeDateTime(new Date(preview.at), Date.now());
      if (preview.past) {
        els.remindHint.classList.add('is-past');
        els.remindHint.textContent = `${label} 已经过去，保存后不会再提醒。`;
      } else {
        els.remindHint.textContent = `将在 ${label} 提醒你（满满会来找你）。`;
      }
    }

    function updateRuleHint() {
      const now = Date.now();
      const pseudo = { basePriority: draft.basePriority, date: draft.date, time: draft.time, remindMode: draft.remindMode };
      const p = api.logic.getPriority(pseudo, now);
      const labelText = `<span class="prio-badge prio-${p.level}">${p.label}</span>`;
      if (!draft.date) {
        els.rule.innerHTML = `<span class="rule-icon">${icon('sparkle', 14)}</span><span>当前生效优先级为 ${labelText}。设置截止时间后，越接近截止，优先级会自动升级。</span>`;
        return;
      }
      const extra = p.escalated ? '已根据时限自动升级。' : '';
      els.rule.innerHTML = `<span class="rule-icon">${icon('clockSmall', 14)}</span><span>按当前设置，生效优先级为 ${labelText}。${escapeHtml(p.reason)}。${extra}</span>`;
    }

    function syncDateTimeInputs() {
      els.date.value = draft.date || '';
      els.time.value = draft.time || '';
      els.time.disabled = !draft.date;
      els.clearDate.hidden = !draft.date;
      els.clearTime.hidden = !(draft.date && draft.time);
    }

    function refreshAll() {
      els.title.value = draft.title;
      els.note.value = draft.note;
      syncDateTimeInputs();
      updatePrioritySelection();
      refreshReminderControl();
      updateRuleHint();
    }

    function refreshSchedulingUI() {
      syncDateTimeInputs();
      refreshReminderControl();
      updateRuleHint();
    }

    function openCreate(defaults) {
      const d = defaults || {};
      mode = 'create';
      editTask = null;
      remindTouched = Boolean(d.remindTouched);
      draft = {
        title: d.title || '',
        note: '',
        date: d.date === null ? null : api.logic.isValidDateKey(d.date) ? d.date : todayKey(),
        time: null,
        basePriority: [0, 1, 2, 3].includes(Number(d.basePriority)) ? Number(d.basePriority) : 2,
        remindMode: 'none'
      };
      resetDeleteState();
      els.heading.innerHTML = `${icon('plus', 17)} 添加待办`;
      els.del.hidden = true;
      els.postpone.hidden = true;
      els.save.textContent = '添加';
      refreshAll();
      show();
    }

    function openEdit(task) {
      if (!task) return;
      mode = 'edit';
      editTask = task;
      remindTouched = true;
      draft = {
        title: task.title || '',
        note: task.note || '',
        date: api.logic.isValidDateKey(task.date) ? task.date : null,
        time: api.logic.isValidTime(task.time) ? task.time : null,
        basePriority: [0, 1, 2, 3].includes(Number(task.basePriority)) ? Number(task.basePriority) : 2,
        remindMode: api.logic.normalizeRemindMode(task.remindMode, Boolean(task.time))
      };
      resetDeleteState();
      els.heading.innerHTML = `${icon('pencil', 16)} 编辑待办`;
      els.del.hidden = false;
      els.postpone.hidden = Boolean(task.completed);
      els.save.textContent = '保存';
      refreshAll();
      show();
    }

    function show() {
      isOpen = true;
      overlay.classList.add('is-open');
      overlay.setAttribute('aria-hidden', 'false');
      const sheet = overlay.querySelector('.modal-sheet');
      if (sheet) sheet.scrollTop = 0;
      setTimeout(() => {
        if (isOpen && els.title) {
          els.title.focus();
          const len = els.title.value.length;
          try { els.title.setSelectionRange(len, len); } catch (_) { /* ignore */ }
        }
      }, 80);
    }

    function close() {
      if (!isOpen) return;
      isOpen = false;
      overlay.classList.remove('is-open');
      overlay.setAttribute('aria-hidden', 'true');
      resetDeleteState();
    }

    function flashTitleError() {
      els.title.focus();
      els.title.style.borderColor = 'var(--coral)';
      els.title.style.boxShadow = '0 0 0 3px rgba(217, 97, 76, 0.14)';
      setTimeout(() => {
        els.title.style.borderColor = '';
        els.title.style.boxShadow = '';
      }, 1300);
    }

    async function handleSave() {
      if (!draft) return;
      const title = draft.title.trim();
      if (!title) {
        notify('先写下要做的事，再保存哦', { icon: 'sparkle' });
        flashTitleError();
        return;
      }
      if (els.save.disabled) return;
      els.save.disabled = true;
      const payload = {
        title,
        note: draft.note,
        date: draft.date,
        time: draft.time,
        basePriority: draft.basePriority,
        remindMode: draft.remindMode
      };
      try {
        let res;
        if (mode === 'create') res = await api.createTask(payload);
        else res = await api.updateTask(editTask.id, payload);
        const saved = res && res.task;
        close();
        try { onSaved(res, mode, saved); } catch (_) { /* ignore */ }
        if (saved) {
          if (saved.date && saved.remindAt) {
            notify(`已保存，将在 ${api.logic.formatRelativeDateTime(new Date(saved.remindAt))} 提醒你`, { icon: 'bell', tone: 'sage', duration: 3600 });
          } else if (saved.date) {
            notify(`已保存到 ${api.logic.dateLabel(saved.date)}`, { icon: 'check', duration: 2600 });
          } else {
            notify('已保存到便签', { icon: 'check', duration: 2400 });
          }
        }
      } catch (err) {
        notify(`保存失败：${cleanError(err)}`, { icon: 'bell', tone: 'reminder', duration: 4500 });
      } finally {
        els.save.disabled = false;
      }
    }

    function cleanError(err) {
      const raw = err && err.message ? String(err.message) : '未知错误';
      return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '');
    }

    async function handleDelete() {
      if (!editTask) return;
      if (!deleteArmed) {
        deleteArmed = true;
        els.del.textContent = '再点一次确认';
        els.del.classList.add('is-confirm');
        deleteTimer = setTimeout(resetDeleteState, 3000);
        return;
      }
      try {
        await api.deleteTask(editTask.id);
        close();
        notify('已删除这条待办', { icon: 'trash', duration: 2400 });
      } catch (err) {
        notify(`删除失败：${cleanError(err)}`, { tone: 'reminder' });
      }
    }

    async function handlePostpone() {
      if (!editTask) return;
      try {
        const res = await api.postponeTask(editTask.id);
        close();
        const time = res && res.task && res.task.time ? ` ${res.task.time}` : '';
        notify(`已顺延到明天${time}，明天再见`, { icon: 'repeat', tone: 'sage', duration: 3200 });
      } catch (err) {
        notify(`顺延失败：${cleanError(err)}`, { tone: 'reminder' });
      }
    }

    // ---- 事件绑定 ----
    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) close();
    });
    overlay.querySelectorAll('[data-action="close"], [data-action="cancel"]').forEach((btn) => {
      btn.addEventListener('click', close);
    });
    els.save.addEventListener('click', handleSave);
    els.del.addEventListener('click', handleDelete);
    els.postpone.addEventListener('click', handlePostpone);

    els.title.addEventListener('input', () => {
      if (draft) draft.title = els.title.value;
    });
    els.title.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        handleSave();
      }
    });
    els.note.addEventListener('input', () => {
      if (draft) draft.note = els.note.value;
    });

    els.date.addEventListener('change', () => {
      if (!draft) return;
      draft.date = api.logic.isValidDateKey(els.date.value) ? els.date.value : null;
      if (!draft.date) {
        draft.time = null;
        remindTouched = true;
        draft.remindMode = 'none';
      }
      refreshSchedulingUI();
    });

    els.time.addEventListener('change', () => {
      if (!draft) return;
      const value = els.time.value;
      draft.time = draft.date && api.logic.isValidTime(value) ? value : null;
      if (draft.time) {
        if (!remindTouched) draft.remindMode = '15m';
        else if (!isTimedMode(draft.remindMode) && draft.remindMode !== 'none') draft.remindMode = 'at';
        if (draft.remindMode === 'none' && !remindTouched) draft.remindMode = '15m';
      } else if (draft.date) {
        if (!['none', 'morning', 'prev20'].includes(draft.remindMode)) {
          draft.remindMode = draft.remindMode === '1d' || draft.remindMode === 'prev20' ? 'prev20' : 'morning';
        }
      }
      refreshSchedulingUI();
    });

    els.clearDate.addEventListener('click', () => {
      if (!draft) return;
      draft.date = null;
      draft.time = null;
      draft.remindMode = 'none';
      remindTouched = true;
      refreshSchedulingUI();
    });

    els.clearTime.addEventListener('click', () => {
      if (!draft || !draft.date) return;
      draft.time = null;
      if (isTimedMode(draft.remindMode)) {
        draft.remindMode = draft.remindMode === '1d' ? 'prev20' : 'morning';
      }
      refreshSchedulingUI();
    });

    els.prio.addEventListener('click', (e) => {
      const btn = e.target.closest('.prio-opt');
      if (!btn || !draft) return;
      const level = Number(btn.dataset.prio);
      if (![0, 1, 2, 3].includes(level)) return;
      draft.basePriority = level;
      updatePrioritySelection();
      updateRuleHint();
    });

    els.remind.addEventListener('change', () => {
      if (!draft) return;
      draft.remindMode = els.remind.value;
      remindTouched = true;
      updateReminderHint();
    });

    document.addEventListener('keydown', (e) => {
      if (!isOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    });

    return {
      openCreate,
      openEdit,
      close,
      _getDraft: () => draft
    };
  }

  window.XMTaskModal = createTaskModal;
})();
