import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compileFunction } from 'node:vm';
import { vi } from 'vitest';

const root = fileURLToPath(new URL('../../', import.meta.url));
const requireCore = createRequire(new URL('../../electron/main.cjs', import.meta.url));

// Vitest's module mocks don't intercept CJS require(). Supply a closed list of
// dependencies instead of replacing the process-wide Node module loader.
export function loadEntry(name, dependencies, globals = {}) {
  const file = path.join(root, 'electron', name);
  const require = (id) => {
    if (!Object.hasOwn(dependencies, id)) throw new Error(`Unexpected dependency: ${id}`);
    return dependencies[id];
  };
  const names = ['require', ...Object.keys(globals)];
  compileFunction(fs.readFileSync(file, 'utf8'), names, { filename: pathToFileURL(file).href })(
    require, ...Object.values(globals),
  );
}

function scopedFs(directory) {
  const check = (file) => {
    const relative = path.relative(directory, file);
    if (relative.startsWith('..') || path.isAbsolute(relative)) throw Error(`Outside fixture: ${file}`);
  };
  return Object.fromEntries(['readFileSync', 'writeFileSync', 'mkdirSync', 'renameSync',
    'copyFileSync', 'statSync', 'existsSync'].map((name) => [name, (...args) => {
    check(args[0]);
    if (name === 'copyFileSync' || name === 'renameSync') check(args[1]);
    return fs[name](...args);
  }]));
}

function emitter(methods) {
  return Object.assign(new EventEmitter(), Object.fromEntries(methods.map((key) => [key, vi.fn()])));
}

export async function desktop(onTestFinished, options = {}) {
  const directory = path.join(root, 'tests', 'unit', `desktop-fixture-${randomUUID()}`);
  const data = path.join(directory, 'saved');
  fs.mkdirSync(data, { recursive: true });
  vi.useFakeTimers();
  const app = emitter(['setPath', 'quit', 'disableHardwareAcceleration']);
  const powerMonitor = new EventEmitter();
  onTestFinished(() => {
    try { app.emit('before-quit'); } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
  fs.cpSync(path.join(root, 'data'), path.join(directory, 'data'), { recursive: true });
  const usbFile = path.join(data, 'drives.json');
  const write = (name, value) => fs.writeFileSync(path.join(data, name), JSON.stringify(value));
  const read = (name) => JSON.parse(fs.readFileSync(path.join(data, name), 'utf8'));
  write('drives.json', []);
  options.prepare?.({ directory, data, write });

  const windows = [], trays = [], children = [], handlers = new Map(), shortcuts = new Map();
  const bounds = { x: 10, y: 20, width: 1920, height: 1080 };
  const display = { bounds, workArea: { ...bounds, height: 1040 } };
  let ready;
  app.whenReady = () => ({ then: (callback) => { ready = callback; } });
  class BrowserWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      windows.push(this);
      for (const name of ['removeMenu', 'setAlwaysOnTop', 'setSkipTaskbar', 'setIgnoreMouseEvents',
        'setVisibleOnAllWorkspaces', 'setFocusable', 'hide', 'show', 'focus', 'loadFile', 'loadURL',
        'setBounds', 'setKiosk']) this[name] = vi.fn();
      this.webContents = emitter(['send', 'setWindowOpenHandler']);
      this.webContents.getURL = () => 'app://current';
      this.webContents.getZoomFactor = () => 2;
      this.isKiosk = () => false;
      this.isFocusable = () => this.setFocusable.mock.lastCall?.[0] ?? true;
      this.isFocused = () => false;
      this.isVisible = () => Boolean(this.visible);
      this.isEnabled = () => true;
      this.hide.mockImplementation(() => { this.visible = false; this.emit('hide'); });
      this.show.mockImplementation(() => { this.visible = true; this.emit('show'); });
      this.showInactive = vi.fn();
      this.showInactive.mockImplementation(() => { this.visible = true; });
      this.getBounds = () => this.options;
      this.getContentBounds = () => this.options;
    }
    isDestroyed() { return Boolean(this.destroyed); }
    destroy() { this.destroyed = true; this.emit('closed'); }
    static getAllWindows() { return windows.filter((w) => !w.isDestroyed()); }
  }
  class Tray extends EventEmitter {
    constructor() {
      super();
      trays.push(this);
      this.setToolTip = vi.fn();
      this.displayBalloon = vi.fn();
    }
    setContextMenu(menu) { this.menu = menu; }
  }
  const dialog = { showOpenDialog: vi.fn(), showSaveDialog: vi.fn() };
  const electron = {
    app, BrowserWindow, Tray, dialog, powerMonitor,
    screen: { getPrimaryDisplay: () => display, getDisplayMatching: () => display,
      getCursorScreenPoint: () => ({ x: 100, y: 120 }) },
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    nativeImage: { createFromPath: () => ({ resize: () => ({}) }) },
    Menu: { buildFromTemplate: (items) => items },
    globalShortcut: {
      register: (key, fn) => { shortcuts.set(key, fn); return true; },
      unregisterAll: () => shortcuts.clear(),
    },
  };
  const commands = {
    spawn: vi.fn((_exe, args) => {
      const child = emitter(['kill']);
      child.args = Array.isArray(args) ? args : [];
      child.stdout = emitter(['setEncoding']);
      child.stderr = emitter(['setEncoding']);
      children.push(child);
      return child;
    }),
    execFile: vi.fn((_exe, _args, _options, callback) => callback(null, '[]')),
  };
  const env = {
    CLASSROOM_SIDEBAR_DATA_DIR: data,
    CLASSROOM_SIDEBAR_TEST: options.production ? '0' : '1',
    CLASSROOM_SIDEBAR_FAKE_USB_FILE: usbFile,
    CLASSROOM_SIDEBAR_AUTH_TIMEOUT_MS: '1000',
    CLASSROOM_SIDEBAR_TEST_NATIVE_MOUSE: options.nativeMouse ? '1' : '0',
    VITE_DEV_SERVER_URL: options.devUrl,
  };
  options.configure?.({ electron, commands });
  loadEntry('main.cjs', {
    electron, 'node:path': path, 'node:fs': scopedFs(directory), 'node:child_process': commands,
    './core.cjs': requireCore('./core.cjs'), './lottery-core.cjs': requireCore('./lottery-core.cjs'),
  }, { __dirname: path.join(directory, 'electron'), process: { env, platform: options.platform || 'win32' } });
  await ready();
  const call = (channel, ...args) => handlers.get(channel)({}, ...args);
  return { app, powerMonitor, data, windows, trays, children, display, dialog, commands, shortcuts, call, read, write,
    state: () => call('app:bootstrap'), login: () => call('auth:verify', '123456') };
}
