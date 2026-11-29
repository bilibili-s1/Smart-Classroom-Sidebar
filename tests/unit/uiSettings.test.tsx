// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { bridge, button, byId, click, el, field, fill, fixture, render, tick } from './uiHarness';

async function openSettings() {
  const data = fixture();
  data.auth = { source: 'password', unlocked: true };
  const desktop = bridge(data);
  await render();
  await click(byId('settings-button'));
  return { ...desktop, data };
}
const tab = (name: string) => click(byId(`settings-tab-${name}`));

it('configures annual exam dates, independently hides both exams and applies grade restrictions', async () => {
  const { api } = await openSettings();
  expect(document.querySelectorAll('.sidebar-countdown')).toHaveLength(2);
  await tab('countdown');
  expect((byId('exam-target-zhongkao') as HTMLInputElement).value).toBe('2029-06-14T09:00');
  await fill(byId('exam-month-zhongkao'), '7');
  await fill(byId('exam-day-zhongkao'), '20');
  await fill(byId('exam-time-zhongkao'), '10:30');
  await fill(byId('exam-month-gaokao'), '8');
  await fill(byId('exam-day-gaokao'), '1');
  await fill(byId('exam-time-gaokao'), '08:30');
  expect((byId('exam-target-zhongkao') as HTMLInputElement).value).toBe('2029-07-20T10:30');
  await click(byId('countdown-show-gaokao'));
  await click(byId('settings-save'));
  expect(api.updateSettings.mock.lastCall![0].countdowns).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'zhongkao', target: '2001-07-20T10:30' }),
    expect.objectContaining({ id: 'gaokao', target: '2001-08-01T08:30', showCountdown: false }),
  ]));
  await click(el('[aria-label="关闭设置"]'));
  expect(document.querySelectorAll('.sidebar-countdown')).toHaveLength(1);
  expect(byId('sidebar-countdown').textContent).toContain('中考倒计时');
  expect(document.querySelector('.schedule-footer [data-countdown-id="gaokao"]')).toBeNull();
  await click(byId('settings-button'));
  await tab('countdown');
  await click(byId('countdown-show-zhongkao'));
  await click(byId('settings-save'));
  expect(document.querySelectorAll('.sidebar-countdown')).toHaveLength(0);
  await click(byId('countdown-show-zhongkao'));
  await click(byId('countdown-show-gaokao'));
  await tab('school');
  await fill(byId('class-grade'), '10');
  await tab('countdown');
  expect((byId('countdown-show-zhongkao') as HTMLInputElement).disabled).toBe(true);
  await click(byId('settings-save'));
  expect(document.querySelectorAll('.sidebar-countdown')).toHaveLength(1);
  expect(byId('sidebar-countdown').textContent).toContain('高考倒计时');
  await tab('school');
  await fill(byId('class-grade'), '1');
  await click(byId('settings-save'));
  expect(document.querySelectorAll('.sidebar-countdown')).toHaveLength(2);
  await tab('countdown');
  await fill(byId('exam-month-gaokao'), '1');
  await fill(byId('exam-day-gaokao'), '31');
  await fill(byId('exam-month-gaokao'), '2');
  expect((byId('exam-day-gaokao') as HTMLSelectElement).value).toBe('28');
});

it('synchronizes school and class settings with the sidebar and schedule, rejects empty names', async () => {
  const { api } = await openSettings();
  await tab('school');
  await fill(field('学校全称'), ' 新学校 ');
  await fill(field('侧边栏简称'), ' 新校 ');
  expect(document.querySelector('[data-testid="settings-tab-class"]')).toBeNull();
  expect(Array.from(byId('class-grade').querySelectorAll('option')).map(option => option.textContent)).toEqual([
    '一年级', '二年级', '三年级', '四年级', '五年级', '六年级', '初一', '初二', '初三', '高一', '高二', '高三',
  ]);
  await fill(byId('class-grade'), '10');
  await fill(byId('class-number'), ' ');
  await click(byId('settings-save'));
  expect(api.updateSettings).not.toHaveBeenCalled();
  expect(el('.settings-footer').textContent).toContain('保存失败');
  await fill(byId('class-number'), ' 3 ');
  expect(byId('class-preview').textContent).toContain('高一（3）班');
  await click(byId('settings-save'));
  expect(api.updateSettings.mock.lastCall![0]).toMatchObject({ schoolName: '新学校', schoolShortName: '新校', grade: 10, classNumber: '3' });
  await click(el('[aria-label="关闭设置"]'));
  expect(el('.school-copy strong').textContent).toBe('新校');
  expect(byId('sidebar-class').textContent).toBe('高一（3）班');
  expect(el('.schedule-toolbar .eyebrow').textContent).toBe('高一（3）班');
});

it('shows automatic June 7 targets using the system clock even when simulation is enabled', async () => {
  const { api } = await openSettings();
  await tab('school');
  await fill(byId('class-grade'), '12');
  await tab('time');
  await click(byId('simulation-enabled'));
  await fill(byId('simulation-datetime'), '2040-01-01T08:10');
  await click(byId('settings-save'));
  await tab('countdown');
  const target = byId('exam-target-gaokao') as HTMLInputElement;
  expect(target.readOnly).toBe(true);
  expect(target.value).toBe('2027-06-07T09:00');
  await click(el('[aria-label="关闭设置"]'));
  const remaining = new Date(2027, 5, 7, 9).getTime() - Date.now();
  expect(byId('sidebar-countdown').textContent).toBe(`高考倒计时${Math.floor(remaining / 86400000)} 天`);
  expect(el('.schedule-footer').textContent).not.toContain('已到目标时间');
  vi.setSystemTime(new Date(2027, 5, 7, 9));
  await tick(1000);
  await click(byId('settings-button'));
  await tab('countdown');
  expect((byId('exam-target-gaokao') as HTMLInputElement).value).toBe('2028-06-07T09:00');
  expect(api.updateSettings).toHaveBeenCalledOnce();
});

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
  const countdown = document.querySelectorAll('.editor-card')[2];
  await fill(field('名称', countdown), 'Quiz');
  await click(el('input[type="checkbox"]', countdown));
  await click(button('添加提醒'));
  await tab('courses');
  await fill(field('选择课程'), '晚自习');
  await fill(field('任课老师'), 'Instructor');
  await tab('time');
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
    theme: 'dark', courseDetails: expect.objectContaining({ '晚自习': expect.objectContaining({ teacher: 'Instructor' }) }),
    statusIndicatorVisible: false, simulation: { enabled: true },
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

it('adds, edits and deletes students locally, permits duplicate names and applies all fields only on Save', async () => {
  const { api, data } = await openSettings();
  await tab('roster');
  await fill(byId('student-id-input'), '70');
  await fill(byId('student-name-input'), ' 同学3 ');
  await fill(byId('student-gender-input'), 'female');
  await click(byId('student-save'));
  expect(byId('student-row-70').textContent).toContain('同学3');
  expect(el('.student-gender-summary').textContent).toContain('名单共 4 人');
  await click(byId('student-edit-2'));
  await fill(byId('student-name-input'), 'Cancelled edit');
  await click(button('取消编辑'));
  expect(byId('student-row-2').textContent).toContain('同学2');
  await click(byId('student-edit-2'));
  await fill(byId('student-id-input'), '99');
  await fill(byId('student-name-input'), 'Updated');
  await fill(byId('student-gender-input'), 'male');
  await click(byId('student-save'));
  expect(document.querySelector('[data-testid="student-row-2"]')).toBeNull();
  expect(byId('student-row-99').textContent).toContain('Updated');
  vi.stubGlobal('confirm', () => false);
  await click(byId('student-delete-1'));
  expect(byId('student-row-1')).toBeTruthy();
  vi.stubGlobal('confirm', () => true);
  await click(byId('student-delete-1'));
  expect(document.querySelector('[data-testid="student-row-1"]')).toBeNull();
  expect(api.updateSettings).not.toHaveBeenCalled();
  expect(data.store.settings.students).toBeUndefined();
  await click(byId('settings-save'));
  expect(api.updateSettings.mock.lastCall![0].students).toEqual([
    { id: 3, name: '同学3', gender: '' },
    { id: 70, name: '同学3', gender: 'female' },
    { id: 99, name: 'Updated', gender: 'male' },
  ]);
  await click(el('[aria-label="关闭设置"]'));
  await click(byId('settings-button'));
  await tab('roster');
  expect(document.querySelectorAll('.gender-student-row')).toHaveLength(3);
  expect(byId('student-row-99').textContent).toContain('Updated');
  await click(button('清除全部性别设置'));
  await click(byId('settings-save'));
  expect(api.updateSettings.mock.lastCall![0].students!.every(student => student.gender === '')).toBe(true);
});

it('rejects invalid student fields and duplicate IDs, and closing settings discards unsaved roster edits', async () => {
  const { api } = await openSettings();
  await tab('roster');
  await fill(byId('student-id-input'), '0');
  await click(byId('student-save'));
  expect(byId('student-form-error').textContent).toContain('正整数');
  await fill(byId('student-id-input'), '50');
  await fill(byId('student-name-input'), ' ');
  await click(byId('student-save'));
  expect(byId('student-form-error').textContent).toContain('姓名');
  await fill(byId('student-name-input'), 'New');
  await fill(byId('student-id-input'), '1');
  await click(byId('student-save'));
  expect(byId('student-form-error').textContent).toContain('已存在');
  await fill(byId('student-id-input'), '50');
  await click(byId('student-save'));
  expect(byId('student-row-50')).toBeTruthy();
  await click(el('[aria-label="关闭设置"]'));
  expect(api.updateSettings).not.toHaveBeenCalled();
  await click(byId('settings-button'));
  await tab('roster');
  expect(document.querySelector('[data-testid="student-row-50"]')).toBeNull();
});

it('adds and removes periods and manages Saturday and Sunday lessons', async () => {
  const { api } = await openSettings();
  await tab('courses');
  expect(document.querySelectorAll('.week-editor-row')).toHaveLength(12);
  await click(byId('period-add'));
  expect(document.querySelectorAll('.week-editor-row')).toHaveLength(13);
  await fill(byId('period-note-5'), '含眼保健操');
  await click(byId('period-remove-13'));
  expect(document.querySelectorAll('.week-editor-row')).toHaveLength(12);
  expect(document.querySelectorAll('[data-testid^="weekend-0-course-"]')).toHaveLength(0);
  await click(byId('weekend-0-add'));
  await fill(byId('weekend-0-course-0'), '数学');
  await fill(byId('weekend-0-start-0'), '09:00');
  await fill(byId('weekend-0-end-0'), '09:40');
  expect(document.querySelectorAll('[data-testid^="weekend-0-course-"]')).toHaveLength(1);
  await click(byId('weekend-6-add'));
  await fill(byId('weekend-6-course-0'), '语文');
  expect(document.querySelectorAll('[data-testid^="weekend-6-course-"]')).toHaveLength(8);
  await click(byId('weekend-6-remove-7'));
  expect(document.querySelectorAll('[data-testid^="weekend-6-course-"]')).toHaveLength(7);
  await click(byId('settings-save'));
  expect(api.updateSettings.mock.lastCall![0]).toMatchObject({
    periods: expect.arrayContaining([expect.objectContaining({ period: 5, note: '含眼保健操' })]),
    sundayCourses: [expect.objectContaining({ course: '数学', start: '09:00', end: '09:40' })],
    saturdayCourses: expect.arrayContaining([expect.objectContaining({ course: '英语' })]),
  });
  expect(api.updateSettings.mock.lastCall![0].periods).toHaveLength(12);
});
