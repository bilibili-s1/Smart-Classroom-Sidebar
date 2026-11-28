// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { bridge, button, byId, click, el, field, fill, fixture, render } from './uiHarness';

async function openSettings() {
  const data = fixture();
  data.auth = { source: 'password', unlocked: true };
  const desktop = bridge(data);
  await render();
  await click(byId('settings-button'));
  return { ...desktop, data };
}
const tab = (name: string) => click(byId(`settings-tab-${name}`));

it('saves edited fixed lessons, period times, Saturday lessons, and subject details together', async () => {
  const { api, data } = await openSettings();
  await fill(byId('week-cell-1-1'), '语文/音乐');
  await fill(el('[aria-label="第1节上课时间"]'), '07:55');
  await fill(el('[aria-label="周六第1节课程"]'), '实验');
  await fill(field('任课老师'), 'Teacher C');
  await fill(field('上课地点'), 'Room 11');
  expect(api.updateSettings).not.toHaveBeenCalled();
  await click(byId('settings-save'));
  const saved = api.updateSettings.mock.lastCall![0];
  expect(saved.fixedCourseOverrides['1-1']).toEqual({ odd: '语文', even: '音乐' });
  expect(saved.periodTimes['1']).toEqual({ start: '07:55', end: '08:40' });
  expect(saved.saturdayCourses[0].course).toBe('实验');
  expect(saved.courseDetails['语文']).toMatchObject({ teacher: 'Teacher C', location: 'Room 11' });
  expect(data.store.settings.fixedCourseOverrides).toEqual({});
  await click(el('[aria-label="关闭设置"]'));
  expect(byId('course-1').textContent).toContain('07:55');
  await click(byId('course-1'));
  expect(el('.detail-grid').textContent).toContain('Room 11');
});

it('applies temporary lessons, makeup dates, and active announcements after saving', async () => {
  const { api } = await openSettings();
  await tab('overrides');
  await fill(field('节次'), '2');
  await fill(field('调整为'), 'Debate');
  await click(button('添加 / 替换调课'));
  await fill(field('类型'), 'makeup');
  await fill(field('调休按哪一天的课表'), '3');
  await click(button('添加 / 替换特殊日期'));
  expect(el('.settings-content').textContent).toContain('按周三课表上课');
  await tab('notices');
  await click(button('添加公告'));
  const notice = document.querySelectorAll('.editor-card')[1];
  await fill(field('标题', notice), 'Bring books');
  await fill(field('优先级', notice), '30');
  await fill(field('公告内容', notice), 'For period 2');
  await click(byId('settings-save'));
  expect(api.updateData.mock.lastCall![0]).toMatchObject({
    overrides: [expect.objectContaining({ period: 2, course: 'Debate', start: '08:50' })],
    announcements: expect.arrayContaining([expect.objectContaining({ title: 'Bring books', priority: 30, content: 'For period 2' })]),
  });
  await click(el('[aria-label="关闭设置"]'));
  expect(byId('sidebar-info').textContent).toContain('Bring books');
  expect(byId('course-2').textContent).toContain('Debate');
});

it('stages duty assignments, roster genders, appearance, countdowns and clock settings across tabs', async () => {
  const { api } = await openSettings();
  await tab('roster');
  await fill(el('[aria-label="同学1的性别"]'), 'female');
  await fill(field('姓名列表'), 'A、B');
  await click(button('添加 / 替换手动安排'));
  await tab('countdown');
  await click(button('添加倒计时'));
  const countdown = document.querySelectorAll('.editor-card')[1];
  await fill(field('名称', countdown), 'Quiz');
  await click(el('input[type="checkbox"]', countdown));
  await click(button('添加提醒'));
  await tab('time');
  await fill(field('看班老师'), 'Instructor');
  await fill(el('.inline-times input'), '18:05');
  await click(byId('simulation-enabled'));
  await fill(byId('simulation-datetime'), '2026-09-08T09:10');
  await tab('appearance');
  await fill(byId('theme-select'), 'dark');
  await click(byId('position-top'));
  await click(byId('status-indicator-toggle'));
  api.updateSettings.mockResolvedValueOnce({ ok: false, error: 'Rejected settings' });
  await click(byId('settings-save'));
  expect(el('.settings-footer').textContent).toContain('保存失败');
  expect(api.updateData).not.toHaveBeenCalled();
  api.updateData.mockResolvedValueOnce({ ok: false, error: 'Rejected data' });
  await click(byId('settings-save'));
  expect(api.updateLayout).not.toHaveBeenCalled();
  await click(byId('settings-save'));
  expect(api.updateSettings.mock.lastCall![0]).toMatchObject({
    studentGenders: { '1': 'female' }, duty: { manualAssignments: { '2026-09-07': ['A', 'B'] } },
    theme: 'dark', eveningSupervisor: 'Instructor', statusIndicatorVisible: false,
    simulation: { enabled: true }, periodTimes: { '11': { start: '18:05' } },
    countdowns: expect.arrayContaining([expect.objectContaining({ name: 'Quiz', showCountdown: false })]),
    reminders: expect.arrayContaining([expect.objectContaining({ time: '12:30' })]),
  });
  expect(el('.app-root').classList.contains('theme-dark')).toBe(true);
  expect(el('.simulation-chip').textContent).toContain('2026-09-08');
  expect(api.updateLayout.mock.lastCall![0].position).toBe('top');
  vi.stubGlobal('confirm', () => true);
  await click(byId('reset-layout'));
  expect(api.updateLayout.mock.lastCall![0].position).toBe('left');
  expect(document.querySelector('.settings-panel')).toBeNull();
});

it('validates password confirmation and USB identity before saving a removable key', async () => {
  const { api, usb } = await openSettings();
  usb.emit([{ driveLetter: 'C:', volumeLabel: '', serialNumber: '', registerable: false, reason: 'SYSTEM_DRIVE' }]);
  await tab('security');
  expect(byId('usb-debug-panel').textContent).toContain('系统盘不可登记');
  api.refreshUsb.mockResolvedValue([{ driveLetter: 'E:', volumeLabel: 'CLASS', serialNumber: 'fixture' }]);
  await click(button('刷新'));
  expect(byId('usb-debug-panel').textContent).toContain('CLASS');
  await fill(field('当前密码'), 'old-fixture');
  await fill(field('新密码（至少 6 位）'), 'new-fixture');
  await click(button('修改密码'));
  expect(el('.form-message').textContent).toContain('不一致');
  expect(api.changePassword).not.toHaveBeenCalled();
  await fill(field('确认新密码'), 'new-fixture');
  await click(button('修改密码'));
  expect(api.changePassword).toHaveBeenCalledWith('old-fixture', 'new-fixture');
  expect((field('当前密码') as HTMLInputElement).value).toBe('');
  await fill(byId('usb-drive-input'), 'C:');
  await click(byId('usb-add'));
  expect(el('.form-message').textContent).toContain('不能添加');
  await fill(byId('usb-drive-input'), 'e:');
  await click(byId('usb-add'));
  expect(el('.form-message').textContent).toContain('请填写');
  await fill(field('U 盘卷标'), 'CLASS');
  await fill(byId('usb-serial-input'), 'fixture');
  await click(byId('usb-add'));
  await click(byId('settings-save'));
  expect(api.updateSettings.mock.lastCall![0].usbKeys).toEqual([
    expect.objectContaining({ driveLetter: 'E:', volumeLabel: 'CLASS', serialNumber: 'fixture' }),
  ]);
});

it('saves simulated lock options, displays backup feedback, and requires confirmation to restore', async () => {
  const { data, api } = await openSettings();
  await tab('lock');
  await fill(field('锁屏提示文字'), 'Class in session');
  await fill(field('锁定后 N 分钟自动解锁（0 表示关闭）'), '20');
  await click(byId('settings-save'));
  expect(api.updateSettings.mock.lastCall![0].lockOptions).toMatchObject({ autoUnlockMinutes: 20, displayText: 'Class in session' });
  api.backup.mockResolvedValue({ ok: true, path: 'memory-backup' });
  await click(button('备份全部数据'));
  expect(el('.form-message').textContent).toContain('memory-backup');
  vi.stubGlobal('confirm', () => false);
  await click(button('从备份恢复'));
  expect(api.restore).not.toHaveBeenCalled();
  vi.stubGlobal('confirm', () => true);
  const restored = structuredClone(data.store);
  restored.settings.schoolShortName = 'Restored school';
  api.restore.mockResolvedValue({ ok: true, store: restored });
  await click(button('从备份恢复'));
  expect(el('.school-copy').textContent).toContain('Restored school');
  expect(document.querySelector('.settings-panel')).toBeNull();
});
