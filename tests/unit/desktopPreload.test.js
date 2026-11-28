import { EventEmitter } from 'node:events';
import { expect, test, vi } from 'vitest';
import { loadEntry } from './desktopHarness';

function bridge() {
  const renderer = new EventEmitter();
  renderer.invoke = vi.fn().mockResolvedValue({ ok: true });
  const exposeInMainWorld = vi.fn();
  loadEntry('preload.cjs', { electron: { contextBridge: { exposeInMainWorld }, ipcRenderer: renderer } });
  expect(exposeInMainWorld).toHaveBeenCalledWith('desktopApi', expect.any(Object));
  return { api: exposeInMainWorld.mock.calls[0][1], renderer };
}

test.each([
  ['getBootstrap', 'app:bootstrap'], ['getMigrationNotes', 'app:migration-notes'], ['quit', 'app:quit'],
  ['verifyPassword', 'auth:verify', 'secret'], ['lockSettings', 'auth:lock'], ['activity', 'auth:activity'],
  ['changePassword', 'auth:change-password', 'old', 'new'],
  ['updateSettings', 'settings:update', { theme: 'dark' }], ['updateLayout', 'layout:update', { collapsed: true }],
  ['updateData', 'data:update', { announcements: [] }], ['refreshUsb', 'usb:refresh'],
  ['backup', 'data:backup'], ['restore', 'data:restore'],
  ['hideToTray', 'window:hide-to-tray'], ['showSidebar', 'window:show-sidebar'],
  ['setIgnoreMouse', 'window:ignore-mouse', false], ['getIgnoreMouse', 'window:get-ignore-mouse'],
  ['setWindowFocusable', 'window:set-focusable', true],
  ['startComputerLock', 'lock:start'], ['unlockComputerWithPassword', 'lock:unlock-password', 'secret'],
  ['forceUnlockComputer', 'lock:force-unlock'], ['getLockBackground', 'lock:get-background'],
  ['getLockStatus', 'lock:get-status'], ['lotteryDraw', 'lottery:draw', 'students', 3, 'female'],
  ['getLotteryProfile', 'lottery:get-profile'], ['updateLotteryPool', 'lottery:update-pool', [2, 4]],
  ['updateLotterySettings', 'lottery:update-settings', { allowRepeat: true }],
  ['resetLotteryDrawn', 'lottery:reset-drawn'], ['clearLotteryHistory', 'lottery:clear-history'],
  ['showNotice', 'notice:show', { text: 'bell' }], ['closeNotice', 'notice:close'],
])('%s forwards its contract and returns the IPC reply', async (name, channel, ...args) => {
  const { api, renderer } = bridge();
  await expect(api[name](...args)).resolves.toEqual({ ok: true });
  expect(renderer.invoke.mock.calls).toEqual([[channel, ...args]]);
});

test.each([['onAuthChanged', 'auth:changed'], ['onUsbChanged', 'usb:changed'],
  ['onLotteryChanged', 'lottery:changed'], ['onLockChanged', 'lock:changed']])(
  '%s hides the IPC event and unsubscribes only its own listener', (name, channel) => {
    const { api, renderer } = bridge();
    const first = vi.fn(), second = vi.fn();
    const unsubscribe = api[name](first);
    api[name](second);
    renderer.emit(channel, { sender: 'privileged' }, { id: 1 });
    unsubscribe();
    renderer.emit(channel, {}, { id: 2 });
    expect(first.mock.calls).toEqual([[{ id: 1 }]]);
    expect(second.mock.calls).toEqual([[{ id: 1 }], [{ id: 2 }]]);
  },
);
