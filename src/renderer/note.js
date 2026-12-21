/* 小满待办 · 便签窗口 */
(function () {
  'use strict';

  const api = window.xiaoman;
  const L = api.logic;
  const { icon, escapeHtml, toast } = window.XM;

  const $ = (sel) => document.querySelector(sel);

  const els = {
    dateCn: $('#date-cn'),
    dateWeekday: $('#date-weekday'),
    dateSummary: $('#date-summary'),
    quickInput: $('#quick-input'),
    quickAddBtn: $('#quick-add-btn'),
    quickPrio: $('#quick-prio'),
    quickPrioWrap: $('#quick-prio-wrap'),
    quickDateWrap: $('#quick-date-wrap'),
    quickDateLabel: $('#quick-date-label'),
    quickDate: $('#quick-date'),
    quickMore: $('#quick-more'),
    pendingCount: $('#pending-count'),
    pendingList: $('#pending-list'),
    emptyState: $('#empty-state'),
    emptyTitle: $('#empty-title'),
    emptySub: $('#empty-sub'),
    doneSection: $('#done-section'),
    doneToggle: $('#done-toggle'),
    doneCount: $('#done-count'),
    doneList: $('#done-list'),
    doneClear: $('#done-clear'),
    progressLabel: $('#progress-label'),
    progressQuote: $('#progress-quote'),
    progressFill: $('#progress-fill'),
    petToggle: $('#pet-toggle'),
    btnSkin: $('#btn-skin'),
    skinPop: $('#skin-pop'),
    btnCalendar: $('#btn-calendar'),
    btnPin: $('#btn-pin'),
    btnClose: $('#btn-close'),
    listScroll: $('#list-scroll')
  };

  let state = null;
  let todayKey = L.toDateKey(new Date());
  let quickPriority = 2;
  let quickDate = todayKey;
  let quickDateTouched = false;
  let completedOpen = false;
  let pendingFlashId = null;
  let armedDeleteId = null;
  let armTimer = null;
  let clearArmed = false;
  let clearTimer = null;
  let quickClearOnSave = false;
  let modal = null;

  // ---------------------------------------------------------------------------
  // 静态图标与下拉选项
  // ---------------------------------------------------------------------------
  function hydrateIcons(root) {
    (root || document).querySelectorAll('[data-icon]').forEach((el) => {
      el.innerHTML = icon(el.dataset.icon, Number(el.dataset.size) || 16);
    });
  }

  function buildQuickPriorityOptions() {
    els.quickPrio.innerHTML = L.PRIORITY_ORDER.map((level) => {
      const p = L.PRIORITIES[level];
      return `<option value="${level}">${escapeHtml(p.label)}</option>`;
    }).join('');
    els.quickPrio.value = String(quickPriority);
    els.quickPrioWrap.className = `chip chip-select prio-${quickPriority}`;
  }

  // ---------------------------------------------------------------------------
  // 快速添加区
  // ---------------------------------------------------------------------------
  function updateQuickDateUI() {
    els.quickDate.value = quickDate || '';
    els.quickDateLabel.textContent = quickDate ? L.dateLabel(quickDate, todayKey) : '无日期';
    els.quickDateWrap.classList.toggle('is-empty', !quickDate);
  }

  function quickNotify(text, opts) {
    toast({ text, icon: 'check', duration: 2300, ...(opts || {}) });
  }

  async function addQuickTask() {
    const title = els.quickInput.value.trim();
    if (!title) {
      els.quickInput.classList.remove('is-shake');
      // 触发重排以重启动画
      void els.quickInput.offsetWidth;
      els.quickInput.classList.add('is-shake');
      els.quickInput.focus();
      return;
    }
    els.quickAddBtn.disabled = true;
    try {
      const res = await api.createTask({
        title,
        note: '',
        date: quickDate,
        time: null,
        basePriority: quickPriority,
        remindMode: 'none'
      });
      els.quickInput.value = '';
      const saved = res && res.task;
      if (saved && saved.date) quickNotify(`已添加到${L.dateLabel(saved.date, todayKey)}`);
      else quickNotify('已保存到便签');
      els.quickInput.focus();
    } catch (err) {
      toast({ text: `添加失败：${cleanError(err)}`, tone: 'reminder', icon: 'bell', duration: 4000 });
    } finally {
      els.quickAddBtn.disabled = false;
    }
  }

  function cleanError(err) {
    const raw = err && err.message ? String(err.message) : '未知错误';
    return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '');
  }

  // ---------------------------------------------------------------------------
  // 渲染
  // ---------------------------------------------------------------------------
  function taskById(id) {
    return state ? state.tasks.find((t) => t.id === id) : null;
  }

  function reminderMeta(task, now) {
    if (!task.remindAt || task.completed) return '';
    const at = Date.parse(task.remindAt);
    if (!(at > now)) return '';
    const d = new Date(at);
    const key = L.toDateKey(d);
    const hm = L.formatTime24(d);
    const label = key === todayKey ? `提醒 ${hm}` : `提醒 ${L.dateLabel(key, todayKey)} ${hm}`;
    return `<span class="meta-item is-remind" title="将在 ${escapeHtml(L.formatRelativeDateTime(d, now))} 提醒你">${icon('bell', 11)} ${escapeHtml(label)}</span>`;
  }

  function actionsMeta(task) {
    if (armedDeleteId === task.id) {
      return `<span class="task-actions">
        <button type="button" class="mini-btn is-danger is-armed" data-action="delete" title="再点一次确认删除">${icon('trash', 12)}<span>确认</span></button>
      </span>`;
    }
    return `<span class="task-actions">
      <button type="button" class="mini-btn" data-action="edit" title="编辑" aria-label="编辑">${icon('pencil', 13)}</button>
      <button type="button" class="mini-btn is-danger" data-action="delete" title="删除" aria-label="删除">${icon('trash', 13)}</button>
    </span>`;
  }

  function renderPendingCard(task, now) {
    const p = L.getPriority(task, now);
    const carried = Boolean(task.date && task.date < todayKey);
    const days = carried ? L.diffDays(todayKey, task.date) : 0;
    const metas = [];

    if (carried) {
      const fromLabel = L.dateLabel(task.date, todayKey) === '昨天' ? '昨天' : `${L.dateLabel(task.date, todayKey)}`;
      metas.push(`<span class="meta-item is-carried" title="原定 ${escapeHtml(task.date)}，未完成自动顺延到今天">${icon('repeat', 11)} 顺延自${escapeHtml(fromLabel)}${days > 1 ? ` · 已 ${days} 天` : ''}</span>`);
    }

    if (task.date) {
      let label;
      if (p.overdue) {
        if (task.time) label = carried ? `截止 ${task.time} · 已逾期` : `${L.dateLabel(task.date, todayKey)} ${task.time} · 已逾期`;
        else label = carried ? '原定全天 · 已逾期' : `${L.dateLabel(task.date, todayKey)}全天 · 已逾期`;
      } else if (task.time) {
        label = `${L.dateLabel(task.date, todayKey)} ${task.time}`;
      } else {
        label = `${L.dateLabel(task.date, todayKey)}全天`;
      }
      metas.push(`<span class="meta-item ${p.overdue ? 'is-overdue' : ''}" title="${escapeHtml(p.reason)}">${icon('clockSmall', 11)} ${escapeHtml(label)}</span>`);
    } else {
      metas.push(`<span class="meta-item">${icon('inbox', 11)} 未安排日期</span>`);
    }

    const remind = reminderMeta(task, now);
    if (remind) metas.push(remind);
    metas.push(actionsMeta(task));

    const cls = ['task', `prio-${p.level}`, carried ? 'is-carried' : '', p.overdue ? 'is-overdue' : ''].filter(Boolean).join(' ');
    return `
      <article class="${cls}" data-id="${escapeHtml(task.id)}">
        <button type="button" class="check" data-action="toggle" aria-label="标记为完成" title="标记为完成">${icon('check', 13)}</button>
        <div class="task-body">
          <div class="task-top">
            <div class="task-title" title="${escapeHtml(p.reason)}">${escapeHtml(task.title)}</div>
            <span class="prio-badge prio-${p.level}" title="当前生效优先级：${escapeHtml(p.label)}（${escapeHtml(p.reason)}）">${escapeHtml(p.label)}</span>
          </div>
          <div class="task-meta">${metas.join('')}</div>
        </div>
      </article>`;
  }

  function renderCompletedCard(task, now) {
    // 已完成的事项不再参与时限升级，显示基础重要程度即可
    const p = L.getPriority({ basePriority: task.basePriority }, now);
    const doneAt = new Date(task.completedAt || task.updatedAt || now);
    const doneKey = L.toDateKey(doneAt);
    const doneLabel = doneKey === todayKey ? `今天 ${L.formatTime24(doneAt)} 完成` : `${L.dateLabel(doneKey, todayKey)} ${L.formatTime24(doneAt)} 完成`;
    return `
      <article class="task is-completed prio-${p.level}" data-id="${escapeHtml(task.id)}">
        <button type="button" class="check" data-action="toggle" aria-label="恢复为待办" title="点击恢复为待办">${icon('check', 13)}</button>
        <div class="task-body">
          <div class="task-top">
            <div class="task-title">${escapeHtml(task.title)}</div>
            <span class="prio-badge prio-${p.level}">${escapeHtml(p.label)}</span>
          </div>
          <div class="task-meta">
            <span class="meta-item is-done">${icon('check', 11)} ${escapeHtml(doneLabel)}</span>
            ${actionsMeta(task)}
          </div>
        </div>
      </article>`;
  }

  function quoteFor(progress) {
    if (progress.total === 0) return '慢慢来，比较快';
    if (progress.done === progress.total) return '今天的事都做完啦';
    if (progress.done === 0) return '慢慢来，比较快';
    if (progress.done / progress.total >= 0.5) return '已经过半，继续保持';
    return '一件一件来，不着急';
  }

  function renderSkinPop() {
    if (!els.skinPop) return;
    const current = L.normalizeSkin(state && state.settings && state.settings.activeSkin);
    els.skinPop.innerHTML = `<div class="skin-pop-head"><b>皮肤</b><span>点一下，立刻换装</span></div>${window.XM.skinOptions(L.SKINS, current, true)}`;
  }

  function setSkinPop(open) {
    if (!els.skinPop) return;
    els.skinPop.hidden = !open;
    els.btnSkin.classList.toggle('is-active', open);
    if (open) renderSkinPop();
  }

  function render() {
    if (!state) return;
    document.body.dataset.skin = L.normalizeSkin(state.settings.activeSkin);
    if (els.skinPop && !els.skinPop.hidden) {
      const active = els.skinPop.querySelector('.skin-opt.is-active');
      const current = L.normalizeSkin(state.settings.activeSkin);
      if (!active || active.dataset.skinOpt !== current) renderSkinPop();
    }
    const now = Date.now();
    const nowDate = new Date(now);
    const newToday = L.toDateKey(nowDate);
    if (newToday !== todayKey) {
      const oldToday = todayKey;
      todayKey = newToday;
      if (!quickDateTouched || quickDate === oldToday) {
        quickDate = todayKey;
        updateQuickDateUI();
      }
    }
    const tasks = state.tasks;
    const pending = L.sortActive(tasks.filter((t) => !t.completed), now);
    const completed = L.sortCompleted(tasks.filter((t) => t.completed));
    const progress = L.dailyProgress(tasks, todayKey, now);
    const todayOpen = pending.filter((t) => t.date && t.date <= todayKey).length;
    const doneToday = completed.filter((t) => t.completedAt && L.toDateKey(new Date(t.completedAt)) === todayKey).length;

    // 顶部日期
    els.dateCn.innerHTML = `<span class="num">${nowDate.getMonth() + 1}</span>月<span class="num">${nowDate.getDate()}</span>日`;
    els.dateWeekday.textContent = L.weekdayLabel(todayKey);
    if (todayOpen > 0) {
      els.dateSummary.innerHTML = `今天有 <b>${todayOpen}</b> 件事等你`;
    } else if (doneToday > 0) {
      els.dateSummary.textContent = '今天到期的事都做完啦';
    } else if (pending.length > 0) {
      els.dateSummary.textContent = '今天没有到期的事';
    } else {
      els.dateSummary.textContent = '清单空空的，享受当下';
    }

    // 列表
    els.pendingCount.textContent = String(pending.length);
    els.pendingList.innerHTML = pending.map((t) => renderPendingCard(t, now)).join('');
    const isEmpty = pending.length === 0;
    els.emptyState.hidden = !isEmpty;
    if (isEmpty) {
      if (completed.length > 0) {
        els.emptyTitle.textContent = '待办都完成啦';
        els.emptySub.textContent = '剩下的时间留给自己，或者再记下一件想做的事。';
      } else {
        els.emptyTitle.textContent = '还没有待办';
        els.emptySub.textContent = '把心里惦记的小事写下来，满满帮你记着。';
      }
    }

    // 已完成
    els.doneSection.hidden = completed.length === 0;
    els.doneCount.textContent = String(completed.length);
    els.doneList.innerHTML = completed.map((t) => renderCompletedCard(t, now)).join('');
    els.doneSection.classList.toggle('is-open', completedOpen);
    els.doneToggle.setAttribute('aria-expanded', completedOpen ? 'true' : 'false');
    els.doneList.hidden = !completedOpen;
    els.doneClear.textContent = clearArmed ? '再点一次清除' : '清除';
    els.doneClear.classList.toggle('is-confirm', clearArmed);

    // 进度
    els.progressLabel.textContent = `今日进度 ${progress.done} / ${progress.total}`;
    els.progressQuote.textContent = quoteFor(progress);
    els.progressFill.style.width = `${progress.percent}%`;
    els.progressFill.classList.toggle('is-complete', progress.total > 0 && progress.done === progress.total);

    // 状态按钮
    const pinned = Boolean(state.settings.noteAlwaysOnTop);
    els.btnPin.classList.toggle('is-active', pinned);
    els.btnPin.title = pinned ? '取消置顶' : '置顶显示';
    els.btnPin.setAttribute('aria-label', els.btnPin.title);
    const petVisible = Boolean(state.settings.petVisible);
    els.petToggle.innerHTML = `<span class="status-dot ${petVisible ? 'is-online' : ''}"></span>${petVisible ? '满满在线' : '唤出桌宠'}`;
    els.petToggle.title = petVisible ? '点击隐藏桌宠（可在托盘重新显示）' : '点击唤出桌宠「满满」';

    // 提醒闪烁
    if (pendingFlashId) {
      const id = pendingFlashId;
      pendingFlashId = null;
      highlightTask(id);
    }
  }

  function highlightTask(id) {
    const card = els.listScroll.querySelector(`.task[data-id="${cssEscape(id)}"]`);
    if (!card) return;
    card.classList.add('flash');
    if (typeof card.scrollIntoView === 'function') {
      card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(value);
    return String(value).replace(/["\\]/g, '\\$&');
  }

  // ---------------------------------------------------------------------------
  // 交互
  // ---------------------------------------------------------------------------
  function openEditTask(task) {
    if (!task || !modal) return;
    modal.openEdit(task);
  }

  function disarmDelete() {
    if (armTimer) {
      clearTimeout(armTimer);
      armTimer = null;
    }
    armedDeleteId = null;
  }

  function disarmClear() {
    if (clearTimer) {
      clearTimeout(clearTimer);
      clearTimer = null;
    }
    clearArmed = false;
  }

  async function handleListClick(e) {
    const titleEl = e.target.closest('.task-title');
    const actionEl = e.target.closest('[data-action]');
    const card = (titleEl || actionEl) ? e.target.closest('.task') : null;
    if (!card) return;
    const task = taskById(card.dataset.id);
    if (!task) return;

    if (titleEl && !actionEl) {
      openEditTask(task);
      return;
    }
    if (!actionEl) return;
    const action = actionEl.dataset.action;

    if (action === 'toggle') {
      disarmDelete();
      try {
        await api.toggleTask(task.id, !task.completed);
        if (!task.completed) {
          toast({ text: '完成一件，真棒！', icon: 'check', duration: 2200 });
        } else {
          toast({ text: '已恢复为待办', icon: 'repeat', duration: 2000 });
        }
      } catch (err) {
        toast({ text: `操作失败：${cleanError(err)}`, tone: 'reminder', icon: 'bell' });
      }
      return;
    }

    if (action === 'edit') {
      disarmDelete();
      openEditTask(task);
      return;
    }

    if (action === 'delete') {
      if (armedDeleteId !== task.id) {
        disarmDelete();
        armedDeleteId = task.id;
        armTimer = setTimeout(() => {
          armedDeleteId = null;
          armTimer = null;
          render();
        }, 2600);
        render();
        return;
      }
      disarmDelete();
      try {
        await api.deleteTask(task.id);
        toast({ text: '已删除这条待办', icon: 'trash', duration: 2200 });
      } catch (err) {
        toast({ text: `删除失败：${cleanError(err)}`, tone: 'reminder', icon: 'bell' });
        render();
      }
    }
  }

  function bindEvents() {
    hydrateIcons(document);
    buildQuickPriorityOptions();
    updateQuickDateUI();

    modal = window.XMTaskModal({
      notify: (text, opts) => toast({ text, ...(opts || {}) }),
      onSaved: (res, mode) => {
        if (mode === 'create' && quickClearOnSave) {
          els.quickInput.value = '';
          quickClearOnSave = false;
          els.quickInput.focus();
        }
      }
    });

    els.quickAddBtn.addEventListener('click', addQuickTask);
    els.quickInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        addQuickTask();
      }
    });
    els.quickInput.addEventListener('animationend', () => els.quickInput.classList.remove('is-shake'));

    els.quickPrio.addEventListener('change', () => {
      const level = Number(els.quickPrio.value);
      quickPriority = [0, 1, 2, 3].includes(level) ? level : 2;
      els.quickPrioWrap.className = `chip chip-select prio-${quickPriority}`;
    });

    els.quickDate.addEventListener('click', () => {
      if (typeof els.quickDate.showPicker === 'function') {
        try { els.quickDate.showPicker(); } catch (_) { /* ignore */ }
      }
    });
    els.quickDate.addEventListener('change', () => {
      quickDate = L.isValidDateKey(els.quickDate.value) ? els.quickDate.value : null;
      quickDateTouched = true;
      updateQuickDateUI();
    });

    els.quickMore.addEventListener('click', () => {
      quickClearOnSave = true;
      modal.openCreate({
        title: els.quickInput.value,
        basePriority: quickPriority,
        date: quickDate
      });
    });

    els.btnCalendar.addEventListener('click', () => api.openCalendar());
    if (els.btnSkin) {
      els.btnSkin.addEventListener('click', (e) => {
        e.stopPropagation();
        setSkinPop(els.skinPop.hidden);
      });
    }
    if (els.skinPop) {
      els.skinPop.addEventListener('click', async (e) => {
        const opt = e.target.closest('[data-skin-opt]');
        if (!opt) return;
        const id = opt.dataset.skinOpt;
        if (!state || L.normalizeSkin(state.settings.activeSkin) === id) return;
        try {
          await api.setSkin(id);
          const meta = L.skinMeta(id);
          toast({ text: `已换成「${meta.name}」皮肤`, icon: 'palette', duration: 1900 });
        } catch (err) {
          toast({ text: `换肤失败：${cleanError(err)}`, tone: 'reminder', icon: 'bell' });
        }
      });
    }
    document.addEventListener('click', (e) => {
      if (!els.skinPop || els.skinPop.hidden) return;
      if (els.skinPop.contains(e.target) || (els.btnSkin && els.btnSkin.contains(e.target))) return;
      setSkinPop(false);
    });
    els.btnClose.addEventListener('click', () => api.hideWindow('note'));
    els.btnPin.addEventListener('click', async () => {
      const current = Boolean(state && state.settings.noteAlwaysOnTop);
      try {
        await api.setPin('note', !current);
        toast({ text: !current ? '已置顶，便签会一直浮在最上面' : '已取消置顶', icon: 'pin', duration: 2200 });
      } catch (_) { /* ignore */ }
    });
    els.petToggle.addEventListener('click', async () => {
      const visible = Boolean(state && state.settings.petVisible);
      try {
        await api.setPetVisible(!visible);
        toast({ text: !visible ? '满满回来啦' : '满满先躲到托盘里休息', icon: 'sparkle', duration: 2200 });
      } catch (_) { /* ignore */ }
    });

    els.listScroll.addEventListener('click', handleListClick);

    els.doneToggle.addEventListener('click', () => {
      completedOpen = !completedOpen;
      render();
    });

    els.doneClear.addEventListener('click', async () => {
      if (!clearArmed) {
        clearArmed = true;
        clearTimer = setTimeout(() => {
          clearArmed = false;
          clearTimer = null;
          render();
        }, 3000);
        render();
        return;
      }
      disarmClear();
      try {
        const res = await api.clearCompleted();
        completedOpen = false;
        toast({ text: res && res.removed ? `已清除 ${res.removed} 条已完成记录` : '没有可清除的记录', icon: 'trash', duration: 2300 });
      } catch (err) {
        toast({ text: `清除失败：${cleanError(err)}`, tone: 'reminder', icon: 'bell' });
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        disarmDelete();
        if (els.skinPop && !els.skinPop.hidden) setSkinPop(false);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // 事件订阅与启动
  // ---------------------------------------------------------------------------
  function subscribe() {
    api.onState((nextState) => {
      state = nextState;
      render();
    });

    api.onReminder((evt) => {
      const task = evt && evt.task;
      if (!task) return;
      pendingFlashId = task.id;
      toast({
        text: `到点提醒：${task.title}`,
        tone: 'reminder',
        icon: 'bell',
        duration: 12000,
        action: {
          label: '完成',
          onClick: async () => {
            try {
              await api.toggleTask(task.id, true);
              toast({ text: '完成一件，真棒！', icon: 'check', duration: 2300 });
            } catch (err) {
              toast({ text: `操作失败：${cleanError(err)}`, tone: 'reminder', icon: 'bell' });
            }
          }
        }
      });
      render();
    });

    api.onDayChanged(() => {
      render();
    });
  }

  async function init() {
    bindEvents();
    subscribe();
    try {
      state = await api.getState();
      todayKey = L.toDateKey(new Date());
      if (!quickDateTouched) {
        quickDate = todayKey;
        updateQuickDateUI();
      }
      render();
    } catch (err) {
      console.error('初始化失败', err);
    }
    // 定时刷新“今天/明天”、逾期与自动升级
    setInterval(() => {
      if (modal && modal._getDraft && document.querySelector('#task-modal.is-open')) return;
      render();
    }, 30000);
  }

  init();
})();
