'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const logic = require('../shared/logic');

const NOW = new Date(2026, 11, 19, 10, 0, 0, 0); // 2026-12-19 10:00 本地时间
const NOW_MS = NOW.getTime();
const isoAt = (y, m, d, hh = 0, mm = 0) => new Date(y, m - 1, d, hh, mm, 0, 0).toISOString();

function task(overrides) {
  return {
    id: 't',
    title: '测试任务',
    note: '',
    date: null,
    time: null,
    basePriority: 2,
    remindMode: 'none',
    remindAt: null,
    lastNotifiedAt: null,
    completed: false,
    completedAt: null,
    createdAt: isoAt(2026, 12, 19, 9, 0),
    ...overrides
  };
}

test('未设置日期时，按基础优先级展示', () => {
  for (const base of [0, 1, 2, 3]) {
    const p = logic.getPriority(task({ basePriority: base }), NOW_MS);
    assert.equal(p.level, base);
    assert.equal(p.rule, 'none');
    assert.equal(p.escalated, false);
    assert.equal(p.dueAt, null);
  }
});

test('设置时间且距截止超过 72 小时：按基础优先级', () => {
  // 12-23 10:00 距 12-19 10:00 正好 96 小时
  const p = logic.getPriority(task({ date: '2026-12-23', time: '10:00', basePriority: 2 }), NOW_MS);
  assert.equal(p.rule, 'far');
  assert.equal(p.level, 2);
  assert.equal(p.escalated, false);
  assert.equal(logic.getPriority(task({ date: '2026-12-23', time: '10:00', basePriority: 0 }), NOW_MS).level, 0);
  assert.equal(logic.getPriority(task({ date: '2026-12-23', time: '10:00', basePriority: 1 }), NOW_MS).level, 1);
});

test('设置时间且距截止 24~72 小时：标记为紧急', () => {
  // 12-21 22:00 = 60 小时后
  const plan = logic.getPriority(task({ date: '2026-12-21', time: '22:00', basePriority: 2 }), NOW_MS);
  assert.equal(plan.rule, 'soon');
  assert.equal(plan.label, '重要且紧急');
  assert.equal(plan.escalated, true);
  assert.match(plan.reason, /不足 3 天/);

  const quick = logic.getPriority(task({ date: '2026-12-21', time: '22:00', basePriority: 0 }), NOW_MS);
  assert.equal(quick.rule, 'soon');
  assert.equal(quick.label, '不重要但紧急');
  assert.equal(quick.escalated, true);

  // 本来就紧急的非重要任务保持「不重要但紧急」
  const alreadyUrgent = logic.getPriority(task({ date: '2026-12-21', time: '22:00', basePriority: 1 }), NOW_MS);
  assert.equal(alreadyUrgent.level, 1);
  assert.equal(alreadyUrgent.escalated, false);
});

test('设置时间且距截止 24 小时内：升为最高优先级', () => {
  // 12-19 22:00 = 12 小时后
  for (const base of [0, 1, 2, 3]) {
    const p = logic.getPriority(task({ date: '2026-12-19', time: '22:00', basePriority: base }), NOW_MS);
    assert.equal(p.rule, 'imminent');
    assert.equal(p.level, 3);
    assert.equal(p.label, '重要且紧急');
    assert.equal(p.escalated, base !== 3);
  }
});

test('24 小时与 72 小时边界精确', () => {
  // 24 小时整：imminent（非重要任务直接升为最高）
  const exactly24 = logic.getPriority(task({ date: '2026-12-20', time: '10:00', basePriority: 1 }), NOW_MS);
  assert.equal(exactly24.rule, 'imminent');
  assert.equal(exactly24.level, 3);

  // 24 小时零 1 分：soon，base 1 保持 level 1
  const over24 = logic.getPriority(task({ date: '2026-12-20', time: '10:01', basePriority: 1 }), NOW_MS);
  assert.equal(over24.rule, 'soon');
  assert.equal(over24.level, 1);

  // 72 小时整：soon
  const exactly72 = logic.getPriority(task({ date: '2026-12-22', time: '10:00', basePriority: 2 }), NOW_MS);
  assert.equal(exactly72.rule, 'soon');
  assert.equal(exactly72.level, 3);

  // 72 小时零 1 分：far
  const over72 = logic.getPriority(task({ date: '2026-12-22', time: '10:01', basePriority: 2 }), NOW_MS);
  assert.equal(over72.rule, 'far');
  assert.equal(over72.level, 2);
});

test('只设置日期（全天 23:59 截止）时按时限变化', () => {
  // 今天全天：base 2 重要 → 进入 3 天窗口 → 重要且紧急；base 0 → 不重要但紧急
  const todayPlan = logic.getPriority(task({ date: '2026-12-19', basePriority: 2 }), NOW_MS);
  assert.equal(todayPlan.rule, 'soon');
  assert.equal(todayPlan.level, 3);
  assert.equal(todayPlan.dueAt, new Date(2026, 11, 19, 23, 59, 0, 0).getTime());

  const todayLater = logic.getPriority(task({ date: '2026-12-19', basePriority: 0 }), NOW_MS);
  assert.equal(todayLater.level, 1);

  // 3 天后全天（12-22 23:59，约 86 小时）→ 仍按基础优先级
  const laterPlan = logic.getPriority(task({ date: '2026-12-22', basePriority: 2 }), NOW_MS);
  assert.equal(laterPlan.rule, 'far');
  assert.equal(laterPlan.level, 2);
});

test('已逾期任务自动升为最高优先级', () => {
  const overdueTimed = logic.getPriority(task({ date: '2026-12-18', time: '17:30', basePriority: 0 }), NOW_MS);
  assert.equal(overdueTimed.rule, 'overdue');
  assert.equal(overdueTimed.overdue, true);
  assert.equal(overdueTimed.level, 3);
  assert.equal(overdueTimed.escalated, true);

  const overdueAllDay = logic.getPriority(task({ date: '2026-12-18', basePriority: 0 }), NOW_MS);
  assert.equal(overdueAllDay.rule, 'overdue');
  assert.equal(overdueAllDay.level, 3);

  const alreadyTop = logic.getPriority(task({ date: '2026-12-18', time: '17:30', basePriority: 3 }), NOW_MS);
  assert.equal(alreadyTop.level, 3);
  assert.equal(alreadyTop.escalated, false);
  assert.match(alreadyTop.reason, /请尽快完成/);
});

test('提醒时间计算：具体时间、全天、无日期与已过期', () => {
  // 具体时间提前 15 分钟
  let preview = logic.computeRemindPreview({ date: '2026-12-19', time: '18:30', remindMode: '15m' }, NOW_MS);
  assert.equal(preview.past, false);
  assert.equal(new Date(preview.at).getTime(), new Date(2026, 11, 19, 18, 15).getTime());
  assert.equal(new Date(logic.computeRemindAt({ date: '2026-12-19', time: '18:30', remindMode: '15m' }, NOW_MS)).getTime(), preview.at);

  // 准时
  preview = logic.computeRemindPreview({ date: '2026-12-19', time: '18:30', remindMode: 'at' }, NOW_MS);
  assert.equal(new Date(preview.at).getTime(), new Date(2026, 11, 19, 18, 30).getTime());

  // 提前 1 天
  preview = logic.computeRemindPreview({ date: '2026-12-20', time: '09:00', remindMode: '1d' }, NOW_MS);
  assert.equal(new Date(preview.at).getTime(), new Date(2026, 11, 19, 9, 0).getTime());
  assert.equal(preview.past, true);
  assert.equal(logic.computeRemindAt({ date: '2026-12-20', time: '09:00', remindMode: '1d' }, NOW_MS), null);

  // 全天任务：当天 09:00 / 前一天 20:00
  preview = logic.computeRemindPreview({ date: '2026-12-20', remindMode: 'morning' }, NOW_MS);
  assert.equal(new Date(preview.at).getTime(), new Date(2026, 11, 20, 9, 0).getTime());
  assert.equal(preview.mode, 'morning');

  preview = logic.computeRemindPreview({ date: '2026-12-20', remindMode: 'prev20' }, NOW_MS);
  assert.equal(new Date(preview.at).getTime(), new Date(2026, 11, 19, 20, 0).getTime());

  // 今天全天任务，当天 09:00 已过 → 不再提醒
  preview = logic.computeRemindPreview({ date: '2026-12-19', remindMode: 'morning' }, NOW_MS);
  assert.equal(preview.past, true);
  assert.equal(logic.computeRemindAt({ date: '2026-12-19', remindMode: 'morning' }, NOW_MS), null);

  // 无日期 → 永不提醒
  assert.equal(logic.computeRemindAt({ date: null, remindMode: '15m' }, NOW_MS), null);
  assert.equal(logic.reminderOptions(false, false)[0].value, 'none');
});

test('提醒模式会按是否有具体时间自动归一化', () => {
  assert.equal(logic.normalizeRemindMode('15m', false), 'morning');
  assert.equal(logic.normalizeRemindMode('1d', false), 'prev20');
  assert.equal(logic.normalizeRemindMode('morning', true), 'at');
  assert.equal(logic.normalizeRemindMode('prev20', true), 'at');
  assert.equal(logic.normalizeRemindMode('none', true), 'none');
  assert.equal(logic.normalizeRemindMode('weird', true), '15m');
  assert.equal(logic.normalizeRemindMode('weird', false), 'none');
});

test('顺延规则：未完成且日期早于今天 → 今天；已完成 → 留在原日期', () => {
  const pendingPast = task({ date: '2026-12-18' });
  const placed = logic.placement(pendingPast, '2026-12-19');
  assert.equal(placed.carried, true);
  assert.equal(placed.displayDate, '2026-12-19');
  assert.equal(placed.days, 1);
  assert.equal(placed.rolledFrom, '2026-12-18');

  const pendingOlder = logic.placement(task({ date: '2026-12-15' }), '2026-12-19');
  assert.equal(pendingOlder.days, 4);
  assert.equal(pendingOlder.displayDate, '2026-12-19');

  const pendingToday = logic.placement(task({ date: '2026-12-19' }), '2026-12-19');
  assert.equal(pendingToday.carried, false);

  const pendingFuture = logic.placement(task({ date: '2026-12-21' }), '2026-12-19');
  assert.equal(pendingFuture.carried, false);
  assert.equal(pendingFuture.displayDate, '2026-12-21');

  const completed = logic.placement(
    task({ date: '2026-12-18', completed: true, completedAt: isoAt(2026, 12, 19, 9, 30) }),
    '2026-12-19'
  );
  assert.equal(completed.carried, false);
  assert.equal(completed.displayDate, '2026-12-18');
  assert.equal(completed.lateCompleted, true);

  assert.equal(logic.placement(task({ date: null }), '2026-12-19').onCalendar, false);
});

test('某一天的日历分组：今天同时显示当天任务与顺延任务，过去日期保留顺延记录', () => {
  const tasks = [
    task({ id: 'old-pending', date: '2026-12-18' }),
    task({ id: 'old-done', date: '2026-12-18', completed: true, completedAt: isoAt(2026, 12, 18, 20, 0) }),
    task({ id: 'old-done-late', date: '2026-12-17', completed: true, completedAt: isoAt(2026, 12, 19, 8, 0) }),
    task({ id: 'today-pending', date: '2026-12-19' }),
    task({ id: 'today-done', date: '2026-12-19', completed: true, completedAt: isoAt(2026, 12, 19, 9, 0) }),
    task({ id: 'future', date: '2026-12-21' }),
    task({ id: 'tomorrow', date: '2026-12-20' }),
    task({ id: 'inbox', date: null })
  ];
  const today = logic.calendarForDate('2026-12-19', tasks, '2026-12-19');
  assert.deepEqual(today.active.map((t) => t.id).sort(), ['old-pending', 'today-pending']);
  assert.deepEqual(today.rolled.map((t) => t.id), []);
  // 逾期补完的任务留在原定日期（12-17）显示为已完成，不会重复出现在今天
  assert.deepEqual(today.completed.map((t) => t.id), ['today-done']);

  const yesterday = logic.calendarForDate('2026-12-18', tasks, '2026-12-19');
  assert.deepEqual(yesterday.active.map((t) => t.id), []);
  assert.deepEqual(yesterday.rolled.map((t) => t.id), ['old-pending']);
  assert.deepEqual(yesterday.completed.map((t) => t.id), ['old-done']);

  const tomorrow = logic.calendarForDate('2026-12-20', tasks, '2026-12-19');
  assert.deepEqual(tomorrow.active.map((t) => t.id), ['tomorrow']);
  assert.equal(tomorrow.rolled.length, 0);
});

test('完成原定过去日期的顺延任务后，它会回到原日期并显示为已完成', () => {
  const t = task({ id: 'x', date: '2026-12-18' });
  const before = logic.calendarForDate('2026-12-19', [t], '2026-12-19');
  assert.equal(before.active.length, 1);
  const after = logic.calendarForDate('2026-12-19', [{ ...t, completed: true, completedAt: isoAt(2026, 12, 19, 11, 0) }], '2026-12-19');
  assert.equal(after.active.length, 0);
  const back = logic.calendarForDate('2026-12-18', [{ ...t, completed: true, completedAt: isoAt(2026, 12, 19, 11, 0) }], '2026-12-19');
  assert.equal(back.rolled.length, 0);
  assert.equal(back.completed.length, 1);
  assert.equal(back.completed[0].id, 'x');
});

test('今日进度统计包含顺延任务与今日完成的任务', () => {
  const tasks = [
    task({ id: 'a', date: '2026-12-18' }), // 顺延到今天，未完成
    task({ id: 'b', date: '2026-12-19' }), // 今天未完成
    task({ id: 'c', date: '2026-12-19', completed: true, completedAt: isoAt(2026, 12, 19, 9, 0) }),
    task({ id: 'd', date: '2026-12-18', completed: true, completedAt: isoAt(2026, 12, 19, 8, 0) }), // 今天补完
    task({ id: 'e', date: '2026-12-21' }), // 未来任务不计入
    task({ id: 'f', date: null })
  ];
  const progress = logic.dailyProgress(tasks, '2026-12-19', NOW_MS);
  assert.equal(progress.total, 4);
  assert.equal(progress.done, 2);
  assert.equal(progress.percent, 50);
});

test('排序：优先级高在前，同优先级按截止时间、创建时间', () => {
  const tasks = [
    task({ id: 'later', basePriority: 0 }),
    task({ id: 'plan-far', date: '2026-12-25', basePriority: 2 }),
    task({ id: 'do-soon', date: '2026-12-19', time: '18:00', basePriority: 2 }),
    task({ id: 'plan-nodate', basePriority: 2 }),
    task({ id: 'do-later', date: '2026-12-19', time: '23:00', basePriority: 1 }),
    task({ id: 'quick', date: '2026-12-22', time: '18:00', basePriority: 0 })
  ];
  const sorted = logic.sortActive(tasks, NOW_MS).map((t) => t.id);
  assert.deepEqual(sorted, ['do-soon', 'do-later', 'plan-far', 'plan-nodate', 'quick', 'later']);
});

test('月历矩阵：周一起始，共 42 天', () => {
  const cells = logic.monthMatrix(2026, 11); // 2026 年 12 月，1 号是周二
  assert.equal(cells.length, 42);
  assert.equal(cells[0], '2026-11-30'); // 周一
  assert.equal(cells[1], '2026-12-01');
  assert.equal(cells[41], '2027-01-10');
  assert.equal(logic.weekdayLabel('2026-12-19'), '周六');
  assert.equal(logic.weekdayIndex('2026-12-21'), 0);
});

test('皮肤列表与规范化', () => {
  assert.equal(logic.SKINS.length, 4);
  assert.deepEqual(logic.SKINS.map((s) => s.id), ['default', 'spring', 'winter', 'goat']);
  assert.equal(logic.normalizeSkin('spring'), 'spring');
  assert.equal(logic.normalizeSkin('winter'), 'winter');
  assert.equal(logic.normalizeSkin('goat'), 'goat');
  assert.equal(logic.normalizeSkin('default'), 'default');
  assert.equal(logic.normalizeSkin('unknown-skin'), 'default');
  assert.equal(logic.normalizeSkin(null), 'default');
  assert.equal(logic.normalizeSkin(undefined), 'default');
  assert.equal(logic.skinMeta('winter').name, '冬天');
  assert.equal(logic.skinMeta('goat').name, '羊年');
  assert.equal(logic.skinMeta('nope').id, 'default');
});

test('桌宠动作库与行为方案规范化', () => {
  assert.deepEqual(logic.PET_ACTIONS.map((a) => a.id), ['standing', 'jumping', 'playing', 'bird', 'wandering', 'roaming']);
  assert.deepEqual(logic.PET_SPOTS.map((s) => s.id), ['tl', 'tr', 'bl', 'br', 'center']);
  assert.deepEqual(logic.PET_STEP_MODES.map((m) => m.id), ['random', 'single', 'pair', 'spot', 'tour']);

  const def = logic.normalizeBehaviors(undefined);
  assert.equal(def.auto, true);
  assert.equal(def.intervalSec, 15);
  assert.equal(def.steps.length, 1);
  assert.equal(def.steps[0].mode, 'random');
  assert.equal(def.enabled.includes('roaming'), false);

  const custom = logic.normalizeBehaviors({
    auto: false,
    intervalSec: 999,
    enabled: ['jumping', 'jumping', 'nope', 'bird', 'roaming'],
    steps: [
      { id: 'a', mode: 'single', action: 'jumping', seconds: 0.2 },
      { id: 'b', mode: 'pair', action: 'playing', actionB: 'bird', seconds: 99 },
      { id: 'c', mode: 'spot', action: 'wandering', spot: 'nowhere', seconds: 7.6 },
      { id: 'd', mode: 'tour', action: 'roaming', spot: 'tl', seconds: 3 },
      { id: 'e', mode: 'weird', action: 'xx', seconds: 'x' },
      { id: 'a', mode: 'single', action: 'standing' }
    ]
  });
  assert.equal(custom.auto, false);
  assert.equal(custom.intervalSec, 180);
  assert.deepEqual(custom.enabled, ['jumping', 'bird', 'roaming']);
  assert.equal(custom.steps.length, 6);
  assert.equal(custom.steps[0].seconds, 2);
  assert.equal(custom.steps[1].seconds, 30);
  assert.equal(custom.steps[2].spot, 'br');
  assert.equal(custom.steps[2].seconds, 8);
  assert.equal(custom.steps[3].mode, 'tour');
  assert.equal(custom.steps[4].mode, 'random');
  assert.equal(custom.steps[4].action, 'jumping');
  assert.equal(custom.steps[4].seconds, 4);
  assert.notEqual(custom.steps[5].id, 'a');

  const step = logic.normalizeBehaviorStep({ id: '', mode: 'spot', action: 'jumping', spot: 'tl', seconds: 6 }, 2);
  assert.equal(step.id, 'step-3');
  assert.equal(step.spot, 'tl');
  assert.equal(step.action, 'jumping');

  assert.equal(logic.describeBehaviorStep({ mode: 'random', seconds: 5 }), '任意动作（随机 · 5 秒）');
  assert.equal(logic.describeBehaviorStep({ mode: 'single', action: 'jumping', seconds: 4 }), '跳跃 · 4 秒');
  assert.equal(logic.describeBehaviorStep({ mode: 'pair', action: 'jumping', actionB: 'playing', seconds: 4 }), '跳跃 → 嬉闹（各 4 秒）');
  assert.equal(logic.describeBehaviorStep({ mode: 'spot', action: 'wandering', spot: 'tl', seconds: 6 }), '以「区域走动」走到左上角（6 秒）');
  assert.equal(logic.describeBehaviorStep({ mode: 'tour', action: 'roaming', seconds: 3 }), '以「跨屏漫游」巡游各个角落（每处 3 秒）');

  assert.equal(logic.pickRandomAction(['jumping', 'bird'], 'jumping', () => 0), 'bird');
  assert.equal(logic.pickRandomAction(['jumping'], 'jumping', () => 0), 'jumping');
  assert.equal(logic.pickRandomAction([], null, () => 0), 'standing');
  assert.ok(logic.PET_ACTION_IDS.includes(logic.pickRandomAction([], null, () => 0.999)));
});

test('相对时间与截止描述', () => {
  assert.equal(logic.dateLabel('2026-12-19', '2026-12-19'), '今天');
  assert.equal(logic.dateLabel('2026-12-20', '2026-12-19'), '明天');
  assert.equal(logic.dateLabel('2026-12-18', '2026-12-19'), '昨天');
  assert.equal(logic.dateLabel('2026-12-25', '2026-12-19'), '12月25日');
  assert.equal(logic.dateLabel('2027-01-05', '2026-12-19'), '2027年1月5日');
  assert.equal(logic.formatRelativeDateTime(new Date(2026, 11, 19, 18, 5), NOW_MS), '今天 18:05');
  assert.equal(logic.describeDeadline(task({ date: '2026-12-19', time: '18:30' }), NOW_MS), '今天 18:30 截止');
  assert.equal(logic.describeDeadline(task({ date: '2026-12-20' }), NOW_MS), '明天全天');
  assert.equal(logic.describeDeadline(task({ date: null }), NOW_MS), '未设时限');
  assert.equal(logic.formatRemaining(30 * logic.MINUTE), '30 分钟');
  assert.equal(logic.formatRemaining(2.5 * logic.HOUR), '2 小时 30 分钟');
  assert.equal(logic.formatRemaining(-3 * logic.DAY), '3 天');
});
