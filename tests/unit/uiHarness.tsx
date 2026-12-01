import { act, type ReactNode } from 'react';
import * as ReactDOMClient from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, vi } from 'vitest';
import App from '../../src/App';
import type { Bootstrap, DesktopApi } from '../../src/types';
import defaults from '../../data/app-defaults.json';
import courses from '../../data/courses.json';
import timetable from '../../data/timetable.json';

export function fixture(): Bootstrap {
  const data = structuredClone({
    store: { ...defaults, version: 1, password: { salt: '', hash: '' }, discipline: [] },
    timetable, courses,
    students: [1, 2, 3].map(id => ({ id, name: `同学${id}`, gender: '' })),
    lottery: {
      version: 1, storage: 'local', location: 'memory', binding: null, pool: [1, 2, 3],
      drawn: [], settings: { excludeDrawn: true, allowRepeat: false }, history: [],
    },
    usbDrives: [], auth: { unlocked: false, source: 'none' },
    lock: { locked: true, hookActive: false, hookMessage: '测试状态', shortcutRegistered: false },
    testMode: true, alphaHitTest: false, platform: 'win32', dataPath: 'memory', studentError: '',
  }) as unknown as Bootstrap;
  return data;
}

function channel<T>() {
  const listeners = new Set<(value: T) => void>();
  return {
    subscribe: vi.fn((cb: (value: T) => void) => {
      listeners.add(cb);
      return () => { listeners.delete(cb); };
    }),
    emit: (value: T) => act(() => { listeners.forEach(cb => cb(value)); }),
  };
}

export function bridge(data = fixture()) {
  const auth = channel<Bootstrap['auth']>(), usb = channel<Bootstrap['usbDrives']>();
  const lottery = channel<Bootstrap['lottery']>(), lock = channel<Bootstrap['lock']>();
  const pointerSample = channel<{ x: number; y: number; ignore: boolean }>();
  const ok = async () => ({ ok: true });
  const api = {
    getBootstrap: vi.fn<DesktopApi['getBootstrap']>().mockResolvedValue(data),
    verifyPassword: vi.fn<DesktopApi['verifyPassword']>().mockResolvedValue({ ok: false }),
    lockSettings: vi.fn<DesktopApi['lockSettings']>().mockResolvedValue({ unlocked: false, source: 'none' }),
    setWindowFocusable: vi.fn(), setIgnoreMouse: vi.fn(), activity: vi.fn(), hideToTray: vi.fn(),
    updateLayout: vi.fn<DesktopApi['updateLayout']>(),
    updateData: vi.fn<DesktopApi['updateData']>(ok), updateSettings: vi.fn<DesktopApi['updateSettings']>(ok),
    startComputerLock: vi.fn<DesktopApi['startComputerLock']>(ok),
    changePassword: vi.fn<DesktopApi['changePassword']>(ok),
    backup: vi.fn<DesktopApi['backup']>(), restore: vi.fn<DesktopApi['restore']>(), quit: vi.fn(),
    refreshUsb: vi.fn<DesktopApi['refreshUsb']>().mockResolvedValue([]),
    setUsbWatch: vi.fn<DesktopApi['setUsbWatch']>().mockResolvedValue([]),
    showDutyBar: vi.fn(ok), hideDutyBar: vi.fn(ok),
    showQuickToast: vi.fn(ok), closeQuickToast: vi.fn(ok),
    runOverlayAction: vi.fn(ok),
    getPptStatus: vi.fn().mockResolvedValue({ presenting: false }),
    exitPpt: vi.fn(ok), ejectUsb: vi.fn(ok),
    getLockStatus: vi.fn().mockResolvedValue(data.lock),
    getLockBackground: vi.fn().mockResolvedValue({ dataUrl: null, source: '' }),
    unlockComputerWithPassword: vi.fn<DesktopApi['unlockComputerWithPassword']>(ok),
    forceUnlockComputer: vi.fn(ok), showNotice: vi.fn(), closeNotice: vi.fn(),
    lotteryDraw: vi.fn<DesktopApi['lotteryDraw']>(),
    updateLotteryPool: vi.fn<DesktopApi['updateLotteryPool']>(),
    updateLotterySettings: vi.fn<DesktopApi['updateLotterySettings']>(),
    resetLotteryDrawn: vi.fn<DesktopApi['resetLotteryDrawn']>(),
    clearLotteryHistory: vi.fn<DesktopApi['clearLotteryHistory']>(),
    onAuthChanged: auth.subscribe, onUsbChanged: usb.subscribe,
    onLotteryChanged: lottery.subscribe, onLockChanged: lock.subscribe,
    onPointerSample: pointerSample.subscribe,
    onOverlayUpdate: vi.fn(() => () => {}),
    onLayoutChanged: vi.fn(() => () => {}),
    openFloatWindow: vi.fn(ok), closeFloatWindow: vi.fn(ok),
  } satisfies Partial<DesktopApi>;
  vi.stubGlobal('desktopApi', api);
  return { api, auth, usb, lottery, lock, pointerSample };
}

let root: Root | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 8, 7, 8, 10)); // Monday, during the first lesson.
  document.body.innerHTML = '<div id="root"></div>';
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = undefined;
  document.body.replaceChildren();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

export async function render(node: ReactNode = <App />) {
  root = ReactDOMClient.createRoot(el('#root'));
  await act(async () => root!.render(node));
}
export async function renderEntry(load: () => Promise<unknown>) {
  const mock = vi.mocked(ReactDOMClient.createRoot);
  const create = mock.getMockImplementation()!;
  mock.mockImplementationOnce((...args) => {
    root = create(...args);
    return root;
  });
  await act(async () => { await load(); });
}
export function el<T extends HTMLElement = HTMLElement>(selector: string, scope: ParentNode = document): T {
  const item = scope.querySelector<T>(selector);
  if (!item) throw new Error(`Missing ${selector}`);
  return item;
}
export const byId = (name: string) => el(`[data-testid="${name}"]`);
export function button(text: string, scope: ParentNode = document) {
  const item = Array.from(scope.querySelectorAll('button')).find(b => b.textContent?.trim() === text);
  if (!item) throw new Error(`Missing button: ${text}`);
  return item;
}
export function field(label: string, scope: ParentNode = document) {
  const element = Array.from(scope.querySelectorAll('label')).find(item => item.firstElementChild?.textContent === label);
  if (!element) throw new Error(`Missing field: ${label}`);
  return el('input, textarea, select', element);
}
export const click = async (target: HTMLElement) => { await act(async () => target.click()); };
export async function fill(target: HTMLElement, value: string) {
  // Use the native setter so React observes an edit, rather than a programmatic assignment.
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(target), 'value')!.set!.call(target, value);
  await act(async () => { target.dispatchEvent(new Event(target instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); });
}
export const tick = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
export function pointer(target: HTMLElement, type: string, x = 20, y = 30) {
  // jsdom does not implement pointer capture. Dispatch directly on the capturing element.
  target.setPointerCapture ??= () => {};
  target.releasePointerCapture ??= () => {};
  const event = Object.assign(new MouseEvent(`pointer${type}`, { bubbles: true, clientX: x, clientY: y, button: 0 }), { pointerId: 1 });
  act(() => { target.dispatchEvent(event); });
}
export function tap(target: HTMLElement) {
  pointer(target, 'down');
  pointer(target, 'up');
}
