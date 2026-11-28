import fs from 'node:fs';
import path from 'node:path';
import { expect, test, vi } from 'vitest';
import { desktop } from './desktopHarness';

test('preserves unreadable store for recovery and boots without a student list', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { prepare({ directory, data }) {
    fs.unlinkSync(path.join(directory, 'data', 'students.json'));
    fs.writeFileSync(path.join(data, 'store.json'), '{broken');
  } });
  expect(d.state()).toMatchObject({ students: [], studentError: expect.stringContaining('学生名单读取失败') });
  const backup = fs.readdirSync(d.data).find((name) => name.startsWith('store.json.corrupt-'));
  expect(fs.readFileSync(path.join(d.data, backup), 'utf8')).toBe('{broken');
  expect(d.read('store.json').password.hash).not.toContain('123456');
  expect(d.app.setPath).toHaveBeenCalledWith('userData', d.data);
  expect(d.call('lottery:draw', 'students', 1).ok).toBe(false);
});

test('migrates a legacy store without discarding the original', async ({ onTestFinished }) => {
  const legacy = { version: 1, settings: { schoolName: 'Legacy', gaokaoTarget: '2034-01-01' },
    overrides: [{ id: 1, expiresAt: '2000-01-01' }], layout: { position: 'right' } };
  const d = await desktop(onTestFinished, { prepare({ write }) { write('store.json', legacy); } });
  expect(d.read('store.json.v1.bak')).toEqual(legacy);
  expect(d.read('store.json')).toMatchObject({ version: 3, layout: { position: 'right' },
    overrides: [], settings: { schoolName: 'Legacy', countdowns: expect.arrayContaining([
      expect.objectContaining({ id: 'gaokao', target: '2034-01-01' }),
    ]) } });
  expect(d.call('app:migration-notes').length).toBeGreaterThan(0);
});

test('locked operations neither mutate the store nor open a dialog; activity renews authorization', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished);
  const original = d.read('store.json');
  for (const [channel, ...args] of [['settings:update', {}], ['data:update', {}], ['auth:change-password', 'a', 'b'],
    ['data:backup'], ['data:restore']]) expect(await d.call(channel, ...args)).toMatchObject({ ok: false });
  expect(() => d.call('app:quit')).toThrow();
  expect(d.read('store.json')).toEqual(original);
  expect(d.dialog.showOpenDialog).not.toHaveBeenCalled();
  expect(d.dialog.showSaveDialog).not.toHaveBeenCalled();
  expect(d.call('auth:verify', 'wrong').ok).toBe(false);
  expect(d.login().ok).toBe(true);
  vi.advanceTimersByTime(800);
  d.call('auth:activity');
  vi.advanceTimersByTime(800);
  expect(d.state().auth).toEqual({ unlocked: true, source: 'password' });
  vi.advanceTimersByTime(200);
  expect(d.state().auth.unlocked).toBe(false);
  expect(d.windows[0].webContents.send).toHaveBeenLastCalledWith('auth:changed', d.state().auth);
});

test('settings, data and layout persist validated classroom changes', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished);
  d.login();
  const before = d.read('store.json');
  expect(d.call('settings:update', { usbKeys: [{ volumeLabel: 'SYS', driveLetter: 'c' }] }).ok).toBe(false);
  expect(d.read('store.json')).toEqual(before);
  expect(d.call('settings:update', { studentGenders: { 1: 'male', 2: '?', 42: 'female' },
    lockOptions: { autoUnlockMinutes: 2000 }, simulation: { enabled: true, dateTime: '2025-01-02' },
    reminders: [{ time: '07:30', text: 'morning' }, { time: '25:30', text: 'bad' }],
    saturdayCourses: [{ period: 2, course: 'Art', start: '08:00', end: '09:00' }] }).ok).toBe(true);
  const future = { id: 'keep', expiresAt: '2025-01-03' };
  expect(d.call('data:update', { overrides: [future, { expiresAt: '2025-01-02' }], announcements: ['note'] })).toEqual({ ok: true });
  d.call('layout:update', { cards: { lottery: { x: 123 } } });
  expect(d.read('store.json')).toMatchObject({ overrides: [future], announcements: ['note'],
    layout: { cards: { lottery: { x: 123 }, duty: before.layout.cards.duty } },
    settings: { studentGenders: { 1: 'male' }, lockOptions: { autoUnlockMinutes: 1440 },
      reminders: [{ time: '07:30', text: 'morning' }], saturdayCourses: [{ period: 2, course: 'Art' }] } });
  expect(d.state().store.settings.studentGenders).toEqual({ 1: 'male' });
  expect(d.state().students[0].gender).toBe('male');
});

test('password rotation requires both authorization and the current password', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished);
  d.login();
  expect(d.call('auth:change-password', 'wrong', 'changed').ok).toBe(false);
  expect(d.call('auth:change-password', '123456', 'short').ok).toBe(false);
  const original = d.read('store.json').password;
  expect(d.call('auth:change-password', '123456', 'changed').ok).toBe(true);
  expect(d.read('store.json').password.salt).not.toBe(original.salt);
  d.call('auth:lock');
  expect(d.login().ok).toBe(false);
  expect(d.call('auth:verify', 'changed').ok).toBe(true);
  d.call('app:quit');
  expect(d.app.quit).toHaveBeenCalledOnce();
});

test('backup and restore round-trip store and lottery, rejecting cancellation and invalid imports', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished);
  const file = path.join(d.data, 'export.json');
  const save = d.dialog.showSaveDialog, open = d.dialog.showOpenDialog;
  d.login();
  save.mockResolvedValueOnce({ canceled: true }).mockResolvedValue({ filePath: file });
  open.mockResolvedValueOnce({ canceled: true }).mockResolvedValue({ filePaths: [file] });
  expect(await d.call('data:backup')).toEqual({ ok: false, canceled: true });
  expect(await d.call('data:restore')).toEqual({ ok: false, canceled: true });
  d.write('export.json', {});
  expect(await d.call('data:restore')).toMatchObject({ ok: false });
  d.call('lottery:update-pool', [5]);
  expect(await d.call('data:backup')).toEqual({ ok: true, path: file });
  expect(d.read('export.json')).toMatchObject({ exportedAt: expect.any(String), lotteryBackup: { pool: [5] } });
  d.call('lottery:update-pool', [10]);
  d.call('layout:update', { position: 'right' });
  expect(await d.call('data:restore')).toMatchObject({ ok: true, store: { layout: { position: 'left' } } });
  expect(d.read('lottery-default.json')).toMatchObject({ pool: [5], storage: 'local', binding: null });
  expect(d.read('store.json')).not.toHaveProperty('lotteryBackup');
  expect(d.state().auth.unlocked).toBe(false);
});
