const crypto = require('node:crypto');

function normalizeDriveLetter(value) {
  const text = String(value || '').trim().toUpperCase();
  const match = text.match(/^([A-Z])(?::|$)/);
  return match ? `${match[1]}:` : '';
}

function isAllowedDrive(value) {
  const drive = normalizeDriveLetter(value);
  return /^[A-Z]:$/.test(drive) && drive !== 'C:';
}

function isRemovableDrive(drive) {
  if (!drive) return false;
  if (drive.registerable === false) return false;
  const type = String(drive.driveType || '').trim().toUpperCase();
  return !type || type === 'REMOVABLE' || type === '2';
}

function validateUsbKey(key) {
  if (!key || !String(key.volumeLabel || '').trim()) return '请填写 U 盘卷标';
  if (!isAllowedDrive(key.driveLetter)) return '盘符无效：不能添加 C:；D: 仅在识别为可移动磁盘时可登记';
  return null;
}

/** 已检测到该盘符时，拒绝把本地固定磁盘登记为 U 盘。 */
function validateUsbKeyDevice(key, drives) {
  if (!isAllowedDrive(key?.driveLetter)) return validateUsbKey(key);
  const drive = (Array.isArray(drives) ? drives : [])
    .find((item) => normalizeDriveLetter(item?.driveLetter) === normalizeDriveLetter(key.driveLetter));
  if (drive && !isRemovableDrive(drive)) return '本地固定磁盘不能登记为 U 盘';
  return null;
}

function usbKeyMatchesDrive(key, drive) {
  const keySerial = String(key?.serialNumber || '').trim().toLocaleLowerCase();
  const driveSerial = String(drive?.serialNumber || '').trim().toLocaleLowerCase();
  const keyLabel = String(key?.volumeLabel || '').trim().toLocaleLowerCase();
  const driveLabel = String(drive?.volumeLabel || '').trim().toLocaleLowerCase();
  if (keySerial && driveSerial) {
    if (keySerial !== driveSerial) return false;
    return !keyLabel || !driveLabel || keyLabel === driveLabel;
  }
  return keyLabel === driveLabel && normalizeDriveLetter(key?.driveLetter) === normalizeDriveLetter(drive?.driveLetter);
}

function findMatchingUsb(keys, drives) {
  const validKeys = Array.isArray(keys) ? keys.filter((key) => !validateUsbKey(key)) : [];
  const available = Array.isArray(drives) ? drives : [];
  return validKeys.filter((key) => available.some((drive) => usbKeyMatchesDrive(key, drive)));
}

function createPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(password, salt, 64).toString('hex') };
}

function verifyPassword(password, record) {
  if (!record?.salt || !record?.hash) return false;
  const candidate = crypto.scryptSync(String(password), record.salt, 64);
  const stored = Buffer.from(record.hash, 'hex');
  return stored.length === candidate.length && crypto.timingSafeEqual(stored, candidate);
}

function pruneExpiredOverrides(overrides, now) {
  return (Array.isArray(overrides) ? overrides : []).filter((item) => new Date(item.expiresAt).getTime() > now.getTime());
}

function effectiveNow(settings) {
  if (settings?.simulation?.enabled) {
    const simulated = new Date(settings.simulation.dateTime);
    if (!Number.isNaN(simulated.getTime())) return simulated;
  }
  return new Date();
}

function deepMerge(defaults, saved) {
  if (Array.isArray(defaults)) return Array.isArray(saved) ? saved : defaults;
  if (defaults && typeof defaults === 'object') {
    const result = { ...defaults };
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      for (const key of Object.keys(saved)) {
        result[key] = key in defaults ? deepMerge(defaults[key], saved[key]) : saved[key];
      }
    }
    return result;
  }
  return saved === undefined ? defaults : saved;
}

function isValidStore(store) {
  return Boolean(store && store.settings && store.layout && Array.isArray(store.overrides) && Array.isArray(store.announcements) && store.password?.salt && store.password?.hash);
}

const CURRENT_STORE_VERSION = 6;

function validateClassroomSettings(settings) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return '学校和班级设置格式无效';
  if (settings.grade !== undefined && (!Number.isInteger(settings.grade) || settings.grade < 1 || settings.grade > 12)) {
    return '请选择一年级至高三之间的年级';
  }
  for (const [field, label] of [['schoolName', '学校全称'], ['schoolShortName', '侧边栏简称'], ['classNumber', '班级']]) {
    if (settings[field] !== undefined && (typeof settings[field] !== 'string' || !settings[field].trim())) {
      return `请填写${label}`;
    }
    for (const item of settings.countdowns || []) {
      if (item.id !== 'gaokao' && item.id !== 'zhongkao') continue;
      const value = item.target;
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return '请填写有效的考试月日和时间';
      const date = new Date(`2001-${value.slice(5)}`);
      const local = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
      if (local !== `2001-${value.slice(5)}`) return '考试日期须每年有效，不支持2月29日或不存在的日期';
    }
  }
  return null;
}

function normalizeUsbKeys(keys) {
  return (Array.isArray(keys) ? keys : []).map((key) => ({
    id: String(key?.id || ''),
    name: String(key?.name || ''),
    volumeLabel: String(key?.volumeLabel || '').trim(),
    driveLetter: normalizeDriveLetter(key?.driveLetter),
    serialNumber: String(key?.serialNumber || '').trim(),
  }));
}

function isClockTime(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!match) return false;
  return Number(match[1]) < 24 && Number(match[2]) < 60;
}

/** 节次时间：只接受 HH:mm 且开始早于结束，非法输入沿用旧值。 */
function normalizePeriodTimes(value, fallback = {}) {
  const result = { ...fallback };
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      const start = String(item?.start || '').trim();
      const end = String(item?.end || '').trim();
      if (!isClockTime(start) || !isClockTime(end)) continue;
      if (start >= end) continue;
      result[String(key)] = { start, end };
    }
  }
  return result;
}

function normalizeCountdowns(value, fallback = []) {
  if (!Array.isArray(value)) return fallback;
  return value
    .map((item, index) => ({
      id: String(item?.id || `countdown-${index}`),
      name: String(item?.name || '倒计时').slice(0, 40),
      target: String(item?.target || '').trim(),
      showCountdown: item?.showCountdown !== false,
      notify: Boolean(item?.notify),
      popupSeconds: Math.max(1, Math.min(600, Number(item?.popupSeconds) || 10)),
    }))
    .filter((item) => item.target);
}

function normalizeReminders(value, fallback = []) {
  if (!Array.isArray(value)) return fallback;
  return value
    .map((item, index) => ({
      id: String(item?.id || `reminder-${index}`),
      time: isClockTime(item?.time) ? String(item.time).trim() : '',
      text: String(item?.text || '').slice(0, 120),
      enabled: item?.enabled !== false,
    }))
    .filter((item) => item.time && item.text);
}

function normalizeWeekendCourses(value, fallback = []) {
  if (!Array.isArray(value)) return fallback;
  return value
    .map((item, index) => ({
      period: Number(item?.period) || index + 1,
      course: String(item?.course || '').slice(0, 30),
      start: isClockTime(item?.start) ? String(item.start).trim() : '',
      end: isClockTime(item?.end) ? String(item.end).trim() : '',
      note: String(item?.note || '').slice(0, 120),
    }))
    .filter((item) => item.course && item.start && item.end && item.start < item.end);
}

const normalizeSaturdayCourses = normalizeWeekendCourses;

/** 可增删的节次：编号连续、时间合法，备注保留。空数组表示沿用内置作息表。 */
function normalizePeriods(value, fallback = []) {
  if (!Array.isArray(value)) return fallback;
  const result = [];
  for (const [index, item] of value.entries()) {
    const start = String(item?.start || '').trim();
    const end = String(item?.end || '').trim();
    if (!isClockTime(start) || !isClockTime(end) || start >= end) continue;
    result.push({
      period: index + 1,
      name: String(item?.name || `第${index + 1}节课`).slice(0, 30),
      start,
      end,
      preparationBell: isClockTime(item?.preparationBell) ? String(item.preparationBell).trim() : null,
      note: String(item?.note || '').slice(0, 120),
    });
  }
  return result;
}

/**
 * 旧配置迁移：按版本号逐步升级，保留老师原有数据，只补齐新增字段。
 * 返回升级后的 store 以及可展示给用户的迁移说明。
 */
function migrateStore(saved, defaults) {
  const notes = [];
  const source = saved && typeof saved === 'object' ? saved : {};
  const fromVersion = Number.isFinite(Number(source.version)) ? Number(source.version) : 1;
  const store = deepMerge({ ...defaults, version: CURRENT_STORE_VERSION }, source);
  store.version = CURRENT_STORE_VERSION;

  store.settings.usbKeys = normalizeUsbKeys(store.settings.usbKeys);
  store.settings.studentGenders = store.settings.studentGenders || {};
  store.settings.courseColors = store.settings.courseColors || {};
  if (!Number.isInteger(store.settings.grade) || store.settings.grade < 1 || store.settings.grade > 12) {
    store.settings.grade = 7;
    notes.push('已补齐或修复班级年级，默认初一，请在“班级设置”中确认');
  }
  if (typeof store.settings.classNumber !== 'string' || !store.settings.classNumber.trim()) {
    store.settings.classNumber = '1';
    notes.push('已补齐或修复班级编号，默认 1 班，请在“班级设置”中确认');
  }
  store.settings.classNumber = store.settings.classNumber.trim();

  // v1 -> v2：加入可配置作息时间与两节晚自习。
  if (fromVersion < 2) {
    if (!source.settings?.periodTimes) {
      notes.push('已补齐作息时间配置，并加入两节晚自习（18:00-18:50、19:00-19:50）');
    }
    if (!source.settings?.preparationBellMinutes && source.settings?.preparationBellMinutes !== 0) {
      notes.push('预备铃默认设为上课前 2 分钟，可在“时间设置”中修改');
    }
    if (!source.settings?.saturdayCourses) {
      notes.push('已保留周六原有课程安排，改为可在设置中编辑');
    }
  }

  // v2 -> v3：加入多倒计时、课堂提醒与锁屏定时解锁。
  if (fromVersion < 3) {
    if (!Array.isArray(source.settings?.countdowns) || !source.settings.countdowns.length) {
      const gaokao = String(source.settings?.gaokaoTarget || defaults.settings?.gaokaoTarget || '');
      store.settings.countdowns = (defaults.settings?.countdowns || []).map((item) => (
        item.id === 'gaokao' && gaokao ? { ...item, target: gaokao } : { ...item }
      ));
      notes.push('已将高考目标时间转换为可配置倒计时');
    }
    if (!Array.isArray(source.settings?.reminders) || !source.settings.reminders.length) {
      notes.push('已补齐 12:20 地面卫生检查与 17:56 晚自习看班老师提醒');
    }
    notes.push('已加入锁屏定时解锁规则，默认关闭');
  }

  if (fromVersion < 4) {
    notes.push('已新增学校和班级设置；高考时间改为按年级和系统时间自动计算，每年 6 月 7 日');
  }
  if (fromVersion < 5) {
    const list = Array.isArray(store.settings.countdowns) ? store.settings.countdowns.map(item => ({ ...item })) : [];
    const gaokao = list.find(item => item.id === 'gaokao');
    if (gaokao) {
      gaokao.name = '高考倒计时';
      gaokao.target = '2001-06-07T09:00';
    }
    store.settings.countdowns = list;
    notes.push('班级设置已合并到学校设置；新增中考倒计时，考试月日和时间可配置，年份按年级自动计算');
  }
  if (fromVersion < 6) {
    const supervisor = String(store.settings.eveningSupervisor || '').trim();
    if (supervisor) {
      const details = store.settings.courseDetails || {};
      const evening = { teacher: '', location: '', supplies: '', notes: '', ...(details['晚自习'] || {}) };
      if (!evening.teacher) evening.teacher = supervisor;
      details['晚自习'] = evening;
      store.settings.courseDetails = details;
      notes.push('晚自习看班老师已迁移为“晚自习”课程详情中的任课教师，可在课程表编辑里修改');
    }
    delete store.settings.eveningSupervisor;
    if (store.settings.lockBackground === 'assets/campus-honglou.png') {
      store.settings.lockBackground = 'assets/campus-honglou.webp';
    }
    store.settings.reminders = (Array.isArray(store.settings.reminders) ? store.settings.reminders : [])
      .filter((item) => item?.id !== 'evening-supervisor');
    store.settings.periods = normalizePeriods(store.settings.periods, defaults.settings?.periods || []);
    store.settings.sundayCourses = normalizeWeekendCourses(store.settings.sundayCourses, defaults.settings?.sundayCourses || []);
    notes.push('晚自习已改为普通课程，时间设置中的晚自习专用项已移除；周六、周日课程和节次均可在课程表编辑中增删');
  }
  const countdowns = Array.isArray(store.settings.countdowns) ? [...store.settings.countdowns] : [];
  if (!countdowns.some(item => item.id === 'gaokao')) {
    countdowns.push({ id: 'gaokao', name: '高考倒计时', target: '2001-06-07T09:00', showCountdown: false, notify: false, popupSeconds: 10 });
    notes.push('已补齐高考倒计时配置，默认不显示，请在“定时设置”中确认');
  }
  if (!countdowns.some(item => item.id === 'zhongkao')) {
    countdowns.push({ id: 'zhongkao', name: '中考倒计时', target: '2001-06-14T09:00', showCountdown: true, notify: false, popupSeconds: 10 });
    notes.push('已补齐中考倒计时配置，默认6月14日，请在“定时设置”中确认');
  }
  store.settings.countdowns = countdowns.map(item => {
    if ((item.id === 'gaokao' || item.id === 'zhongkao') && validateClassroomSettings({ countdowns: [item] })) {
      notes.push(`${item.id === 'gaokao' ? '高考' : '中考'}月日或时间无效，已恢复默认，请在“定时设置”中确认`);
      return { ...item, target: item.id === 'gaokao' ? '2001-06-07T09:00' : '2001-06-14T09:00' };
    }
    return item;
  });

  if (!Array.isArray(store.overrides)) store.overrides = [];
  if (!Array.isArray(store.announcements)) store.announcements = [];
  if (!store.layout?.cards) store.layout = store.layout || {};
  for (const key of ['schedule', 'current', 'duty', 'notices', 'lock', 'lottery']) {
    if (!store.layout.cards[key]) {
      store.layout.cards[key] = { open: false, detached: false, x: 0, y: 0, collapsed: false };
    }
  }
  if (!store.layout.lotteryBall) {
    store.layout.lotteryBall = { visible: true, x: -1, y: 140, expanded: false };
  }

  return { store, notes, fromVersion, toVersion: CURRENT_STORE_VERSION };
}

module.exports = {
  normalizeDriveLetter,
  isAllowedDrive,
  isRemovableDrive,
  validateUsbKey,
  validateUsbKeyDevice,
  validateClassroomSettings,
  findMatchingUsb,
  createPassword,
  verifyPassword,
  pruneExpiredOverrides,
  effectiveNow,
  deepMerge,
  isValidStore,
  normalizeUsbKeys,
  usbKeyMatchesDrive,
  normalizePeriodTimes,
  normalizeCountdowns,
  normalizeReminders,
  normalizeSaturdayCourses,
  normalizeWeekendCourses,
  normalizePeriods,
  migrateStore,
  CURRENT_STORE_VERSION,
};
