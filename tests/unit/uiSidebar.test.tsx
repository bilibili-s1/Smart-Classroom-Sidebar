// @vitest-environment jsdom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { bridge, button, byId, click, el, fill, fixture, pointer, render, tap, tick } from './uiHarness';

it('navigates day/week lessons and shows the matching details without leaving the sidebar', async () => {
  const data = fixture();
  data.store.settings.courseDetails['英语'] = { teacher: 'Teacher A', location: 'Lab', supplies: 'Workbook', notes: '' };
  const { api } = bridge(data);
  await render();
  expect(byId('course-1').textContent).toContain('距下课');
  await click(byId('course-1'));
  expect(el('[aria-label="课程详情"]').textContent).toContain('Teacher A');
  expect(api.setWindowFocusable).toHaveBeenLastCalledWith(true);
  await click(el('[aria-label="关闭课程详情"]'));
  expect(api.setWindowFocusable).toHaveBeenLastCalledWith(false);
  await click(byId('toggle-schedule-view'));
  await click(el('.week-course'));
  expect(el('.detail-time').textContent).toContain('08:00');
  pointer(el('.dialog-backdrop'), 'down');
  expect(document.querySelector('[aria-label="课程详情"]')).toBeNull();
  expect(api.updateLayout.mock.lastCall?.[0].scheduleView).toBe('week');
  await click(byId('toggle-schedule-view'));
  expect(byId('day-course-list').children).toHaveLength(12);
});

it('keeps dragged floating cards visible when docked cards are hidden', async () => {
  const data = fixture();
  data.store.settings.duty.manualAssignments['2026-09-07'] = ['Team Green'];
  const { api } = bridge(data);
  await render();
  tap(byId('tool-current'));
  await tick(280);
  expect(el('.current-hero').textContent).toContain('正在上课');
  tap(byId('tool-notices'));
  await tick(280);
  expect(byId('active-notices').textContent).toContain(data.store.announcements[0].title);
  tap(byId('tool-duty'));
  tap(byId('tool-duty'));
  expect(byId('duty-visible').textContent).toContain('Team Green');
  const handle = el('.duty-card .can-drag');
  const start = api.updateLayout.mock.lastCall![0].cards.duty;
  const writes = api.updateLayout.mock.calls.length;
  pointer(handle, 'down');
  pointer(handle, 'move', 60, 75);
  expect(api.updateLayout).toHaveBeenCalledTimes(writes);
  pointer(handle, 'up', 60, 75);
  expect(api.updateLayout.mock.lastCall![0].cards.duty).toMatchObject({ x: start.x + 40, y: start.y + 45, detached: true });
  await click(el('[aria-label="收起侧边栏"]'));
  expect(document.querySelector('.current-card')).toBeNull();
  await click(el('.duty-card [aria-label="收起卡片内容"]'));
  expect(document.querySelector('.duty-content')).toBeNull();
  await click(el('.duty-card [aria-label="展开卡片内容"]'));
  expect(byId('duty-visible').textContent).toContain('Team Green');
  await click(el('[aria-label="关闭值日班务"]'));
  await click(byId('expand-sidebar'));
  await click(byId('hide-to-tray'));
  expect(api.hideToTray).toHaveBeenCalledOnce();
});

it('requests click-through outside the sidebar, and reports lock failure without invoking the desktop', async () => {
  const { api } = bridge();
  api.startComputerLock.mockResolvedValue({ ok: false, error: 'Unavailable' });
  await render();
  for (const target of [el('.app-root'), byId('sidebar'), byId('sidebar')]) {
    act(() => { target.dispatchEvent(new MouseEvent('mousemove', { bubbles: true })); });
  }
  expect(api.setIgnoreMouse.mock.calls).toEqual([[true], [false]]);
  act(() => { el('.app-root').dispatchEvent(new MouseEvent('mouseout', { bubbles: true })); });
  expect(api.setIgnoreMouse).toHaveBeenLastCalledWith(true);
  tap(byId('tool-lock'));
  expect(api.startComputerLock).not.toHaveBeenCalled();
  await tick(420);
  expect(el('.global-toast').textContent).toContain('Unavailable');
  await click(el('.global-toast button'));
  expect(document.querySelector('.global-toast')).toBeNull();
});

it('requires a valid password, then closes privileged settings when the bridge revokes access', async () => {
  const { api, auth } = bridge();
  await render();
  await click(byId('settings-button'));
  await click(button('取消'));
  await click(byId('settings-button'));
  await tick(60);
  expect(document.activeElement).toBe(byId('password-input'));
  await fill(byId('password-input'), 'incorrect');
  await click(byId('password-submit'));
  expect(byId('password-error').textContent).toContain('密码错误');
  expect((byId('password-submit') as HTMLButtonElement).disabled).toBe(true);
  api.verifyPassword.mockResolvedValue({ ok: true, auth: { unlocked: true, source: 'password' } });
  await fill(byId('password-input'), 'fixture-password');
  await click(byId('password-submit'));
  expect(api.verifyPassword).toHaveBeenLastCalledWith('fixture-password');
  expect(byId('settings-panel')).toBeTruthy();
  auth.emit({ unlocked: false, source: 'none' });
  expect(document.querySelector('.settings-panel')).toBeNull();
  auth.emit({ unlocked: true, source: 'usb' });
  expect(el('.global-toast').textContent).toContain('U 盘');
  await click(byId('settings-button'));
  await click(button('立即锁定'));
  expect(api.lockSettings).toHaveBeenCalledOnce();
  expect(document.querySelector('.settings-panel')).toBeNull();
});

it('delivers the evening supervisor reminder only once at the configured minute', async () => {
  vi.setSystemTime(new Date(2026, 8, 7, 17, 55, 59));
  const data = fixture();
  data.store.settings.eveningSupervisor = 'Teacher B';
  const { api } = bridge(data);
  await render();
  await click(el('[aria-label="收起侧边栏"]'));
  await tick(1000);
  expect(el('[role="status"]').textContent).toContain('Teacher B');
  expect(api.showNotice).toHaveBeenCalledWith(expect.objectContaining({ text: '晚自习看班老师：Teacher B' }));
  await tick(2000);
  expect(api.showNotice).toHaveBeenCalledOnce();
});

it('presents the bootstrap failure instead of enabling controls', async () => {
  const { api } = bridge();
  api.getBootstrap.mockRejectedValue(new Error('Cannot read classroom data'));
  await render();
  expect(el('.fatal-error').textContent).toContain('Cannot read classroom data');
  expect(document.querySelector('.sidebar')).toBeNull();
});
