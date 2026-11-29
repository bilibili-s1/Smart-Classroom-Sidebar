import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const {
  normalizeDriveLetter,
  isAllowedDrive,
  validateUsbKey,
  validateUsbKeyDevice,
  findMatchingUsb,
  usbKeyMatchesDrive,
  createPassword,
  verifyPassword,
  pruneExpiredOverrides,
  deepMerge,
  migrateStore,
  normalizePeriodTimes,
  normalizeCountdowns,
  normalizeReminders,
  CURRENT_STORE_VERSION,
} = require('./core.cjs');

test('C: 永远不能作为 U 盘钥匙，D: 只在可移动盘时可登记', () => {
  assert.equal(isAllowedDrive('C:'), false);
  assert.equal(isAllowedDrive('d:'), true);
  assert.equal(isAllowedDrive('E:'), true);
  assert.equal(normalizeDriveLetter('e'), 'E:');
  assert.ok(validateUsbKey({ volumeLabel: 'KEY', driveLetter: 'C:' }));
  assert.equal(validateUsbKey({ volumeLabel: 'KEY', driveLetter: 'D:' }), null);
  assert.equal(validateUsbKey({ volumeLabel: 'KEY', driveLetter: 'E:' }), null);
  assert.equal(validateUsbKeyDevice({ volumeLabel: 'KEY', driveLetter: 'D:' },
    [{ driveLetter: 'D:', driveType: 'REMOVABLE', registerable: true }]), null);
  assert.ok(validateUsbKeyDevice({ volumeLabel: 'KEY', driveLetter: 'D:' },
    [{ driveLetter: 'D:', driveType: 'FIXED', registerable: false }]));
});

test('U 盘必须同时匹配卷标和盘符，支持多个钥匙', () => {
  const keys = [
    { volumeLabel: 'CLASS-KEY', driveLetter: 'E:' },
    { volumeLabel: 'BACKUP-KEY', driveLetter: 'F:' },
  ];
  assert.equal(findMatchingUsb(keys, [{ volumeLabel: 'CLASS-KEY', driveLetter: 'E:' }]).length, 1);
  assert.equal(findMatchingUsb(keys, [{ volumeLabel: 'class-key', driveLetter: 'e:' }]).length, 1);
  assert.equal(findMatchingUsb(keys, [{ volumeLabel: 'CLASS-KEY', driveLetter: 'F:' }]).length, 0);
  assert.equal(findMatchingUsb(keys, [{ volumeLabel: 'OTHER', driveLetter: 'E:' }]).length, 0);
  assert.equal(findMatchingUsb(keys, [{ volumeLabel: 'CLASS-KEY', driveLetter: 'E:' }, { volumeLabel: 'BACKUP-KEY', driveLetter: 'F:' }]).length, 2);
});

test('密码只保存盐与 scrypt 哈希，错误密码不能通过', () => {
  const record = createPassword('123456', 'fixed-test-salt');
  assert.equal(record.salt, 'fixed-test-salt');
  assert.equal(record.hash.includes('123456'), false);
  assert.notEqual(record.hash, '123456');
  assert.equal(verifyPassword('123456', record), true);
  assert.equal(verifyPassword('wrong', record), false);
});

test('过期临时调课在读取时被清理', () => {
  const records = [
    { id: 'expired', expiresAt: '2026-09-13T00:00' },
    { id: 'active', expiresAt: '2026-09-14T00:00' },
  ];
  assert.deepEqual(pruneExpiredOverrides(records, new Date('2026-09-13T00:00:00')).map((item) => item.id), ['active']);
});

test('默认配置合并不会丢失新增设置项', () => {
  const merged = deepMerge({ theme: 'light', nested: { a: 1, b: 2 }, list: [1] }, { nested: { a: 9 } });
  assert.deepEqual(merged, { theme: 'light', nested: { a: 9, b: 2 }, list: [1] });
});

test('带序列号的 U 盘钥匙按卷标加序列号匹配，旧钥匙仍按盘符加卷标匹配', () => {
  const keys = [
    { id: 'a', name: 'a', volumeLabel: 'CLASS-KEY', driveLetter: 'E:', serialNumber: 'SERIAL-A' },
    { id: 'b', name: 'b', volumeLabel: 'OLD-KEY', driveLetter: 'F:', serialNumber: '' },
  ];
  assert.equal(usbKeyMatchesDrive(keys[0], { driveLetter: 'G:', volumeLabel: 'CLASS-KEY', serialNumber: 'SERIAL-A' }), true);
  assert.equal(usbKeyMatchesDrive(keys[0], { driveLetter: 'E:', volumeLabel: 'CLASS-KEY', serialNumber: 'SERIAL-B' }), false);
  assert.equal(usbKeyMatchesDrive(keys[1], { driveLetter: 'F:', volumeLabel: 'OLD-KEY', serialNumber: '' }), true);
  assert.equal(findMatchingUsb(keys, [{ driveLetter: 'G:', volumeLabel: 'CLASS-KEY', serialNumber: 'SERIAL-A' }]).length, 1);
});

test('旧版本配置升级后保留原有数据并补齐新增字段', () => {
  const defaults = {
    version: 1,
    settings: {
      schoolName: '无锡市第一中学',
      gaokaoTarget: '2032-06-07T09:00',
      usbKeys: [],
      periodTimes: { '11': { start: '18:00', end: '18:50' }, '12': { start: '19:00', end: '19:50' } },
      preparationBellMinutes: 2,
      countdowns: [{ id: 'gaokao', name: '高考', target: '2032-06-07T09:00', showCountdown: true, notify: false, popupSeconds: 10 }],
      reminders: [{ id: 'hygiene', time: '12:20', text: '检查地面卫生', enabled: true }],
      lockOptions: { autoUnlockAt: '', autoUnlockMinutes: 0, showHookStatus: true, showNextCourse: true, displayText: '' },
      dayOverrides: [],
    },
    layout: { position: 'left', collapsed: false, cards: { schedule: { open: true } }, lotteryBall: { visible: true, x: -1, y: 140 } },
    overrides: [],
    announcements: [],
    password: { salt: 'salt', hash: 'hash' },
  };
  const legacy = {
    version: 1,
    settings: { schoolName: '旧班级名', gaokaoTarget: '2031-06-07T09:00', theme: 'dark', usbKeys: [{ id: 'k1', name: '钥匙', volumeLabel: 'CLASS', driveLetter: 'e' }] },
    layout: { position: 'right', collapsed: true, cards: { schedule: { open: false } } },
    overrides: [{ id: 'o1', date: '2026-09-08', period: 1, course: '语文', expiresAt: '2026-09-14T00:00' }],
    announcements: [{ id: 'a1', title: '旧公告', content: '', startAt: '2026-09-01T00:00', endAt: '2026-09-30T00:00', priority: 1, enabled: true }],
    password: { salt: 'salt', hash: 'hash' },
  };
  const result = migrateStore(legacy, defaults);
  assert.equal(result.store.version, CURRENT_STORE_VERSION);
  assert.equal(result.store.settings.schoolName, '旧班级名');
  assert.equal(result.store.settings.theme, 'dark');
  assert.equal(result.store.layout.position, 'right');
  assert.equal(result.store.layout.collapsed, true);
  assert.equal(result.store.overrides.length, 1);
  assert.equal(result.store.announcements.length, 1);
  assert.equal(result.store.settings.periodTimes['12'].end, '19:50');
  assert.equal(result.store.settings.preparationBellMinutes, 2);
  assert.equal(result.store.settings.countdowns[0].target, '2001-06-07T09:00');
  assert.equal(result.store.settings.reminders.length, 1);
  assert.ok(result.notes.length > 0);
  assert.equal(result.store.settings.usbKeys[0].driveLetter, 'E:');
  assert.equal(result.store.settings.usbKeys[0].serialNumber, '');
  assert.ok(result.store.layout.cards.lock);
  assert.ok(result.store.layout.cards.lottery);
  assert.ok(result.store.layout.lotteryBall);
});

test('节次时间、倒计时与提醒的非法输入被丢弃', () => {
  const times = normalizePeriodTimes({ '11': { start: '18:00', end: '18:50' }, '12': { start: 'bad', end: '19:50' }, '13': { start: '20:00', end: '19:00' } }, {});
  assert.deepEqual(times, { '11': { start: '18:00', end: '18:50' } });
  const countdowns = normalizeCountdowns([{ id: 'x', name: '期末', target: '2027-01-10T08:00', showCountdown: true, notify: true, popupSeconds: 20 }, { id: 'y', name: '空', target: '' }]);
  assert.equal(countdowns.length, 1);
  assert.equal(countdowns[0].popupSeconds, 20);
  const reminders = normalizeReminders([{ id: 'r', time: '17:56', text: '看班老师', enabled: true }, { id: 's', time: '99:99', text: '错误时间' }]);
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].time, '17:56');
});

test('当前配置缺少高考或考试日期非法时修复目标并保留显示偏好', () => {
  const defaults = require('../data/app-defaults.json');
  const saved = { ...defaults, version: CURRENT_STORE_VERSION, settings: {
    ...defaults.settings, countdowns: [
      { id: 'zhongkao', name: '中考倒计时', target: '2001-02-29T09:00',
        showCountdown: false, notify: true, popupSeconds: 20 },
    ],
  } };
  const result = migrateStore(saved, defaults);
  assert.deepEqual(result.store.settings.countdowns.find(item => item.id === 'zhongkao'),
    { ...saved.settings.countdowns[0], target: '2001-06-14T09:00' });
  assert.equal(result.store.settings.countdowns.find(item => item.id === 'gaokao').showCountdown, false);
  assert.ok(result.notes.some(note => note.includes('高考倒计时')));
  assert.ok(result.notes.some(note => note.includes('中考月日或时间无效')));
  assert.equal(saved.settings.countdowns[0].target, '2001-02-29T09:00');
});
