'use strict';

const {
  app,
  BrowserWindow,
  ipcMain,
  Tray,
  Menu,
  nativeImage,
  Notification,
  screen
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const logic = require('./shared/logic');

// ---------------------------------------------------------------------------
// 基础初始化
// ---------------------------------------------------------------------------

const ROOT = __dirname;
const RENDERER_DIR = path.join(ROOT, 'src', 'renderer');
const PRELOAD = path.join(ROOT, 'preload.js');
const ICON_PNG = path.join(ROOT, 'assets', 'icon.png');
const TRAY_PNG = path.join(ROOT, 'assets', 'tray.png');
const TRAY_SKIN_FILES = {
  default: 'tray.png',
  spring: 'tray-spring.png',
  winter: 'tray-winter.png',
  goat: 'tray-goat.png'
};

const NOTE_DEFAULT = { width: 412, height: 664 };
const CAL_DEFAULT = { width: 948, height: 708 };
const BEHAVIOR_DEFAULT = { width: 660, height: 760 };
const PET_W = 360;
const PET_H = 344;
const QUIET_MINUTES = 30;
const REMIND_GRACE_MS = 10 * 60 * 1000;

if (process.env.XIAOMAN_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.XIAOMAN_DATA_DIR));
}
app.setName('小满待办');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// 关闭 GPU 进程沙箱：部分 Windows 虚拟机 / 远程桌面环境下 GPU 沙箱会导致渲染进程反复崩溃
if (process.platform === 'win32') app.commandLine.appendSwitch('disable-gpu-sandbox');
// 可选渲染兼容开关：极端环境下的兜底
if (process.env.XIAOMAN_DISABLE_HW === '1') app.disableHardwareAcceleration();
if (process.env.XIAOMAN_GPU_COMPAT === '1') {
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('disable-gpu-sandbox');
}
if (process.env.XIAOMAN_GPU_COMPAT === '2') {
  app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
  app.commandLine.appendSwitch('disable-gpu-program-cache');
  app.commandLine.appendSwitch('disable-features', 'SkiaGraphite');
}
if (process.platform === 'win32') {
  app.setAppUserModelId(app.isPackaged ? 'com.xiaoman.todo' : process.execPath);
}

const DATA_FILE = process.env.XIAOMAN_DATA_FILE
  ? path.resolve(process.env.XIAOMAN_DATA_FILE)
  : path.join(app.getPath('userData'), 'xiaoman-data.json');

const DEFAULT_SETTINGS = {
  petVisible: true,
  noteAlwaysOnTop: true,
  calendarAlwaysOnTop: false,
  launchAtLogin: false,
  sound: true,
  quietUntil: null,
  petPosition: null,
  behaviorBounds: null,
  noteBounds: null,
  calendarBounds: null,
  petGreeted: false,
  activeSkin: 'default',
  petBehaviors: logic.normalizeBehaviors(logic.DEFAULT_PET_BEHAVIORS)
};

let store = null;
let noteWin = null;
let calWin = null;
let petWin = null;
let behWin = null;
let tray = null;
let petMove = null;
let lastProgrammaticAt = 0;
let isQuitting = false;
let saveTimer = null;
let boundsTimer = null;
let tickTimer = null;
let schedulerStarted = false;
let lastTodayKey = null;

// ---------------------------------------------------------------------------
// 数据：读取、清洗、保存
// ---------------------------------------------------------------------------

function iso(ms) {
  return new Date(ms).toISOString();
}

function uid() {
  return crypto.randomUUID();
}

function seedTasks(nowMs) {
  const now = new Date(nowMs);
  const today = logic.toDateKey(now);
  const yesterday = logic.addDays(today, -1);
  const plus4 = logic.addDays(today, 4);
  const plus5 = logic.addDays(today, 5);

  // 两小时后的最近 5 分钟刻度，作为“临近截止”的示例
  const future = new Date(nowMs + 2 * logic.HOUR);
  future.setSeconds(0, 0);
  future.setMinutes(future.getMinutes() + ((5 - (future.getMinutes() % 5)) % 5));
  const futureDate = logic.toDateKey(future);
  const futureTime = `${logic.pad2(future.getHours())}:${logic.pad2(future.getMinutes())}`;

  const base = (overrides) => ({
    id: uid(),
    note: '',
    date: null,
    time: null,
    basePriority: 2,
    remindMode: 'none',
    remindAt: null,
    lastNotifiedAt: null,
    completed: false,
    completedAt: null,
    originalDate: null,
    createdAt: iso(nowMs - 3 * logic.HOUR),
    updatedAt: iso(nowMs - 3 * logic.HOUR),
    ...overrides
  });

  const seeded = [
    base({
      title: '给客户回复报价邮件',
      note: '先确认折扣区间，再回复邮件。',
      date: yesterday,
      time: '17:30',
      basePriority: 2,
      createdAt: iso(nowMs - 26 * logic.HOUR),
      updatedAt: iso(nowMs - 26 * logic.HOUR)
    }),
    base({
      title: '提交这周的差旅报销单',
      note: '发票拍照上传，别忘了附上行程单。',
      date: futureDate,
      time: futureTime,
      basePriority: 2,
      remindMode: '15m',
      createdAt: iso(nowMs - 2 * logic.HOUR),
      updatedAt: iso(nowMs - 2 * logic.HOUR)
    }),
    base({
      title: '给妈妈打个电话',
      note: '问问她最近睡眠怎么样。',
      date: plus4,
      time: '19:00',
      basePriority: 2,
      remindMode: '15m',
      createdAt: iso(nowMs - 90 * logic.MINUTE),
      updatedAt: iso(nowMs - 90 * logic.MINUTE)
    }),
    base({
      title: '把年终总结的提纲列出来',
      note: '先写三个关键词，不用一次写完。',
      date: plus5,
      basePriority: 2,
      remindMode: 'prev20',
      createdAt: iso(nowMs - 70 * logic.MINUTE),
      updatedAt: iso(nowMs - 70 * logic.MINUTE)
    }),
    base({
      title: '整理桌面和下载文件夹',
      note: '',
      date: null,
      time: null,
      basePriority: 0,
      createdAt: iso(nowMs - 50 * logic.MINUTE),
      updatedAt: iso(nowMs - 50 * logic.MINUTE)
    }),
    base({
      title: '喝一杯水，列好今天的清单',
      date: today,
      basePriority: 0,
      completed: true,
      completedAt: iso(nowMs - 25 * logic.MINUTE),
      createdAt: iso(nowMs - 4 * logic.HOUR),
      updatedAt: iso(nowMs - 25 * logic.MINUTE)
    })
  ];

  return seeded.map((task) => ({
    ...task,
    remindAt: task.remindMode && task.remindMode !== 'none' ? logic.computeRemindAt(task, nowMs) : null
  }));
}

function freshStore(nowMs) {
  return {
    version: 1,
    tasks: seedTasks(nowMs),
    settings: {
      ...DEFAULT_SETTINGS,
      petBehaviors: logic.normalizeBehaviors(DEFAULT_SETTINGS.petBehaviors)
    },
    meta: { createdAt: iso(nowMs), seeded: true }
  };
}

function sanitizeLoadedTask(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id || typeof raw.title !== 'string') return null;
  const title = raw.title.trim().slice(0, 120);
  if (!title) return null;
  const date = logic.isValidDateKey(raw.date) ? raw.date : null;
  const time = date && logic.isValidTime(raw.time) ? raw.time : null;
  const basePriority = [0, 1, 2, 3].includes(Number(raw.basePriority)) ? Number(raw.basePriority) : 2;
  const completed = Boolean(raw.completed);
  const nowIso = new Date().toISOString();
  return {
    id: String(raw.id),
    title,
    note: typeof raw.note === 'string' ? raw.note.slice(0, 1000) : '',
    date,
    time,
    basePriority,
    remindMode: logic.normalizeRemindMode(raw.remindMode, Boolean(time)),
    remindAt: typeof raw.remindAt === 'string' && !Number.isNaN(Date.parse(raw.remindAt)) ? raw.remindAt : null,
    lastNotifiedAt: typeof raw.lastNotifiedAt === 'string' ? raw.lastNotifiedAt : null,
    completed,
    completedAt: completed ? (typeof raw.completedAt === 'string' ? raw.completedAt : nowIso) : null,
    originalDate: logic.isValidDateKey(raw.originalDate) ? raw.originalDate : null,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : nowIso,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : nowIso
  };
}

function loadStore() {
  const nowMs = Date.now();
  let rawText = null;
  try {
    rawText = fs.readFileSync(DATA_FILE, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('[store] 读取数据文件失败：', err.message);
  }

  if (rawText) {
    try {
      const parsed = JSON.parse(rawText);
      const tasks = Array.isArray(parsed.tasks) ? parsed.tasks.map(sanitizeLoadedTask).filter(Boolean) : [];
      const settings = { ...DEFAULT_SETTINGS };
      if (parsed.settings && typeof parsed.settings === 'object') {
        for (const key of Object.keys(DEFAULT_SETTINGS)) {
          if (Object.prototype.hasOwnProperty.call(parsed.settings, key)) settings[key] = parsed.settings[key];
        }
      }
      if (settings.quietUntil && Number.isNaN(Date.parse(settings.quietUntil))) settings.quietUntil = null;
      settings.activeSkin = logic.normalizeSkin(settings.activeSkin);
      settings.petBehaviors = logic.normalizeBehaviors(
        parsed.settings && typeof parsed.settings === 'object' ? parsed.settings.petBehaviors : undefined
      );
      store = {
        version: 1,
        tasks,
        settings,
        meta: parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : { createdAt: iso(nowMs) }
      };
      return;
    } catch (err) {
      console.warn('[store] 数据文件损坏，已备份并重新初始化：', err.message);
      try {
        fs.copyFileSync(DATA_FILE, `${DATA_FILE}.corrupt-${Date.now()}.bak`);
      } catch (_) { /* ignore */ }
    }
  }

  store = freshStore(nowMs);
  saveNow();
}

function saveNow() {
  if (!store) return;
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    const tmp = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
    try {
      fs.renameSync(tmp, DATA_FILE);
    } catch (_) {
      fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf8');
      try { fs.unlinkSync(tmp); } catch (__) { /* ignore */ }
    }
  } catch (err) {
    console.error('[store] 保存失败：', err.message);
  }
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveNow();
  }, 150);
}

function publicState() {
  const nowMs = Date.now();
  return {
    version: 1,
    tasks: store.tasks.map((t) => ({ ...t })),
    settings: {
      ...store.settings,
      quietActive: logic.isQuietActive(store.settings, nowMs)
    },
    now: nowMs
  };
}

// ---------------------------------------------------------------------------
// 窗口管理
// ---------------------------------------------------------------------------

function workArea() {
  return screen.getPrimaryDisplay().workArea;
}

function defaultNoteBounds() {
  const wa = workArea();
  const width = NOTE_DEFAULT.width;
  const height = Math.min(NOTE_DEFAULT.height, Math.max(560, wa.height - 32));
  return {
    x: Math.round(wa.x + wa.width - width - 24),
    y: Math.round(wa.y + 16),
    width,
    height
  };
}

function defaultCalendarBounds() {
  const wa = workArea();
  const width = Math.min(CAL_DEFAULT.width, Math.max(860, wa.width - 40));
  const height = Math.min(CAL_DEFAULT.height, Math.max(620, wa.height - 48));
  return {
    x: Math.round(wa.x + (wa.width - width) / 2),
    y: Math.round(wa.y + (wa.height - height) / 2),
    width,
    height
  };
}

function defaultBehaviorBounds() {
  const wa = workArea();
  const width = Math.min(BEHAVIOR_DEFAULT.width, Math.max(600, wa.width - 40));
  const height = Math.min(BEHAVIOR_DEFAULT.height, Math.max(640, wa.height - 40));
  return {
    x: Math.round(wa.x + (wa.width - width) / 2),
    y: Math.round(wa.y + (wa.height - height) / 2),
    width,
    height
  };
}

function defaultPetPosition() {
  const wa = workArea();
  return {
    x: Math.round(wa.x + wa.width - PET_W - 16),
    y: Math.round(wa.y + wa.height - PET_H - 4)
  };
}

function resolveWindowBounds(saved, fallback, minW, minH) {
  if (!saved || !Number.isFinite(saved.x) || !Number.isFinite(saved.y)) return fallback;
  const width = Math.max(minW, Math.round(Number(saved.width) || fallback.width));
  const height = Math.max(minH, Math.round(Number(saved.height) || fallback.height));
  const visible = screen.getAllDisplays().some((d) => {
    const wa = d.workArea;
    return (
      saved.x + width > wa.x + 100 &&
      saved.x < wa.x + wa.width - 100 &&
      saved.y + 80 > wa.y &&
      saved.y < wa.y + wa.height - 80
    );
  });
  return visible ? { x: Math.round(saved.x), y: Math.round(saved.y), width, height } : fallback;
}

function resolvePetPosition(saved) {
  const fallback = defaultPetPosition();
  if (!saved || !Number.isFinite(saved.x) || !Number.isFinite(saved.y)) return fallback;
  const visible = screen.getAllDisplays().some((d) => {
    const wa = d.workArea;
    return (
      saved.x + PET_W > wa.x + 80 &&
      saved.x < wa.x + wa.width - 80 &&
      saved.y + 120 > wa.y &&
      saved.y < wa.y + wa.height - 60
    );
  });
  return visible ? { x: Math.round(saved.x), y: Math.round(saved.y) } : fallback;
}

function hardenWindow(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
}

function captureBounds(which) {
  if (!store) return;
  const win = which === 'note' ? noteWin : which === 'calendar' ? calWin : which === 'behaviors' ? behWin : null;
  if (!win || win.isDestroyed() || !win.isVisible()) return;
  const b = win.getBounds();
  if (which === 'note') store.settings.noteBounds = b;
  else if (which === 'calendar') store.settings.calendarBounds = b;
  else if (which === 'behaviors') store.settings.behaviorBounds = b;
}

function scheduleBoundsSave(which) {
  if (boundsTimer) clearTimeout(boundsTimer);
  boundsTimer = setTimeout(() => {
    boundsTimer = null;
    captureBounds(which);
    scheduleSave();
  }, 250);
}

function createNoteWindow() {
  if (noteWin && !noteWin.isDestroyed()) return noteWin;
  const bounds = resolveWindowBounds(store.settings.noteBounds, defaultNoteBounds(), 380, 560);
  noteWin = new BrowserWindow({
    ...bounds,
    minWidth: 380,
    minHeight: 560,
    maxWidth: 680,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    resizable: true,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    title: '小满待办',
    icon: ICON_PNG,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  });
  hardenWindow(noteWin);
  noteWin.setAlwaysOnTop(Boolean(store.settings.noteAlwaysOnTop), 'floating');
  noteWin.loadFile(path.join(RENDERER_DIR, 'note.html'));
  noteWin.once('ready-to-show', () => {
    if (noteWin && !noteWin.isDestroyed()) {
      noteWin.show();
      noteWin.focus();
    }
  });
  noteWin.on('move', () => scheduleBoundsSave('note'));
  noteWin.on('resize', () => scheduleBoundsSave('note'));
  noteWin.on('close', (event) => {
    captureBounds('note');
    if (!isQuitting) {
      event.preventDefault();
      noteWin.hide();
    }
  });
  noteWin.on('closed', () => {
    noteWin = null;
  });
  return noteWin;
}

function showNote() {
  const win = createNoteWindow();
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show();
  win.focus();
}

function createCalendarWindow() {
  if (calWin && !calWin.isDestroyed()) return calWin;
  const bounds = resolveWindowBounds(store.settings.calendarBounds, defaultCalendarBounds(), 860, 620);
  calWin = new BrowserWindow({
    ...bounds,
    minWidth: 860,
    minHeight: 620,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    resizable: true,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    title: '小满日历',
    icon: ICON_PNG,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  });
  hardenWindow(calWin);
  calWin.setAlwaysOnTop(Boolean(store.settings.calendarAlwaysOnTop), 'floating');
  calWin.loadFile(path.join(RENDERER_DIR, 'calendar.html'));
  calWin.once('ready-to-show', () => {
    if (calWin && !calWin.isDestroyed()) {
      calWin.show();
      calWin.focus();
    }
  });
  calWin.on('move', () => scheduleBoundsSave('calendar'));
  calWin.on('resize', () => scheduleBoundsSave('calendar'));
  calWin.on('close', (event) => {
    captureBounds('calendar');
    if (!isQuitting) {
      event.preventDefault();
      calWin.hide();
    }
  });
  calWin.on('closed', () => {
    calWin = null;
  });
  return calWin;
}

function openCalendar() {
  const win = createCalendarWindow();
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show();
  win.focus();
}

function createBehaviorsWindow() {
  if (behWin && !behWin.isDestroyed()) return behWin;
  const bounds = resolveWindowBounds(store.settings.behaviorBounds, defaultBehaviorBounds(), 600, 620);
  behWin = new BrowserWindow({
    ...bounds,
    minWidth: 600,
    minHeight: 620,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    resizable: true,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    title: '桌宠动作 · 小满待办',
    icon: ICON_PNG,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  });
  hardenWindow(behWin);
  behWin.setAlwaysOnTop(Boolean(store.settings.noteAlwaysOnTop), 'floating');
  behWin.loadFile(path.join(RENDERER_DIR, 'behaviors.html'));
  behWin.once('ready-to-show', () => {
    if (behWin && !behWin.isDestroyed()) {
      behWin.show();
      behWin.focus();
    }
  });
  behWin.on('move', () => scheduleBoundsSave('behaviors'));
  behWin.on('resize', () => scheduleBoundsSave('behaviors'));
  behWin.on('close', (event) => {
    captureBounds('behaviors');
    if (!isQuitting) {
      event.preventDefault();
      behWin.hide();
    }
  });
  behWin.on('closed', () => {
    behWin = null;
  });
  return behWin;
}

function showBehaviors() {
  const win = createBehaviorsWindow();
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show();
  win.focus();
  return win;
}

function createPetWindow() {
  if (petWin && !petWin.isDestroyed()) return petWin;
  const firstRunGreeting = !store.settings.petGreeted;
  const pos = resolvePetPosition(store.settings.petPosition);
  petWin = new BrowserWindow({
    width: PET_W,
    height: PET_H,
    x: pos.x,
    y: pos.y,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    focusable: true,
    acceptFirstMouse: true,
    title: '满满 · 桌宠',
    icon: ICON_PNG,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  });
  hardenWindow(petWin);
  petWin.setAlwaysOnTop(true, 'floating');
  petWin.setIgnoreMouseEvents(true, { forward: true });
  petWin.loadFile(path.join(RENDERER_DIR, 'pet.html'), {
    query: firstRunGreeting ? { first: '1' } : {}
  });
  petWin.once('ready-to-show', () => {
    if (petWin && !petWin.isDestroyed() && store.settings.petVisible) {
      petWin.showInactive();
    }
  });
  petWin.on('moved', () => {
    if (!petWin || petWin.isDestroyed()) return;
    const [x, y] = petWin.getPosition();
    store.settings.petPosition = { x, y };
    scheduleSave();
    if (petMove) return;
    if (Date.now() - lastProgrammaticAt < 280) return;
    // 用户手动拖动结束：通知桌宠暂停一会儿自动动作
    sendTo(petWin, 'pet:user-moved', { x, y });
  });
  petWin.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      setPetVisible(false);
    }
  });
  petWin.on('closed', () => {
    stopPetMove('closed');
    petMove = null;
    petWin = null;
  });

  if (firstRunGreeting) {
    store.settings.petGreeted = true;
    scheduleSave();
  }
  return petWin;
}

function setPetVisible(visible) {
  const next = Boolean(visible);
  store.settings.petVisible = next;
  if (next) {
    let win = petWin && !petWin.isDestroyed() ? petWin : null;
    if (!win) {
      win = createPetWindow();
    } else {
      win.setIgnoreMouseEvents(true, { forward: true });
      if (win.isVisible()) win.showInactive();
      else win.showInactive();
      win.setAlwaysOnTop(true, 'floating');
      sendTo(win, 'pet:shown', null);
    }
  } else if (petWin && !petWin.isDestroyed()) {
    stopPetMove('hidden');
    petWin.hide();
  }
  scheduleSave();
  broadcast();
}

// ---------------------------------------------------------------------------
// 托盘
// ---------------------------------------------------------------------------

function rebuildTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const quietActive = logic.isQuietActive(store.settings);
  const template = [
    { label: '打开便签', click: () => showNote() },
    { label: '打开日历', click: () => openCalendar() },
    { type: 'separator' },
    {
      label: '显示桌宠「满满」',
      type: 'checkbox',
      checked: Boolean(store.settings.petVisible),
      click: (item) => setPetVisible(item.checked)
    },
    { label: '桌宠动作…', click: () => showBehaviors() },
    {
      label: '皮肤',
      submenu: logic.SKINS.map((skin) => ({
        label: skin.id === 'goat' ? '羊年（2027）' : skin.name,
        type: 'radio',
        checked: logic.normalizeSkin(store.settings.activeSkin) === skin.id,
        click: () => setSkin(skin.id)
      }))
    },
    {
      label: quietActive ? '恢复提醒（安静中）' : '安静 30 分钟',
      click: () => setQuiet(quietActive ? 0 : QUIET_MINUTES)
    },
    {
      label: '开机自动启动',
      type: 'checkbox',
      checked: Boolean(store.settings.launchAtLogin),
      click: (item) => setLaunchAtLogin(item.checked)
    },
    { type: 'separator' },
    {
      label: '退出小满待办',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ];
  tray.setContextMenu(Menu.buildFromTemplate(template));
  tray.setToolTip(quietActive ? '小满待办 · 安静模式中' : '小满待办 · 让每一天刚刚好');
}

function loadTrayImage() {
  const skin = logic.normalizeSkin(store && store.settings && store.settings.activeSkin);
  const skinPath = path.join(ROOT, 'assets', TRAY_SKIN_FILES[skin] || TRAY_SKIN_FILES.default);
  const usePath = fs.existsSync(skinPath) ? skinPath : TRAY_PNG;
  let image = nativeImage.createFromPath(usePath);
  if (!image.isEmpty()) image = image.resize({ width: 32, height: 32, quality: 'best' });
  return image;
}

function createTray() {
  try {
    const image = loadTrayImage();
    tray = new Tray(image);
  } catch (err) {
    console.warn('[tray] 创建托盘失败：', err.message);
    return;
  }
  tray.on('click', () => showNote());
  tray.on('double-click', () => showNote());
  rebuildTrayMenu();
}

// ---------------------------------------------------------------------------
// 事件派发
// ---------------------------------------------------------------------------

function sendTo(win, channel, payload) {
  if (!win || win.isDestroyed()) return;
  const wc = win.webContents;
  if (wc.isLoading()) {
    wc.once('did-finish-load', () => {
      if (!win.isDestroyed()) wc.send(channel, payload);
    });
  } else {
    wc.send(channel, payload);
  }
}

function broadcast() {
  if (!store) return;
  const state = publicState();
  for (const win of [noteWin, calWin]) {
    if (win && !win.isDestroyed() && !win.webContents.isLoading()) {
      win.webContents.send('state:changed', state);
    }
  }
  if (petWin && !petWin.isDestroyed() && !petWin.webContents.isLoading()) {
    petWin.webContents.send('state:changed', state);
  }
  rebuildTrayMenu();
}

// ---------------------------------------------------------------------------
// 提醒调度
// ---------------------------------------------------------------------------

function showNativeNotification(task, priority, nowMs) {
  if (process.env.XIAOMAN_NO_NATIVE_NOTIFY) return;
  try {
    if (!Notification.isSupported()) return;
    const notification = new Notification({
      title: `${priority.label} · 小满提醒`,
      body: `${task.title}\n${logic.describeDeadline(task, nowMs)}`,
      icon: ICON_PNG,
      silent: true,
      timeoutType: 'default'
    });
    notification.on('click', () => showNote());
    notification.show();
  } catch (err) {
    console.warn('[notify] 系统通知发送失败：', err.message);
  }
}

function fireReminder(task, nowMs) {
  const priority = logic.getPriority(task, nowMs);
  const payload = {
    task: { ...task },
    priority,
    triggeredAt: iso(nowMs)
  };
  sendTo(noteWin, 'reminder:fire', payload);
  if (calWin && !calWin.isDestroyed()) sendTo(calWin, 'reminder:fire', payload);
  if (petWin && !petWin.isDestroyed() && store.settings.petVisible) {
    sendTo(petWin, 'reminder:fire', payload);
  }
  showNativeNotification(task, priority, nowMs);
}

function tick() {
  if (!store) return;
  const nowMs = Date.now();
  const today = logic.toDateKey(new Date(nowMs));

  if (today !== lastTodayKey) {
    lastTodayKey = today;
    broadcast();
    for (const win of [noteWin, calWin]) sendTo(win, 'day:changed', { today });
    if (petWin && !petWin.isDestroyed()) sendTo(petWin, 'day:changed', { today });
  }

  // 安静模式到点自动结束
  if (store.settings.quietUntil) {
    const untilMs = Date.parse(store.settings.quietUntil);
    if (Number.isNaN(untilMs) || untilMs <= nowMs) {
      store.settings.quietUntil = null;
      saveNow();
      broadcast();
      sendTo(petWin, 'quiet:ended', { reason: 'timeout' });
    }
  }

  const quietActive = logic.isQuietActive(store.settings, nowMs);
  const due = store.tasks.filter((t) => {
    if (t.completed || !t.remindAt || t.lastNotifiedAt) return false;
    const at = Date.parse(t.remindAt);
    if (Number.isNaN(at)) return false;
    return at <= nowMs && nowMs - at < REMIND_GRACE_MS;
  });
  if (!due.length) return;

  due.sort((a, b) => Date.parse(a.remindAt) - Date.parse(b.remindAt));
  let changed = false;
  for (const task of due) {
    task.lastNotifiedAt = iso(nowMs);
    changed = true;
    if (!quietActive) fireReminder(task, nowMs);
  }
  if (changed) {
    scheduleSave();
    broadcast();
  }
}

function startScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;
  lastTodayKey = logic.toDateKey(new Date());
  tickTimer = setInterval(tick, 1000);
  setTimeout(tick, 250);
}

// ---------------------------------------------------------------------------
// 待办操作
// ---------------------------------------------------------------------------

function getTask(id) {
  return store.tasks.find((t) => t.id === id) || null;
}

function normalizeFields(input, existing) {
  const pick = (key, fallback) => (input && input[key] !== undefined ? input[key] : existing ? existing[key] : fallback);
  const title = String(pick('title', '') ?? '').trim().slice(0, 120);
  if (!title) throw new Error('待办内容不能为空');
  const date = logic.isValidDateKey(pick('date', null)) ? pick('date', null) : null;
  const rawTime = pick('time', null);
  const time = date ? logic.normalizeTime(rawTime) : null;
  const rawPriority = Number(pick('basePriority', 2));
  const basePriority = [0, 1, 2, 3].includes(rawPriority) ? rawPriority : 2;
  const note = String(pick('note', '') ?? '').slice(0, 1000);
  const remindMode = logic.normalizeRemindMode(pick('remindMode', 'none'), Boolean(time));
  return { title, note, date, time, basePriority, remindMode };
}

function reminderFor(fields, nowMs) {
  const preview = logic.computeRemindPreview(fields, nowMs);
  return preview.at != null && !preview.past ? new Date(preview.at).toISOString() : null;
}

function createTask(input) {
  const nowMs = Date.now();
  const fields = normalizeFields(input || {}, null);
  const task = {
    id: uid(),
    ...fields,
    remindAt: reminderFor(fields, nowMs),
    lastNotifiedAt: null,
    completed: false,
    completedAt: null,
    originalDate: null,
    createdAt: iso(nowMs),
    updatedAt: iso(nowMs)
  };
  store.tasks.push(task);
  scheduleSave();
  broadcast();
  return { ok: true, task: { ...task }, state: publicState() };
}

function updateTask(payload) {
  const { id, patch } = payload || {};
  const old = getTask(id);
  if (!old) throw new Error('这条待办已经不存在了');
  const nowMs = Date.now();
  const fields = normalizeFields(patch || {}, old);
  const schedulingChanged = ['date', 'time', 'remindMode'].some((key) => fields[key] !== old[key]);
  const next = { ...fields, updatedAt: iso(nowMs) };
  if (schedulingChanged) {
    next.remindAt = reminderFor(fields, nowMs);
    next.lastNotifiedAt = null;
  }
  Object.assign(old, next);
  scheduleSave();
  broadcast();
  return { ok: true, task: { ...old }, state: publicState() };
}

function toggleTask(payload) {
  const { id, completed } = payload || {};
  const task = getTask(id);
  if (!task) throw new Error('这条待办已经不存在了');
  const nowMs = Date.now();
  if (completed) {
    task.completed = true;
    task.completedAt = iso(nowMs);
  } else {
    task.completed = false;
    task.completedAt = null;
  }
  task.updatedAt = iso(nowMs);
  scheduleSave();
  broadcast();
  return { ok: true, task: { ...task }, state: publicState() };
}

function deleteTask(payload) {
  const id = typeof payload === 'string' ? payload : payload && payload.id;
  const index = store.tasks.findIndex((t) => t.id === id);
  if (index >= 0) {
    store.tasks.splice(index, 1);
    scheduleSave();
    broadcast();
  }
  return { ok: true, state: publicState() };
}

function postponeTask(payload) {
  const id = typeof payload === 'string' ? payload : payload && payload.id;
  const task = getTask(id);
  if (!task) throw new Error('这条待办已经不存在了');
  if (task.completed) throw new Error('已完成的待办不能再顺延');
  const nowMs = Date.now();
  const today = logic.toDateKey(new Date(nowMs));
  const tomorrow = logic.addDays(today, 1);
  if (!task.originalDate) task.originalDate = task.date || null;
  task.date = tomorrow;
  const preview = logic.computeRemindPreview(task, nowMs);
  task.remindAt = preview.at != null && !preview.past ? new Date(preview.at).toISOString() : null;
  task.lastNotifiedAt = null;
  task.updatedAt = iso(nowMs);
  scheduleSave();
  broadcast();
  return { ok: true, task: { ...task }, state: publicState() };
}

function clearCompleted() {
  const before = store.tasks.length;
  store.tasks = store.tasks.filter((t) => !t.completed);
  if (store.tasks.length !== before) {
    scheduleSave();
    broadcast();
  }
  return { ok: true, removed: before - store.tasks.length, state: publicState() };
}

function snoozeTask(payload) {
  const { id, minutes } = payload || {};
  const task = getTask(id);
  if (!task) throw new Error('这条待办已经不存在了');
  if (task.completed) throw new Error('这条待办已经完成啦');
  const nowMs = Date.now();
  const mins = Math.min(720, Math.max(1, Math.round(Number(minutes) || 10)));
  task.remindAt = new Date(nowMs + mins * logic.MINUTE).toISOString();
  task.lastNotifiedAt = null;
  task.updatedAt = iso(nowMs);
  scheduleSave();
  broadcast();
  return { ok: true, task: { ...task }, until: task.remindAt, state: publicState() };
}

// ---------------------------------------------------------------------------
// 设置与安静模式
// ---------------------------------------------------------------------------

function setQuiet(minutes) {
  const mins = Math.max(0, Math.round(Number(minutes) || 0));
  if (mins > 0) {
    store.settings.quietUntil = new Date(Date.now() + mins * logic.MINUTE).toISOString();
  } else {
    store.settings.quietUntil = null;
  }
  scheduleSave();
  broadcast();
  return { ok: true, quietActive: logic.isQuietActive(store.settings), state: publicState() };
}

function setSkin(id) {
  const next = logic.normalizeSkin(id);
  const changed = store.settings.activeSkin !== next;
  store.settings.activeSkin = next;
  if (changed && tray && !tray.isDestroyed()) {
    try {
      const image = loadTrayImage();
      if (!image.isEmpty()) tray.setImage(image);
    } catch (err) {
      console.warn('[tray] 切换皮肤图标失败：', err.message);
    }
  }
  scheduleSave();
  broadcast();
  rebuildTrayMenu();
  return { ok: true, skin: next, meta: logic.skinMeta(next), state: publicState() };
}

function setLaunchAtLogin(enabled) {
  const value = Boolean(enabled);
  store.settings.launchAtLogin = value;
  if (!process.env.XIAOMAN_E2E) {
    try {
      const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
      const args = app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE ? [] : app.isPackaged ? [] : [app.getAppPath()];
      app.setLoginItemSettings({ openAtLogin: value, path: exe, args });
    } catch (err) {
      console.warn('[login] 设置开机自启失败：', err.message);
    }
  }
  scheduleSave();
  broadcast();
  return { ok: true, state: publicState() };
}

// ---------------------------------------------------------------------------
// 桌宠动作：行为方案、预览与窗口移动
// ---------------------------------------------------------------------------

function setPetBehaviors(raw) {
  store.settings.petBehaviors = logic.normalizeBehaviors(raw);
  scheduleSave();
  broadcast();
  return { ok: true, behaviors: store.settings.petBehaviors, state: publicState() };
}

function previewPetStep(rawStep) {
  if (!store || !store.settings.petVisible || !petWin || petWin.isDestroyed()) {
    return { ok: false, reason: 'hidden' };
  }
  if (logic.isQuietActive(store.settings)) return { ok: false, reason: 'quiet' };
  const step = logic.normalizeBehaviorStep(rawStep, 0);
  const payload = { step };
  if (rawStep && Array.isArray(rawStep.enabledPool)) payload.enabled = rawStep.enabledPool;
  sendTo(petWin, 'pet:play-step', payload);
  return { ok: true, step };
}

function petSpotsFor(wa) {
  const margin = 8;
  return {
    tl: { x: Math.round(wa.x + margin), y: Math.round(wa.y + margin) },
    tr: { x: Math.round(wa.x + wa.width - PET_W - margin), y: Math.round(wa.y + margin) },
    bl: { x: Math.round(wa.x + margin), y: Math.round(wa.y + wa.height - PET_H - margin) },
    br: { x: Math.round(wa.x + wa.width - PET_W - margin), y: Math.round(wa.y + wa.height - PET_H - margin) },
    center: { x: Math.round(wa.x + (wa.width - PET_W) / 2), y: Math.round(wa.y + (wa.height - PET_H) / 2) }
  };
}

function getPetMoveInfo() {
  const hasWin = petWin && !petWin.isDestroyed();
  const bounds = hasWin ? petWin.getBounds() : { ...defaultPetPosition(), width: PET_W, height: PET_H };
  const wa = screen.getDisplayMatching({ x: bounds.x, y: bounds.y, width: PET_W, height: PET_H }).workArea;
  return {
    bounds: { x: bounds.x, y: bounds.y, width: PET_W, height: PET_H },
    workArea: { x: wa.x, y: wa.y, width: wa.width, height: wa.height },
    spots: petSpotsFor(wa),
    petSize: { width: PET_W, height: PET_H }
  };
}

function stopPetMove(reason) {
  const move = petMove;
  if (!move) return false;
  petMove = null;
  if (move.timer) clearInterval(move.timer);
  let x = move.lastSet.x;
  let y = move.lastSet.y;
  if (petWin && !petWin.isDestroyed()) {
    const pos = petWin.getPosition();
    x = pos[0];
    y = pos[1];
  }
  if (store) {
    store.settings.petPosition = { x, y };
    scheduleSave();
  }
  move.resolve({ ok: true, cancelled: true, reason: reason || 'stop', x, y });
  return true;
}

function movePetTo(payload) {
  if (!petWin || petWin.isDestroyed() || !petWin.isVisible()) {
    return Promise.resolve({ ok: false, error: 'no-pet', cancelled: true });
  }
  stopPetMove('replaced');
  const bounds = petWin.getBounds();
  const wa = screen.getDisplayMatching(bounds).workArea;
  const spots = petSpotsFor(wa);
  const p = payload && typeof payload === 'object' ? payload : {};
  let target = null;
  if (typeof p.spot === 'string' && spots[p.spot]) {
    target = { ...spots[p.spot] };
  } else if (Number.isFinite(Number(p.dx)) || Number.isFinite(Number(p.dy))) {
    target = {
      x: bounds.x + (Number.isFinite(Number(p.dx)) ? Number(p.dx) : 0),
      y: bounds.y + (Number.isFinite(Number(p.dy)) ? Number(p.dy) : 0)
    };
  } else if (Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y))) {
    target = { x: Number(p.x), y: Number(p.y) };
  }
  if (!target) return Promise.resolve({ ok: false, error: 'bad-target', cancelled: true });

  target.x = Math.round(Math.min(Math.max(wa.x, target.x), Math.max(wa.x, wa.x + wa.width - PET_W)));
  target.y = Math.round(Math.min(Math.max(wa.y, target.y), Math.max(wa.y, wa.y + wa.height - PET_H)));

  const fromX = bounds.x;
  const fromY = bounds.y;
  const dist = Math.hypot(target.x - fromX, target.y - fromY);
  if (dist < 1.5) {
    store.settings.petPosition = { x: fromX, y: fromY };
    scheduleSave();
    return Promise.resolve({ ok: true, cancelled: false, x: fromX, y: fromY, distance: 0 });
  }
  const wantedDur = Number(p.durationMs);
  const duration = Number.isFinite(wantedDur)
    ? Math.min(15000, Math.max(160, Math.round(wantedDur)))
    : Math.min(6500, Math.max(650, Math.round(dist / 0.32)));

  return new Promise((resolve) => {
    const startedAt = Date.now();
    const maxFrameStep = (dist / duration) * 16 * 2 + 4;
    const dragThreshold = Math.max(38, maxFrameStep * 2.5 + 14);
    const move = {
      resolve,
      timer: null,
      lastSet: { x: fromX, y: fromY },
      fromX,
      fromY,
      duration,
      target,
      dragThreshold
    };
    petMove = move;
    move.timer = setInterval(() => {
      if (petMove !== move) return;
      if (!petWin || petWin.isDestroyed() || !petWin.isVisible()) {
        clearInterval(move.timer);
        if (petMove === move) petMove = null;
        resolve({ ok: false, error: 'window-gone', cancelled: true, x: move.lastSet.x, y: move.lastSet.y });
        return;
      }
      const cur = petWin.getPosition();
      if (
        Math.abs(cur[0] - move.lastSet.x) > dragThreshold ||
        Math.abs(cur[1] - move.lastSet.y) > dragThreshold
      ) {
        clearInterval(move.timer);
        if (petMove === move) petMove = null;
        const nx = cur[0];
        const ny = cur[1];
        store.settings.petPosition = { x: nx, y: ny };
        scheduleSave();
        lastProgrammaticAt = Date.now();
        sendTo(petWin, 'pet:user-moved', { x: nx, y: ny });
        resolve({ ok: true, cancelled: true, reason: 'drag', x: nx, y: ny });
        return;
      }
      const t = Math.min(1, (Date.now() - startedAt) / duration);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const nx = Math.round(fromX + (target.x - fromX) * eased);
      const ny = Math.round(fromY + (target.y - fromY) * eased);
      if (nx !== move.lastSet.x || ny !== move.lastSet.y) {
        move.lastSet = { x: nx, y: ny };
        lastProgrammaticAt = Date.now();
        petWin.setPosition(nx, ny, false);
      }
      if (t >= 1) {
        clearInterval(move.timer);
        if (petMove === move) petMove = null;
        lastProgrammaticAt = Date.now();
        petWin.setPosition(target.x, target.y, false);
        store.settings.petPosition = { x: target.x, y: target.y };
        scheduleSave();
        resolve({ ok: true, cancelled: false, x: target.x, y: target.y });
      }
    }, 16);
  });
}

// ---------------------------------------------------------------------------
// IPC 注册
// ---------------------------------------------------------------------------

function registerIpc() {
  ipcMain.handle('state:get', () => publicState());

  ipcMain.handle('task:create', (_e, input) => createTask(input));
  ipcMain.handle('task:update', (_e, payload) => updateTask(payload));
  ipcMain.handle('task:toggle', (_e, payload) => toggleTask(payload));
  ipcMain.handle('task:delete', (_e, payload) => deleteTask(payload));
  ipcMain.handle('task:postpone', (_e, payload) => postponeTask(payload));
  ipcMain.handle('tasks:clear-completed', () => clearCompleted());
  ipcMain.handle('task:snooze', (_e, payload) => snoozeTask(payload));

  ipcMain.handle('window:open-note', () => {
    showNote();
    return { ok: true };
  });
  ipcMain.handle('window:open-calendar', () => {
    openCalendar();
    return { ok: true };
  });
  ipcMain.handle('window:open-behaviors', () => {
    showBehaviors();
    return { ok: true };
  });
  ipcMain.handle('window:hide', (_e, which) => {
    if (which === 'note' && noteWin && !noteWin.isDestroyed()) {
      captureBounds('note');
      noteWin.hide();
    } else if (which === 'calendar' && calWin && !calWin.isDestroyed()) {
      captureBounds('calendar');
      calWin.hide();
    } else if (which === 'behaviors' && behWin && !behWin.isDestroyed()) {
      captureBounds('behaviors');
      behWin.hide();
    }
    scheduleSave();
    return { ok: true };
  });
  ipcMain.handle('window:set-pin', (_e, payload) => {
    const { which, value } = payload || {};
    if (which === 'note') {
      store.settings.noteAlwaysOnTop = Boolean(value);
      if (noteWin && !noteWin.isDestroyed()) noteWin.setAlwaysOnTop(Boolean(value), 'floating');
    } else if (which === 'calendar') {
      store.settings.calendarAlwaysOnTop = Boolean(value);
      if (calWin && !calWin.isDestroyed()) calWin.setAlwaysOnTop(Boolean(value), 'floating');
    }
    scheduleSave();
    broadcast();
    return { ok: true, state: publicState() };
  });

  ipcMain.handle('settings:set-sound', (_e, value) => {
    store.settings.sound = Boolean(value);
    scheduleSave();
    broadcast();
    return { ok: true, state: publicState() };
  });
  ipcMain.handle('settings:set-skin', (_e, value) => setSkin(value));
  ipcMain.handle('settings:set-launch', (_e, value) => setLaunchAtLogin(value));
  ipcMain.handle('settings:set-behaviors', (_e, value) => setPetBehaviors(value));

  ipcMain.handle('pet:set-visible', (_e, value) => {
    setPetVisible(value);
    return { ok: true, state: publicState() };
  });
  ipcMain.handle('pet:quiet', (_e, minutes) => setQuiet(minutes));
  ipcMain.handle('pet:preview-step', (_e, step) => previewPetStep(step));
  ipcMain.handle('pet:move-to', (_e, payload) => movePetTo(payload || {}));
  ipcMain.handle('pet:move-info', () => getPetMoveInfo());
  ipcMain.on('pet:move-stop', () => {
    stopPetMove('renderer');
  });
  ipcMain.on('pet:set-ignore', (_e, ignore) => {
    if (!petWin || petWin.isDestroyed() || !petWin.isVisible()) return;
    try {
      petWin.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
    } catch (_) { /* ignore */ }
  });
}

// ---------------------------------------------------------------------------
// 应用生命周期
// ---------------------------------------------------------------------------

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showNote();
    if (store && store.settings.petVisible) {
      const win = petWin && !petWin.isDestroyed() ? petWin : createPetWindow();
      win.showInactive();
    }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    loadStore();
    registerIpc();
    createNoteWindow();
    if (store.settings.petVisible) createPetWindow();
    createTray();
    startScheduler();
  });

  app.on('activate', () => {
    if (app.isReady() && store) showNote();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    captureBounds('note');
    captureBounds('calendar');
    captureBounds('behaviors');
    if (petMove) {
      clearInterval(petMove.timer);
      petMove = null;
    }
    if (petWin && !petWin.isDestroyed() && petWin.isVisible()) {
      const [x, y] = petWin.getPosition();
      store.settings.petPosition = { x, y };
    }
    saveNow();
  });

  app.on('will-quit', () => {
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = null;
  });

  app.on('window-all-closed', () => {
    // 常驻托盘：关闭所有窗口不退出应用
  });
}
