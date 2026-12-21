/* 小满日历 · 月视图与当天详情 */
(function () {
  'use strict';

  const api = window.xiaoman;
  const L = api.logic;
  const { icon, escapeHtml, toast } = window.XM;
  const $ = (sel) => document.querySelector(sel);

  const els = {
    monthTitle: $('#month-title'),
    monthCount: $('#month-count'),
    goToday: $('#go-today'),
    prevMonth: $('#prev-month'),
    nextMonth: $('#next-month'),
    grid: $('#cal-grid'),
    sideDay: $('#side-day'),
    sideMonth: $('#side-month'),
    sideSub: $('#side-sub'),
    sideRel: $('#side-rel'),
    sideStats: $('#side-stats'),
    sideList: $('#side-list'),
    addTask: $('#add-task'),
    addTaskLabel: $('#add-task-label'),
    btnNote: $('#btn-note'),
    btnPin: $('#btn-pin'),
    btnClose: $('#btn-close')
  };

  const initNow = new Date();
  let state = null;
  let todayKey = L.toDateKey(initNow);
  let viewYear = initNow.getFullYear();
  let viewMonth = initNow.getMonth();
  let selectedDate = todayKey;
  let modal = null;
  let pendingFlashId = null;
  let armedDeleteId = null;
  let armTimer = null;

  // ---------------------------------------------------------------------------
  // 工具
  // ---------------------------------------------------------------------------
  function hydrateIcons(root) {
    (root || document).querySelectorAll('[data-icon]').forEach((el) => {
      el.innerHTML = icon(el.dataset.icon, Number(el.dataset.size) || 16);
    });
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function setViewToDate(dateKey) {
    const d = L.fromDateKey(dateKey);
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();
  }

  function cleanError(err) {
    const raw = err && err.message ? String(err.message) : '未知错误';
    return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '');
  }

  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(value);
    return String(value).replace(/["\\]/g, '\\$&');
  }

  function taskById(id) {
    return state ? state.tasks.find((t) => t.id === id) : null;
  }

  function monthKeyOf(year, monthIndex) {
    return `${year}-${pad2(monthIndex + 1)}`;
  }

  // ---------------------------------------------------------------------------
  // 数据整理
  // ---------------------------------------------------------------------------
  function cellData(dateKey, now) {
    const base = L.calendarForDate(dateKey, state.tasks, todayKey);
    const active = L.sortActive(base.active, now);
    const rolled = L.sortActive(base.rolled, now);
    const completed = L.sortCompleted(base.completed);
    const chips = [];
    if (dateKey < todayKey) {
      rolled.forEach((task) => chips.push({ task, kind: 'rolled' }));
      completed.forEach((task) => chips.push({ task, kind: 'done' }));
    } else {
      active.forEach((task) => chips.push({ task, kind: task.date < todayKey ? 'carried' : 'active' }));
      completed.forEach((task) => chips.push({ task, kind: 'done' }));
    }
    return { active, rolled, completed, chips };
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

  // ---------------------------------------------------------------------------
  // 月历格子
  // ---------------------------------------------------------------------------
  function renderCell(dateKey, now) {
    const data = cellData(dateKey, now);
    const d = L.fromDateKey(dateKey);
    const inMonth = d.getFullYear() === viewYear && d.getMonth() === viewMonth;
    const weekday = L.weekdayIndex(dateKey);
    const classes = ['day-cell'];
    if (!inMonth) classes.push('is-outside');
    if (dateKey === todayKey) classes.push('is-today');
    if (dateKey === selectedDate) classes.push('is-selected');
    if (weekday >= 5) classes.push('is-weekend');

    const shown = data.chips.slice(0, 2);
    const more = data.chips.length - shown.length;

    const chipsHtml = shown.map(({ task, kind }) => {
      const p = kind === 'done'
        ? L.getPriority({ basePriority: task.basePriority }, now)
        : L.getPriority(task, now);
      const roll = kind === 'carried' || kind === 'rolled';
      const cls = ['mini-chip', `prio-${p.level}`];
      if (kind === 'rolled') cls.push('is-rolled');
      if (kind === 'done') cls.push('is-done');
      const titleText = kind === 'rolled'
        ? `已顺延至今天：${task.title}`
        : kind === 'done'
          ? `已完成：${task.title}`
          : task.title;
      return `<span class="${cls.join(' ')}" title="${escapeHtml(titleText)}">${roll ? `<span class="mini-roll">${icon('repeat', 9)}</span>` : ''}<span class="mini-dot"></span><span class="mini-text">${escapeHtml(task.title)}</span></span>`;
    }).join('');

    const aria = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${L.weekdayLabel(dateKey)}，${data.chips.length} 项待办`;

    return `
      <button type="button" class="${classes.join(' ')}" data-date="${dateKey}" role="gridcell" aria-label="${escapeHtml(aria)}" aria-selected="${dateKey === selectedDate ? 'true' : 'false'}">
        <span class="cell-top">
          <span class="day-num">${d.getDate()}</span>
          ${more > 0 ? `<span class="cell-more" title="还有 ${more} 项">+${more}</span>` : ''}
        </span>
        <span class="cell-tasks">${chipsHtml}</span>
      </button>`;
  }

  // ---------------------------------------------------------------------------
  // 侧栏任务卡片
  // ---------------------------------------------------------------------------
  function buildSideCard(task, now, kind) {
    // 已完成的事项不再参与时限升级，显示基础重要程度即可
    const p = kind === 'completed'
      ? L.getPriority({ basePriority: task.basePriority }, now)
      : L.getPriority(task, now);
    const carried = kind !== 'completed' && task.date && task.date < todayKey;
    const metas = [];
    const cls = ['task', 'side-task', `prio-${p.level}`];
    let titleAttr = p.reason;
    let checkTitle = kind === 'completed' ? '恢复为待办' : '标记为完成';

    if (kind === 'rolled') {
      cls.push('is-rolled-record', 'is-overdue');
      metas.push(`<span class="meta-item is-carried">${icon('repeat', 11)} 已自动顺延至今天</span>`);
      metas.push(`<span class="meta-item is-overdue">${icon('clockSmall', 11)} 原定${task.time ? ` ${task.time}` : '全天'} · 未完成</span>`);
      checkTitle = '补完成这件事';
    } else if (kind === 'completed') {
      cls.push('is-completed');
      const doneAt = new Date(task.completedAt || task.updatedAt || now);
      const doneKey = L.toDateKey(doneAt);
      const doneLabel = doneKey === todayKey ? `今天 ${L.formatTime24(doneAt)} 完成` : `${L.dateLabel(doneKey, todayKey)} ${L.formatTime24(doneAt)} 完成`;
      metas.push(`<span class="meta-item is-done">${icon('check', 11)} ${escapeHtml(doneLabel)}${p.overdue ? ' · 逾期补完' : ''}</span>`);
      titleAttr = '已完成';
    } else {
      if (carried) {
        cls.push('is-carried');
        const days = L.diffDays(todayKey, task.date);
        metas.push(`<span class="meta-item is-carried" title="原定 ${escapeHtml(task.date)}，未完成自动顺延到今天">${icon('repeat', 11)} 顺延自${task.date === L.addDays(todayKey, -1) ? '昨天' : L.dateLabel(task.date, todayKey)}${days > 1 ? ` · 已 ${days} 天` : ''}</span>`);
      }
      if (p.overdue) cls.push('is-overdue');
      let dueLabel;
      if (p.overdue) {
        if (task.time) dueLabel = carried ? `截止 ${task.time} · 已逾期` : `${L.dateLabel(task.date, todayKey)} ${task.time} · 已逾期`;
        else dueLabel = carried ? '原定全天 · 已逾期' : `${L.dateLabel(task.date, todayKey)}全天 · 已逾期`;
      } else if (task.time) {
        dueLabel = `${L.dateLabel(task.date, todayKey)} ${task.time}`;
      } else {
        dueLabel = `${L.dateLabel(task.date, todayKey)}全天`;
      }
      metas.push(`<span class="meta-item ${p.overdue ? 'is-overdue' : ''}">${icon('clockSmall', 11)} ${escapeHtml(dueLabel)}</span>`);
      const remind = reminderMeta(task, now);
      if (remind) metas.push(remind);
    }
    metas.push(actionsMeta(task));

    return `
      <article class="${cls.join(' ')}" data-id="${escapeHtml(task.id)}">
        <button type="button" class="check" data-action="toggle" aria-label="${checkTitle}" title="${checkTitle}">${icon('check', 13)}</button>
        <div class="task-body">
          <div class="task-top">
            <div class="task-title" title="${escapeHtml(titleAttr)}">${escapeHtml(task.title)}</div>
            <span class="prio-badge prio-${p.level}" title="${escapeHtml(p.reason)}">${escapeHtml(p.label)}</span>
          </div>
          <div class="task-meta">${metas.join('')}</div>
        </div>
      </article>`;
  }

  function renderSide(now) {
    const sel = L.fromDateKey(selectedDate);
    const isPast = selectedDate < todayKey;
    const isToday = selectedDate === todayKey;
    const diff = L.diffDays(selectedDate, todayKey);
    const data = cellData(selectedDate, now);

    // 日期头
    els.sideDay.textContent = pad2(sel.getDate());
    els.sideMonth.textContent = `${sel.getMonth() + 1}月 · ${L.weekdayLabel(selectedDate)}`;
    els.sideSub.textContent = `${sel.getFullYear()} 年`;
    els.sideRel.className = 'side-rel';
    if (diff === 0) {
      els.sideRel.textContent = '今天';
      els.sideRel.classList.add('is-today');
    } else if (diff === 1) {
      els.sideRel.textContent = '明天';
    } else if (diff === -1) {
      els.sideRel.textContent = '昨天';
      els.sideRel.classList.add('is-past');
    } else if (diff > 1) {
      els.sideRel.textContent = `还有 ${diff} 天`;
    } else {
      els.sideRel.textContent = `已过 ${-diff} 天`;
      els.sideRel.classList.add('is-past');
    }

    // 统计
    const pendingCount = isPast ? 0 : data.active.length;
    const carriedCount = isPast ? data.rolled.length : data.active.filter((t) => t.date < todayKey).length;
    const doneCount = data.completed.length;
    els.sideStats.innerHTML = `
      <div class="stat"><span class="stat-num">${pendingCount}</span><span class="stat-label">待办</span></div>
      <div class="stat ${carriedCount > 0 ? 'is-carry' : ''}"><span class="stat-num">${carriedCount}</span><span class="stat-label">顺延</span></div>
      <div class="stat ${doneCount > 0 ? 'is-done' : ''}"><span class="stat-num">${doneCount}</span><span class="stat-label">完成</span></div>
    `;

    els.addTaskLabel.textContent = isPast ? '添加到今天' : '添加待办';

    // 列表
    const sections = [];

    if (isPast && data.rolled.length > 0) {
      sections.push(`
        <section class="side-sec">
          <div class="side-sec-head">
            <div class="side-sec-title">未完成 · 已顺延 <span class="count-pill">${data.rolled.length}</span></div>
            <button type="button" class="link-btn" data-nav="today">去今天看看 ${icon('arrowRight', 11)}</button>
          </div>
          <div class="side-sec-desc">未完成的事已经自动滚到今天。可以在这里点圆圈补完成，或点标题修改安排。</div>
          ${data.rolled.map((t) => buildSideCard(t, now, 'rolled')).join('')}
        </section>`);
    }

    if (!isPast && data.active.length > 0) {
      sections.push(`
        <section class="side-sec">
          <div class="side-sec-head">
            <div class="side-sec-title">${isToday ? '今天的待办' : '安排在这一天'} <span class="count-pill">${data.active.length}</span></div>
            <span class="side-sec-hint">按紧急程度排序</span>
          </div>
          ${data.active.map((t) => buildSideCard(t, now, 'active')).join('')}
        </section>`);
    }

    if (data.completed.length > 0) {
      sections.push(`
        <section class="side-sec">
          <div class="side-sec-head">
            <div class="side-sec-title">已完成 <span class="count-pill">${data.completed.length}</span></div>
          </div>
          ${data.completed.map((t) => buildSideCard(t, now, 'completed')).join('')}
        </section>`);
    }

    if (sections.length === 0) {
      let title;
      let sub;
      if (isPast) {
        title = '这一天没有留下记录';
        sub = '也许是个轻松的日子，或者已经顺延到今天了。';
      } else if (isToday) {
        title = '今天还是空白';
        sub = '添一件小事，让今天有个温柔的开始。';
      } else {
        title = '这一天还没有安排';
        sub = '点上面的按钮，提前添一件想做的事。';
      }
      sections.push(`
        <div class="side-empty">
          <div class="side-empty-icon">${icon('leaf', 26)}</div>
          <div class="side-empty-title">${title}</div>
          <div class="side-empty-sub">${sub}</div>
        </div>`);
    }

    els.sideList.innerHTML = sections.join('');

    if (pendingFlashId) {
      const id = pendingFlashId;
      pendingFlashId = null;
      const card = els.sideList.querySelector(`.side-task[data-id="${cssEscape(id)}"]`);
      if (card) {
        card.classList.add('flash');
        if (typeof card.scrollIntoView === 'function') card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 整体渲染
  // ---------------------------------------------------------------------------
  function render() {
    if (!state) return;
    document.body.dataset.skin = L.normalizeSkin(state.settings.activeSkin);
    const now = Date.now();
    const nowDate = new Date(now);
    const newToday = L.toDateKey(nowDate);
    if (newToday !== todayKey) {
      const wasViewingToday = selectedDate === todayKey;
      const wasCurrentMonth = viewYear === nowDate.getFullYear() && viewMonth === nowDate.getMonth();
      todayKey = newToday;
      if (wasViewingToday) {
        selectedDate = todayKey;
        setViewToDate(todayKey);
      } else if (wasCurrentMonth) {
        setViewToDate(todayKey);
      }
    }

    // 标题
    els.monthTitle.innerHTML = `<span class="num">${viewYear}</span><span class="unit">年</span><span class="num">${viewMonth + 1}</span><span class="unit">月</span>`;
    const mk = monthKeyOf(viewYear, viewMonth);
    const monthEntryCount = state.tasks.filter((t) => t.date && t.date.slice(0, 7) === mk).length;
    els.monthCount.textContent = `本月记录 ${monthEntryCount} 件`;

    const cells = L.monthMatrix(viewYear, viewMonth);
    els.grid.innerHTML = cells.map((key) => renderCell(key, now)).join('');

    const isViewingToday = selectedDate === todayKey && viewYear === nowDate.getFullYear() && viewMonth === nowDate.getMonth();
    els.goToday.disabled = isViewingToday;

    renderSide(now);

    const pinned = Boolean(state.settings.calendarAlwaysOnTop);
    els.btnPin.classList.toggle('is-active', pinned);
    els.btnPin.title = pinned ? '取消置顶' : '置顶显示';
    els.btnPin.setAttribute('aria-label', els.btnPin.title);
  }

  // ---------------------------------------------------------------------------
  // 交互
  // ---------------------------------------------------------------------------
  function goToday() {
    todayKey = L.toDateKey(new Date());
    selectedDate = todayKey;
    setViewToDate(todayKey);
    render();
  }

  function gotoMonth(delta) {
    const target = new Date(viewYear, viewMonth + delta, 1);
    const ty = target.getFullYear();
    const tm = target.getMonth();
    viewYear = ty;
    viewMonth = tm;
    const now = new Date();
    if (ty === now.getFullYear() && tm === now.getMonth()) {
      selectedDate = todayKey;
    } else {
      const selDay = L.fromDateKey(selectedDate).getDate();
      const maxDay = new Date(ty, tm + 1, 0).getDate();
      selectedDate = L.toDateKey(new Date(ty, tm, Math.min(selDay, maxDay)));
    }
    render();
  }

  function disarmDelete() {
    if (armTimer) {
      clearTimeout(armTimer);
      armTimer = null;
    }
    armedDeleteId = null;
  }

  async function handleSideClick(e) {
    const navBtn = e.target.closest('[data-nav="today"]');
    if (navBtn) {
      goToday();
      return;
    }
    const titleEl = e.target.closest('.task-title');
    const actionEl = e.target.closest('[data-action]');
    const card = (titleEl || actionEl) ? e.target.closest('.side-task') : null;
    if (!card) return;
    const task = taskById(card.dataset.id);
    if (!task) return;

    if (titleEl && !actionEl) {
      disarmDelete();
      modal.openEdit(task);
      return;
    }
    if (!actionEl) return;
    const action = actionEl.dataset.action;

    if (action === 'toggle') {
      disarmDelete();
      const wasRolled = card.classList.contains('is-rolled-record');
      try {
        await api.toggleTask(task.id, !task.completed);
        if (!task.completed) {
          toast({ text: wasRolled ? '补完成啦，这件事终于放下了' : '完成一件，真棒！', icon: 'check', duration: 2300 });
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
      modal.openEdit(task);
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

    modal = window.XMTaskModal({
      notify: (text, opts) => toast({ text, ...(opts || {}) }),
      onSaved: (res, mode, saved) => {
        if (mode === 'create' && saved && saved.date) {
          const target = saved.date < todayKey ? todayKey : saved.date;
          selectedDate = target;
          setViewToDate(target);
        }
        render();
      }
    });

    els.prevMonth.addEventListener('click', () => gotoMonth(-1));
    els.nextMonth.addEventListener('click', () => gotoMonth(1));
    els.goToday.addEventListener('click', goToday);

    els.grid.addEventListener('click', (e) => {
      const cell = e.target.closest('.day-cell');
      if (!cell) return;
      selectedDate = cell.dataset.date;
      setViewToDate(selectedDate);
      disarmDelete();
      render();
    });

    els.sideList.addEventListener('click', handleSideClick);

    els.addTask.addEventListener('click', () => {
      if (!state) return;
      const defaultDate = selectedDate < todayKey ? todayKey : selectedDate;
      modal.openCreate({ date: defaultDate, basePriority: 2 });
    });

    els.btnNote.addEventListener('click', () => api.openNote());
    els.btnClose.addEventListener('click', () => api.hideWindow('calendar'));
    els.btnPin.addEventListener('click', async () => {
      const current = Boolean(state && state.settings.calendarAlwaysOnTop);
      try {
        await api.setPin('calendar', !current);
        toast({ text: !current ? '日历已置顶' : '已取消日历置顶', icon: 'pin', duration: 2200 });
      } catch (_) { /* ignore */ }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') disarmDelete();
    });
  }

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

    api.onDayChanged(() => render());
  }

  async function init() {
    bindEvents();
    subscribe();
    try {
      state = await api.getState();
      const now = new Date();
      todayKey = L.toDateKey(now);
      viewYear = now.getFullYear();
      viewMonth = now.getMonth();
      selectedDate = todayKey;
      render();
    } catch (err) {
      console.error('日历初始化失败', err);
    }
    setInterval(() => {
      if (document.querySelector('#task-modal.is-open')) return;
      render();
    }, 30000);
  }

  init();
})();
