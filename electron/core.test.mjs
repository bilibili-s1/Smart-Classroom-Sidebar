import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const {
  normalizeDriveLetter,
  isAllowedDrive,
  validateUsbKey,
  parseCapacity,
  capacityMatches,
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

test('U 盘登记改为卷标/容量/序列号三项，至少填两项且不校验盘符', () => {
  assert.equal(normalizeDriveLetter('e'), 'E:');
  assert.ok(validateUsbKey({ volumeLabel: '' }));
  assert.ok(validateUsbKey({ volumeLabel: 'KEY' }), '只填一项应拒绝');
  assert.equal(validateUsbKey({ volumeLabel: 'KEY', capacity: '16GB' }), null);
  assert.equal(validateUsbKey({ volumeLabel: 'KEY', serialNumber: 'SERIAL-A' }), null);
  assert.equal(validateUsbKey({ capacity: '16GB', serialNumber: 'SERIAL-A' }), null);
  assert.ok(validateUsbKey({ volumeLabel: 'KEY', capacity: '不是容量' }));
});

test('容量按十进制/二进制换算，误差在 8% 内视为同一块盘', () => {
  assert.equal(parseCapacity('16GB'), 16000000000);
  assert.equal(parseCapacity('500MB'), 500000000);
  assert.equal(capacityMatches('16GB', 15900000000), true);
  assert.equal(capacityMatches('16GB', 15200000000), true);
  assert.equal(capacityMatches('16GB', 8000000000), false);
  assert.equal(capacityMatches('', 15900000000), false);
});

test('匹配只看填写过的项，任意盘符的可移动 U 盘都能命中，支持多个钥匙', () => {
  const keys = [
    { volumeLabel: 'CLASS-KEY', capacity: '16GB', serialNumber: 'SERIAL-A' },
    { volumeLabel: 'BACKUP-KEY', capacity: '32GB', serialNumber: 'SERIAL-B' },
  ];
  const classKey = { driveLetter: 'E:', volumeLabel: 'CLASS-KEY', serialNumber: 'SERIAL-A', capacityBytes: 15900000000 };
  assert.equal(findMatchingUsb(keys, [classKey]).length, 1);
  assert.equal(findMatchingUsb(keys, [{ ...classKey, volumeLabel: 'class-key' }]).length, 1);
  assert.equal(findMatchingUsb(keys, [{ ...classKey, driveLetter: 'F:' }]).length, 1, '盘符不同也应命中');
  assert.equal(findMatchingUsb(keys, [{ ...classKey, serialNumber: 'SERIAL-Z' }]).length, 0);
  assert.equal(findMatchingUsb(keys, [{ ...classKey, capacityBytes: 4000000000 }]).length, 0);
  assert.equal(findMatchingUsb(keys, [classKey, { driveLetter: 'F:', volumeLabel: 'BACKUP-KEY', serialNumber: 'SERIAL-B', capacityBytes: 32000000000 }]).length, 2);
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

test('只填两项时只校验那两项，未填的项不参与匹配', () => {
  const keys = [
    { id: 'a', name: 'a', volumeLabel: 'CLASS-KEY', serialNumber: 'SERIAL-A' },
    { id: 'b', name: 'b', capacity: '32GB', serialNumber: 'SERIAL-B' },
  ];
  assert.equal(usbKeyMatchesDrive(keys[0], { driveLetter: 'G:', volumeLabel: 'CLASS-KEY', serialNumber: 'SERIAL-A' }), true);
  assert.equal(usbKeyMatchesDrive(keys[0], { driveLetter: 'E:', volumeLabel: 'CLASS-KEY', serialNumber: 'SERIAL-B' }), false);
  assert.equal(usbKeyMatchesDrive(keys[1], { driveLetter: 'F:', volumeLabel: 'OTHER', serialNumber: 'SERIAL-B', capacityBytes: 31900000000 }), true);
  assert.equal(usbKeyMatchesDrive(keys[1], { driveLetter: 'F:', volumeLabel: 'OTHER', serialNumber: 'SERIAL-B', capacityBytes: 8000000000 }), false);
  assert.equal(findMatchingUsb(keys, [{ driveLetter: 'G:', volumeLabel: 'CLASS-KEY', serialNumber: 'SERIAL-A' }]).length, 1);
});

test('插着的 U 盘偶尔读不到容量或卷标时不失配，避免设置反复锁定/解锁', () => {
  const key = { id: 'a', name: 'a', volumeLabel: 'CLASS-KEY', capacity: '16GB', serialNumber: 'SERIAL-A' };
  const full = { driveLetter: 'E:', volumeLabel: 'CLASS-KEY', serialNumber: 'SERIAL-A', capacityBytes: 15900000000 };
  assert.equal(usbKeyMatchesDrive(key, full), true);
  // 单次枚举容量读不到（GetDiskFreeSpaceEx 失败）时，卷标+序列号仍应匹配。
  assert.equal(usbKeyMatchesDrive(key, { ...full, capacityBytes: 0 }), true);
  // 卷标读不到时，序列号+容量仍应匹配。
  assert.equal(usbKeyMatchesDrive(key, { ...full, volumeLabel: '' }), true);
  // 序列号读不到时，卷标+容量仍应匹配。
  assert.equal(usbKeyMatchesDrive(key, { ...full, serialNumber: '' }), true);
  // 但读到的字段明确不一致时必须拒绝。
  assert.equal(usbKeyMatchesDrive(key, { ...full, serialNumber: 'OTHER' }), false);
  assert.equal(usbKeyMatchesDrive(key, { ...full, capacityBytes: 4000000000 }), false);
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
