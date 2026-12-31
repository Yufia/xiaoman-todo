'use strict';
/* 小满待办全平台版 · 移动端逻辑（与桌面版第三版 shared/logic.js 同源的独立副本，保证老版本可独立运行） */

/**
 * 小满待办 · 共享时间与优先级逻辑
 * 该文件同时被 Electron 主进程（require）与预加载脚本（require）使用，
 * 保证主进程的提醒调度与界面展示使用完全一致的规则。
 */

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const PRIORITIES = {
  3: { level: 3, key: 'do', label: '重要且紧急', short: '立刻去做', tip: '马上处理，优先完成' },
  2: { level: 2, key: 'plan', label: '重要不紧急', short: '排进日程', tip: '重要但不催命，提前安排' },
  1: { level: 1, key: 'quick', label: '不重要但紧急', short: '尽快处理', tip: '能几分钟搞定就别拖着' },
  0: { level: 0, key: 'later', label: '不重要不紧急', short: '有空再说', tip: '不着急，想起来再做' }
};

const PRIORITY_ORDER = [3, 2, 1, 0];

/**
 * 皮肤（主题）定义：纯数据，界面视觉在 src/renderer/styles/skins.css 实现。
 * - default：奶油纸色 + 鼠尾草绿（原始风格）
 * - spring ：春节，喜庆红 + 金 + 暖橘
 * - winter ：冬天，冬雪冷白 + 冰蓝
 * - goat   ：2027 丁未羊年，春节配色 + 小满羊年装扮（羊角、羊毛卷、铃铛）
 */
const SKINS = [
  { id: 'default', name: '默认', hint: '奶油纸色 · 鼠尾草绿' },
  { id: 'spring', name: '春节', hint: '喜庆红 · 灯笼福字' },
  { id: 'winter', name: '冬天', hint: '冬雪冷白 · 冰蓝围巾' },
  { id: 'goat', name: '羊年', hint: '春节红 · 羊年装扮' }
];

function normalizeSkin(id) {
  return SKINS.some((skin) => skin.id === id) ? id : 'default';
}

function skinMeta(id) {
  return SKINS.find((skin) => skin.id === normalizeSkin(id));
}

/**
 * 桌宠动作与自定义行为方案（第三版）
 * 动作库与选择模式是纯数据；动画在 pet.css / pet.js 实现，窗口移动在主进程实现。
 */
const PET_ACTIONS = [
  { id: 'standing', name: '站立', hint: '安静地站着，轻轻呼吸眨眼' },
  { id: 'jumping', name: '跳跃', hint: '原地开心地蹦蹦跳跳' },
  { id: 'playing', name: '嬉闹', hint: '扑毛线球、追着尾巴打转' },
  { id: 'bird', name: '捕鸟', hint: '蹲低身子，跃起扑小鸟' },
  { id: 'wandering', name: '区域走动', hint: '在附近小范围来回散步' },
  { id: 'roaming', name: '跨屏漫游', hint: '走到屏幕的各个角落' }
];
const PET_ACTION_IDS = PET_ACTIONS.map((item) => item.id);

const PET_SPOTS = [
  { id: 'tl', name: '左上角' },
  { id: 'tr', name: '右上角' },
  { id: 'bl', name: '左下角' },
  { id: 'br', name: '右下角' },
  { id: 'center', name: '屏幕中央' }
];
const PET_SPOT_IDS = PET_SPOTS.map((item) => item.id);

const PET_STEP_MODES = [
  { id: 'random', name: '任意动作', hint: '从勾选的动作里随机挑一个' },
  { id: 'single', name: '某一个动作', hint: '只做一个指定动作' },
  { id: 'pair', name: '两个动作', hint: '先做一个，紧接着做另一个' },
  { id: 'spot', name: '动作 → 角落', hint: '用这个动作走到指定角落' },
  { id: 'tour', name: '动作 → 巡游', hint: '用这个动作走遍各个角落' }
];
const PET_STEP_MODE_IDS = PET_STEP_MODES.map((item) => item.id);
const PET_MAX_STEPS = 12;
// 默认随机池只放原地动作，避免一启动就满屏跑；区域走动 / 跨屏漫游可在动作库里勾选或单独加环节
const PET_DEFAULT_ENABLED_ACTIONS = ['standing', 'jumping', 'playing', 'bird'];

const DEFAULT_PET_BEHAVIORS = {
  auto: true,
  intervalSec: 15,
  enabled: PET_DEFAULT_ENABLED_ACTIONS.slice(),
  steps: [
    {
      id: 'seed-random',
      mode: 'random',
      action: 'jumping',
      actionB: 'playing',
      spot: 'br',
      seconds: 5,
      enabled: true
    }
  ]
};

function normalizeActionId(id, fallback) {
  return PET_ACTION_IDS.includes(id) ? id : fallback;
}

function normalizeSpotId(id, fallback) {
  return PET_SPOT_IDS.includes(id) ? id : fallback;
}

function petActionName(id) {
  const hit = PET_ACTIONS.find((item) => item.id === id);
  return hit ? hit.name : '站立';
}

function petSpotName(id) {
  const hit = PET_SPOTS.find((item) => item.id === id);
  return hit ? hit.name : '右下角';
}

function normalizeBehaviorStep(raw, index) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const mode = PET_STEP_MODE_IDS.includes(src.mode) ? src.mode : 'random';
  const secondsNum = Number(src.seconds);
  const seconds = Number.isFinite(secondsNum) ? Math.round(Math.min(30, Math.max(2, secondsNum))) : 4;
  const rawId = typeof src.id === 'string' ? src.id.trim().slice(0, 40) : '';
  return {
    id: rawId || `step-${(Number(index) || 0) + 1}`,
    mode,
    action: normalizeActionId(src.action, 'jumping'),
    actionB: normalizeActionId(src.actionB, 'playing'),
    spot: normalizeSpotId(src.spot, 'br'),
    seconds,
    enabled: src.enabled !== false
  };
}

function normalizeBehaviors(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const intervalNum = Number(src.intervalSec);
  const intervalSec = Number.isFinite(intervalNum)
    ? Math.round(Math.min(180, Math.max(5, intervalNum)))
    : DEFAULT_PET_BEHAVIORS.intervalSec;

  let enabled = [];
  if (Array.isArray(src.enabled)) {
    for (const id of src.enabled) {
      if (PET_ACTION_IDS.includes(id) && !enabled.includes(id)) enabled.push(id);
    }
  } else if (src.enabled === undefined) {
    enabled = PET_DEFAULT_ENABLED_ACTIONS.slice();
  }

  let steps;
  if (Array.isArray(src.steps)) {
    steps = src.steps.slice(0, PET_MAX_STEPS).map((item, idx) => normalizeBehaviorStep(item, idx));
  } else if (src.steps === undefined) {
    steps = DEFAULT_PET_BEHAVIORS.steps.map((item, idx) => normalizeBehaviorStep(item, idx));
  } else {
    steps = [];
  }

  const seen = new Set();
  steps = steps.map((step, idx) => {
    let id = step.id;
    if (seen.has(id)) id = `${id}-${idx + 1}`;
    seen.add(id);
    return { ...step, id };
  });

  return {
    auto: src.auto !== false,
    intervalSec,
    enabled,
    steps
  };
}

function describeBehaviorStep(raw) {
  const step = normalizeBehaviorStep(raw, 0);
  const nameA = petActionName(step.action);
  if (step.mode === 'random') return `任意动作（随机 · ${step.seconds} 秒）`;
  if (step.mode === 'single') return `${nameA} · ${step.seconds} 秒`;
  if (step.mode === 'pair') return `${nameA} → ${petActionName(step.actionB)}（各 ${step.seconds} 秒）`;
  if (step.mode === 'spot') return `以「${nameA}」走到${petSpotName(step.spot)}（${step.seconds} 秒）`;
  return `以「${nameA}」巡游各个角落（每处 ${step.seconds} 秒）`;
}

function pickRandomAction(pool, previous, rand) {
  const seen = new Set();
  const list = [];
  if (Array.isArray(pool)) {
    for (const id of pool) {
      if (PET_ACTION_IDS.includes(id) && !seen.has(id)) {
        seen.add(id);
        list.push(id);
      }
    }
  }
  const base = list.length ? list : PET_ACTION_IDS.slice();
  let choices = base;
  if (previous && base.length > 1) {
    const filtered = base.filter((id) => id !== previous);
    if (filtered.length) choices = filtered;
  }
  const raw = typeof rand === 'function' ? Number(rand()) : Math.random();
  const value = Number.isFinite(raw) ? Math.max(0, Math.min(0.999999, raw)) : 0;
  return choices[Math.floor(value * choices.length)];
}

const TIMED_OFFSETS = {
  at: 0,
  '5m': 5,
  '15m': 15,
  '30m': 30,
  '1h': 60,
  '1d': 1440
};

const TIMED_REMIND_OPTIONS = [
  { value: 'none', label: '不提醒' },
  { value: 'at', label: '准时提醒' },
  { value: '5m', label: '提前 5 分钟' },
  { value: '15m', label: '提前 15 分钟' },
  { value: '30m', label: '提前 30 分钟' },
  { value: '1h', label: '提前 1 小时' },
  { value: '1d', label: '提前 1 天' }
];

const DATE_REMIND_OPTIONS = [
  { value: 'none', label: '不提醒' },
  { value: 'morning', label: '当天 09:00' },
  { value: 'prev20', label: '前一天 20:00' }
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toDateKey(d) {
  const dt = d instanceof Date ? d : new Date(d);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

function fromDateKey(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

function isValidDateKey(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [y, m, d] = key.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function isValidTime(time) {
  return typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}

function normalizeTime(time) {
  if (isValidTime(time)) return time;
  if (typeof time === 'string' && /^\d{1,2}:\d{2}$/.test(time)) {
    const [h, m] = time.split(':').map(Number);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return `${pad2(h)}:${pad2(m)}`;
  }
  return null;
}

function addDays(key, amount) {
  const dt = fromDateKey(key);
  dt.setDate(dt.getDate() + amount);
  return toDateKey(dt);
}

function diffDays(aKey, bKey) {
  return Math.round((fromDateKey(aKey).getTime() - fromDateKey(bKey).getTime()) / DAY);
}

function parseDateTime(dateKey, time) {
  const [y, m, d] = String(dateKey).split('-').map(Number);
  const [hh, mm] = String(time || '23:59').split(':').map(Number);
  return new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0);
}

function weekdayIndex(dateKey) {
  // 周一 = 0 ... 周日 = 6
  return (fromDateKey(dateKey).getDay() + 6) % 7;
}

function weekdayLabel(dateKey) {
  return ['周一', '周二', '周三', '周四', '周五', '周六', '周日'][weekdayIndex(dateKey)];
}

function monthMatrix(year, monthIndex) {
  // monthIndex: 0-11，返回 42 个日期键（周一起始）
  const firstKey = toDateKey(new Date(year, monthIndex, 1));
  const offset = weekdayIndex(firstKey);
  const start = addDays(firstKey, -offset);
  const cells = [];
  for (let i = 0; i < 42; i += 1) cells.push(addDays(start, i));
  return cells;
}

function computeDueAt(date, time) {
  if (!isValidDateKey(date)) return null;
  return parseDateTime(date, isValidTime(time) ? time : '23:59');
}

/**
 * 计算「当前生效」的重要程度。
 *
 * 规则（公开透明，便于在界面中解释）：
 * 1. 未设置日期：完全按用户选择的基础优先级展示。
 * 2. 设置了具体时间：
 *    - 已过截止时间：强制升为「重要且紧急」；
 *    - 距截止 ≤ 24 小时：强制升为「重要且紧急」；
 *    - 距截止 ≤ 72 小时：标记为紧急（重要事项 → 重要且紧急；不重要事项 → 不重要但紧急）；
 *    - 其余：按基础优先级。
 * 3. 只设置日期（全天，当日 23:59 截止）：
 *    - 已逾期：强制升为「重要且紧急」；
 *    - 距截止 ≤ 72 小时：标记为紧急（重要事项 → 重要且紧急；不重要事项 → 不重要但紧急）；
 *    - 其余：按基础优先级。
 */
function getPriority(task, nowMs) {
  const now = nowMs == null ? Date.now() : Number(nowMs);
  const rawBase = Number(task && task.basePriority);
  const base = [0, 1, 2, 3].includes(rawBase) ? rawBase : 2;

  let important = base === 3 || base === 2;
  let urgent = base === 3 || base === 1;
  let rule = 'none';
  let overdue = false;
  let dueAt = null;
  let diffMs = null;
  let reason = '未设时限，按基础优先级显示';

  const hasDate = task && isValidDateKey(task.date);
  const hasTime = hasDate && isValidTime(task.time);

  if (hasDate) {
    const due = computeDueAt(task.date, task.time);
    dueAt = due.getTime();
    diffMs = dueAt - now;
    overdue = diffMs < 0;

    if (overdue) {
      important = true;
      urgent = true;
      rule = 'overdue';
    } else if (hasTime) {
      const hours = diffMs / HOUR;
      if (hours <= 24) {
        important = true;
        urgent = true;
        rule = 'imminent';
      } else if (hours <= 72) {
        urgent = true;
        rule = 'soon';
      } else {
        rule = 'far';
      }
    } else {
      const hours = diffMs / HOUR;
      if (hours <= 72) {
        urgent = true;
        rule = 'soon';
      } else {
        rule = 'far';
      }
    }
  }

  const level = important ? (urgent ? 3 : 2) : (urgent ? 1 : 0);
  const escalated = level !== base;

  if (hasDate) {
    if (rule === 'overdue') {
      reason = escalated
        ? '已过截止时间，自动升为最高优先级'
        : '已过截止时间，请尽快完成';
    } else if (rule === 'imminent') {
      reason = escalated
        ? '距截止不足 24 小时，自动升为最高优先级'
        : '距截止不足 24 小时，保持最高优先级';
    } else if (rule === 'soon') {
      reason = escalated ? '距截止不足 3 天，自动标记为紧急' : '已进入 3 天窗口，保持紧急';
    } else {
      reason = '距截止超过 3 天，按基础优先级显示';
    }
  }

  return {
    base,
    level,
    key: PRIORITIES[level].key,
    label: PRIORITIES[level].label,
    short: PRIORITIES[level].short,
    important,
    urgent,
    rule,
    reason,
    escalated,
    overdue,
    dueAt,
    diffMs,
    hoursLeft: diffMs == null ? null : diffMs / HOUR
  };
}

function normalizeRemindMode(mode, hasTime) {
  if (!mode || mode === 'none') return 'none';
  if (hasTime) {
    if (Object.prototype.hasOwnProperty.call(TIMED_OFFSETS, mode)) return mode;
    if (mode === 'morning' || mode === 'prev20') return 'at';
    return '15m';
  }
  if (mode === 'morning' || mode === 'prev20') return mode;
  if (mode === '1d') return 'prev20';
  if (mode === 'at' || mode === '5m' || mode === '15m' || mode === '30m' || mode === '1h') return 'morning';
  return 'none';
}

function reminderOptions(hasDate, hasTime) {
  if (!hasDate) return [{ value: 'none', label: '不提醒（先设置日期）' }];
  return hasTime ? TIMED_REMIND_OPTIONS.slice() : DATE_REMIND_OPTIONS.slice();
}

function reminderLabel(mode, hasTime) {
  const options = hasTime ? TIMED_REMIND_OPTIONS : DATE_REMIND_OPTIONS;
  const found = options.find((o) => o.value === normalizeRemindMode(mode, hasTime));
  return found ? found.label : '不提醒';
}

/**
 * 计算提醒时刻；即使已经过去也会返回，便于界面提示「提醒时间已过」。
 */
function computeRemindPreview(task, nowMs) {
  const now = nowMs == null ? Date.now() : Number(nowMs);
  const hasDate = isValidDateKey(task && task.date);
  const hasTime = hasDate && isValidTime(task.time);
  const mode = normalizeRemindMode(task && task.remindMode, hasTime);
  if (!hasDate || mode === 'none') {
    return { at: null, computed: null, past: false, mode: 'none' };
  }
  let when;
  if (hasTime) {
    const due = parseDateTime(task.date, task.time);
    if (mode === 'morning' || mode === 'prev20') {
      when = new Date(due.getTime() - 15 * MINUTE);
    } else {
      when = new Date(due.getTime() - TIMED_OFFSETS[mode] * MINUTE);
    }
  } else if (mode === 'prev20') {
    when = parseDateTime(addDays(task.date, -1), '20:00');
  } else {
    when = parseDateTime(task.date, '09:00');
  }
  return {
    at: when.getTime(),
    computed: when,
    past: when.getTime() <= now,
    mode
  };
}

function computeRemindAt(task, nowMs) {
  const preview = computeRemindPreview(task, nowMs);
  if (preview.at == null || preview.past) return null;
  return new Date(preview.at).toISOString();
}

/**
 * 任务在日历上的归属：
 * - 未完成且日期早于今天 → 自动顺延到今天（displayDate = today）
 * - 已完成 → 留在原定日期
 */
function placement(task, todayKey) {
  if (!task || !isValidDateKey(task.date)) {
    return { onCalendar: false, displayDate: null, carried: false, days: 0, rolledFrom: null, lateCompleted: false };
  }
  if (task.completed) {
    const doneKey = task.completedAt ? toDateKey(new Date(task.completedAt)) : null;
    return {
      onCalendar: true,
      displayDate: task.date,
      carried: false,
      days: 0,
      rolledFrom: null,
      lateCompleted: Boolean(doneKey && doneKey > task.date)
    };
  }
  if (task.date < todayKey) {
    const days = Math.max(1, diffDays(todayKey, task.date));
    return {
      onCalendar: true,
      displayDate: todayKey,
      carried: true,
      days,
      rolledFrom: task.date,
      lateCompleted: false
    };
  }
  return { onCalendar: true, displayDate: task.date, carried: false, days: 0, rolledFrom: null, lateCompleted: false };
}

/**
 * 某个日期在日历上应展示的三组任务：
 * - active：当天应处理的待办（今天这一格会包含从过去顺延来的任务）
 * - rolled：原定于这一天、但一直未完成而已顺延至今天的任务（仅过去日期会出现）
 * - completed：这一天已完成的任务
 */
function calendarForDate(dateKey, tasks, todayKey) {
  const active = [];
  const rolled = [];
  const completed = [];
  for (const task of tasks) {
    if (!task.date) continue;
    if (task.date === dateKey) {
      if (task.completed) completed.push(task);
      else if (task.date < todayKey) rolled.push(task);
      else active.push(task);
    } else if (dateKey === todayKey && task.date < todayKey && !task.completed) {
      active.push(task);
    }
  }
  return { active, rolled, completed };
}

function compareActive(a, b, nowMs) {
  const pa = getPriority(a, nowMs);
  const pb = getPriority(b, nowMs);
  if (pb.level !== pa.level) return pb.level - pa.level;
  const ta = pa.dueAt == null ? Infinity : pa.dueAt;
  const tb = pb.dueAt == null ? Infinity : pb.dueAt;
  if (ta !== tb) return ta - tb;
  return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
}

function sortActive(tasks, nowMs) {
  return tasks.slice().sort((a, b) => compareActive(a, b, nowMs));
}

function sortCompleted(tasks) {
  return tasks.slice().sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
}

function enrich(task, nowMs) {
  const now = nowMs == null ? Date.now() : Number(nowMs);
  const today = toDateKey(new Date(now));
  return {
    ...task,
    priority: getPriority(task, now),
    placement: placement(task, today)
  };
}

function dailyProgress(tasks, todayKey, nowMs) {
  const now = nowMs == null ? Date.now() : Number(nowMs);
  const today = todayKey || toDateKey(new Date(now));
  const pool = [];
  for (const task of tasks) {
    if (!task.date) continue;
    if (!task.completed) {
      if (task.date <= today) pool.push(task);
    } else if (task.date === today) {
      pool.push(task);
    } else if (task.completedAt && toDateKey(new Date(task.completedAt)) === today) {
      pool.push(task);
    }
  }
  const done = pool.filter((t) => t.completed).length;
  const total = pool.length;
  return { total, done, percent: total ? Math.round((done / total) * 100) : 0 };
}

function isQuietActive(settings, nowMs) {
  const now = nowMs == null ? Date.now() : Number(nowMs);
  return Boolean(settings && settings.quietUntil && new Date(settings.quietUntil).getTime() > now);
}

function formatTime24(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function dateLabel(dateKey, todayKey) {
  if (!isValidDateKey(dateKey)) return '未设日期';
  const today = todayKey || toDateKey(new Date());
  const diff = diffDays(dateKey, today);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  if (diff === -1) return '昨天';
  const d = fromDateKey(dateKey);
  const t = fromDateKey(today);
  if (d.getFullYear() === t.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日`;
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

function formatRelativeDateTime(dateInput, nowMs) {
  const now = nowMs == null ? Date.now() : Number(nowMs);
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const today = toDateKey(new Date(now));
  return `${dateLabel(toDateKey(d), today)} ${formatTime24(d)}`;
}

function formatRemaining(diffMs) {
  const abs = Math.abs(Number(diffMs) || 0);
  if (abs < MINUTE) return '不到 1 分钟';
  if (abs < HOUR) return `${Math.floor(abs / MINUTE)} 分钟`;
  if (abs < DAY) {
    const h = Math.floor(abs / HOUR);
    const m = Math.floor((abs % HOUR) / MINUTE);
    return m > 0 && h < 6 ? `${h} 小时 ${m} 分钟` : `${h} 小时`;
  }
  return `${Math.floor(abs / DAY)} 天`;
}

function describeDeadline(task, nowMs) {
  const now = nowMs == null ? Date.now() : Number(nowMs);
  const today = toDateKey(new Date(now));
  if (!isValidDateKey(task.date)) return '未设时限';
  if (isValidTime(task.time)) {
    return `${dateLabel(task.date, today)} ${task.time} 截止`;
  }
  return `${dateLabel(task.date, today)}全天`;
}

const XiaomanLogic = {
  MINUTE,
  HOUR,
  DAY,
  PRIORITIES,
  PRIORITY_ORDER,
  SKINS,
  normalizeSkin,
  skinMeta,
  PET_ACTIONS,
  PET_ACTION_IDS,
  PET_SPOTS,
  PET_SPOT_IDS,
  PET_STEP_MODES,
  PET_STEP_MODE_IDS,
  PET_MAX_STEPS,
  PET_DEFAULT_ENABLED_ACTIONS,
  DEFAULT_PET_BEHAVIORS,
  normalizeActionId,
  normalizeBehaviorStep,
  normalizeBehaviors,
  describeBehaviorStep,
  petActionName,
  petSpotName,
  pickRandomAction,
  TIMED_OFFSETS,
  TIMED_REMIND_OPTIONS,
  DATE_REMIND_OPTIONS,
  pad2,
  toDateKey,
  fromDateKey,
  isValidDateKey,
  isValidTime,
  normalizeTime,
  addDays,
  diffDays,
  parseDateTime,
  weekdayIndex,
  weekdayLabel,
  monthMatrix,
  computeDueAt,
  getPriority,
  normalizeRemindMode,
  reminderOptions,
  reminderLabel,
  computeRemindPreview,
  computeRemindAt,
  placement,
  calendarForDate,
  sortActive,
  sortCompleted,
  enrich,
  dailyProgress,
  isQuietActive,
  formatTime24,
  dateLabel,
  formatRelativeDateTime,
  formatRemaining,
  describeDeadline
};

if (typeof module !== 'undefined' && module.exports) module.exports = XiaomanLogic;
if (typeof window !== 'undefined') window.XiaomanLogic = XiaomanLogic;
