/* ==========================================================================
   小满待办 3.5.0 · 全平台版（移动优先 PWA）
   - 数据只保存在本机 localStorage，纯前端、零依赖、离线可用
   - 业务规则全部复用 logic.js（与桌面版同源）
   ========================================================================== */
(function () {
  'use strict';

  var logic = window.XiaomanLogic;
  var APP_VERSION = '3.5.0';
  var STORE_KEY = 'xiaoman.mobile.v1';
  var REMIND_CATCHUP_MS = 15 * 60 * 1000;
  var SNOOZE_MS = 10 * 60 * 1000;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function genId() {
    return 'm-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }
  function nowIso() { return new Date().toISOString(); }

  /* ───────────── 图标（原创线性 SVG） ───────────── */
  var ICONS = {
    sprout: '<path d="M12 21v-9"/><path d="M12 14.5c-4.4 0-7.5-2.6-7.5-7 4.5 0 7.5 2.6 7.5 7Z"/><path d="M12 12c0-4.2 2.9-7 7.5-7 0 4.2-2.9 7-7.5 7Z"/><path d="M7.5 21h9"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    bell: '<path d="M6.2 16.5V11a5.8 5.8 0 0111.6 0v5.5l1.5 2H4.7z"/><path d="M10 20.4a2.2 2.2 0 004 0"/>',
    flag: '<path d="M6 21V4M6 5h11l-2.5 4L17 13H6"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    palette: '<path d="M12 3a9 9 0 100 18c1.5 0 2.2-1 1.4-2.2-.8-1.2 0-2.8 1.7-2.8H17a4 4 0 004-4c0-5-4-9-9-9z"/><circle cx="7.8" cy="11" r="1"/><circle cx="10.2" cy="7.4" r="1"/><circle cx="14.6" cy="7.2" r="1"/>',
    chevronLeft: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
    chevronRight: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
    roll: '<path d="M4 9h10.5a4.5 4.5 0 010 9H8"/><path d="M7.5 5.5L4 9l3.5 3.5"/>',
    sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
    download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/>',
    upload: '<path d="M12 16V5M7.5 9.5L12 5l4.5 4.5M5 20h14"/>',
    archive: '<rect x="3.5" y="4.5" width="17" height="4.5" rx="1.6"/><path d="M5.2 9v8.8A2.2 2.2 0 007.4 20h9.2a2.2 2.2 0 002.2-2.2V9M9.8 13h4.4"/>',
    chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12.5 16V8M17 16v-6.5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8v.4"/>',
    user: '<circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20c.8-3.6 3.6-5.6 7.2-5.6s6.4 2 7.2 5.6"/>',
    note: '<rect x="5" y="3.5" width="14" height="17" rx="3.2"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4"/>'
  };
  function icon(name, size) {
    var s = size || 18;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  /* ───────────── 数据层 ───────────── */
  function freshState() {
    return { version: 1, tasks: [], settings: { skin: 'default', notify: false }, fired: [] };
  }

  function normalizeTask(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var title = String(raw.title == null ? '' : raw.title).trim().slice(0, 120);
    if (!title) return null;
    var baseNum = Number(raw.basePriority);
    var basePriority = (baseNum === 0 || baseNum === 1 || baseNum === 2 || baseNum === 3) ? baseNum : 2;
    var date = logic.isValidDateKey(raw.date) ? raw.date : null;
    var time = date && logic.isValidTime(raw.time) ? raw.time : null;
    var remindMode = date ? logic.normalizeRemindMode(raw.remindMode, Boolean(time)) : 'none';
    var completed = Boolean(raw.completed);
    var now = nowIso();
    var completedAt = null;
    if (completed) {
      completedAt = (typeof raw.completedAt === 'string' && !isNaN(Date.parse(raw.completedAt))) ? raw.completedAt : now;
    }
    var snooze = Number(raw.snoozeUntil);
    return {
      id: (typeof raw.id === 'string' && raw.id.trim()) ? raw.id.trim().slice(0, 60) : genId(),
      title: title,
      note: String(raw.note == null ? '' : raw.note).trim().slice(0, 500),
      basePriority: basePriority,
      date: date,
      time: time,
      remindMode: remindMode,
      completed: completed,
      completedAt: completedAt,
      createdAt: (typeof raw.createdAt === 'string' && !isNaN(Date.parse(raw.createdAt))) ? raw.createdAt : now,
      updatedAt: (typeof raw.updatedAt === 'string' && !isNaN(Date.parse(raw.updatedAt))) ? raw.updatedAt : now,
      snoozeUntil: (!completed && isFinite(snooze) && snooze > 0) ? snooze : null
    };
  }

  function sanitizeState(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var tasks = [];
    var seen = {};
    if (Array.isArray(src.tasks)) {
      src.tasks.forEach(function (item) {
        var task = normalizeTask(item);
        if (!task) return;
        while (seen[task.id]) task.id = genId();
        seen[task.id] = true;
        tasks.push(task);
      });
    }
    var settings = src.settings && typeof src.settings === 'object' ? src.settings : {};
    var fired = Array.isArray(src.fired) ? src.fired.filter(function (k) { return typeof k === 'string'; }).slice(-300) : [];
    return {
      version: 1,
      tasks: tasks,
      settings: { skin: logic.normalizeSkin(settings.skin), notify: Boolean(settings.notify) },
      fired: fired
    };
  }

  var state = loadState();
  var storageWarned = false;

  function loadState() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return freshState();
      return sanitizeState(JSON.parse(raw));
    } catch (err) {
      return freshState();
    }
  }

  function save() {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (err) {
      if (!storageWarned) {
        storageWarned = true;
        showToast('本机存储不可用，数据可能无法保存');
      }
    }
  }

  /* ───────────── 运行期 UI 状态 ───────────── */
  var ui = {
    tab: 'note',
    quickDate: logic.toDateKey(new Date()),
    calY: new Date().getFullYear(),
    calM: new Date().getMonth(),
    calSelected: logic.toDateKey(new Date()),
    showDone: false,
    sheetMode: null,
    editingId: null,
    draft: null,
    reminderQueue: [],
    toastTimer: null,
    deletingId: null,
    deletingTimer: null,
    confirmResolve: null
  };

  function todayKey() { return logic.toDateKey(new Date()); }

  function shortDate(key) {
    if (!logic.isValidDateKey(key)) return '';
    var d = logic.fromDateKey(key);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  function weekdayName(key) { return logic.weekdayLabel(key); }

  /* ───────────── Toast ───────────── */
  function hideToast() {
    var el = $('#toast');
    if (el.hidden) return;
    el.classList.add('is-leaving');
    setTimeout(function () {
      if (el.classList.contains('is-leaving')) {
        el.hidden = true;
        el.classList.remove('is-leaving');
      }
    }, 190);
  }
  function showToast(message, opts) {
    opts = opts || {};
    var el = $('#toast');
    clearTimeout(ui.toastTimer);
    el.hidden = false;
    el.classList.remove('is-leaving');
    el.innerHTML = '';
    var span = document.createElement('span');
    span.textContent = message;
    el.appendChild(span);
    if (opts.actionLabel && typeof opts.onAction === 'function') {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = opts.actionLabel;
      btn.addEventListener('click', function () {
        hideToast();
        opts.onAction();
      }, { once: true });
      el.appendChild(btn);
    }
    var ms = opts.duration || (opts.actionLabel ? 5000 : 2400);
    ui.toastTimer = setTimeout(hideToast, ms);
  }

  /* ───────────── 外观 ───────────── */
  function applySkin() {
    var skin = logic.normalizeSkin(state.settings.skin);
    state.settings.skin = skin;
    document.body.dataset.skin = skin;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      var bg = getComputedStyle(document.body).getPropertyValue('--bg-2').trim();
      if (bg) meta.setAttribute('content', bg);
    }
  }
  function setSkin(id) {
    var skin = logic.normalizeSkin(id);
    if (skin === state.settings.skin) return;
    state.settings.skin = skin;
    save();
    applySkin();
    renderMine();
    showToast('已换成「' + logic.skinMeta(skin).name + '」外观');
  }
  function cycleSkin() {
    var order = logic.SKINS.map(function (s) { return s.id; });
    var idx = order.indexOf(state.settings.skin);
    setSkin(order[(idx + 1) % order.length]);
  }

  /* ───────────── 任务列表渲染 ───────────── */
  function taskCard(task, now, today) {
    var p = logic.getPriority(task, now);
    var place = logic.placement(task, today);
    var level = task.completed ? task.basePriority : p.level;
    var hasTime = Boolean(task.date && logic.isValidTime(task.time));
    var metaDate = '';
    if (!task.date) metaDate = '未设日期';
    else if (hasTime) metaDate = logic.dateLabel(task.date, today) + ' ' + task.time;
    else metaDate = logic.dateLabel(task.date, today) + '全天';
    var overdue = !task.completed && p.overdue;
    var remLabel = task.date ? logic.reminderLabel(task.remindMode, hasTime) : '不提醒';
    var meta = [];
    meta.push('<span class="meta-item' + (overdue ? ' is-overdue' : '') + '">' + icon(hasTime ? 'clock' : 'calendar', 13) + esc(metaDate) + '</span>');
    if (remLabel !== '不提醒' && !task.completed) {
      meta.push('<span class="meta-item remind-on">' + icon('bell', 13) + '提醒 · ' + esc(remLabel) + '</span>');
    }
    if (place.carried && !task.completed) {
      meta.push('<span class="meta-item carried">' + icon('roll', 13) + '顺延 ' + place.days + ' 天 · 原定 ' + esc(shortDate(place.rolledFrom)) + '</span>');
    }
    if (task.completed && place.lateCompleted) {
      meta.push('<span class="meta-item">' + icon('check', 13) + '延期完成</span>');
    }
    var top = '<span class="prio-badge">' + esc(logic.PRIORITIES[level].label) + '</span>';
    if (!task.completed && p.escalated) {
      top += '<span class="escalate-chip" title="' + esc(p.reason) + '">↑ 自动升级</span>';
    }
    var confirming = ui.deletingId === task.id;
    return '' +
      '<article class="task prio-' + level + (task.completed ? ' is-done' : '') + (overdue ? ' is-overdue' : '') + '" data-id="' + esc(task.id) + '">' +
        '<button type="button" class="check" data-action="toggle" aria-label="' + (task.completed ? '标记为未完成' : '标记为完成') + '" aria-pressed="' + (task.completed ? 'true' : 'false') + '"><span class="check-circle">' + icon('check', 14) + '</span></button>' +
        '<div class="task-body" data-action="edit" role="button" tabindex="0" aria-label="编辑待办：' + esc(task.title) + '">' +
          '<div class="task-top">' + top + '</div>' +
          '<div class="task-title">' + esc(task.title) + '</div>' +
          (task.note ? '<div class="task-note">' + esc(task.note) + '</div>' : '') +
          '<div class="task-meta">' + meta.join('') + '</div>' +
        '</div>' +
        '<button type="button" class="task-del' + (confirming ? ' is-confirming' : '') + '" data-action="delete" aria-label="删除待办" title="删除">' + (confirming ? '再点一次' : icon('trash', 16)) + '</button>' +
      '</article>';
  }

  function renderHero(now, today) {
    var d = logic.fromDateKey(today);
    $('#date-cn').textContent = (d.getMonth() + 1) + '月' + d.getDate() + '日';
    $('#date-sub').textContent = weekdayName(today) + ' · ' + d.getFullYear() + '年';
    var prog = logic.dailyProgress(state.tasks, today, now);
    var ring = $('#progress-ring');
    ring.style.setProperty('--pct', String(prog.percent));
    ring.setAttribute('aria-label', '今日进度 ' + prog.percent + '%');
    $('#progress-percent').textContent = prog.percent + '%';
    $('#progress-bar').style.width = prog.percent + '%';
    var text;
    if (prog.total === 0) text = '今天还没有安排';
    else if (prog.done >= prog.total) text = '今天的 ' + prog.total + ' 件事都完成啦';
    else text = '今日进度 ' + prog.done + '/' + prog.total + ' · 还剩 ' + (prog.total - prog.done) + ' 件';
    $('#progress-text').textContent = text;
  }

  function renderNote() {
    var now = Date.now();
    var today = todayKey();
    renderHero(now, today);
    var pending = logic.sortActive(state.tasks.filter(function (t) { return !t.completed; }), now);
    var done = logic.sortCompleted(state.tasks.filter(function (t) { return t.completed; }));
    $('#pending-count').textContent = String(pending.length);
    $('#done-count').textContent = String(done.length);
    $('#pending-list').innerHTML = pending.map(function (t) { return taskCard(t, now, today); }).join('');
    $('#empty-state').hidden = state.tasks.length > 0;
    $('#done-head').hidden = done.length === 0;
    var showList = ui.showDone && done.length > 0;
    $('#done-list').hidden = !showList;
    $('#done-toggle').setAttribute('aria-expanded', showList ? 'true' : 'false');
    $('#done-list').innerHTML = showList ? done.map(function (t) { return taskCard(t, now, today); }).join('') : '';
  }

  /* ───────────── 快速添加 ───────────── */
  function initQuickSelect() {
    var sel = $('#quick-prio');
    sel.innerHTML = logic.PRIORITY_ORDER.map(function (level) {
      return '<option value="' + level + '">' + esc(logic.PRIORITIES[level].label) + '</option>';
    }).join('');
    sel.value = '2';
  }
  function quickDateText(key) {
    var today = todayKey();
    if (key === today) return '今天';
    if (key === logic.addDays(today, 1)) return '明天';
    return shortDate(key);
  }
  function updateQuickDateUI() {
    var today = todayKey();
    if (!logic.isValidDateKey(ui.quickDate) || ui.quickDate < today) ui.quickDate = today;
    var input = $('#quick-date');
    input.min = today;
    input.value = ui.quickDate;
    $('#quick-date-label').textContent = quickDateText(ui.quickDate);
    $('#quick-date-wrap').classList.toggle('is-set', ui.quickDate !== today);
  }
  function quickBasePriority() {
    var n = Number($('#quick-prio').value);
    return (n === 0 || n === 1 || n === 2 || n === 3) ? n : 2;
  }
  function syncQuickPrioStyle() {
    var level = quickBasePriority();
    var wrap = $('#quick-prio-wrap');
    wrap.classList.remove('prio-0', 'prio-1', 'prio-2', 'prio-3');
    wrap.classList.add('prio-' + level);
  }
  function addQuickTask() {
    var input = $('#quick-input');
    var title = input.value.trim();
    if (!title) {
      var row = input.closest('.quick-row');
      row.classList.remove('is-shake');
      void row.offsetWidth;
      row.classList.add('is-shake');
      input.focus();
      return;
    }
    var today = todayKey();
    var date = logic.isValidDateKey(ui.quickDate) && ui.quickDate >= today ? ui.quickDate : today;
    var now = nowIso();
    var task = normalizeTask({
      title: title,
      basePriority: quickBasePriority(),
      date: date,
      time: null,
      remindMode: 'none',
      completed: false,
      createdAt: now,
      updatedAt: now
    });
    if (!task) return;
    state.tasks.push(task);
    save();
    input.value = '';
    renderAll();
    showToast('已记下 · ' + logic.dateLabel(date, todayKey()));
  }

  /* ───────────── 任务操作 ───────────── */
  function findTask(id) {
    for (var i = 0; i < state.tasks.length; i += 1) {
      if (state.tasks[i].id === id) return state.tasks[i];
    }
    return null;
  }

  function removeReminder(id) {
    var idx = ui.reminderQueue.indexOf(id);
    if (idx >= 0) ui.reminderQueue.splice(idx, 1);
    renderReminder();
  }

  function toggleTask(id) {
    var task = findTask(id);
    if (!task) return;
    task.completed = !task.completed;
    task.completedAt = task.completed ? nowIso() : null;
    task.updatedAt = nowIso();
    if (task.completed) task.snoozeUntil = null;
    save();
    if (task.completed) removeReminder(id);
    renderAll();
    if (task.completed) {
      var prog = logic.dailyProgress(state.tasks, todayKey(), Date.now());
      if (prog.total > 0 && prog.done === prog.total) showToast('全部完成啦，今天辛苦了');
      else showToast('完成一件，真棒' + (prog.total ? '（' + prog.done + '/' + prog.total + '）' : ''));
    }
  }

  function handleDeleteClick(id) {
    if (ui.deletingId !== id) {
      ui.deletingId = id;
      clearTimeout(ui.deletingTimer);
      ui.deletingTimer = setTimeout(function () {
        ui.deletingId = null;
        renderAll();
      }, 3200);
      renderAll();
      return;
    }
    clearTimeout(ui.deletingTimer);
    ui.deletingId = null;
    removeTaskWithUndo(id);
  }

  function removeTaskWithUndo(id) {
    var idx = -1;
    for (var i = 0; i < state.tasks.length; i += 1) {
      if (state.tasks[i].id === id) { idx = i; break; }
    }
    if (idx < 0) return;
    var removed = state.tasks.splice(idx, 1)[0];
    removeReminder(id);
    ui.reminderQueue = ui.reminderQueue.filter(function (rid) { return rid !== id; });
    save();
    renderAll();
    showToast('已删除这条待办', {
      actionLabel: '撤销',
      onAction: function () {
        var exists = state.tasks.some(function (t) { return t.id === removed.id; });
        if (!exists) {
          state.tasks.splice(Math.min(idx, state.tasks.length), 0, removed);
          save();
          renderAll();
          showToast('已恢复刚才的待办');
        }
      }
    });
  }

  function toggleDoneList() {
    ui.showDone = !ui.showDone;
    renderNote();
  }

  function clearDone() {
    var done = state.tasks.filter(function (t) { return t.completed; });
    if (!done.length) return;
    confirmDialog('清除已完成待办？', '将清除 ' + done.length + ' 条已完成的待办，清除后无法撤销。', '清除').then(function (ok) {
      if (!ok) return;
      state.tasks = state.tasks.filter(function (t) { return !t.completed; });
      save();
      renderAll();
      showToast('已清除 ' + done.length + ' 条已完成待办');
    });
  }

  /* ───────────── 日历 ───────────── */
  function renderCalendar() {
    var now = Date.now();
    var today = todayKey();
    var y = ui.calY;
    var m = ui.calM;
    $('#cal-title').textContent = y + '年' + (m + 1) + '月';
    var cells = logic.monthMatrix(y, m);
    var html = cells.map(function (key) {
      var d = logic.fromDateKey(key);
      var inMonth = d.getMonth() === m && d.getFullYear() === y;
      var info = logic.calendarForDate(key, state.tasks, today);
      var openPool = logic.sortActive(info.active.concat(info.rolled), now);
      var undone = openPool.length;
      var doneCount = info.completed.length;
      var dots = [];
      openPool.slice(0, 3).forEach(function (t) {
        dots.push('<i class="prio-' + logic.getPriority(t, now).level + '"></i>');
      });
      if (undone === 0 && doneCount > 0) dots.push('<i class="is-done"></i>');
      else if (undone > 0 && undone < 3 && doneCount > 0) dots.push('<i class="is-done"></i>');
      var total = undone + doneCount;
      if (total > dots.length && dots.length >= 3) dots.push('<i class="more">+</i>');
      var cls = ['cal-cell'];
      if (!inMonth) cls.push('is-other');
      var wd = (d.getDay() + 6) % 7;
      if (wd >= 5) cls.push('is-weekend');
      if (key === today) cls.push('is-today');
      if (key === ui.calSelected) cls.push('is-selected');
      var label = (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + weekdayName(key) + (key === today ? ' 今天' : '') + '，' + total + ' 项待办';
      return '<button type="button" class="' + cls.join(' ') + '" data-action="cal-select" data-key="' + key + '" aria-label="' + esc(label) + '" aria-pressed="' + (key === ui.calSelected ? 'true' : 'false') + '">' +
        '<span class="cal-num">' + d.getDate() + '</span>' +
        '<span class="cal-dots">' + dots.join('') + '</span>' +
      '</button>';
    }).join('');
    $('#cal-grid').innerHTML = html;
    renderCalendarDetail();
  }

  function renderCalendarDetail() {
    var now = Date.now();
    var today = todayKey();
    var key = logic.isValidDateKey(ui.calSelected) ? ui.calSelected : today;
    var d = logic.fromDateKey(key);
    var info = logic.calendarForDate(key, state.tasks, today);
    var active = logic.sortActive(info.active, now);
    var rolled = logic.sortActive(info.rolled, now);
    var done = logic.sortCompleted(info.completed);
    var rel = key === today ? '今天' : (key === logic.addDays(today, 1) ? '明天' : (key === logic.addDays(today, -1) ? '昨天' : ''));
    var parts = [];
    parts.push('<div class="detail-head">' +
      '<div><div class="detail-date">' + (d.getMonth() + 1) + '月' + d.getDate() + '日 <small>' + weekdayName(key) + '</small>' + (rel ? ' <span class="rel-chip">' + rel + '</span>' : '') + '</div>' +
      '<div class="detail-sub">待办 ' + active.length + ' · 顺延 ' + rolled.length + ' · 完成 ' + done.length + '</div></div>' +
      '<button type="button" class="detail-add" data-action="cal-add">' + icon('plus', 14) + '加一条</button>' +
    '</div>');

    if (active.length) {
      parts.push('<div class="cal-group-title"><span class="count-pill">' + active.length + '</span>待办</div>');
      parts.push('<div class="task-list">' + active.map(function (t) { return taskCard(t, now, today); }).join('') + '</div>');
    }
    if (rolled.length) {
      parts.push('<div class="cal-group-title rolled"><span class="count-pill">' + rolled.length + '</span>已顺延至今天</div>');
      parts.push('<div class="task-list">' + rolled.map(function (t) { return taskCard(t, now, today); }).join('') + '</div>');
    }
    if (done.length) {
      parts.push('<div class="cal-group-title"><span class="count-pill soft">' + done.length + '</span>已完成</div>');
      parts.push('<div class="task-list done-list">' + done.map(function (t) { return taskCard(t, now, today); }).join('') + '</div>');
    }
    if (!active.length && !rolled.length && !done.length) {
      parts.push('<div class="cal-empty"><b>这一天还没有安排</b>' + (key < today ? '过去的日子也可以补记，或回今天看看。' : '点右上角「加一条」，给这一天写点什么。') + '</div>');
    }
    if (key === today) {
      parts.push('<p class="detail-hint">今天之前没做完的待办会自动顺延到今天，并保留原定日期。点其他日期可以查看那天的安排。</p>');
    }
    $('#cal-detail').innerHTML = parts.join('');
  }

  function changeMonth(delta) {
    var dt = new Date(ui.calY, ui.calM + delta, 1);
    ui.calY = dt.getFullYear();
    ui.calM = dt.getMonth();
    var today = todayKey();
    var todayDate = logic.fromDateKey(today);
    if (todayDate.getFullYear() === ui.calY && todayDate.getMonth() === ui.calM) ui.calSelected = today;
    else ui.calSelected = logic.toDateKey(dt);
    renderCalendar();
  }

  function goCalToday() {
    var today = todayKey();
    var dt = logic.fromDateKey(today);
    ui.calY = dt.getFullYear();
    ui.calM = dt.getMonth();
    ui.calSelected = today;
    renderCalendar();
  }

  function selectCalDate(key) {
    if (!logic.isValidDateKey(key)) return;
    var changed = ui.calSelected !== key;
    ui.calSelected = key;
    renderCalendar();
    if (changed) {
      var detail = $('#cal-detail');
      if (detail && detail.scrollIntoView) {
        try { detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (err) { /* ignore */ }
      }
    }
  }

  /* ───────────── 我的 / 设置 ───────────── */
  function detectPlatform() {
    var ua = navigator.userAgent || '';
    var inApp = /XiaomanTodoApp/i.test(ua);
    var standalone = false;
    try { standalone = window.matchMedia('(display-mode: standalone)').matches; } catch (err) { standalone = false; }
    if (window.navigator.standalone === true) standalone = true;
    var os = '浏览器';
    if (/HarmonyOS|OpenHarmony/i.test(ua)) os = '鸿蒙';
    else if (/Android/i.test(ua)) os = 'Android';
    else if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) os = 'iPhone / iPad';
    else if (/Windows/i.test(ua)) os = 'Windows';
    else if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
    else if (/Linux/i.test(ua)) os = 'Linux';
    if (inApp) return os + ' 应用 · 3.5.0';
    if (standalone) return os + ' · 已安装到主屏幕';
    return os + ' · 浏览器';
  }

  var SKIN_SWATCH = {
    default: { bg: 'linear-gradient(140deg, #fbf6ea 0 55%, #44705f 55%)', dot: '#d9614c' },
    spring: { bg: 'linear-gradient(140deg, #fdf0e6 0 55%, #bf3b2f 55%)', dot: '#e0b24a' },
    winter: { bg: 'linear-gradient(140deg, #f7fbfd 0 55%, #4284ad 55%)', dot: '#cfe4f2' },
    goat: { bg: 'linear-gradient(140deg, #f8ead8 0 55%, #b43b2c 55%)', dot: '#e6b64c' }
  };

  function notificationSupported() { return typeof window.Notification !== 'undefined'; }
  function notifyPermission() {
    if (!notificationSupported()) return 'unsupported';
    try { return Notification.permission; } catch (err) { return 'unsupported'; }
  }

  function renderMine() {
    var now = Date.now();
    var today = todayKey();
    $('#platform-chip').textContent = detectPlatform();

    // 外观
    $('#skin-grid').innerHTML = logic.SKINS.map(function (skin) {
      var sw = SKIN_SWATCH[skin.id] || SKIN_SWATCH.default;
      var active = skin.id === state.settings.skin;
      return '<button type="button" class="skin-opt' + (active ? ' is-active' : '') + '" data-action="set-skin" data-skin="' + skin.id + '" aria-pressed="' + (active ? 'true' : 'false') + '" title="' + esc(skin.hint) + '">' +
        '<span class="skin-swatch" style="background:' + sw.bg + ';--sw-dot:' + sw.dot + '"></span>' +
        '<span class="skin-name">' + esc(skin.name) + '</span>' +
      '</button>';
    }).join('');

    // 提醒
    var perm = notifyPermission();
    var desc = $('#notify-desc');
    var btn = $('#notify-btn');
    var testBtn = $('#notify-test-btn');
    btn.disabled = false;
    btn.className = 'btn-primary';
    testBtn.hidden = true;
    if (perm === 'unsupported') {
      desc.textContent = '当前环境不支持系统通知，但应用内的到点提醒卡片照常工作。';
      btn.hidden = true;
    } else if (perm === 'denied') {
      desc.textContent = '系统通知被拒绝了。请到浏览器或系统设置里重新允许；应用内的到点提醒卡片仍会照常弹出。';
      btn.hidden = false;
      btn.textContent = '系统通知未授权';
      btn.disabled = true;
      btn.className = 'btn-ghost';
    } else if (perm === 'granted') {
      if (state.settings.notify) {
        desc.textContent = '系统通知已开启：退到后台或锁屏时，到点也会收到通知（以系统省电策略为准）。';
        btn.hidden = false;
        btn.textContent = '关闭系统通知';
        btn.className = 'btn-ghost';
        testBtn.hidden = false;
      } else {
        desc.textContent = '已获得系统通知权限，但开关还没打开。';
        btn.hidden = false;
        btn.textContent = '开启系统通知';
      }
    } else {
      desc.textContent = '到点后，小满会在应用内弹出提醒卡片。开启系统通知，切到后台时也能收到。';
      btn.hidden = false;
      btn.textContent = '开启系统通知';
    }

    // 统计
    var prog = logic.dailyProgress(state.tasks, today, now);
    var totalDone = state.tasks.filter(function (t) { return t.completed; }).length;
    var stats = [
      { num: prog.total, label: '今日待办' },
      { num: prog.done, label: '今日完成' },
      { num: prog.percent + '%', label: '今日完成率' },
      { num: totalDone, label: '累计完成' }
    ];
    $('#stat-grid').innerHTML = stats.map(function (s) {
      return '<div class="stat-box"><div class="stat-num">' + esc(s.num) + '</div><div class="stat-label">' + esc(s.label) + '</div></div>';
    }).join('');
  }

  /* ───────────── 系统通知 ───────────── */
  var swRegistration = null;
  function getSwReg() {
    if (swRegistration) return Promise.resolve(swRegistration);
    if (!('serviceWorker' in navigator)) return Promise.resolve(null);
    return Promise.race([
      navigator.serviceWorker.ready.catch(function () { return null; }),
      new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 1500); })
    ]);
  }

  function systemNotify(title, body, tag) {
    if (!(state.settings.notify && notificationSupported() && notifyPermission() === 'granted')) {
      return Promise.resolve(false);
    }
    var opts = { body: body, tag: tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', lang: 'zh-CN' };
    return getSwReg().then(function (reg) {
      if (reg && typeof reg.showNotification === 'function') {
        return reg.showNotification(title, opts).then(function () { return true; }).catch(function () { return false; });
      }
      return false;
    }).then(function (done) {
      if (done) return true;
      try {
        var n = new Notification(title, opts);
        n.onclick = function () { try { window.focus(); } catch (err) { /* ignore */ } n.close(); };
        return true;
      } catch (err) {
        return false;
      }
    });
  }

  function onNotifyButtonClick() {
    var perm = notifyPermission();
    if (perm === 'unsupported' || perm === 'denied') return;
    if (perm === 'granted') {
      state.settings.notify = !state.settings.notify;
      save();
      renderMine();
      showToast(state.settings.notify ? '系统通知已开启' : '系统通知已关闭');
      return;
    }
    Promise.resolve()
      .then(function () { return Notification.requestPermission(); })
      .then(function (res) {
        if (res === 'granted') {
          state.settings.notify = true;
          save();
          showToast('系统通知已开启');
        } else {
          showToast(res === 'denied' ? '系统通知未授权，应用内提醒照常' : '已取消开启');
        }
      })
      .catch(function () { showToast('无法请求通知权限'); })
      .then(function () { renderMine(); });
  }

  function onNotifyTestClick() {
    if (!state.settings.notify || notifyPermission() !== 'granted') {
      showToast('请先开启系统通知');
      return;
    }
    systemNotify('小满待办 · 测试通知', '如果你看到这条通知，说明到点提醒可以正常送达。', 'xiaoman-test').then(function (ok) {
      showToast(ok ? '已发送测试通知；没看到请检查系统通知权限' : '发送失败，请检查通知权限');
    });
  }

  /* ───────────── 到点提醒 ───────────── */
  function reminderBody(task) {
    var today = todayKey();
    var hasTime = Boolean(task.date && logic.isValidTime(task.time));
    if (!task.date) return '未设日期';
    if (hasTime) return logic.dateLabel(task.date, today) + ' ' + task.time + ' 截止';
    return logic.dateLabel(task.date, today) + '全天 · 原定 ' + shortDate(task.date);
  }

  function fireSystemNotification(task) {
    var body = reminderBody(task);
    if (task.note) body += ' · ' + task.note.slice(0, 60);
    systemNotify('小满待办 · 到点提醒', task.title + '\n' + body, 'xiaoman-' + task.id);
  }

  function enqueueReminder(taskId) {
    var task = findTask(taskId);
    if (!task || task.completed) return false;
    if (ui.reminderQueue.indexOf(taskId) >= 0) return false;
    ui.reminderQueue.push(taskId);
    fireSystemNotification(task);
    return true;
  }

  function renderReminder() {
    var host = $('#reminder-host');
    while (ui.reminderQueue.length) {
      var first = findTask(ui.reminderQueue[0]);
      if (first && !first.completed) break;
      ui.reminderQueue.shift();
    }
    if (!ui.reminderQueue.length) { host.innerHTML = ''; return; }
    var task = findTask(ui.reminderQueue[0]);
    if (!task) { host.innerHTML = ''; return; }
    var now = Date.now();
    var p = logic.getPriority(task, now);
    var hasTime = Boolean(task.date && logic.isValidTime(task.time));
    var when = hasTime ? ('截止 ' + logic.dateLabel(task.date, todayKey()) + ' ' + task.time) : ('原定 ' + shortDate(task.date) + '全天');
    var queueNote = ui.reminderQueue.length > 1 ? ' · 还有 ' + (ui.reminderQueue.length - 1) + ' 条排队中' : '';
    host.innerHTML = '<div class="reminder-card prio-' + p.level + '" role="alert">' +
      '<div class="reminder-head">' + icon('bell', 15) + '<span>到点提醒</span><span class="prio-badge">' + esc(p.label) + '</span><span class="rem-time">' + logic.formatTime24(now) + '</span></div>' +
      '<div class="reminder-title">' + esc(task.title) + '</div>' +
      '<div class="reminder-sub">' + esc(when) + (task.note ? ' · ' + esc(task.note) : '') + queueNote + '</div>' +
      '<div class="reminder-actions">' +
        '<button type="button" class="rem-snooze" data-action="rem-snooze" data-id="' + esc(task.id) + '">稍后 10 分钟</button>' +
        '<button type="button" class="rem-done" data-action="rem-done" data-id="' + esc(task.id) + '">完成</button>' +
        '<button type="button" class="rem-dismiss" data-action="rem-dismiss" data-id="' + esc(task.id) + '">知道了</button>' +
      '</div>' +
    '</div>';
  }

  function checkReminders() {
    var now = Date.now();
    var changed = false;
    var added = false;
    state.tasks.forEach(function (task) {
      if (task.completed) return;
      if (task.snoozeUntil) {
        if (task.snoozeUntil <= now) {
          task.snoozeUntil = null;
          changed = true;
          if (enqueueReminder(task.id)) added = true;
        }
        return;
      }
      var preview = logic.computeRemindPreview(task, now);
      if (preview.at == null) return;
      if (preview.at > now) return;
      var key = task.id + '|' + preview.at;
      if (state.fired.indexOf(key) >= 0) return;
      state.fired.push(key);
      changed = true;
      if (now - preview.at <= REMIND_CATCHUP_MS) {
        if (enqueueReminder(task.id)) added = true;
      }
    });
    if (state.fired.length > 300) {
      state.fired = state.fired.slice(-300);
      changed = true;
    }
    if (changed) save();
    if (added) renderReminder();
  }

  function snoozeReminder(id) {
    var task = findTask(id);
    if (!task) return;
    task.snoozeUntil = Date.now() + SNOOZE_MS;
    task.updatedAt = nowIso();
    save();
    removeReminder(id);
    showToast('好，10 分钟后再提醒你');
  }

  /* ───────────── 新建 / 编辑抽屉 ───────────── */
  function syncBodyLock() {
    var anyOpen = !$('#task-sheet').hidden || !$('#confirm-sheet').hidden;
    document.body.classList.toggle('sheet-open', anyOpen);
  }

  function openTaskSheet(mode, id, preset) {
    preset = preset || {};
    var draft;
    if (mode === 'edit') {
      var task = findTask(id);
      if (!task) return;
      ui.editingId = id;
      draft = {
        title: task.title,
        note: task.note,
        basePriority: task.basePriority,
        date: task.date,
        time: task.time || '',
        remindMode: task.remindMode
      };
    } else {
      ui.editingId = null;
      var today = todayKey();
      draft = {
        title: String(preset.title || '').slice(0, 120),
        note: '',
        basePriority: (preset.basePriority === 0 || preset.basePriority === 1 || preset.basePriority === 2 || preset.basePriority === 3) ? preset.basePriority : 2,
        date: logic.isValidDateKey(preset.date) ? preset.date : today,
        time: '',
        remindMode: 'none'
      };
    }
    ui.sheetMode = mode;
    ui.draft = draft;
    renderTaskSheet();
    var sheet = $('#task-sheet');
    sheet.hidden = false;
    syncBodyLock();
    sheet.querySelector('.sheet').scrollTop = 0;
    if (mode === 'create' && !draft.title) {
      setTimeout(function () { try { $('#tm-title').focus(); } catch (err) { /* ignore */ } }, 120);
    }
  }

  function closeTaskSheet() {
    var sheet = $('#task-sheet');
    if (sheet.hidden) return;
    sheet.hidden = true;
    ui.sheetMode = null;
    ui.editingId = null;
    ui.draft = null;
    syncBodyLock();
  }

  function currentSheetTask() {
    var d = ui.draft || {};
    var date = logic.isValidDateKey(d.date) ? d.date : null;
    var time = (date && logic.isValidTime(d.time)) ? d.time : null;
    var remindMode = date ? logic.normalizeRemindMode(d.remindMode, Boolean(time)) : 'none';
    return { basePriority: d.basePriority, date: date, time: time, remindMode: remindMode };
  }

  function renderTaskSheet() {
    var d = ui.draft;
    if (!d) return;
    var editing = ui.sheetMode === 'edit';
    $('#sheet-title').textContent = editing ? '编辑待办' : '新建待办';
    $('#tm-delete').hidden = !editing;
    $('#tm-title').value = d.title || '';
    $('#tm-note').value = d.note || '';
    var hasDate = logic.isValidDateKey(d.date);
    if (!hasDate) { d.date = null; d.time = ''; d.remindMode = 'none'; }
    $('#tm-date').value = d.date || '';
    $('#tm-time').value = d.time || '';
    $('#tm-time').disabled = !d.date;
    $('#tm-date-clear').hidden = !d.date;
    var timeInput = $('#tm-time');
    timeInput.style.opacity = d.date ? '1' : '0.45';

    // 基础重要程度
    $('#tm-prio-grid').innerHTML = logic.PRIORITY_ORDER.map(function (level) {
      var meta = logic.PRIORITIES[level];
      var active = level === d.basePriority;
      return '<button type="button" class="prio-opt prio-' + level + (active ? ' is-active' : '') + '" data-action="tm-prio" data-level="' + level + '" role="radio" aria-checked="' + (active ? 'true' : 'false') + '">' +
        '<span class="dot"></span><span class="txt"><b>' + esc(meta.label) + '</b><small>' + esc(meta.short) + '</small></span>' +
      '</button>';
    }).join('');

    // 提醒选项
    var hasTime = Boolean(d.date && logic.isValidTime(d.time));
    var opts = logic.reminderOptions(hasDate, hasTime);
    var current = logic.normalizeRemindMode(d.remindMode, hasTime);
    d.remindMode = opts.some(function (o) { return o.value === current; }) ? current : 'none';
    var remindSel = $('#tm-remind');
    remindSel.innerHTML = opts.map(function (o) {
      return '<option value="' + o.value + '">' + esc(o.label) + '</option>';
    }).join('');
    remindSel.value = d.remindMode;
    remindSel.disabled = !hasDate;

    // 规则提示
    var temp = currentSheetTask();
    var now = Date.now();
    var p = logic.getPriority(temp, now);
    var hint = '保存后生效：<b>' + esc(p.label) + '</b>。' + esc(p.reason) + '。';
    if (hasDate) {
      var preview = logic.computeRemindPreview(temp, now);
      if (preview.at != null) {
        if (preview.past) hint += ' 提醒时间已经过去，保存后不会补发。';
        else hint += ' 将在 ' + esc(logic.formatRelativeDateTime(new Date(preview.at), now)) + ' 提醒你。';
      }
    }
    $('#tm-rule-hint').innerHTML = icon('sparkle', 13) + '<div>' + hint + '</div>';
  }

  function onSheetDateChange(value) {
    var d = ui.draft;
    if (!d) return;
    d.date = logic.isValidDateKey(value) ? value : null;
    if (!d.date) { d.time = ''; d.remindMode = 'none'; }
    else d.remindMode = logic.normalizeRemindMode(d.remindMode, Boolean(d.time));
    renderTaskSheet();
  }

  function onSheetTimeChange(value) {
    var d = ui.draft;
    if (!d) return;
    d.time = (d.date && logic.isValidTime(value)) ? value : '';
    d.remindMode = logic.normalizeRemindMode(d.remindMode, Boolean(d.time));
    renderTaskSheet();
  }

  function saveTaskFromSheet() {
    var d = ui.draft;
    if (!d) return;
    var title = String(d.title || '').trim().slice(0, 120);
    if (!title) {
      showToast('先写下要做什么');
      try { $('#tm-title').focus(); } catch (err) { /* ignore */ }
      return;
    }
    var temp = currentSheetTask();
    var now = nowIso();
    if (ui.sheetMode === 'edit' && ui.editingId) {
      var task = findTask(ui.editingId);
      if (!task) { closeTaskSheet(); return; }
      task.title = title;
      task.note = String(d.note || '').trim().slice(0, 500);
      task.basePriority = d.basePriority;
      task.date = temp.date;
      task.time = temp.time;
      task.remindMode = temp.remindMode;
      task.snoozeUntil = null;
      task.updatedAt = now;
      save();
      closeTaskSheet();
      renderAll();
      showToast('已保存修改');
      return;
    }
    var created = normalizeTask({
      title: title,
      note: d.note,
      basePriority: d.basePriority,
      date: temp.date,
      time: temp.time,
      remindMode: temp.remindMode,
      completed: false,
      createdAt: now,
      updatedAt: now
    });
    if (!created) return;
    state.tasks.push(created);
    save();
    closeTaskSheet();
    renderAll();
    var label = temp.date ? logic.dateLabel(temp.date, todayKey()) + (temp.time ? ' ' + temp.time : '') : '未设日期';
    showToast('已记下 · ' + label);
  }

  function deleteFromSheet() {
    var id = ui.editingId;
    if (!id) return;
    var task = findTask(id);
    if (!task) { closeTaskSheet(); return; }
    var title = task.title;
    closeTaskSheet();
    confirmDialog('删除这条待办？', '「' + title + '」删除后无法恢复。', '删除').then(function (ok) {
      if (ok) removeTaskWithUndo(id);
    });
  }

  /* ───────────── 确认抽屉 ───────────── */
  function confirmDialog(title, text, okLabel) {
    return new Promise(function (resolve) {
      ui.confirmResolve = resolve;
      $('#confirm-title').textContent = title;
      $('#confirm-text').textContent = text;
      $('#confirm-ok').textContent = okLabel || '确定';
      var el = $('#confirm-sheet');
      el.hidden = false;
      syncBodyLock();
      try { $('#confirm-cancel').focus(); } catch (err) { /* ignore */ }
    });
  }
  function resolveConfirm(value) {
    var resolve = ui.confirmResolve;
    ui.confirmResolve = null;
    var el = $('#confirm-sheet');
    if (!el.hidden) el.hidden = true;
    syncBodyLock();
    if (resolve) resolve(value);
  }

  /* ───────────── 导入导出 ───────────── */
  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      try { a.remove(); } catch (err) { /* ignore */ }
      try { URL.revokeObjectURL(url); } catch (err) { /* ignore */ }
    }, 4000);
  }

  function exportData() {
    var payload = {
      app: 'xiaoman-todo',
      platform: 'mobile-pwa',
      formatVersion: 1,
      appVersion: APP_VERSION,
      exportedAt: nowIso(),
      tasks: state.tasks,
      settings: { skin: state.settings.skin, notify: state.settings.notify }
    };
    var filename = 'xiaoman-backup-' + todayKey() + '.json';
    var text = JSON.stringify(payload, null, 2);
    try {
      // 原生壳（Android / iOS）注入的桥接：交给系统分享面板保存或发送备份文件/文本
      var bridge = window.XiaomanBridge;
      if (bridge && typeof bridge.shareBackup === 'function') {
        bridge.shareBackup(filename, text);
        showToast('备份已交给系统分享');
        return;
      }
      var blob = new Blob([text], { type: 'application/json' });
      var canShareFiles = false;
      try {
        if (navigator.canShare && typeof File === 'function') {
          canShareFiles = navigator.canShare({ files: [new File([blob], filename, { type: 'application/json' })] });
        }
      } catch (err) { canShareFiles = false; }
      if (canShareFiles && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) && typeof navigator.share === 'function') {
        navigator.share({
          files: [new File([blob], filename, { type: 'application/json' })],
          title: '小满待办备份',
          text: '共 ' + state.tasks.length + ' 条待办'
        }).then(function () {
          showToast('备份已分享');
        }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          downloadBlob(blob, filename);
          showToast('已导出 ' + state.tasks.length + ' 条待办');
        });
        return;
      }
      downloadBlob(blob, filename);
      showToast('已导出 ' + state.tasks.length + ' 条待办');
    } catch (err) {
      showToast('导出失败：' + (err && err.message ? err.message : '未知错误'));
    }
  }

  function importBackupText(text) {
    var parsed;
    try { parsed = JSON.parse(String(text || '')); } catch (err) { showToast('不是有效的备份文件（JSON 解析失败）'); return; }
    if (!parsed || typeof parsed !== 'object') { showToast('不是有效的备份文件'); return; }
    var rawTasks = Array.isArray(parsed.tasks) ? parsed.tasks : (parsed.data && Array.isArray(parsed.data.tasks) ? parsed.data.tasks : null);
    if (!rawTasks) { showToast('备份文件里没有待办数据'); return; }
    var imported = [];
    var seen = {};
    rawTasks.forEach(function (raw) {
      var task = normalizeTask(raw);
      if (!task) return;
      while (seen[task.id]) task.id = genId();
      seen[task.id] = true;
      imported.push(task);
    });
    var srcSettings = (parsed.settings && typeof parsed.settings === 'object') ? parsed.settings : (parsed.data && parsed.data.settings ? parsed.data.settings : null);
    confirmDialog('导入备份？', '备份里有 ' + imported.length + ' 条待办，导入后会替换当前设备上的全部待办' + (state.tasks.length ? '（现有 ' + state.tasks.length + ' 条）' : '') + '，且无法撤销。', '导入并替换').then(function (ok) {
      if (!ok) return;
      state.tasks = imported;
      state.fired = [];
      if (srcSettings && srcSettings.skin) state.settings.skin = logic.normalizeSkin(srcSettings.skin);
      save();
      applySkin();
      renderAll();
      showToast('已导入 ' + imported.length + ' 条待办');
    });
  }

  function handleImportFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onerror = function () { showToast('读取文件失败'); };
    reader.onload = function () { importBackupText(String(reader.result || '')); };
    reader.readAsText(file, 'utf-8');
  }

  /* ───────────── 渲染总入口 ───────────── */
  function renderAll() {
    renderNote();
    renderCalendar();
    renderMine();
    updateQuickDateUI();
    renderReminder();
  }

  function switchTab(tab) {
    if (tab !== 'note' && tab !== 'calendar' && tab !== 'mine') return;
    ui.tab = tab;
    $$('.view').forEach(function (v) { v.hidden = v.id !== 'view-' + tab; });
    $$('.tab').forEach(function (b) {
      var on = b.dataset.tab === tab;
      b.classList.toggle('is-active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    $('#fab').classList.toggle('is-hidden', tab === 'mine');
    try { window.scrollTo(0, 0); } catch (err) { /* ignore */ }
    if (tab === 'note') renderNote();
    if (tab === 'calendar') renderCalendar();
    if (tab === 'mine') renderMine();
  }

  /* ───────────── 事件绑定 ───────────── */
  function bindEvents() {
    document.addEventListener('click', function (e) {
      var tabBtn = e.target.closest ? e.target.closest('[data-tab]') : null;
      if (tabBtn) { switchTab(tabBtn.dataset.tab); return; }
      var el = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!el) return;
      var action = el.dataset.action;
      var id = el.dataset.id;
      var article = el.closest('.task');
      if (article && !id) id = article.dataset.id;

      if (action === 'edit') { if (id) openTaskSheet('edit', id); return; }
      if (action === 'toggle') { if (id) toggleTask(id); return; }
      if (action === 'delete') { if (id) handleDeleteClick(id); return; }
      if (action === 'toggle-done') { toggleDoneList(); return; }
      if (action === 'clear-done') { clearDone(); return; }
      if (action === 'new-task') { openTaskSheet('create'); return; }
      if (action === 'close-sheet') { closeTaskSheet(); return; }
      if (action === 'close-confirm') { resolveConfirm(false); return; }
      if (action === 'tm-prio') {
        if (ui.draft) { ui.draft.basePriority = Number(el.dataset.level); renderTaskSheet(); }
        return;
      }
      if (action === 'tm-save') { saveTaskFromSheet(); return; }
      if (action === 'tm-delete') { deleteFromSheet(); return; }
      if (action === 'cal-prev') { changeMonth(-1); return; }
      if (action === 'cal-next') { changeMonth(1); return; }
      if (action === 'cal-select') { selectCalDate(el.dataset.key); return; }
      if (action === 'cal-add') {
        var today = todayKey();
        var target = ui.calSelected >= today ? ui.calSelected : today;
        openTaskSheet('create', null, { date: target });
        return;
      }
      if (action === 'set-skin') { setSkin(el.dataset.skin); return; }
      if (action === 'rem-done') { if (id) toggleTask(id); return; }
      if (action === 'rem-snooze') { if (id) snoozeReminder(id); return; }
      if (action === 'rem-dismiss') { if (id) { removeReminder(id); renderAll(); } return; }
    });

    // 键盘操作卡片
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!$('#confirm-sheet').hidden) { resolveConfirm(false); return; }
        if (!$('#task-sheet').hidden) { closeTaskSheet(); return; }
      }
      if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.classList && e.target.classList.contains('task-body')) {
        e.preventDefault();
        var card = e.target.closest('.task');
        if (card) openTaskSheet('edit', card.dataset.id);
      }
    });

    // 快速添加
    $('#quick-add-btn').addEventListener('click', addQuickTask);
    $('#quick-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); addQuickTask(); }
    });
    $('#quick-prio').addEventListener('change', syncQuickPrioStyle);
    $('#quick-date').addEventListener('change', function (e) {
      var val = e.target.value;
      ui.quickDate = (logic.isValidDateKey(val) && val >= todayKey()) ? val : todayKey();
      updateQuickDateUI();
    });
    $('#quick-more').addEventListener('click', function () {
      var input = $('#quick-input');
      var title = input.value.trim();
      var base = quickBasePriority();
      var date = (logic.isValidDateKey(ui.quickDate) && ui.quickDate >= todayKey()) ? ui.quickDate : todayKey();
      input.value = '';
      openTaskSheet('create', null, { title: title, basePriority: base, date: date });
    });
    $('#fab').addEventListener('click', function () {
      var date = todayKey();
      if (ui.tab === 'calendar' && ui.calSelected >= date) date = ui.calSelected;
      openTaskSheet('create', null, { date: date });
    });

    // 我的
    $('#cal-today').addEventListener('click', goCalToday);
    $('#btn-skin-quick').addEventListener('click', cycleSkin);
    $('#notify-btn').addEventListener('click', onNotifyButtonClick);
    $('#notify-test-btn').addEventListener('click', onNotifyTestClick);
    $('#export-btn').addEventListener('click', exportData);
    $('#import-btn').addEventListener('click', function () {
      // 原生壳（iOS WKWebView 等）可接管文件选择；否则用网页的文件选择框
      var bridge = window.XiaomanBridge;
      if (bridge && typeof bridge.importBackup === 'function') {
        try { bridge.importBackup(); return; } catch (err) { /* 回退到网页选择 */ }
      }
      var file = $('#import-file');
      file.value = '';
      file.click();
    });
    $('#import-file').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (file) handleImportFile(file);
      e.target.value = '';
    });
    $('#mine-clear-done').addEventListener('click', clearDone);

    // 抽屉表单
    $('#tm-title').addEventListener('input', function (e) { if (ui.draft) ui.draft.title = e.target.value; });
    $('#tm-note').addEventListener('input', function (e) { if (ui.draft) ui.draft.note = e.target.value; });
    $('#tm-date').addEventListener('change', function (e) { onSheetDateChange(e.target.value); });
    $('#tm-date-clear').addEventListener('click', function () { onSheetDateChange(''); });
    $('#tm-time').addEventListener('change', function (e) { onSheetTimeChange(e.target.value); });
    $('#tm-remind').addEventListener('change', function (e) {
      if (!ui.draft) return;
      ui.draft.remindMode = e.target.value;
      renderTaskSheet();
    });

    // 确认抽屉
    $('#confirm-ok').addEventListener('click', function () { resolveConfirm(true); });
    $('#confirm-cancel').addEventListener('click', function () { resolveConfirm(false); });

    // 系统通知权限变化（部分浏览器允许在设置中修改后回到页面立即生效）
    if (navigator.permissions && navigator.permissions.query) {
      try {
        navigator.permissions.query({ name: 'notifications' }).then(function (status) {
          status.onchange = function () { renderMine(); };
        }).catch(function () { /* ignore */ });
      } catch (err) { /* ignore */ }
    }

    // 虚拟键盘：让底部抽屉在键盘弹出时整体上移（iOS 上尤其需要）
    if (window.visualViewport) {
      var vv = window.visualViewport;
      var adjust = function () {
        var kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
        document.documentElement.style.setProperty('--kb', kb + 'px');
      };
      vv.addEventListener('resize', adjust);
      vv.addEventListener('scroll', adjust);
      adjust();
    }
  }

  function initIcons() {
    var slots = {
      'brand-mark': ['sprout', 22],
      'profile-mark': ['sprout', 38],
      'quick-add-btn': ['plus', 20],
      'fab': ['plus', 26],
      'btn-skin-quick': ['palette', 19],
      'tab-ico-note': ['note', 21],
      'tab-ico-cal': ['calendar', 21],
      'tab-ico-mine': ['user', 21],
      'quick-date-ico': ['calendar', 14],
      'quick-more-ico': ['sliders', 14],
      'sort-ico': ['sparkle', 13],
      'empty-illus': ['sprout', 48],
      'ico-skin': ['palette', 17],
      'ico-bell': ['bell', 17],
      'ico-stats': ['chart', 17],
      'ico-data': ['archive', 17],
      'ico-info': ['info', 17],
      'done-caret': ['chevronRight', 15],
      'tm-date-clear': ['close', 13]
    };
    Object.keys(slots).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.innerHTML = icon(slots[id][0], slots[id][1]);
    });
    $$('.cal-arrow').forEach(function (el, i) { el.innerHTML = icon(i === 0 ? 'chevronLeft' : 'chevronRight', 17); });
    $$('#task-sheet .icon-btn').forEach(function (el) { el.innerHTML = icon('close', 16); });
  }

  /* ───────────── 离线 Service Worker ───────────── */
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return;
    var run = function () {
      navigator.serviceWorker.register('./sw.js').then(function (reg) {
        swRegistration = reg;
      }).catch(function () { /* 离线安装失败不影响在线使用 */ });
    };
    if (document.readyState === 'complete') run();
    else window.addEventListener('load', run);
  }

  /* ───────────── 启动 ───────────── */
  function boot() {
    initIcons();
    initQuickSelect();
    applySkin();
    var today = todayKey();
    var todayDate = logic.fromDateKey(today);
    ui.quickDate = today;
    ui.calY = todayDate.getFullYear();
    ui.calM = todayDate.getMonth();
    ui.calSelected = today;
    bindEvents();
    registerServiceWorker();
    renderAll();
    switchTab('note');

    setTimeout(checkReminders, 800);
    setInterval(checkReminders, 10000);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      var nowToday = todayKey();
      if (ui.quickDate < nowToday) { ui.quickDate = nowToday; updateQuickDateUI(); }
      // 跨天后刷新“今天”的高亮与顺延展示
      if (ui.tab === 'note' || ui.tab === 'calendar' || ui.tab === 'mine') renderAll();
      checkReminders();
    });

    window.addEventListener('storage', function (e) {
      if (e.key !== STORE_KEY) return;
      state = loadState();
      applySkin();
      renderAll();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* 供端到端测试与原生壳（iOS 文件选择回调）使用的最小接口 */
  window.XiaomanMobile = {
    version: APP_VERSION,
    getState: function () { return state; },
    checkReminders: checkReminders,
    importBackupText: importBackupText
  };
})();
