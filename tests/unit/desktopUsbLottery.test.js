import fs from 'node:fs';
import path from 'node:path';
import { expect, test, vi } from 'vitest';
import { desktop } from './desktopHarness';

const key = { volumeLabel: 'TEACHER', serialNumber: '1001', driveLetter: 'E:' };
const drive = { volumeLabel: 'TEACHER', serial: '1001', driveLetter: 'g' };

test('slow USB enumeration serves polling and manual refresh without spawning concurrent queries', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { production: true });
  d.children[0].emit('exit');
  let finish;
  d.commands.execFile.mockImplementationOnce((_exe, _args, _options, callback) => { finish = callback; });
  const first = d.call('usb:refresh');
  const second = d.call('usb:refresh');
  await vi.advanceTimersByTimeAsync(5000);
  expect(d.commands.execFile).toHaveBeenCalledTimes(1);
  finish(null, '[]');
  expect(await Promise.all([first, second])).toEqual([[], []]);
  await d.call('usb:refresh');
  expect(d.commands.execFile).toHaveBeenCalledTimes(2);
});

test('USB authorization requires reinsertion after inactivity; a key present at lock time cannot bypass it', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished);
  d.login();
  d.call('settings:update', { usbKeys: [key] });
  d.call('auth:lock');
  d.write('drives.json', [drive]);
  expect(await d.call('usb:refresh')).toMatchObject([{ driveLetter: 'G:', serialNumber: '1001', registerable: true }]);
  expect(d.state().auth).toEqual({ unlocked: true, source: 'usb' });
  vi.advanceTimersByTime(1000);
  await d.call('usb:refresh');
  expect(d.state().auth.unlocked).toBe(false);
  d.call('lock:start');
  await d.call('usb:refresh');
  expect(d.call('lock:get-status').locked).toBe(true);
  d.write('drives.json', []);
  await d.call('usb:refresh');
  d.write('drives.json', [drive]);
  await d.call('usb:refresh');
  expect(d.call('lock:get-status').locked).toBe(false);
  expect(d.state().auth.source).toBe('usb');
  d.write('drives.json', []);
  await d.call('usb:refresh');
  expect(d.state().auth.unlocked).toBe(false);
});

test('lottery history is scoped to the USB profile; cache recovers corrupt media', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished);
  d.login();
  d.call('settings:update', { usbKeys: [key], studentGenders: { 5: 'female' } });
  d.call('lottery:update-pool', [8]);
  const local = d.read('lottery-default.json');
  d.write('drives.json', [drive]);
  await d.call('usb:refresh');
  const usb = d.call('lottery:get-profile');
  expect(usb).toMatchObject({ storage: 'usb', binding: { volumeLabel: 'TEACHER', serialNumber: '1001' } });
  d.call('lottery:update-pool', [5, 6, 6]);
  expect(d.call('lottery:draw', 'students', 3, 'female')).toMatchObject({ ok: true, warning: '',
    profile: { pool: [5, 6], drawn: [5], history: [{ students: [{ id: 5, gender: 'female' }] }] } });
  expect(d.call('lottery:draw', 'students', 3, 'female').ok).toBe(false);
  const { profile } = d.call('lottery:draw', 'groups', 9);
  expect(new Set(profile.history[0].groups).size).toBe(8);
  expect(d.windows[0].webContents.send).toHaveBeenLastCalledWith('lottery:changed', profile);
  expect(JSON.parse(fs.readFileSync(usb.location, 'utf8'))).toEqual(profile);
  d.write('drives.json', []);
  await d.call('usb:refresh');
  expect(d.call('lottery:get-profile')).toMatchObject({ storage: 'local', binding: null, drawn: [5] });
  expect(d.read('lottery-default.json')).toEqual(local);
  fs.writeFileSync(usb.location, 'bad');
  d.write('drives.json', [drive]);
  await d.call('usb:refresh');
  expect(d.call('lottery:get-profile')).toEqual(profile);
  expect(JSON.parse(fs.readFileSync(usb.location, 'utf8'))).toEqual(profile);
  expect(d.call('lottery:reset-drawn').profile).toMatchObject({ drawn: [], history: profile.history });
  expect(d.call('lottery:clear-history').profile.history).toEqual([]);
});

test('USB write failure returns a warning and stores a local recovery copy', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished);
  d.login();
  d.call('settings:update', { usbKeys: [key] });
  d.write('drives.json', [drive]);
  await d.call('usb:refresh');
  d.call('lottery:update-pool', [2]);
  d.call('lottery:update-settings', { allowRepeat: true });
  // A directory in place of the atomic-write staging file simulates unwritable media.
  fs.mkdirSync(`${d.call('lottery:get-profile').location}.tmp`);
  const drawn = d.call('lottery:draw', 'students', 2);
  expect(drawn.warning).toContain('本机副本');
  expect(drawn.profile.history[0].students.map((s) => s.id)).toEqual([2, 2]);
  expect(d.read('lottery-default.json')).toMatchObject({ storage: 'local', history: drawn.profile.history });
});

test('watcher buffers partial snapshots and suppresses duplicate notifications; polling resumes after exit', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { production: true });
  const watcher = d.children[0], sent = d.windows[0].webContents.send;
  const line = JSON.stringify({ ...key, driveLetter: 'h' });
  watcher.stdout.emit('data', line.slice(0, 10));
  expect(d.state().usbDrives).toEqual([]);
  watcher.stdout.emit('data', `${line.slice(10)}\r\n\n${line}\n`);
  expect(d.state().usbDrives).toMatchObject([{ driveLetter: 'H:', volumeLabel: 'TEACHER' }]);
  expect(sent.mock.calls.filter(([channel]) => channel === 'usb:changed')).toHaveLength(1);
  watcher.emit('exit');
  d.commands.execFile.mockImplementationOnce((_exe, _args, _options, callback) => callback(Error('no watcher')))
    .mockImplementationOnce((_exe, _args, _options, callback) => callback(null,
      JSON.stringify({ DeviceID: 'f:', VolumeName: 'FALLBACK', VolumeSerialNumber: ' abc ' })));
  expect(await d.call('usb:refresh')).toMatchObject([{ driveLetter: 'F:', volumeLabel: 'FALLBACK', serialNumber: 'abc' }]);
  // 只有打开设置或锁屏时才会持续检测：按需开启会启动监视，关闭后不再轮询。
  await d.call('usb:watch', true);
  await vi.advanceTimersByTimeAsync(2500);
  expect(d.children.length).toBeGreaterThan(1);
  await d.call('usb:watch', false);
  const callsAfterStop = d.commands.execFile.mock.calls.length;
  await vi.advanceTimersByTimeAsync(5000);
  expect(d.commands.execFile.mock.calls.length).toBe(callsAfterStop);
});

test('saved local profile is normalized without following stale removable paths', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { prepare({ write }) {
    write('lottery-default.json', { storage: 'usb', binding: key, location: 'stale', pool: [4, 4, -1],
      drawn: [4, 42], history: [null, { kind: 'other' }, { kind: 'groups', groups: [1, 9] },
        { kind: 'students', students: [null, { id: 4, name: 'Four' }, { id: 'NaN' }] }] });
  } });
  expect(d.state().lottery).toMatchObject({ storage: 'local', binding: null, location: path.join(d.data, 'lottery-default.json'),
    pool: [4], drawn: [4], history: [{ groups: [1] }, { students: [{ id: 4, name: 'Four' }] }] });
  expect(d.read('lottery-default.json')).toEqual(d.state().lottery);
});

test('unreadable USB snapshots do not authorize settings and enumeration recovers on the next valid snapshot', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished);
  fs.writeFileSync(path.join(d.data, 'drives.json'), '{broken');
  expect(await d.call('usb:refresh')).toEqual([]);
  expect(d.state().auth.unlocked).toBe(false);
  d.write('drives.json', [drive]);
  expect(await d.call('usb:refresh')).toMatchObject([{ driveLetter: 'G:' }]);
});

test('Windows fallback handles malformed output and subsequent refresh still succeeds', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { production: true });
  d.children[0].emit('exit');
  d.commands.execFile.mockImplementationOnce((_exe, _args, _opts, cb) => cb(Error('Primary unavailable')))
    .mockImplementationOnce((_exe, _args, _opts, cb) => cb(null, '{broken'));
  expect(await d.call('usb:refresh')).toEqual([]);
  d.commands.execFile.mockImplementationOnce((_exe, _args, _opts, cb) => cb(null,
    JSON.stringify({ driveLetter: 'E:', volumeLabel: 'RECOVERED' })));
  expect(await d.call('usb:refresh')).toMatchObject([{ driveLetter: 'E:', volumeLabel: 'RECOVERED' }]);
});

test('a disconnected USB profile is reconciled to changed student IDs on reinsertion without losing history', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished);
  d.login();
  d.call('settings:update', { usbKeys: [key] });
  d.write('drives.json', [drive]);
  await d.call('usb:refresh');
  d.call('lottery:update-pool', [5]);
  const history = d.call('lottery:draw', 'students', 1).profile.history;
  d.write('drives.json', []);
  await d.call('usb:refresh');
  d.login();
  d.call('settings:update', { usbKeys: [key], students: [{ id: 101, name: 'New', gender: 'female' }] });
  d.write('drives.json', [drive]);
  await d.call('usb:refresh');
  expect(d.call('lottery:get-profile')).toMatchObject({ storage: 'usb', pool: [101], drawn: [], history });
  expect(d.call('lottery:draw', 'students', 1, 'female').profile.history[0].students[0]).toEqual({
    id: 101, name: 'New', gender: 'female',
  });
});
