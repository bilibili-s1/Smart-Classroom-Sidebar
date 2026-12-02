const { app, BrowserWindow, ipcMain, dialog, screen, globalShortcut, Tray, Menu, nativeImage, powerMonitor } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { execFile, execFileSync, spawn } = require('node:child_process');
const {
  createPassword,
  verifyPassword,
  validateUsbKey,
  isRemovableDrive,
  validateClassroomSettings,
  normalizeDriveLetter,
  findMatchingUsb,
  usbKeyMatchesDrive,
  pruneExpiredOverrides,
  effectiveNow,
  deepMerge,
  isValidStore,
  migrateStore,
  normalizeUsbKeys,
  normalizePeriodTimes,
  normalizeCountdowns,
  normalizeReminders,
  normalizeSaturdayCourses,
  normalizeWeekendCourses,
  normalizePeriods,
} = require('./core.cjs');
const {
  validateStudents,
  createDefaultProfile,
  normalizeProfile,
  drawStudents,
  drawGroups,
  updatePool,
  updateSettings,
} = require('./lottery-core.cjs');

const testMode = process.env.CLASSROOM_SIDEBAR_TEST === '1';
// Win32 already hit-tests the alpha channel of the transparent overlay.
// WS_EX_TRANSPARENT would make even its visible controls miss the first click.
const alphaHitTest = process.platform === 'win32' && !testMode;
// Transparent topmost windows can retain a stale GPU surface across hide/show
// and activation changes even while Chromium is still dispatching clicks.
if (alphaHitTest) app.disableHardwareAcceleration();
const nativeMouse = !alphaHitTest && (!testMode || process.env.CLASSROOM_SIDEBAR_TEST_NATIVE_MOUSE === '1');
const projectRoot = path.join(__dirname, '..');
const dataDirectory = process.env.CLASSROOM_SIDEBAR_DATA_DIR
  ? path.resolve(process.env.CLASSROOM_SIDEBAR_DATA_DIR)
  : process.env.PORTABLE_EXECUTABLE_DIR
    ? path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'classroom-sidebar-data')
    : app.isPackaged
      ? path.join(path.dirname(app.getPath('exe')), 'classroom-sidebar-data')
      : path.join(projectRoot, 'runtime-data');
const storePath = path.join(dataDirectory, 'store.json');
const seedDirectory = path.join(projectRoot, 'data');
const localLotteryPath = path.join(dataDirectory, 'lottery-default.json');
const lotteryCacheDirectory = path.join(dataDirectory, 'lottery-usb-cache');
fs.mkdirSync(dataDirectory, { recursive: true });
app.setPath('userData', dataDirectory);
app.setPath('sessionData', path.join(dataDirectory, 'session'));
app.setPath('crashDumps', path.join(dataDirectory, 'crash-dumps'));

let mainWindow = null;
let tray = null;
let trayHintShown = false;
let lockWindow = null;
let store = null;
let timetable = null;
let courses = null;
let studentsData = null;
let studentError = '';
let defaults = null;
let usbDrives = [];
let auth = { unlocked: false, source: 'none' };
let authTimer = null;
let usbPollTimer = null;
let usbWatchRequested = false;
let blockedUsbSignature = '';
let locked = false;
let lockBlockedUsbSignature = '';
let lockHookProcess = null;
let lockHookActive = false;
let lockHookMessage = 'Windows 键盘钩子尚未启动';
let lockShortcutRegistered = false;
let lockTopmostHelper = null;
let lockTopmostStateFile = '';
let quitting = false;
let lotteryProfile = null;
let activeLotteryKey = 'local';
let lotteryWriteWarning = '';
let ignoreMouseEnabled = false;
let migrationNotes = [];
let noticeWindow = null;
let noticeTimer = null;
let lockAutoUnlockTimer = null;
let lockTopmostTimer = null;
let usbWatcher = null;
let pendingUsbRefresh = null;
const usbWatcherScript = path.join(__dirname, 'usb-watch.ps1');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.renameSync(temporary, file);
}

function saveStore() {
  writeJsonAtomic(storePath, store);
}

function sendToWindows(channel, value) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, value);
  if (lockWindow && !lockWindow.isDestroyed()) lockWindow.webContents.send(channel, value);
}

function setAuth(next) {
  auth = next;
  clearTimeout(authTimer);
  authTimer = null;
  if (auth.unlocked) {
    authTimer = setTimeout(() => {
      blockedUsbSignature = auth.source === 'usb' ? matchingUsbSignature() : '';
      setAuth({ unlocked: false, source: 'none' });
    }, testMode && Number(process.env.CLASSROOM_SIDEBAR_AUTH_TIMEOUT_MS) > 0
      ? Number(process.env.CLASSROOM_SIDEBAR_AUTH_TIMEOUT_MS)
      : 180_000);
    authTimer.unref();
  }
  sendToWindows('auth:changed', auth);
}

function matchingUsbSignature() {
  return findMatchingUsb(store?.settings?.usbKeys || [], usbDrives)
    .map((key) => key.id || `${normalizeDriveLetter(key.driveLetter)}|${key.volumeLabel}|${key.serialNumber || ''}`)
    .sort()
    .join(';');
}

function requireUnlocked() {
  if (!auth.unlocked) throw new Error('设置模式已锁定，请先验证密码或插入已登记 U 盘');
}

function touchAuth() {
  if (auth.unlocked) setAuth({ ...auth });
}

function effectiveStudents() {
  if (studentError) return [];
  const genders = store?.settings?.studentGenders || {};
  const configured = store?.settings?.students;
  return (configured ?? studentsData?.students ?? []).map((student) => ({
    ...student,
    name: student.name.trim(),
    gender: configured ? student.gender
      : genders[String(student.id)] ?? student.gender,
  })).sort((a, b) => a.id - b.id);
}

function showMainWindow() {
  if (locked) return;
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  if (alphaHitTest) mainWindow.showInactive();
  else   mainWindow.show();
  applyWindowLevel(currentWindowLevel());
  if (!alphaHitTest) mainWindow.focus();
  ignoreMouseEnabled = !alphaHitTest;
  if (nativeMouse) mainWindow.setIgnoreMouseEvents(true, { forward: true });
}

function hideMainToTray() {
  if (locked || !mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.hide();
  if (!testMode && tray && !trayHintShown) {
    trayHintShown = true;
    tray.displayBalloon({
      title: '无锡一中课堂侧边栏',
      content: '侧边栏已收进系统托盘。点击托盘“一中”图标或选择“显示侧边栏”即可恢复。',
      iconType: 'info',
    });
  }
}

function recoverMainWindowInput() {
  if (!alphaHitTest || quitting || locked || !mainWindow || mainWindow.isDestroyed()
    || !mainWindow.isVisible() || !mainWindow.isEnabled()) return;
  const focused = mainWindow.isFocused();
  mainWindow.hide();
  showMainWindow();
  if (focused) mainWindow.focus();
}

function refreshTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: locked ? '电脑已锁定' : '显示侧边栏', enabled: !locked, click: showMainWindow },
    { label: '隐藏到系统托盘', enabled: !locked, click: hideMainToTray },
    { type: 'separator' },
    { label: '锁定电脑', enabled: !locked, click: () => { startComputerLock(); refreshTrayMenu(); } },
    { type: 'separator' },
    { label: '退出课堂侧边栏', click: () => { quitting = true; stopKeyboardHook(); app.quit(); } },
  ]));
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(projectRoot, 'assets', 'tray-icon.png'));
  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip('无锡一中课堂侧边栏');
  tray.on('click', showMainWindow);
  tray.on('double-click', showMainWindow);
  refreshTrayMenu();
}

function getLockStatus() {
  return { locked, hookActive: lockHookActive, hookMessage: lockHookMessage, shortcutRegistered: lockShortcutRegistered };
}

function broadcastLockStatus() {
  sendToWindows('lock:changed', getLockStatus());
}

function readJsonOrNull(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function initializeData() {
  // 数据目录里的课表来自备份恢复，优先于程序自带种子。
  timetable = readJsonOrNull(path.join(dataDirectory, 'timetable.json')) || readJson(path.join(seedDirectory, 'timetable.json'));
  courses = readJsonOrNull(path.join(dataDirectory, 'courses.json')) || readJson(path.join(seedDirectory, 'courses.json'));
  defaults = readJson(path.join(seedDirectory, 'app-defaults.json'));
  try {
    studentsData = readJson(path.join(seedDirectory, 'students.json'));
    studentError = validateStudents(studentsData);
  } catch (error) {
    studentsData = { version: 1, className: '', students: [], groups: [], notes: [] };
    studentError = `学生名单读取失败：${error.message}`;
  }
  let saved = null;
  if (fs.existsSync(storePath)) {
    try {
      saved = readJson(storePath);
    } catch {
      const corrupt = `${storePath}.corrupt-${Date.now()}`;
      fs.copyFileSync(storePath, corrupt);
    }
  }
  const migrated = migrateStore(saved, defaults);
  store = migrated.store;
  migrationNotes = migrated.notes;
  store.settings.courseDetails = deepMerge(courses.courseDetails, store.settings.courseDetails || {});
  store.settings.studentGenders = store.settings.studentGenders || {};
  if (store.settings.students !== undefined) studentError = validateStudents({ students: store.settings.students });
  store.settings.usbKeys = normalizeUsbKeys(store.settings.usbKeys);
  if (!store.password?.salt || !store.password?.hash) store.password = createPassword('123456');
  const before = store.overrides.length;
  store.overrides = pruneExpiredOverrides(store.overrides, effectiveNow(store.settings));
  if (!saved || before !== store.overrides.length || migrated.fromVersion !== migrated.toVersion || saved?.version !== store.version) {
    if (saved && fs.existsSync(storePath)) {
      try { fs.copyFileSync(storePath, `${storePath}.v${migrated.fromVersion}.bak`); } catch { /* 备份失败不阻断启动。 */ }
    }
    saveStore();
  }
  loadDefaultLottery();
}

function parseUsbSnapshot(stdout) {
  try {
    const parsed = JSON.parse(String(stdout || '').trim() || '[]');
    const rows = Array.isArray(parsed) ? parsed : [parsed];
    return rows.filter(Boolean).map((row) => ({
      driveLetter: normalizeDriveLetter(row.driveLetter),
      volumeLabel: String(row.volumeLabel || ''),
      serialNumber: String(row.serialNumber || '').trim(),
      fileSystem: String(row.fileSystem || ''),
      driveType: String(row.driveType || ''),
      capacityBytes: Number(row.capacityBytes) || 0,
      diskModel: String(row.diskModel || '').trim(),
      hardwareSerial: String(row.hardwareSerial || '').trim(),
      pnpDeviceId: String(row.pnpDeviceId || '').trim(),
      volumeGuid: String(row.volumeGuid || '').trim(),
      registerable: row.registerable !== false && isRemovableDrive({ driveType: row.driveType, registerable: row.registerable }),
      reason: String(row.reason || ''),
    })).filter((row) => row.driveLetter);
  } catch {
    return [];
  }
}

function readFakeUsbDrives() {
  try {
    const fakeDrives = JSON.parse(fs.readFileSync(process.env.CLASSROOM_SIDEBAR_FAKE_USB_FILE, 'utf8'));
    return (Array.isArray(fakeDrives) ? fakeDrives : []).map((drive) => ({
      driveLetter: normalizeDriveLetter(drive.driveLetter),
      volumeLabel: String(drive.volumeLabel || ''),
      serialNumber: String(drive.serialNumber || drive.serial || ''),
      fileSystem: String(drive.fileSystem || ''),
      driveType: String(drive.driveType || 'REMOVABLE'),
      capacityBytes: Number(drive.capacityBytes) || 0,
      diskModel: String(drive.diskModel || ''),
      hardwareSerial: String(drive.hardwareSerial || ''),
      pnpDeviceId: String(drive.pnpDeviceId || ''),
      volumeGuid: String(drive.volumeGuid || ''),
      registerable: normalizeDriveLetter(drive.driveLetter) !== 'C:'
        && isRemovableDrive({ driveType: drive.driveType, registerable: drive.registerable }),
      reason: normalizeDriveLetter(drive.driveLetter) === 'C:' ? 'SYSTEM_DRIVE'
        : (isRemovableDrive({ driveType: drive.driveType, registerable: drive.registerable }) ? '' : 'FIXED_DISK'),
    })).filter((drive) => drive.driveLetter);
  } catch {
    return [];
  }
}

function queryRemovableDrivesFallback() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve([]);
    const command = '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=2" | Select-Object DeviceID,VolumeName,VolumeSerialNumber,FileSystem,Size,@{Name="Model";Expression={(Get-CimInstance Win32_DiskDrive | Where-Object { $_.DeviceID -like ("*\\\\" + ($_.DeviceID -replace ":", "") + "*") } | Select-Object -First 1).Model}},@{Name="HardwareSerial";Expression={(Get-CimInstance Win32_DiskDrive | Where-Object { $_.InterfaceType -eq "USB" } | Select-Object -First 1).SerialNumber}}) | ConvertTo-Json -Compress -Depth 4';
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command], { encoding: 'utf8', windowsHide: true, timeout: 6000 }, (error, stdout) => {
      if (error) return resolve([]);
      try {
        const parsed = JSON.parse(stdout.trim() || '[]');
        const rows = Array.isArray(parsed) ? parsed : [parsed];
        resolve(rows.filter(Boolean).map((row) => ({
          driveLetter: normalizeDriveLetter(row.DeviceID),
          volumeLabel: row.VolumeName || '',
          serialNumber: String(row.VolumeSerialNumber || '').trim(),
          fileSystem: String(row.FileSystem || ''),
          capacityBytes: Number(row.Size) || 0,
          diskModel: String(row.Model || '').trim(),
          hardwareSerial: String(row.HardwareSerial || '').trim(),
          driveType: 'REMOVABLE',
          registerable: true,
          reason: '',
        })).filter((row) => row.driveLetter));
      } catch {
        resolve([]);
      }
    });
  });
}

function queryRemovableDrives() {
  return new Promise((resolve) => {
    if (testMode && process.env.CLASSROOM_SIDEBAR_FAKE_USB_FILE) return resolve(readFakeUsbDrives());
    if (process.platform !== 'win32') return resolve([]);
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', usbWatcherScript, '-Once'], { encoding: 'utf8', windowsHide: true, timeout: 8000 }, (error, stdout) => {
      if (error) return resolve(queryRemovableDrivesFallback());
      resolve(parseUsbSnapshot(stdout));
    });
  });
}

function startUsbWatcher() {
  if (testMode || process.platform !== 'win32' || usbWatcher) return;
  try {
    usbWatcher = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', usbWatcherScript], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let buffer = '';
    usbWatcher.stdout.setEncoding('utf8');
    usbWatcher.stdout.on('data', (chunk) => {
      buffer += String(chunk);
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        applyUsbSnapshot(parseUsbSnapshot(line));
      }
    });
    usbWatcher.on('error', () => { usbWatcher = null; });
    usbWatcher.on('exit', () => { usbWatcher = null; });
  } catch {
    usbWatcher = null;
  }
}

function lotteryCachePath(binding) {
  const safeName = `${binding.volumeLabel}-${binding.serialNumber}`.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 120);
  return path.join(lotteryCacheDirectory, `${safeName}.json`);
}

function lotteryUsbDirectory(driveLetter) {
  if (testMode && process.env.CLASSROOM_SIDEBAR_FAKE_USB_FILE) {
    return path.join(dataDirectory, 'fake-usb', normalizeDriveLetter(driveLetter).replace(':', ''));
  }
  return path.join(`${normalizeDriveLetter(driveLetter)}\\`, 'ClassroomSidebar');
}

function lotteryUsbPath(driveLetter) {
  return path.join(lotteryUsbDirectory(driveLetter), 'lottery-profile.json');
}

function loadDefaultLottery() {
  activeLotteryKey = 'local';
  const ids = effectiveStudents().map(student => student.id);
  lotteryProfile = fs.existsSync(localLotteryPath)
    ? { ...normalizeProfile(readJson(localLotteryPath), ids), storage: 'local', binding: null, location: localLotteryPath }
    : { ...createDefaultProfile(ids), location: localLotteryPath };
  persistLottery();
}

function persistLottery() {
  lotteryWriteWarning = '';
  if (!lotteryProfile) return;
  try {
    writeJsonAtomic(lotteryProfile.location || localLotteryPath, lotteryProfile);
  } catch (error) {
    lotteryWriteWarning = `档案写入失败，已保存本机副本：${error.message}`;
    try {
      writeJsonAtomic(localLotteryPath, { ...lotteryProfile, storage: 'local', location: localLotteryPath });
    } catch {
      // The UI receives the warning and keeps the in-memory state.
    }
  }
  if (lotteryProfile.storage === 'usb' && lotteryProfile.binding) {
    try {
      writeJsonAtomic(lotteryCachePath(lotteryProfile.binding), lotteryProfile);
    } catch {
      // USB file already carries the authoritative copy.
    }
  }
}

function broadcastLottery() {
  sendToWindows('lottery:changed', lotteryProfile);
}

function syncLotteryRoster() {
  const ids = effectiveStudents().map(student => student.id);
  if (JSON.stringify(lotteryProfile.rosterIds) === JSON.stringify(ids)) return;
  lotteryProfile = normalizeProfile(lotteryProfile, ids);
  persistLottery();
  broadcastLottery();
}

function matchingLotteryDrive() {
  const keys = store?.settings?.usbKeys || [];
  for (const drive of usbDrives) {
    const key = keys.find((item) => usbKeyMatchesDrive(item, drive));
    if (key) return { drive, key };
  }
  return null;
}

function syncLotteryWithUsb() {
  const match = matchingLotteryDrive();
  if (!match) {
    if (activeLotteryKey !== 'local') {
      activeLotteryKey = 'local';
      // 保留拔盘时的界面状态；不立即覆盖本机默认档案，后续操作才保存到本机。
      lotteryProfile = { ...lotteryProfile, storage: 'local', binding: null, location: localLotteryPath };
      broadcastLottery();
    }
    return;
  }
  const identity = `${match.drive.volumeLabel}::${match.drive.serialNumber}`;
  if (activeLotteryKey === identity) return;
  activeLotteryKey = identity;
  const binding = { volumeLabel: match.drive.volumeLabel, serialNumber: match.drive.serialNumber };
  const usbPath = lotteryUsbPath(match.drive.driveLetter);
  const cachePath = lotteryCachePath(binding);
  let loaded = null;
  for (const candidate of [usbPath, cachePath]) {
    try {
      if (fs.existsSync(candidate)) {
        loaded = normalizeProfile(readJson(candidate), effectiveStudents().map(student => student.id));
        break;
      }
    } catch {
      // Try the next backup location.
    }
  }
  lotteryProfile = loaded || createDefaultProfile(effectiveStudents().map(student => student.id));
  lotteryProfile = { ...lotteryProfile, storage: 'usb', binding, location: usbPath };
  persistLottery();
  broadcastLottery();
}

async function refreshUsb() {
  if (usbWatcher) {
    applyUsbState();
    return usbDrives;
  }
  if (!pendingUsbRefresh) {
    pendingUsbRefresh = queryRemovableDrives().then(rows => {
      applyUsbSnapshot(rows);
      return usbDrives;
    }).finally(() => { pendingUsbRefresh = null; });
  }
  return pendingUsbRefresh;
}

/**
 * U 盘检测按需开启：只有打开设置面板或处于锁屏状态时才枚举设备，
 * 平时不常驻轮询，避免插拔提示与无谓的磁盘访问。
 */
function updateUsbWatch() {
  const shouldRun = usbWatchRequested || locked;
  if (shouldRun && !usbPollTimer) {
    usbPollTimer = setInterval(() => { void refreshUsb(); }, 2500);
    if (typeof usbPollTimer.unref === 'function') usbPollTimer.unref();
    startUsbWatcher();
    void refreshUsb();
  } else if (!shouldRun && usbPollTimer) {
    clearInterval(usbPollTimer);
    usbPollTimer = null;
    if (usbWatcher) {
      try { usbWatcher.kill(); } catch { /* 进程可能已退出。 */ }
      usbWatcher = null;
    }
  }
}

function setUsbWatchRequested(value) {
  usbWatchRequested = Boolean(value);
  updateUsbWatch();
}

function applyUsbSnapshot(rows) {
  const changed = JSON.stringify(rows) !== JSON.stringify(usbDrives);
  usbDrives = rows;
  if (changed) sendToWindows('usb:changed', usbDrives);
  applyUsbState();
}

let usbSignatureMissCount = 0;
function applyUsbState() {
  if (!store) return;
  const signature = matchingUsbSignature();
  if (!signature) {
    // 有可移动盘但没匹配上，多半是枚举波动（卷标/容量偶尔读不到）；
    // 连续 3 次仍无签名才撤销授权，避免设置窗口每 3 秒闪烁一次。
    const hasRemovable = usbDrives.some((drive) => isRemovableDrive(drive));
    if (hasRemovable && usbSignatureMissCount < 2) {
      usbSignatureMissCount += 1;
      return;
    }
    usbSignatureMissCount = 0;
    blockedUsbSignature = '';
    if (auth.source === 'usb') setAuth({ unlocked: false, source: 'none' });
  } else {
    usbSignatureMissCount = 0;
    if (signature !== blockedUsbSignature && (!auth.unlocked || auth.source === 'none')) {
      blockedUsbSignature = '';
      setAuth({ unlocked: true, source: 'usb' });
    }
  }
  syncLotteryWithUsb();
  if (locked) {
    if (!signature) lockBlockedUsbSignature = '';
    else if (signature !== lockBlockedUsbSignature) unlockComputer('usb-insert');
  }
}

function startKeyboardHook() {
  if (process.platform !== 'win32') {
    lockHookActive = false;
    lockHookMessage = '当前不是 Windows，已降级为应用内快捷键拦截';
    return;
  }
  if (testMode) {
    lockHookActive = true;
    lockHookMessage = '自动化测试模式：模拟键盘钩子已启用';
    return;
  }
  const scriptPath = path.join(__dirname, 'lock-keyboard-hook.ps1');
  try {
    lockHookProcess = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderrBuffer = '';
    lockHookProcess.stdout.setEncoding('utf8');
    lockHookProcess.stdout.on('data', (chunk) => {
      for (const line of String(chunk).split(/\r?\n/)) {
        if (line.trim() === 'READY') {
          lockHookActive = true;
          lockHookMessage = 'Windows 低级键盘钩子已启用';
          broadcastLockStatus();
        }
        if (line.trim() === 'FORCE_EXIT' && locked) unlockComputer('keyboard-hook');
        if (line.startsWith('ERROR:')) {
          lockHookActive = false;
          lockHookMessage = `键盘钩子启动失败：${line.slice(6).trim()}`;
          broadcastLockStatus();
        }
      }
    });
    lockHookProcess.stderr.setEncoding('utf8');
    lockHookProcess.stderr.on('data', (chunk) => {
      stderrBuffer = `${stderrBuffer}${chunk}`.slice(-500);
    });
    lockHookProcess.on('exit', () => {
      const wasActive = lockHookActive;
      lockHookActive = false;
      lockHookProcess = null;
      if (locked && wasActive) lockHookMessage = stderrBuffer.trim() || '键盘钩子进程已退出，快捷键拦截已降级';
      broadcastLockStatus();
    });
    lockHookProcess.on('error', (error) => {
      lockHookActive = false;
      lockHookMessage = `键盘钩子无法启动：${error.message}。请以管理员身份运行。`;
      broadcastLockStatus();
    });
  } catch (error) {
    lockHookActive = false;
    lockHookMessage = `键盘钩子启动异常：${error.message}`;
  }
}

function stopKeyboardHook() {
  if (lockHookProcess) {
    try { lockHookProcess.kill(); } catch { /* Process may already be gone. */ }
    lockHookProcess = null;
  }
  lockHookActive = false;
  lockHookMessage = 'Windows 键盘钩子尚未启动';
}

function registerLockShortcuts() {
  lockShortcutRegistered = false;
  try {
    lockShortcutRegistered = globalShortcut.register('Control+Shift+Alt+B', () => {
      if (locked) unlockComputer('global-shortcut');
    });
    for (const accelerator of ['Alt+Tab', 'Alt+F4', 'Control+Escape', 'Control+W']) {
      try { globalShortcut.register(accelerator, () => undefined); } catch { /* Low-level hook is the primary mechanism. */ }
    }
  } catch {
    lockShortcutRegistered = false;
  }
}

function createLockWindow() {
  const display = screen.getPrimaryDisplay();
  lockWindow = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    frame: false,
    fullscreen: true,
    kiosk: !testMode,
    alwaysOnTop: true,
    skipTaskbar: true,
    closable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: true,
    backgroundColor: '#132235',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  lockWindow.setAlwaysOnTop(true, 'screen-saver');
  lockWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  try { lockWindow.setKiosk(true); } catch { /* Fullscreen remains active. */ }
  lockWindow.on('close', (event) => {
    if (locked && !quitting) event.preventDefault();
  });
  lockWindow.on('closed', () => { lockWindow = null; });
  lockWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  lockWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== lockWindow.webContents.getURL()) event.preventDefault();
  });
  if (process.env.VITE_DEV_SERVER_URL) lockWindow.loadURL(`${process.env.VITE_DEV_SERVER_URL}/lock.html`);
  else lockWindow.loadFile(path.join(projectRoot, 'dist', 'lock.html'));
}

function startLockTopmostGuard() {
  clearInterval(lockTopmostTimer);
  lockTopmostTimer = null;
  startLockTopmostHelper();
  const reinforce = () => {
    if (!locked || !lockWindow || lockWindow.isDestroyed()) return;
    try {
      // 置顶强度高于普通 TOPMOST：screen-saver 层级 + 全屏/kiosk + 周期性重设，覆盖任务栏。
      lockWindow.setAlwaysOnTop(true, 'screen-saver');
      lockWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      if (!lockWindow.isKiosk()) lockWindow.setKiosk(true);
      const display = screen.getDisplayMatching(lockWindow.getBounds());
      const bounds = display.bounds;
      const current = lockWindow.getBounds();
      if (current.width !== bounds.width || current.height !== bounds.height || current.x !== bounds.x || current.y !== bounds.y) {
        lockWindow.setBounds(bounds);
      }
    } catch {
      // 窗口可能正在销毁，忽略即可。
    }
  };
  reinforce();
  lockTopmostTimer = setInterval(reinforce, 2000);
  if (typeof lockTopmostTimer.unref === 'function') lockTopmostTimer.unref();
}

/**
 * 锁屏期间额外启动一个常驻 PowerShell 助手：
 * 反复把锁屏窗口提到 HWND_TOPMOST，并清除其它进程的 WS_EX_TOPMOST 标记，
 * 这样别的置顶悬浮球也压不住锁屏；解锁时按记录还原被清除的样式。
 */
function startLockTopmostHelper() {
  stopLockTopmostHelper();
  if (testMode || process.platform !== 'win32' || !lockWindow || lockWindow.isDestroyed()) return;
  let handle = 0;
  try {
    const buffer = lockWindow.getNativeWindowHandle();
    handle = buffer && buffer.length ? buffer.readUInt32LE(0) : 0;
  } catch {
    handle = 0;
  }
  if (!handle) return;
  lockTopmostStateFile = path.join(dataDirectory, 'lock-topmost-state.json');
  try {
    lockTopmostHelper = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', path.join(__dirname, 'lock-topmost.ps1'), '-Hwnd', String(handle), '-StateFile', lockTopmostStateFile],
    { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore'] });
    lockTopmostHelper.on('error', () => { lockTopmostHelper = null; });
    lockTopmostHelper.on('exit', () => { lockTopmostHelper = null; });
  } catch {
    lockTopmostHelper = null;
  }
}

function stopLockTopmostHelper() {
  if (lockTopmostHelper) {
    try { lockTopmostHelper.kill(); } catch { /* 进程可能已退出。 */ }
    lockTopmostHelper = null;
  }
  if (lockTopmostStateFile) {
    try {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', path.join(__dirname, 'lock-topmost.ps1'), '-Restore', lockTopmostStateFile],
      { windowsHide: true, timeout: 8000 }, () => { /* 还原失败不影响解锁。 */ });
    } catch {
      // 忽略还原失败。
    }
    lockTopmostStateFile = '';
  }
}

function scheduleLockAutoUnlock() {
  clearInterval(lockAutoUnlockTimer);
  lockAutoUnlockTimer = null;
  const options = store?.settings?.lockOptions || {};
  const targets = [];
  const minutes = Number(options.autoUnlockMinutes) || 0;
  if (minutes > 0) targets.push(Date.now() + minutes * 60_000);
  if (options.autoUnlockAt) {
    const absolute = new Date(options.autoUnlockAt).getTime();
    if (!Number.isNaN(absolute)) targets.push(absolute);
  }
  if (!targets.length) return;
  const deadline = Math.min(...targets);
  lockAutoUnlockTimer = setInterval(() => {
    if (!locked) {
      clearInterval(lockAutoUnlockTimer);
      lockAutoUnlockTimer = null;
      return;
    }
    if (Date.now() >= deadline) {
      clearInterval(lockAutoUnlockTimer);
      lockAutoUnlockTimer = null;
      unlockComputer('auto-unlock');
    }
  }, 1000);
  if (typeof lockAutoUnlockTimer.unref === 'function') lockAutoUnlockTimer.unref();
}

function startComputerLock() {
  if (locked) return { ok: true };
  locked = true;
  lockBlockedUsbSignature = matchingUsbSignature();
  updateUsbWatch();
  mainWindow?.hide();
  try {
    createLockWindow();
    startKeyboardHook();
    registerLockShortcuts();
    startLockTopmostGuard();
    scheduleLockAutoUnlock();
    broadcastLockStatus();
    refreshTrayMenu();
    return { ok: true };
  } catch (error) {
    locked = false;
    mainWindow?.show();
    return { ok: false, error: error.message };
  }
}

function unlockComputer() {
  if (!locked) return { ok: true };
  locked = false;
  lockBlockedUsbSignature = '';
  updateUsbWatch();
  clearInterval(lockAutoUnlockTimer);
  lockAutoUnlockTimer = null;
  clearInterval(lockTopmostTimer);
  lockTopmostTimer = null;
  stopLockTopmostHelper();
  stopKeyboardHook();
  try { globalShortcut.unregisterAll(); } catch { /* No registered accelerators. */ }
  lockShortcutRegistered = false;
  if (lockWindow && !lockWindow.isDestroyed()) {
    const closing = lockWindow;
    lockWindow = null;
    closing.destroy();
  }
  mainWindow?.show();
  mainWindow?.focus();
  broadcastLockStatus();
  refreshTrayMenu();
  return { ok: true };
}

function showNotice(notice) {
  const title = String(notice?.title || '课堂提醒');
  const text = String(notice?.text || '');
  const seconds = Math.max(3, Math.min(180, Number(notice?.seconds) || 12));
  const tone = notice?.tone === 'warn' ? 'warn' : 'info';
  const actions = Array.isArray(notice?.actions) ? notice.actions.slice(0, 2).map((action) => ({
    id: String(action?.id || ''), label: String(action?.label || '').slice(0, 12),
  })).filter((action) => action.id && action.label) : [];
  if (noticeWindow && !noticeWindow.isDestroyed()) noticeWindow.destroy();
  noticeWindow = null;
  const display = screen.getPrimaryDisplay().workArea;
  const width = 500;
  const height = actions.length ? 268 : 216;
  noticeWindow = new BrowserWindow({
    x: display.x + display.width - width - 36,
    y: display.y + display.height - height - 36,
    width,
    height,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  noticeWindow.setAlwaysOnTop(true, 'screen-saver');
  noticeWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  const query = { title, text, seconds: String(seconds), tone, actions: JSON.stringify(actions) };
  if (process.env.VITE_DEV_SERVER_URL) {
    noticeWindow.loadURL(`${process.env.VITE_DEV_SERVER_URL}/notice.html?${new URLSearchParams(query).toString()}`);
  } else {
    noticeWindow.loadFile(path.join(projectRoot, 'dist', 'notice.html'), { query });
  }
  noticeWindow.once('ready-to-show', () => { if (noticeWindow && !noticeWindow.isDestroyed()) noticeWindow.show(); });
  noticeWindow.on('closed', () => { noticeWindow = null; });
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    if (noticeWindow && !noticeWindow.isDestroyed()) noticeWindow.destroy();
    noticeWindow = null;
  }, (seconds + 3) * 1000);
}

function closeNotice() {
  if (noticeWindow && !noticeWindow.isDestroyed()) noticeWindow.destroy();
  noticeWindow = null;
}

/* ---------------- 桌面层浮窗：独立透明窗口，不影响主窗口（侧边栏+置顶浮窗）层级 ---------------- */
const floatWindows = new Map();

function closeFloatWindow(cardId) {
  const win = floatWindows.get(cardId);
  if (win && !win.isDestroyed()) win.destroy();
  floatWindows.delete(cardId);
}

function closeAllFloatWindows() {
  for (const cardId of [...floatWindows.keys()]) closeFloatWindow(cardId);
}

function syncFloatWindows() {
  const cards = (store?.layout?.cards) || {};
  for (const [cardId, win] of [...floatWindows.entries()]) {
    const card = cards[cardId];
    if (!win.isDestroyed() && (!card || !card.open || card.windowLevel !== 'desktop')) closeFloatWindow(cardId);
  }
}

function openFloatWindow(cardId, rect) {
  closeFloatWindow(cardId);
  const host = mainWindow && !mainWindow.isDestroyed() ? mainWindow.getContentBounds() : { x: 0, y: 0 };
  const width = 410;
  const height = Math.min(680, Math.max(320, Number(rect?.height) || 560));
  let x = Math.round(host.x + (Number(rect?.x) || 0));
  let y = Math.round(host.y + (Number(rect?.y) || 0));
  const display = screen.getPrimaryDisplay().workArea;
  x = Math.max(display.x, Math.min(x, display.x + display.width - width));
  y = Math.max(display.y, Math.min(y, display.y + display.height - height));
  const win = new BrowserWindow({
    x, y, width, height,
    frame: false, transparent: true, resizable: true, maximizable: false,
    skipTaskbar: true, hasShadow: false, show: false, backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  // 桌面层：沉到最底、不进任务栏，Win+D 最小化后立即恢复。
  win.setAlwaysOnTop(false);
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setSkipTaskbar(true);
  try { win.moveBottom(); } catch { /* 旧版本 Electron 无此 API */ }
  win.on('minimize', () => setTimeout(() => {
    if (win.isDestroyed()) return;
    try { if (win.isMinimized()) win.restore(); win.moveBottom(); } catch { /* 窗口可能正在销毁 */ }
  }, 120));
  win.on('closed', () => floatWindows.delete(cardId));
  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(`${process.env.VITE_DEV_SERVER_URL}/float.html?${new URLSearchParams({ card: cardId }).toString()}`);
  } else {
    win.loadFile(path.join(projectRoot, 'dist', 'float.html'), { query: { card: cardId } });
  }
  win.once('ready-to-show', () => { if (!win.isDestroyed()) win.showInactive(); });
  floatWindows.set(cardId, win);
  return { ok: true };
}

/* ---------------- 浮层：顶部值日栏 / 右下角上下课提示 ---------------- */

let dutyBarWindow = null;
let quickToastWindow = null;
let quickToastTimer = null;

function overlayWindowOptions(width, height, x, y) {
  return {
    x, y, width, height,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    focusable: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  };
}

function loadOverlay(window, query) {
  if (process.env.VITE_DEV_SERVER_URL) {
    window.loadURL(`${process.env.VITE_DEV_SERVER_URL}/overlay.html?${new URLSearchParams(query).toString()}`);
  } else {
    window.loadFile(path.join(projectRoot, 'dist', 'overlay.html'), { query });
  }
}

/** 值日小栏：屏幕顶部居中，17:50-18:00 显示，其余时间隐藏。 */
function showDutyBar(payload) {
  const text = String(payload?.text || '').trim();
  if (!text) { hideDutyBar(); return { ok: false, error: '值日内容为空' }; }
  const display = screen.getPrimaryDisplay().workArea;
  const width = 760;
  const height = 56;
  if (dutyBarWindow && !dutyBarWindow.isDestroyed()) {
    dutyBarWindow.webContents.send('overlay:update', { kind: 'duty-bar', text });
    return { ok: true };
  }
  dutyBarWindow = new BrowserWindow(overlayWindowOptions(
    Math.round(display.x + (display.width - width) / 2), display.y + 8, width, height,
  ));
  dutyBarWindow.setAlwaysOnTop(true, 'screen-saver');
  dutyBarWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  loadOverlay(dutyBarWindow, { kind: 'duty-bar', text });
  dutyBarWindow.once('ready-to-show', () => { if (dutyBarWindow && !dutyBarWindow.isDestroyed()) dutyBarWindow.show(); });
  dutyBarWindow.on('closed', () => { dutyBarWindow = null; });
  return { ok: true };
}

function hideDutyBar() {
  if (dutyBarWindow && !dutyBarWindow.isDestroyed()) dutyBarWindow.destroy();
  dutyBarWindow = null;
}

/** 右下角提示：3 秒自动收回，可带“弹出U盘”“退出PPT”等快捷按钮。 */
function showQuickToast(payload) {
  const text = String(payload?.text || '').trim();
  if (!text) return { ok: false, error: '提示内容为空' };
  const tone = ['bell', 'class', 'dismiss'].includes(payload?.tone) ? payload.tone : 'info';
  const actions = Array.isArray(payload?.actions) ? payload.actions.slice(0, 2).map((action) => ({
    id: String(action?.id || ''), label: String(action?.label || '').slice(0, 12),
  })).filter((action) => action.id && action.label) : [];
  if (quickToastWindow && !quickToastWindow.isDestroyed()) quickToastWindow.destroy();
  quickToastWindow = null;
  const display = screen.getPrimaryDisplay().workArea;
  const width = 250;
  const height = actions.length ? 78 : 46;
  quickToastWindow = new BrowserWindow(overlayWindowOptions(
    display.x + display.width - width - 20, display.y + display.height - height - 20, width, height,
  ));
  quickToastWindow.setAlwaysOnTop(true, 'screen-saver');
  quickToastWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  loadOverlay(quickToastWindow, { kind: 'quick', text, tone, actions: JSON.stringify(actions) });
  quickToastWindow.once('ready-to-show', () => { if (quickToastWindow && !quickToastWindow.isDestroyed()) quickToastWindow.show(); });
  quickToastWindow.on('closed', () => { quickToastWindow = null; });
  clearTimeout(quickToastTimer);
  quickToastTimer = setTimeout(() => {
    if (quickToastWindow && !quickToastWindow.isDestroyed()) quickToastWindow.destroy();
    quickToastWindow = null;
  }, 3000);
  return { ok: true };
}

function closeQuickToast() {
  if (quickToastWindow && !quickToastWindow.isDestroyed()) quickToastWindow.destroy();
  quickToastWindow = null;
  clearTimeout(quickToastTimer);
}

/** PowerPoint 是否正在放映（最多 5 秒缓存一次，避免频繁起进程）。 */
let pptStatusCache = { value: false, at: 0 };
function isPptPresenting() {
  if (process.platform !== 'win32') return false;
  const now = Date.now();
  if (now - pptStatusCache.at < 5000) return pptStatusCache.value;
  pptStatusCache = { value: false, at: now };
  try {
    const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', path.join(__dirname, 'ppt-control.ps1'), '-Mode', 'detect'],
    { encoding: 'utf8', windowsHide: true, timeout: 6000 });
    pptStatusCache = { value: String(output || '').trim() === '1', at: Date.now() };
  } catch {
    pptStatusCache = { value: false, at: Date.now() };
  }
  return pptStatusCache.value;
}

function exitPptPresentation() {
  if (process.platform !== 'win32') return { ok: false, error: '当前不是 Windows' };
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', path.join(__dirname, 'ppt-control.ps1'), '-Mode', 'exit'],
    { encoding: 'utf8', windowsHide: true, timeout: 6000 });
    pptStatusCache = { value: false, at: Date.now() };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

function ejectUsbDrive(driveLetter) {
  if (process.platform !== 'win32') return { ok: false, error: '当前不是 Windows' };
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-File', path.join(__dirname, 'usb-eject.ps1')];
  if (driveLetter) args.push('-DriveLetter', String(driveLetter));
  try {
    const output = execFileSync('powershell.exe', args, { encoding: 'utf8', windowsHide: true, timeout: 10000 });
    const count = Number(String(output || '0').trim()) || 0;
    return count > 0 ? { ok: true, count } : { ok: false, error: '没有找到可弹出的可移动磁盘' };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

function getLockBackground() {
  const configured = String(store?.settings?.lockBackground || '').trim();
  if (!configured) return { dataUrl: null, source: '' };
  const candidates = path.isAbsolute(configured)
    ? [configured]
    : [path.join(projectRoot, configured), path.join(dataDirectory, configured)];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && /\.(png|jpe?g|webp)$/i.test(candidate) && fs.statSync(candidate).size <= 25 * 1024 * 1024) {
        const extension = path.extname(candidate).toLowerCase();
        const mime = extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : 'image/jpeg';
        return { dataUrl: `data:${mime};base64,${fs.readFileSync(candidate).toString('base64')}`, source: configured };
      }
    } catch {
      // Continue to the gradient fallback.
    }
  }
  return { dataUrl: null, source: configured };
}

function registerIpc() {
  ipcMain.handle('app:bootstrap', () => ({
    store,
    timetable,
    courses,
    students: effectiveStudents(),
    studentError,
    usbDrives,
    auth,
    dataPath: dataDirectory,
    platform: process.platform,
    alphaHitTest,
    testMode,
    lottery: lotteryProfile,
    lock: getLockStatus(),
  }));

  ipcMain.handle('auth:verify', (_event, password) => {
    if (!verifyPassword(password, store.password)) return { ok: false, error: '密码错误，请重试' };
    blockedUsbSignature = '';
    setAuth({ unlocked: true, source: 'password' });
    return { ok: true, auth };
  });

  ipcMain.handle('auth:lock', () => {
    blockedUsbSignature = matchingUsbSignature();
    setAuth({ unlocked: false, source: 'none' });
    return auth;
  });

  ipcMain.handle('auth:activity', () => touchAuth());

  ipcMain.handle('settings:update', (_event, settings) => {
    try {
      requireUnlocked();
      const classroomError = validateClassroomSettings(settings);
      if (classroomError) return { ok: false, error: classroomError };
      if (settings.students !== undefined) {
        const error = validateStudents({ students: settings.students });
        if (error) return { ok: false, error };
      }
      for (const key of settings.usbKeys || []) {
        const error = validateUsbKey(key);
        if (error) return { ok: false, error };
      }
      const nextSettings = deepMerge(store.settings, settings);
      for (const field of ['schoolName', 'schoolShortName', 'classNumber']) {
        nextSettings[field] = nextSettings[field].trim();
      }
      nextSettings.usbKeys = (settings.usbKeys || []).map((key) => ({
        ...key,
        volumeLabel: String(key.volumeLabel || '').trim(),
        capacity: String(key.capacity || '').trim(),
        driveLetter: normalizeDriveLetter(key.driveLetter),
        serialNumber: String(key.serialNumber || '').trim(),
      }));
      if (nextSettings.students !== undefined) {
        nextSettings.students = nextSettings.students.map(student => ({
          id: student.id, name: student.name.trim(), gender: student.gender,
        })).sort((a, b) => a.id - b.id);
      }
      const ids = new Set((nextSettings.students ?? studentsData.students).map(student => student.id));
      nextSettings.studentGenders = Object.fromEntries(Object.entries(settings.studentGenders || {})
        .filter(([id, gender]) => ids.has(Number(id)) && ['male', 'female', ''].includes(gender)));
      nextSettings.lockBackground = String(settings.lockBackground || '').slice(0, 500);
      nextSettings.periodTimes = normalizePeriodTimes(settings.periodTimes, nextSettings.periodTimes);
      nextSettings.countdowns = normalizeCountdowns(settings.countdowns, nextSettings.countdowns);
      nextSettings.reminders = normalizeReminders(settings.reminders, nextSettings.reminders);
      nextSettings.saturdayCourses = normalizeSaturdayCourses(settings.saturdayCourses, nextSettings.saturdayCourses);
      nextSettings.sundayCourses = normalizeWeekendCourses(settings.sundayCourses, nextSettings.sundayCourses);
      nextSettings.periods = normalizePeriods(settings.periods, nextSettings.periods);
      nextSettings.lockOptions = {
        ...defaults.settings.lockOptions,
        ...(settings.lockOptions || {}),
        autoUnlockMinutes: Math.max(0, Math.min(1440, Number(settings.lockOptions?.autoUnlockMinutes) || 0)),
        autoUnlockAt: String(settings.lockOptions?.autoUnlockAt || '').slice(0, 32),
      };
      const nextStore = { ...store, settings: nextSettings };
      writeJsonAtomic(storePath, nextStore);
      store = nextStore;
      applyWindowLevel(currentWindowLevel());
      if (store.settings.students !== undefined) studentError = '';
      touchAuth();
      syncLotteryWithUsb();
      syncLotteryRoster();
      return lotteryWriteWarning ? { ok: true, warning: lotteryWriteWarning } : { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('layout:update', (_event, layout) => {
    store.layout = deepMerge(store.layout, layout || {});
    saveStore();
    // 广播给所有窗口：桌面层浮窗据此关闭/切回，主窗口据此同步卡片开关。
    for (const win of BrowserWindow.getAllWindows()) {
      if (win.isDestroyed()) continue;
      win.webContents.send('layout:changed', store.layout);
    }
  });

  ipcMain.handle('data:update', (_event, data) => {
    try {
      requireUnlocked();
      store.overrides = pruneExpiredOverrides(data.overrides || [], effectiveNow(store.settings));
      store.announcements = Array.isArray(data.announcements) ? data.announcements : [];
      if (Array.isArray(data.discipline)) {
        store.discipline = data.discipline.filter((item) => item && typeof item.id === 'string')
          .map((item) => ({
            id: String(item.id), kind: item.kind === 'reward' ? 'reward' : 'punishment',
            studentIds: Array.isArray(item.studentIds) ? item.studentIds.map(Number).filter(Number.isFinite) : [],
            studentNames: Array.isArray(item.studentNames) ? item.studentNames.map(String) : [],
            items: Array.isArray(item.items) ? item.items.map(String) : [],
            createdAt: String(item.createdAt || new Date().toISOString()),
          }));
      }
      saveStore();
      touchAuth();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('auth:change-password', (_event, currentPassword, newPassword) => {
    try {
      requireUnlocked();
      if (!verifyPassword(currentPassword, store.password)) return { ok: false, error: '当前密码不正确' };
      if (String(newPassword).length < 6) return { ok: false, error: '新密码至少需要 6 位' };
      store.password = createPassword(String(newPassword));
      saveStore();
      touchAuth();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('usb:refresh', () => refreshUsb());
  ipcMain.handle('usb:watch', (_event, active) => { setUsbWatchRequested(active); return refreshUsb(); });
  ipcMain.handle('usb:eject', (_event, driveLetter) => ejectUsbDrive(driveLetter));
  ipcMain.handle('overlay:duty-bar', (_event, payload) => showDutyBar(payload));
  ipcMain.handle('overlay:hide-duty-bar', () => { hideDutyBar(); return { ok: true }; });
  ipcMain.handle('overlay:quick', (_event, payload) => showQuickToast(payload));
  ipcMain.handle('overlay:close-quick', () => { closeQuickToast(); return { ok: true }; });
  ipcMain.handle('overlay:action', (_event, actionId) => {
    const id = String(actionId || '');
    let result;
    if (id === 'eject-usb') {
      result = ejectUsbDrive();
    } else if (id === 'exit-ppt') {
      result = exitPptPresentation();
    } else {
      result = { ok: false, error: '未知操作' };
    }
    // 无论从哪个弹窗发起，动作完成后关闭全部提示窗口，避免看起来“没生效”。
    closeNotice();
    closeQuickToast();
    return result;
  });
  ipcMain.handle('ppt:status', () => ({ presenting: isPptPresenting() }));
  ipcMain.handle('ppt:exit', () => exitPptPresentation());

  ipcMain.handle('data:backup', async () => {
    try {
      requireUnlocked();
      const result = await dialog.showSaveDialog(mainWindow, {
        title: '备份课堂侧边栏数据',
        defaultPath: path.join(dataDirectory, `classroom-backup-${new Date().toISOString().slice(0, 10)}.json`),
        filters: [{ name: 'JSON 备份', extensions: ['json'] }],
      });
      if (result.canceled || !result.filePath) return { ok: false, canceled: true };
      writeJsonAtomic(result.filePath, {
        ...store,
        timetable,
        courses,
        exportedAt: new Date().toISOString(),
        lotteryBackup: lotteryProfile,
      });
      touchAuth();
      return { ok: true, path: result.filePath };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('data:restore', async () => {
    try {
      requireUnlocked();
      const result = await dialog.showOpenDialog(mainWindow, {
        title: '恢复课堂侧边栏数据',
        properties: ['openFile'],
        filters: [{ name: 'JSON 备份', extensions: ['json'] }],
      });
      if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
      const restored = readJson(result.filePaths[0]);
      if (!isValidStore(restored)) return { ok: false, error: '备份文件格式无效' };
      if (restored.settings.students !== undefined) {
        const error = validateStudents({ students: restored.settings.students });
        if (error) return { ok: false, error };
      }
      const lotteryBackup = restored.lotteryBackup;
      delete restored.lotteryBackup;
      delete restored.exportedAt;
      // 恢复周一到周五课程表原始数据：写入数据目录，启动时优先于种子文件加载。
      const restoredTimetable = restored.timetable;
      const restoredCourses = restored.courses;
      delete restored.timetable;
      delete restored.courses;
      if (restoredTimetable && restoredTimetable.weekdays) {
        timetable = restoredTimetable;
        writeJsonAtomic(path.join(dataDirectory, 'timetable.json'), restoredTimetable);
      }
      if (restoredCourses && restoredCourses.weekdays) {
        courses = restoredCourses;
        writeJsonAtomic(path.join(dataDirectory, 'courses.json'), restoredCourses);
      }
      const restoredResult = migrateStore(restored, defaults);
      const nextStore = restoredResult.store;
      nextStore.settings.courseDetails = deepMerge(courses.courseDetails, nextStore.settings.courseDetails || {});
      writeJsonAtomic(storePath, nextStore);
      store = nextStore;
      migrationNotes = [...migrationNotes, ...restoredResult.notes];
      studentError = store.settings.students !== undefined
        ? '' : validateStudents(studentsData);
      if (lotteryBackup) {
        lotteryProfile = { ...normalizeProfile(lotteryBackup, effectiveStudents().map(student => student.id)),
          storage: 'local', binding: null, location: localLotteryPath };
        activeLotteryKey = 'local';
        persistLottery();
        broadcastLottery();
      }
      syncLotteryRoster();
      setAuth({ unlocked: false, source: 'none' });
      return { ok: true, store };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('window:hide-to-tray', () => hideMainToTray());
  ipcMain.handle('window:show-sidebar', () => showMainWindow());

  ipcMain.handle('window:ignore-mouse', (_event, ignore) => {
    if (alphaHitTest) return;
    if (ignoreMouseEnabled === Boolean(ignore)) return;
    ignoreMouseEnabled = Boolean(ignore);
    if (nativeMouse && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setIgnoreMouseEvents(ignoreMouseEnabled, { forward: true });
    }
  });
  ipcMain.handle('window:get-ignore-mouse', () => ignoreMouseEnabled);
  ipcMain.handle('window:level', () => { applyWindowLevel(currentWindowLevel()); return { ok: true }; });
  ipcMain.handle('float:open', (_event, cardId, rect) => openFloatWindow(String(cardId), rect));
  ipcMain.handle('float:close', (_event, cardId) => { closeFloatWindow(String(cardId)); return { ok: true }; });
  ipcMain.handle('window:set-focusable', (_event, focusable) => {
    if (testMode || !mainWindow || mainWindow.isDestroyed()) return;
    // WS_EX_NOACTIVATE can swallow every mouse-down after Windows resume.
    // Keep native alpha-hit-tested windows focusable even outside modal dialogs.
    const nativeFocusable = alphaHitTest || Boolean(focusable);
    if (mainWindow.isFocusable() !== nativeFocusable) mainWindow.setFocusable(nativeFocusable);
    // On Windows setFocusable(true) also calls SetSkipTaskbar(false).
    if (process.platform === 'win32' && nativeFocusable) mainWindow.setSkipTaskbar(true);
    if (focusable && !mainWindow.isFocused()) mainWindow.focus();
  });
  ipcMain.handle('app:migration-notes', () => migrationNotes);

  ipcMain.handle('app:quit', () => {
    requireUnlocked();
    quitting = true;
    stopKeyboardHook();
    app.quit();
  });

  ipcMain.handle('lock:start', () => startComputerLock());
  ipcMain.handle('lock:unlock-password', (_event, password) => {
    if (!verifyPassword(password, store.password)) return { ok: false, error: '密码错误，请重试' };
    unlockComputer('password');
    return { ok: true };
  });
  ipcMain.handle('lock:force-unlock', () => unlockComputer('api-force'));
  ipcMain.handle('lock:get-status', () => getLockStatus());
  ipcMain.handle('lock:get-background', () => getLockBackground());
  ipcMain.handle('notice:show', (_event, notice) => { showNotice(notice); });
  ipcMain.handle('notice:close', () => { closeNotice(); });

  ipcMain.handle('lottery:get-profile', () => lotteryProfile);
  ipcMain.handle('lottery:draw', (_event, kind, count, filter) => {
    const result = kind === 'groups'
      ? drawGroups(lotteryProfile, count)
      : drawStudents(lotteryProfile, effectiveStudents(), count, filter);
    if (result.error) return { ok: false, error: result.error };
    lotteryProfile = result.profile;
    persistLottery();
    broadcastLottery();
    return { ok: true, profile: lotteryProfile, warning: lotteryWriteWarning };
  });
  ipcMain.handle('lottery:update-pool', (_event, pool) => {
    lotteryProfile = updatePool(lotteryProfile, pool);
    persistLottery();
    broadcastLottery();
    return { ok: true, profile: lotteryProfile };
  });
  ipcMain.handle('lottery:update-settings', (_event, settings) => {
    lotteryProfile = updateSettings(lotteryProfile, settings);
    persistLottery();
    broadcastLottery();
    return { ok: true, profile: lotteryProfile };
  });
  ipcMain.handle('lottery:reset-drawn', () => {
    lotteryProfile = { ...lotteryProfile, drawn: [] };
    persistLottery();
    broadcastLottery();
    return { ok: true, profile: lotteryProfile };
  });
  ipcMain.handle('lottery:clear-history', () => {
    lotteryProfile = { ...lotteryProfile, history: [] };
    persistLottery();
    broadcastLottery();
    return { ok: true, profile: lotteryProfile };
  });
}

/**
 * 浮窗层级：
 *   top     —— 默认置顶（screen-saver 层级，覆盖普通窗口）。
 *   desktop —— 不置顶，固定在桌面上方：退回桌面即可看到，又不会挡住其它窗口。
 */
/** 侧边栏与置顶浮窗所在的主窗口恒置顶；桌面层浮窗由独立窗口承载。 */
function currentWindowLevel() {
  return 'top';
}

function applyWindowLevel(level) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    if (level === 'desktop') {
      mainWindow.setAlwaysOnTop(false);
      mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      mainWindow.setSkipTaskbar(true);
      mainWindow.moveBottom();
    } else {
      mainWindow.setAlwaysOnTop(true, 'screen-saver');
      mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    }
  } catch {
    // 窗口可能正在销毁，忽略即可。
  }
}

/** Win+D（显示桌面）会最小化普通窗口；桌面层浮窗需要立即恢复并沉回桌面。 */
function protectDesktopLevel() {
  if (!mainWindow || mainWindow.isDestroyed() || currentWindowLevel() !== 'desktop') return;
  try {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.setSkipTaskbar(true);
    mainWindow.moveBottom();
  } catch {
    // 窗口可能正在销毁，忽略即可。
  }
}

function createWindow() {
  const workArea = screen.getPrimaryDisplay().workArea;
  mainWindow = new BrowserWindow({
    x: testMode ? 0 : workArea.x,
    y: testMode ? 0 : workArea.y,
    width: testMode ? 1440 : workArea.width,
    height: testMode ? 900 : workArea.height,
    title: '',
    type: process.platform === 'win32' ? 'toolbar' : undefined,
    minimizable: false,
    frame: false,
    thickFrame: false,
    titleBarStyle: 'hidden',
    transparent: !testMode,
    backgroundColor: testMode ? '#edf2f8' : '#00000000',
    show: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: !testMode,
    icon: path.join(projectRoot, 'assets', 'app-icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  mainWindow.removeMenu();
  // Keep the accessible document title without copying it into the native caption.
  mainWindow.on('page-title-updated', event => event.preventDefault());
  mainWindow.on('minimize', () => { setTimeout(protectDesktopLevel, 120); });
  if (!testMode) applyWindowLevel(currentWindowLevel());
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow.webContents.getURL()) event.preventDefault();
  });
  mainWindow.setSkipTaskbar(true);
  if (nativeMouse) {
    const overlay = mainWindow;
    let timer;
    const syncPointer = () => {
      if (locked || overlay.isDestroyed() || !overlay.isVisible()) return;
      const cursor = screen.getCursorScreenPoint();
      const bounds = overlay.getContentBounds();
      const zoom = overlay.webContents.getZoomFactor();
      overlay.webContents.send('window:pointer-sample', {
        x: (cursor.x - bounds.x) / zoom, y: (cursor.y - bounds.y) / zoom, ignore: ignoreMouseEnabled,
      });
    };
    const stop = () => { clearInterval(timer); timer = undefined; };
    overlay.on('show', () => {
      stop();
      syncPointer();
      timer = setInterval(syncPointer, 200);
      timer.unref();
    });
    overlay.on('hide', stop);
    overlay.on('closed', stop);
  }
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (nativeMouse) {
      ignoreMouseEnabled = true;
      mainWindow.setIgnoreMouseEvents(true, { forward: true });
    }
  });
  mainWindow.on('close', (event) => {
    if (!quitting) {
      event.preventDefault();
      hideMainToTray();
    }
  });
  mainWindow.on('session-end', () => { quitting = true; });
  mainWindow.on('closed', () => { mainWindow = null; });
  if (process.env.VITE_DEV_SERVER_URL) mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  else mainWindow.loadFile(path.join(projectRoot, 'dist', 'index.html'));
}

app.whenReady().then(async () => {
  initializeData();
  registerIpc();
  createWindow();
  createTray();
  powerMonitor.on('resume', recoverMainWindowInput);
  powerMonitor.on('unlock-screen', recoverMainWindowInput);
  startUsbWatcher();
  updateUsbWatch();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (quitting) app.quit();
});
app.on('before-quit', () => {
  quitting = true;
  closeAllFloatWindows();
  powerMonitor.removeListener('resume', recoverMainWindowInput);
  powerMonitor.removeListener('unlock-screen', recoverMainWindowInput);
  clearInterval(usbPollTimer);
  clearInterval(lockAutoUnlockTimer);
  clearInterval(lockTopmostTimer);
  clearTimeout(authTimer);
  clearTimeout(noticeTimer);
  if (usbWatcher) {
    try { usbWatcher.kill(); } catch { /* 进程可能已退出。 */ }
    usbWatcher = null;
  }
  stopKeyboardHook();
  stopLockTopmostHelper();
  try { globalShortcut.unregisterAll(); } catch { /* App is exiting. */ }
});
