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
  tap(byId('tool-notices'));
  tap(byId('tool-notices'));
  expect(byId('active-notices').textContent).toContain(data.store.announcements[0].title);
  const handle = el('.notices-card .can-drag');
  const start = api.updateLayout.mock.lastCall![0].cards.notices;
  const writes = api.updateLayout.mock.calls.length;
  pointer(handle, 'down');
  pointer(handle, 'move', 60, 75);
  expect(api.updateLayout).toHaveBeenCalledTimes(writes);
  pointer(handle, 'up', 60, 75);
  expect(api.updateLayout.mock.lastCall![0].cards.notices).toMatchObject({ x: start.x + 40, y: start.y + 45, detached: true });
  await click(el('[aria-label="收起侧边栏"]'));
  expect(document.querySelector('.current-card')).toBeNull();
  await click(el('.notices-card [aria-label="收起卡片内容"]'));
  expect(document.querySelector('.notice-list')).toBeNull();
  await click(el('.notices-card [aria-label="展开卡片内容"]'));
  expect(byId('active-notices').textContent).toContain(data.store.announcements[0].title);
  await click(el('[aria-label="关闭班级通知"]'));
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
  // 授权撤销只收回解锁状态，不再自动关闭设置面板（与 1.2.2 一致，避免 U 盘枚举波动导致面板闪烁）。
  auth.emit({ unlocked: false, source: 'none' });
  expect(byId('settings-panel')).toBeTruthy();
  // 插入 U 盘不再弹出下方提示，直接静默解锁。
  auth.emit({ unlocked: true, source: 'usb' });
  expect(document.querySelector('.global-toast')).toBeNull();
  await click(byId('settings-button'));
  await click(button('立即锁定'));
  expect(api.lockSettings).toHaveBeenCalledOnce();
  expect(document.querySelector('.settings-panel')).toBeNull();
});

it('delivers a custom reminder only once at the configured minute', async () => {
  vi.setSystemTime(new Date(2026, 8, 7, 17, 55, 59));
  const data = fixture();
  data.store.settings.reminders = [
    { id: 'supervisor', time: '17:56', text: '晚自习看班老师：Teacher B', enabled: true },
  ];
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

it('routes sampled pointers without interrupting a captured drag and releases routing after cancellation', async ({ onTestFinished }) => {
  const data = fixture();
  data.store.layout.cards.schedule.detached = true;
  const { api, pointerSample } = bridge(data);
  await render();
  const handle = el('.schedule-card .can-drag');
  const previous = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
  const hitTest = vi.fn().mockReturnValue(byId('sidebar'));
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: hitTest });
  onTestFinished(() => {
    if (previous) Object.defineProperty(document, 'elementFromPoint', previous);
    else Reflect.deleteProperty(document, 'elementFromPoint');
  });
  pointerSample.emit({ x: 10, y: 20, ignore: true });
  expect(api.setIgnoreMouse).toHaveBeenLastCalledWith(false);
  hitTest.mockReturnValue(null);
  handle.hasPointerCapture = () => true;
  pointer(handle, 'down');
  act(() => { handle.dispatchEvent(Object.assign(new Event('gotpointercapture', { bubbles: true }), { pointerId: 1 })); });
  pointerSample.emit({ x: 1000, y: 1000, ignore: true });
  expect(api.setIgnoreMouse).toHaveBeenLastCalledWith(false);
  pointer(handle, 'cancel');
  act(() => { handle.dispatchEvent(Object.assign(new Event('lostpointercapture', { bubbles: true }), { pointerId: 1 })); });
  pointerSample.emit({ x: 1000, y: 1000, ignore: false });
  expect(api.setIgnoreMouse).toHaveBeenLastCalledWith(true);
});

it('shows the preparation reminder once, then clears it without affecting lesson controls', async () => {
  vi.setSystemTime(new Date(2026, 8, 7, 7, 57, 59));
  bridge();
  await render();
  await tick(1000);
  expect(el('[role="status"]').textContent).toContain('英语');
  await tick(2000);
  expect(document.querySelector('[role="status"]')).toBeNull();
  await click(byId('course-1'));
  expect(el('[aria-label="课程详情"]').textContent).toContain('英语');
});

it('shows hours and minutes for nearby countdowns, and the empty current card after dismissal', async () => {
  vi.setSystemTime(new Date(2026, 8, 7, 23));
  const data = fixture();
  data.store.settings.countdowns = [
    { id: 'nearby', name: 'Tomorrow', target: '2026-09-08T01:00',
      showCountdown: true, notify: false, popupSeconds: 10 },
  ];
  bridge(data);
  await render();
  expect(byId('sidebar').textContent).toContain('2 小时');
  tap(byId('tool-current'));
  await tick(280);
  expect(el('.current-card').textContent).toContain('今日课程已结束');
  vi.setSystemTime(new Date(2026, 8, 8, 0, 29, 59));
  await tick(1000);
  expect(byId('sidebar').textContent).toContain('30 分');
});
