'use strict';

const { contextBridge, ipcRenderer } = require('electron');
const logic = require('./shared/logic');

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api = {
  // ---- 状态与事件 ----
  getState: () => ipcRenderer.invoke('state:get'),
  onState: (cb) => subscribe('state:changed', cb),
  onReminder: (cb) => subscribe('reminder:fire', cb),
  onDayChanged: (cb) => subscribe('day:changed', cb),
  onQuietEnded: (cb) => subscribe('quiet:ended', cb),
  onPetShown: (cb) => subscribe('pet:shown', cb),
  onPlayStep: (cb) => subscribe('pet:play-step', cb),
  onUserMoved: (cb) => subscribe('pet:user-moved', cb),

  // ---- 待办操作 ----
  createTask: (input) => ipcRenderer.invoke('task:create', input),
  updateTask: (id, patch) => ipcRenderer.invoke('task:update', { id, patch }),
  toggleTask: (id, completed) => ipcRenderer.invoke('task:toggle', { id, completed }),
  deleteTask: (id) => ipcRenderer.invoke('task:delete', { id }),
  postponeTask: (id) => ipcRenderer.invoke('task:postpone', { id }),
  clearCompleted: () => ipcRenderer.invoke('tasks:clear-completed'),
  snoozeTask: (id, minutes) => ipcRenderer.invoke('task:snooze', { id, minutes }),

  // ---- 窗口与设置 ----
  openNote: () => ipcRenderer.invoke('window:open-note'),
  openCalendar: () => ipcRenderer.invoke('window:open-calendar'),
  openBehaviors: () => ipcRenderer.invoke('window:open-behaviors'),
  hideWindow: (which) => ipcRenderer.invoke('window:hide', which),
  setPin: (which, value) => ipcRenderer.invoke('window:set-pin', { which, value }),
  setSound: (value) => ipcRenderer.invoke('settings:set-sound', value),
  setSkin: (value) => ipcRenderer.invoke('settings:set-skin', value),
  setLaunchAtLogin: (value) => ipcRenderer.invoke('settings:set-launch', value),
  setPetVisible: (value) => ipcRenderer.invoke('pet:set-visible', value),
  quiet: (minutes) => ipcRenderer.invoke('pet:quiet', minutes),
  clearQuiet: () => ipcRenderer.invoke('pet:quiet', 0),
  setPetIgnore: (ignore) => ipcRenderer.send('pet:set-ignore', Boolean(ignore)),

  // ---- 桌宠动作（第三版） ----
  saveBehaviors: (value) => ipcRenderer.invoke('settings:set-behaviors', value),
  previewBehaviorStep: (step) => ipcRenderer.invoke('pet:preview-step', step),
  petMoveTo: (payload) => ipcRenderer.invoke('pet:move-to', payload),
  petMoveStop: () => ipcRenderer.send('pet:move-stop'),
  getPetMoveInfo: () => ipcRenderer.invoke('pet:move-info'),

  // ---- 共享纯逻辑（供界面实时计算优先级/顺延/提醒时间） ----
  logic: {
    PRIORITIES: logic.PRIORITIES,
    PRIORITY_ORDER: logic.PRIORITY_ORDER,
    SKINS: logic.SKINS,
    normalizeSkin: logic.normalizeSkin,
    skinMeta: logic.skinMeta,
    PET_ACTIONS: logic.PET_ACTIONS,
    PET_ACTION_IDS: logic.PET_ACTION_IDS,
    PET_SPOTS: logic.PET_SPOTS,
    PET_STEP_MODES: logic.PET_STEP_MODES,
    PET_MAX_STEPS: logic.PET_MAX_STEPS,
    DEFAULT_PET_BEHAVIORS: logic.DEFAULT_PET_BEHAVIORS,
    normalizeBehaviorStep: logic.normalizeBehaviorStep,
    normalizeBehaviors: logic.normalizeBehaviors,
    describeBehaviorStep: logic.describeBehaviorStep,
    petActionName: logic.petActionName,
    petSpotName: logic.petSpotName,
    pickRandomAction: logic.pickRandomAction,
    toDateKey: logic.toDateKey,
    fromDateKey: logic.fromDateKey,
    addDays: logic.addDays,
    diffDays: logic.diffDays,
    isValidDateKey: logic.isValidDateKey,
    isValidTime: logic.isValidTime,
    parseDateTime: logic.parseDateTime,
    weekdayIndex: logic.weekdayIndex,
    weekdayLabel: logic.weekdayLabel,
    monthMatrix: logic.monthMatrix,
    getPriority: logic.getPriority,
    normalizeRemindMode: logic.normalizeRemindMode,
    reminderOptions: logic.reminderOptions,
    reminderLabel: logic.reminderLabel,
    computeRemindPreview: logic.computeRemindPreview,
    placement: logic.placement,
    calendarForDate: logic.calendarForDate,
    sortActive: logic.sortActive,
    sortCompleted: logic.sortCompleted,
    dailyProgress: logic.dailyProgress,
    isQuietActive: logic.isQuietActive,
    formatTime24: logic.formatTime24,
    dateLabel: logic.dateLabel,
    formatRelativeDateTime: logic.formatRelativeDateTime,
    formatRemaining: logic.formatRemaining,
    describeDeadline: logic.describeDeadline
  }
};

contextBridge.exposeInMainWorld('xiaoman', api);
