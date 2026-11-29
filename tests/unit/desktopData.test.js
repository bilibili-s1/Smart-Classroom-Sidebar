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
  expect(d.read('store.json')).toMatchObject({ version: 5, layout: { position: 'right' },
    overrides: [], settings: { schoolName: 'Legacy', countdowns: expect.arrayContaining([
      expect.objectContaining({ id: 'gaokao', target: '2001-06-07T09:00' }),
      expect.objectContaining({ id: 'zhongkao', target: '2001-06-14T09:00' }),
    ]) } });
  expect(d.call('app:migration-notes').length).toBeGreaterThan(0);
});

test('school and class settings persist, invalid grades and empty names leave saved data intact', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished);
  d.login();
  expect(d.state().store.settings).toMatchObject({ grade: 7, classNumber: '1' });
  expect(d.call('settings:update', { schoolName: ' Test School ', schoolShortName: ' Test ',
    grade: 10, classNumber: ' 3 ' })).toEqual({ ok: true });
  const saved = d.read('store.json');
  expect(saved.settings).toMatchObject({ schoolName: 'Test School', schoolShortName: 'Test', grade: 10, classNumber: '3' });
  for (const value of [{ grade: 0 }, { grade: 13 }, { grade: 1.5 }, { grade: '7' },
    { classNumber: ' ' }, { classNumber: 1 }, { schoolName: '' }, { schoolShortName: ' ' },
    { countdowns: [{ id: 'zhongkao', target: '2001-02-29T09:00' }] },
    { countdowns: [{ id: 'gaokao', target: '2001-06-07T24:00' }] }]) {
    expect(d.call('settings:update', value)).toMatchObject({ ok: false, error: expect.any(String) });
    expect(d.read('store.json')).toEqual(saved);
  }
});

test('repairs missing exams even in a current-version import without losing existing display preferences', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { prepare({ write }) {
    write('store.json', { version: 5, settings: { grade: 7, countdowns: [
      { id: 'gaokao', name: '高考', target: '2032-07-01T10:00', showCountdown: false },
    ] } });
  } });
  expect(d.state().store.settings.countdowns).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'gaokao', target: '2032-07-01T10:00', showCountdown: false }),
    expect.objectContaining({ id: 'zhongkao', target: '2001-06-14T09:00', showCountdown: true }),
  ]));
  expect(d.call('app:migration-notes').some(note => note.includes('中考倒计时'))).toBe(true);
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

test('editable roster is authorized, validated and persistent; ID changes reset lottery selections but retain history', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished);
  const roster = [{ id: 101, name: ' Same ', gender: 'female' }, { id: 2, name: 'Same', gender: 'male' }];
  expect(d.call('settings:update', { students: roster }).ok).toBe(false);
  expect(d.state().students).toHaveLength(40);
  d.login();
  d.call('lottery:update-pool', [3]);
  const original = d.call('lottery:draw', 'students', 1).profile.history;
  expect(d.call('settings:update', { students: roster })).toEqual({ ok: true });
  expect(d.state().students).toEqual([{ id: 2, name: 'Same', gender: 'male' }, { id: 101, name: 'Same', gender: 'female' }]);
  expect(d.read('store.json').settings.students).toEqual(d.state().students);
  expect(d.call('lottery:get-profile')).toMatchObject({ pool: [2, 101], drawn: [], history: original });
  d.call('lottery:update-pool', [101]);
  d.call('lottery:draw', 'students', 1, 'female');
  const profile = d.call('lottery:get-profile');
  expect(d.call('settings:update', { students: roster.map(student => ({ ...student, name: 'Renamed' })) })).toEqual({ ok: true });
  expect(d.call('lottery:get-profile')).toEqual(profile);
  expect(d.call('settings:update', { students: [] }).ok).toBe(true);
  expect(d.state().students).toEqual([]);
  expect(d.call('lottery:get-profile')).toMatchObject({ pool: [], drawn: [], history: profile.history });
  expect(d.call('lottery:draw', 'students', 1)).toMatchObject({ ok: false, error: expect.stringContaining('名单为空') });
  expect(d.call('lottery:draw', 'groups', 1).ok).toBe(true);
});

test('invalid roster edits and failed writes leave both saved and active students unchanged', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished);
  d.login();
  const original = d.read('store.json'), students = d.state().students;
  for (const value of [null, {}, [{ id: 0, name: 'A', gender: '' }],
    [{ id: 1, name: '', gender: '' }], [{ id: 1, name: 'A', gender: 'other' }],
    [{ id: 1, name: 'A', gender: '' }, { id: 1, name: 'B', gender: '' }]]) {
    expect(d.call('settings:update', { students: value })).toMatchObject({ ok: false, error: expect.any(String) });
    expect(d.state().students).toEqual(students);
    expect(d.read('store.json')).toEqual(original);
  }
  fs.mkdirSync(path.join(d.data, 'store.json.tmp'));
  expect(d.call('settings:update', { students: [{ id: 101, name: 'New', gender: '' }] }).ok).toBe(false);
  expect(d.state().students).toEqual(students);
  expect(d.read('store.json')).toEqual(original);
});

test('configured students override an unavailable seed and backup restore validates and keeps an empty roster', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { prepare({ directory, write }) {
    fs.unlinkSync(path.join(directory, 'data', 'students.json'));
    write('store.json', { version: 5, settings: { students: [{ id: 80, name: 'Saved', gender: '' }] } });
  } });
  expect(d.state()).toMatchObject({ studentError: '', students: [{ id: 80, name: 'Saved' }] });
  d.login();
  const file = path.join(d.data, 'backup.json');
  d.dialog.showSaveDialog.mockResolvedValue({ filePath: file });
  d.dialog.showOpenDialog.mockResolvedValue({ filePaths: [file] });
  await d.call('data:backup');
  const backup = d.read('backup.json');
  expect(backup.settings.students).toHaveLength(1);
  d.write('backup.json', { ...backup, settings: { ...backup.settings, students: [{ id: -1, name: 'Bad', gender: '' }] } });
  expect(await d.call('data:restore')).toMatchObject({ ok: false, error: expect.any(String) });
  expect(d.state().students[0].id).toBe(80);
  d.write('backup.json', { ...backup, settings: { ...backup.settings, students: [] } });
  expect(await d.call('data:restore')).toMatchObject({ ok: true });
  expect(d.state().students).toEqual([]);
  expect(d.read('store.json').settings.students).toEqual([]);
});
