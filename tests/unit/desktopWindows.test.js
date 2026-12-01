import fs from 'node:fs';
import path from 'node:path';
import { expect, test, vi } from 'vitest';
import { desktop } from './desktopHarness';

function assertRestrictedNavigation(window) {
  expect(window.webContents.setWindowOpenHandler.mock.calls[0][0]({})).toEqual({ action: 'deny' });
  const event = { preventDefault: vi.fn() };
  window.webContents.emit('will-navigate', event, window.webContents.getURL());
  expect(event.preventDefault).not.toHaveBeenCalled();
  window.webContents.emit('will-navigate', event, 'https://other.invalid');
  expect(event.preventDefault).toHaveBeenCalledOnce();
}

test('sidebar remains frameless, non-intercepting and recoverable from the tray', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { production: true });
  const [sidebar] = d.windows, [tray] = d.trays;
  expect(sidebar.options).toMatchObject({ ...d.display.workArea, frame: false, thickFrame: false,
    titleBarStyle: 'hidden', webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  expect(sidebar.removeMenu).toHaveBeenCalledOnce();
  assertRestrictedNavigation(sidebar);
  sidebar.emit('ready-to-show');
  expect(sidebar.show).toHaveBeenCalledOnce();
  expect(d.call('window:get-ignore-mouse')).toBe(false);
  d.call('window:ignore-mouse', true);
  expect(sidebar.setIgnoreMouseEvents).not.toHaveBeenCalled();
  expect(d.call('window:get-ignore-mouse')).toBe(false);
  d.call('window:set-focusable', false);
  d.call('window:set-focusable', true);
  expect(sidebar.isFocusable()).toBe(true);
  expect(sidebar.setFocusable).not.toHaveBeenCalled();
  expect(sidebar.focus).toHaveBeenCalledOnce();
  const event = { preventDefault: vi.fn() };
  sidebar.emit('close', event);
  d.call('window:hide-to-tray');
  expect(event.preventDefault).toHaveBeenCalledOnce();
  expect(sidebar.hide).toHaveBeenCalledTimes(2);
  expect(tray.displayBalloon).toHaveBeenCalledOnce();
  d.call('window:set-focusable', false);
  tray.emit('click');
  expect(sidebar.showInactive).toHaveBeenCalledOnce();
  expect(sidebar.setIgnoreMouseEvents).not.toHaveBeenCalled();
  sidebar.destroy();
  d.app.emit('window-all-closed');
  expect(d.app.quit).not.toHaveBeenCalled();
  d.app.emit('activate');
  expect(d.windows).toHaveLength(2);
  d.windows[1].emit('session-end');
  d.app.emit('window-all-closed');
  expect(d.app.quit).toHaveBeenCalledOnce();
});

test('Windows modal dismissal retains mouse-down delivery and tray restore never forces focus', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { production: true });
  const [sidebar] = d.windows;
  sidebar.emit('ready-to-show');
  for (let i = 0; i < 10; i++) {
    d.call('window:set-focusable', true);
    d.call('window:set-focusable', false);
    d.call('window:hide-to-tray');
    const focusCalls = sidebar.focus.mock.calls.length;
    d.trays[0].emit('click');
    expect(sidebar.focus).toHaveBeenCalledTimes(focusCalls);
    expect(sidebar.isFocusable()).toBe(true);
  }
  expect(sidebar.setFocusable).not.toHaveBeenCalledWith(false);
  expect(sidebar.setSkipTaskbar).toHaveBeenLastCalledWith(true);
});

test('resume and OS unlock restore the same visible window without reloading or stealing focus', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { production: true });
  const [sidebar] = d.windows;
  sidebar.emit('ready-to-show');
  for (const event of ['resume', 'unlock-screen']) d.powerMonitor.emit(event);
  expect(sidebar.hide).toHaveBeenCalledTimes(2);
  expect(sidebar.showInactive).toHaveBeenCalledTimes(2);
  expect(sidebar.focus).not.toHaveBeenCalled();
  expect(sidebar.loadFile).toHaveBeenCalledOnce();
  expect(d.windows).toHaveLength(1);
  sidebar.isFocused = () => true;
  d.powerMonitor.emit('resume');
  expect(sidebar.focus).toHaveBeenCalledOnce();
  d.call('window:hide-to-tray');
  const shows = sidebar.showInactive.mock.calls.length;
  d.powerMonitor.emit('resume');
  expect(sidebar.showInactive).toHaveBeenCalledTimes(shows);
  d.call('window:show-sidebar');
  sidebar.isEnabled = () => false;
  d.powerMonitor.emit('resume');
  expect(sidebar.showInactive).toHaveBeenCalledTimes(shows + 1);
  sidebar.isEnabled = () => true;
  d.call('lock:start');
  d.powerMonitor.emit('unlock-screen');
  expect(sidebar.showInactive).toHaveBeenCalledTimes(shows + 1);
  d.call('lock:force-unlock');
  sidebar.destroy();
  d.powerMonitor.emit('resume');
  expect(d.windows).toHaveLength(2);
  d.app.emit('before-quit');
  expect(d.powerMonitor.listenerCount('resume')).toBe(0);
  expect(d.powerMonitor.listenerCount('unlock-screen')).toBe(0);
});

test('simulated lock blocks window dismissal and sidebar reopening until password verification', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished);
  expect(d.call('lock:start')).toEqual({ ok: true });
  expect(d.call('lock:start')).toEqual({ ok: true });
  expect(d.windows).toHaveLength(2);
  const [sidebar, overlay] = d.windows;
  expect(overlay.options).toMatchObject({ ...d.display.bounds, fullscreen: true, frame: false, closable: false });
  expect(d.call('lock:get-status')).toMatchObject({ locked: true, hookActive: true, shortcutRegistered: true });
  assertRestrictedNavigation(overlay);
  const event = { preventDefault: vi.fn() };
  overlay.emit('close', event);
  expect(event.preventDefault).toHaveBeenCalledOnce();
  d.call('window:show-sidebar');
  expect(sidebar.show).not.toHaveBeenCalled();
  expect(d.trays[0].menu[0].enabled).toBe(false);
  expect(d.call('lock:unlock-password', 'wrong').ok).toBe(false);
  expect(overlay.isDestroyed()).toBe(false);
  expect(d.call('lock:unlock-password', '123456').ok).toBe(true);
  expect(overlay.isDestroyed()).toBe(true);
  expect(sidebar.focus).toHaveBeenCalledOnce();
  expect(d.shortcuts.size).toBe(0);
  expect(d.call('lock:get-status')).toMatchObject({ locked: false, hookActive: false, shortcutRegistered: false });
  expect(d.commands.spawn).not.toHaveBeenCalled();
});

test('topmost guard corrects drift until the earlier of two unlock deadlines', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { platform: 'linux' });
  d.login();
  d.call('settings:update', { lockOptions: { autoUnlockMinutes: 1, autoUnlockAt: new Date(Date.now() + 3000).toISOString() } });
  d.call('lock:start');
  const overlay = d.windows[1];
  overlay.getBounds = () => ({ ...d.display.bounds, width: 900 });
  vi.advanceTimersByTime(2000);
  expect(d.call('lock:get-status')).toMatchObject({ locked: true, hookActive: false });
  expect(overlay.setBounds).toHaveBeenCalledWith(d.display.bounds);
  vi.advanceTimersByTime(1000);
  expect(overlay.isDestroyed()).toBe(true);
  expect(d.call('lock:get-status').locked).toBe(false);
  expect(d.commands.spawn).not.toHaveBeenCalled();
});

test('hook messages, exits and shortcuts control only the simulated overlay', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { production: true });
  d.trays[0].menu.find((entry) => entry.label === '锁定电脑').click();
  const hook = d.children.filter((child) => child.args?.some((arg) => String(arg).includes('lock-keyboard-hook.ps1'))).pop();
  hook.stdout.emit('data', 'ERROR: denied\n');
  expect(d.call('lock:get-status')).toMatchObject({ locked: true, hookActive: false, hookMessage: expect.stringContaining('denied') });
  hook.stdout.emit('data', 'READY\n');
  expect(d.call('lock:get-status').hookActive).toBe(true);
  hook.stderr.emit('data', 'lost hook');
  hook.emit('exit', 1);
  expect(d.call('lock:get-status')).toMatchObject({ locked: true, hookActive: false, hookMessage: 'lost hook' });
  d.shortcuts.get('Control+Shift+Alt+B')();
  expect(d.windows[1].isDestroyed()).toBe(true);
  d.call('lock:start');
  const next = d.children.filter((child) => child.args?.some((arg) => String(arg).includes('lock-keyboard-hook.ps1'))).pop();
  next.emit('error', Error('not available'));
  expect(d.call('lock:get-status').hookMessage).toContain('not available');
  next.stdout.emit('data', 'FORCE_EXIT');
  expect(next.kill).toHaveBeenCalledOnce();
  expect(d.call('lock:get-status').locked).toBe(false);
  d.app.emit('before-quit');
  expect(d.children[0].kill).toHaveBeenCalledOnce();
});

test('notice replacement cancels the previous expiry and encodes renderer arguments', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { devUrl: 'http://fake.invalid' });
  d.call('notice:show', { title: 'Math & Art', text: 'a=b?', seconds: -5, tone: 'warn' });
  const first = d.windows[1];
  const url = new URL(first.loadURL.mock.calls[0][0]);
  expect(url.pathname).toBe('/notice.html');
  expect(Object.fromEntries(url.searchParams)).toEqual({ title: 'Math & Art', text: 'a=b?', seconds: '3', tone: 'warn', actions: '[]' });
  first.emit('ready-to-show');
  expect(first.show).toHaveBeenCalledOnce();
  d.call('notice:show', { seconds: 999 });
  const next = d.windows[2];
  expect(first.isDestroyed()).toBe(true);
  await vi.advanceTimersByTimeAsync(6000);
  expect(next.isDestroyed()).toBe(false);
  await vi.advanceTimersByTimeAsync(177000);
  expect(next.isDestroyed()).toBe(true);
  d.call('notice:show', {});
  d.call('notice:close');
  expect(d.windows[3].isDestroyed()).toBe(true);
});

test('background loads only a supported local image, otherwise retains fallback', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished);
  d.login();
  fs.writeFileSync(path.join(d.data, 'wall.jpg'), Buffer.from([1, 2, 3]));
  expect(d.call('settings:update', { lockBackground: 'wall.jpg' })).toEqual({ ok: true });
  expect(d.call('lock:get-background')).toEqual({ dataUrl: 'data:image/jpeg;base64,AQID', source: 'wall.jpg' });
  expect(d.call('settings:update', { lockBackground: 'store.json' })).toEqual({ ok: true });
  expect(d.call('lock:get-background')).toEqual({ dataUrl: null, source: 'store.json' });
  expect(d.call('settings:update', { lockBackground: '' })).toEqual({ ok: true });
  expect(d.call('lock:get-background')).toEqual({ dataUrl: null, source: '' });
});

test('native mouse sampling tracks zoom and stops while hidden, locked or destroyed', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { nativeMouse: true });
  const [sidebar] = d.windows;
  sidebar.emit('ready-to-show');
  expect(sidebar.setIgnoreMouseEvents).toHaveBeenLastCalledWith(true, { forward: true });
  const samples = () => sidebar.webContents.send.mock.calls.filter(([name]) => name === 'window:pointer-sample');
  expect(samples().at(-1)[1]).toEqual({ x: 50, y: 60, ignore: false });
  vi.advanceTimersByTime(400);
  expect(samples()).toHaveLength(3);
  d.call('window:ignore-mouse', false);
  expect(sidebar.setIgnoreMouseEvents).toHaveBeenLastCalledWith(false, { forward: true });
  d.call('window:hide-to-tray');
  const hidden = samples().length;
  vi.advanceTimersByTime(600);
  expect(samples()).toHaveLength(hidden);
  d.trays[0].emit('click');
  expect(samples()).toHaveLength(hidden + 1);
  d.call('lock:start');
  sidebar.show();
  vi.advanceTimersByTime(400);
  expect(samples()).toHaveLength(hidden + 1);
  d.call('lock:force-unlock');
  sidebar.destroy();
  const closed = samples().length;
  vi.advanceTimersByTime(400);
  expect(samples()).toHaveLength(closed);
});

test('lock reports window creation failure and leaves the sidebar usable', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { configure({ electron }) {
    const Window = electron.BrowserWindow;
    electron.BrowserWindow = class extends Window {
      constructor(options) {
        if (options.fullscreen) throw new Error('Cannot create lock overlay');
        super(options);
      }
    };
  } });
  expect(d.call('lock:start')).toEqual({ ok: false, error: 'Cannot create lock overlay' });
  expect(d.call('lock:get-status').locked).toBe(false);
  expect(d.windows[0].show).toHaveBeenCalledOnce();
  expect(d.call('lock:force-unlock')).toEqual({ ok: true });
});

test('hook startup and shortcut failures degrade explicitly without preventing unlock', async ({ onTestFinished }) => {
  const d = await desktop(onTestFinished, { production: true, devUrl: 'http://fake.invalid',
    configure({ electron, commands }) {
      commands.spawn.mockImplementation(() => { throw new Error('PowerShell unavailable'); });
      electron.globalShortcut.register = () => { throw new Error('Shortcut unavailable'); };
    } });
  expect(d.call('lock:start')).toEqual({ ok: true });
  expect(d.call('lock:get-status')).toMatchObject({ locked: true, hookActive: false,
    hookMessage: expect.stringContaining('PowerShell unavailable'), shortcutRegistered: false });
  expect(d.windows[1].loadURL).toHaveBeenCalledWith('http://fake.invalid/lock.html');
  expect(d.call('lock:force-unlock')).toEqual({ ok: true });
  expect(d.call('lock:get-status').locked).toBe(false);
});
