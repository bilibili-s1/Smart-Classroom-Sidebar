// @vitest-environment jsdom
import { act } from 'react';
import { expect, it } from 'vitest';
import { bridge, byId, click, el, fixture, tick } from './uiHarness';

it('boots the main renderer and disables drawing when the student roster is invalid', async () => {
  const data = fixture();
  data.studentError = 'Duplicate number';
  data.store.layout.lotteryBall.expanded = true;
  const { api } = bridge(data);
  await act(async () => { await import('../../src/main'); });
  expect(byId('sidebar')).toBeTruthy();
  expect(el('.student-error').textContent).toContain(data.studentError);
  expect((byId('lottery-draw') as HTMLButtonElement).disabled).toBe(true);
  await click(byId('lottery-draw'));
  expect(api.lotteryDraw).not.toHaveBeenCalled();
  await click(byId('lottery-collapse'));
  expect(el('.student-validation-warning').textContent).toContain(data.studentError);
});

it('boots the notice renderer with URL content, countdown, and early dismissal', async () => {
  const { api } = bridge();
  history.replaceState(null, '', '?title=Notice&text=Gather+books&tone=warn&seconds=2');
  await act(async () => { await import('../../src/notice-main'); });
  expect(el('.notice-popup.is-warn h1').textContent).toBe('Notice');
  expect(el('.notice-text').textContent).toBe('Gather books');
  await tick(1000);
  expect(el('footer').textContent).toContain('1 秒');
  expect(api.closeNotice).not.toHaveBeenCalled();
  await tick(1000);
  expect(api.closeNotice).toHaveBeenCalled();
  api.closeNotice.mockClear();
  await click(byId('notice-close'));
  expect(api.closeNotice).toHaveBeenCalledTimes(1); // The close button must not also trigger the backdrop.
  await click(el('.notice-text'));
  expect(api.closeNotice).toHaveBeenCalledTimes(2);
});

it('boots the lock renderer, updates status, and submits masked keypad and keyboard input', async () => {
  const data = fixture();
  const { api, lock } = bridge(data);
  api.unlockComputerWithPassword.mockResolvedValueOnce({ ok: false, error: 'Rejected' });
  await act(async () => { await import('../../src/lock-main'); });
  expect(el('.lock-course-heading').textContent).toContain('08:50');
  lock.emit({ ...data.lock, hookActive: true, hookMessage: 'Ready' });
  expect(el('.hook-status.active').textContent).toBe('Ready');
  await click(byId('keypad-shift'));
  await click(byId('keypad-a'));
  await click(byId('keypad-space'));
  await click(byId('keypad-backspace'));
  await click(byId('keypad-symbols'));
  await click(byId('keypad-!'));
  expect(byId('lock-password-display').textContent).toBe('••');
  await click(byId('lock-submit'));
  expect(api.unlockComputerWithPassword).toHaveBeenLastCalledWith('A!');
  expect(byId('lock-error').textContent).toBe('Rejected');
  expect((byId('lock-submit') as HTMLButtonElement).disabled).toBe(true);
  await click(byId('keypad-!'));
  await click(byId('keypad-clear'));
  expect(document.querySelector('.lock-error')).toBeNull();
  for (const key of ['x', 'Backspace', 'y', 'Enter']) {
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key })); });
  }
  expect(api.unlockComputerWithPassword).toHaveBeenLastCalledWith('y');
});
