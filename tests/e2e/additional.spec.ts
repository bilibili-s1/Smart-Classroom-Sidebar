import { test, expect, _electron as electron, type ElectronApplication, type Page, type TestInfo } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

const root = path.resolve(__dirname, '../..');
const screenshots = process.env.CLASSROOM_SCREENSHOTS_DIR || path.join(root, 'screenshots');
fs.mkdirSync(screenshots, { recursive: true });

interface LaunchOptions {
  fakeUsb?: boolean;
  dataDir?: string;
  nativeMouse?: boolean;
}

async function launchApp(testInfo: TestInfo, options: LaunchOptions = {}): Promise<{ app: ElectronApplication; page: Page; dataDir: string; fakeUsbFile: string }> {
  const dataDir = options.dataDir || path.join(root, 'tests', 'runtime', `additional-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const fakeUsbFile = path.join(dataDir, 'fake-usb.json');
  fs.mkdirSync(dataDir, { recursive: true });
  const packaged = options.nativeMouse ? process.env.CLASSROOM_PACKAGED_EXE : undefined;
  const app = await electron.launch({
    executablePath: packaged,
    args: packaged ? [] : ['.'],
    cwd: packaged ? path.dirname(packaged) : root,
    env: {
      ...process.env,
      CLASSROOM_SIDEBAR_TEST: '1',
      CLASSROOM_SIDEBAR_TEST_NATIVE_MOUSE: options.nativeMouse ? '1' : '',
      CLASSROOM_SIDEBAR_DATA_DIR: dataDir,
      CLASSROOM_SIDEBAR_FAKE_USB_FILE: options.fakeUsb ? fakeUsbFile : '',
      CLASSROOM_SIDEBAR_AUTH_TIMEOUT_MS: '',
      NODE_OPTIONS: '--use-system-ca',
    },
  });
  const page = await app.firstWindow();
  await page.waitForSelector('.schedule-card');
  return { app, page, dataDir, fakeUsbFile };
}

async function unlock(page: Page) {
  await page.getByTestId('settings-button').click();
  await page.getByTestId('password-input').fill('123456');
  await page.getByTestId('password-submit').click();
  await expect(page.getByTestId('settings-panel')).toBeVisible();
}

async function setSimulation(page: Page, value: string) {
  await page.getByTestId('settings-tab-time').click();
  const enabled = page.getByTestId('simulation-enabled');
  if (!(await enabled.isChecked())) await enabled.check();
  await page.getByTestId('simulation-datetime').fill(value);
  await page.getByTestId('settings-save').click();
  await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
}

async function typeOnKeypad(lockPage: Page, text: string) {
  for (const char of text) {
    await lockPage.getByTestId(`keypad-${char}`).click();
  }
}

async function closeSettings(page: Page) {
  await page.getByRole('button', { name: '关闭设置' }).click();
  await expect(page.getByTestId('settings-panel')).toHaveCount(0);
}

async function addUsbKey(page: Page, values: { volume: string; serial: string; capacity?: string; name: string }) {
  await page.getByTestId('settings-tab-security').click();
  await page.getByLabel('钥匙名称').fill(values.name);
  await page.getByLabel('U 盘卷标').fill(values.volume);
  if (values.capacity) await page.getByTestId('usb-capacity-input').fill(values.capacity);
  await page.getByTestId('usb-serial-input').fill(values.serial);
  await page.getByTestId('usb-add').click();
}

async function waitLockClosed(app: ElectronApplication) {
  await expect.poll(() => app.windows().length, { timeout: 12_000 }).toBe(1);
}

test('悬浮层空白穿透、抽签球拖动持久化和关闭到托盘', async ({}, testInfo) => {
  const first = await launchApp(testInfo);
  let draggedX = 0;
  try {
    const ball = first.page.getByTestId('lottery-ball');
    await expect(ball).toBeVisible();
    await first.page.mouse.move(920, 680);
    await expect.poll(() => first.page.evaluate(() => window.desktopApi.getIgnoreMouse())).toBe(true);
    const sidebarBox = await first.page.getByTestId('sidebar').boundingBox();
    await first.page.mouse.move(sidebarBox!.x + sidebarBox!.width / 2, sidebarBox!.y + 100);
    await expect.poll(() => first.page.evaluate(() => window.desktopApi.getIgnoreMouse())).toBe(false);
    const before = await ball.boundingBox();
    await first.page.mouse.move(before!.x + 44, before!.y + 44);
    await first.page.mouse.down();
    await first.page.mouse.move(before!.x - 46, before!.y + 79, { steps: 8 });
    await first.page.mouse.up();
    const after = await ball.boundingBox();
    draggedX = after!.x;
    expect(after!.x).toBeLessThan(before!.x - 40);
    await first.page.screenshot({ path: path.join(screenshots, '08-floating-transparent-layer.png') });
    await first.page.getByTestId('hide-to-tray').click();
    const visibleUrls = await first.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((win) => win.isVisible()).map((win) => win.webContents.getURL()));
    expect(visibleUrls).toEqual([]);
    await first.page.evaluate(() => window.desktopApi.showSidebar());
    await expect.poll(() => first.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((win) => win.isVisible()))).toBe(true);
    await first.page.screenshot({ path: path.join(screenshots, '09-tray-restored.png') });
  } finally {
    await first.app.close();
  }

  const second = await launchApp(testInfo, { dataDir: first.dataDir });
  try {
    const position = await second.page.getByTestId('lottery-ball').boundingBox();
    expect(Math.abs(position!.x - draggedX)).toBeLessThan(10);
    expect(position!.y).toBeGreaterThan(150);
  } finally {
    await second.app.close();
  }
});

test('全屏锁定、错误密码、正确密码与应急组合键', async ({}, testInfo) => {
  const { app, page } = await launchApp(testInfo);
  try {
    await unlock(page);
    await setSimulation(page, '2026-09-07T07:55:00');
    await closeSettings(page);
    const lockWindowPromise = app.waitForEvent('window');
    await page.getByTestId('tool-lock').click();
    const lockPage = await lockWindowPromise;
    await lockPage.waitForSelector('.lock-screen');
    await expect(lockPage.getByTestId('lock-password-display')).toBeVisible();
    await expect(lockPage.getByTestId('lock-keypad')).toBeVisible();
    await expect(lockPage.locator('.lock-next-card')).toContainText('英语');
    await expect(lockPage.locator('.lock-next-card')).toContainText('08:00 - 08:40');
    await expect(lockPage.locator('.lock-next-card')).toContainText('距上课还有');
    // 锁屏界面不得提示任何强制退出组合键，也不得提供系统软键盘或系统功能键。
    await expect(lockPage.locator('.force-exit-hint')).toHaveCount(0);
    await expect(lockPage.locator('body')).not.toContainText('Ctrl+Shift+Alt+B');
    await expect(lockPage.locator('input')).toHaveCount(0);
    await expect(lockPage.locator('.keypad-key')).not.toContainText(['Ctrl', 'Alt', 'Win', 'Tab', 'Esc', 'F1']);
    await lockPage.screenshot({ path: path.join(screenshots, '06-lock-screen.png') });

    await typeOnKeypad(lockPage, 'wrong');
    await lockPage.getByTestId('lock-submit').click();
    await expect(lockPage.getByTestId('lock-error')).toContainText('密码错误');
    await expect(lockPage.locator('.lock-screen')).toBeVisible();

    await typeOnKeypad(lockPage, '123456');
    await lockPage.getByTestId('lock-submit').click();
    await waitLockClosed(app);
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((win) => win.isVisible()))).toBe(true);

    const secondLockPromise = app.waitForEvent('window');
    await page.getByTestId('tool-lock').click();
    const secondLock = await secondLockPromise;
    await secondLock.waitForSelector('.lock-screen');
    // 组合键触发后窗口会在 keyup 前销毁，Playwright 可能报告目标已关闭；锁定退出本身已成功。
    await secondLock.keyboard.press('Control+Shift+Alt+B').catch(() => undefined);
    await waitLockClosed(app);
  } finally {
    await app.close();
  }
});

test('密码解锁后连续双击打开全部浮窗，收回抽签球后仍可操作侧栏和卡片', async ({}, testInfo) => {
  const { app, page } = await launchApp(testInfo, { fakeUsb: true, nativeMouse: true });
  try {
    // CDP input does not move the OS cursor. Keep the two in sync without
    // moving the user's actual mouse, including when the sidebar is hidden.
    const parkCursor = async (x: number, y: number) => app.evaluate(({ screen, BrowserWindow }, point) => {
      const bounds = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('index.html'))!.getContentBounds();
      screen.getCursorScreenPoint = () => ({ x: bounds.x + point.x, y: bounds.y + point.y });
    }, { x, y });
    const newWindow = app.waitForEvent('window');
    await page.getByTestId('tool-lock').click();
    const lock = await newWindow;
    await parkCursor(1000, 800);
    await typeOnKeypad(lock, '123456');
    await lock.getByTestId('lock-submit').click();
    await waitLockClosed(app);
    const ignore = () => page.evaluate(() => window.desktopApi.getIgnoreMouse());
    await expect.poll(ignore).toBe(true);
    const button = (await page.getByTestId('tool-schedule').boundingBox())!;
    await parkCursor(Math.round(button.x + button.width / 2), Math.round(button.y + button.height / 2));
    await expect.poll(ignore).toBe(false); // recover without any renderer mousemove
    for (const id of ['schedule', 'current', 'notices']) {
      await page.getByTestId(`tool-${id}`).dblclick();
    }
    await page.getByTestId('lottery-ball').dblclick();
    await expect(page.locator('.tool-card.is-detached')).toHaveCount(3);
    await page.getByTestId('lottery-draw').click();
    await expect(page.locator('.result-student')).toHaveCount(1);
    await page.getByTestId('lottery-collapse').click();
    await page.getByRole('button', { name: '收起侧边栏' }).click();
    await page.getByTestId('expand-sidebar').click();
    for (const id of ['notices', 'current', 'schedule']) {
      await page.locator(`.${id}-card .close-button`).click();
    }
    await expect(page.locator('.tool-card')).toHaveCount(0);
  } finally { await app.close(); }
});

test('登记 U 盘插入自动解锁且拔出后不重新锁定', async ({}, testInfo) => {
  const { app, page, fakeUsbFile } = await launchApp(testInfo, { fakeUsb: true });
  try {
    await unlock(page);
    await addUsbKey(page, { name: '锁定钥匙', volume: 'LOCK-KEY', serial: 'LOCK-SERIAL' });
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
    await closeSettings(page);

    const lockPromise = app.waitForEvent('window');
    await page.getByTestId('tool-lock').click();
    const lockPage = await lockPromise;
    await lockPage.waitForSelector('.lock-screen');
    fs.writeFileSync(fakeUsbFile, JSON.stringify([{ driveLetter: 'E:', volumeLabel: 'LOCK-KEY', serialNumber: 'LOCK-SERIAL' }]), 'utf8');
    await waitLockClosed(app);
    fs.writeFileSync(fakeUsbFile, JSON.stringify([]), 'utf8');
    await page.waitForTimeout(3200);
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((win) => win.isVisible()))).toBe(true);
    expect(app.windows().length).toBe(1);
  } finally {
    await app.close();
  }
});

test('抽签球单击、无副作用双击、多人、小组和人选池', async ({}, testInfo) => {
  const { app, page } = await launchApp(testInfo);
  try {
    const ball = page.getByTestId('lottery-ball');
    await ball.click();
    // 单击后球面文字消失、滚动学号约 1 秒后定格显示“学号 + 姓名”。
    await expect(ball).toHaveAttribute('data-phase', /rolling|result/, { timeout: 5000 });
    await expect(page.getByTestId('lottery-ball-result')).toBeVisible({ timeout: 6000 });
    await expect(page.getByTestId('lottery-ball-result')).toContainText('号');
    await ball.dblclick();
    await expect(page.getByTestId('lottery-window')).toBeVisible();
    await expect(page.locator('.history-heading span')).toHaveText('1');
    await expect(page.getByTestId('gender-hint')).toContainText('请先在设置中补充性别');
    await expect(page.getByRole('button', { name: '只抽男生' })).toBeDisabled();
    await expect(page.getByRole('button', { name: '只抽女生' })).toBeDisabled();

    await page.getByTestId('lottery-count').fill('3');
    await page.getByTestId('lottery-draw').click();
    await expect(page.locator('.lottery-result-stage .result-student')).toHaveCount(3);

    await page.getByRole('button', { name: '抽学习小组' }).click();
    await page.getByTestId('lottery-count').fill('2');
    await page.getByTestId('lottery-draw').click();
    await expect(page.locator('.result-groups > div')).toHaveCount(2);
    await page.screenshot({ path: path.join(screenshots, '07-lottery-window.png') });

    await page.locator('.student-pool button.selected').first().click();
    await expect(page.locator('.student-pool button.selected')).toHaveCount(39);
    await page.getByTestId('lottery-collapse').click();
    await expect(page.getByTestId('lottery-ball')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('U 盘抽签档案按卷标和序列号分别恢复', async ({}, testInfo) => {
  const { app, page, fakeUsbFile } = await launchApp(testInfo, { fakeUsb: true });
  try {
    await unlock(page);
    await addUsbKey(page, { name: '课堂 A 盘', volume: 'CLASS-A', serial: 'SERIAL-A' });
    await addUsbKey(page, { name: '课堂 B 盘', volume: 'CLASS-B', serial: 'SERIAL-B' });
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
    await closeSettings(page);

    fs.writeFileSync(fakeUsbFile, JSON.stringify([{ driveLetter: 'E:', volumeLabel: 'CLASS-A', serialNumber: 'SERIAL-A' }]), 'utf8');
    await page.getByTestId('lottery-ball').dblclick();
    await expect(page.getByTestId('lottery-window')).toBeVisible();
    await expect(page.locator('.lottery-profile-status')).toContainText('SERIAL-A', { timeout: 9000 });
    await page.getByTestId('lottery-count').fill('3');
    await page.getByTestId('lottery-draw').click();
    await expect(page.locator('.lottery-result-stage .result-student')).toHaveCount(3);

    fs.writeFileSync(fakeUsbFile, JSON.stringify([{ driveLetter: 'F:', volumeLabel: 'CLASS-B', serialNumber: 'SERIAL-B' }]), 'utf8');
    await expect(page.locator('.lottery-profile-status')).toContainText('SERIAL-B', { timeout: 9000 });
    await expect(page.locator('.history-empty')).toBeVisible();
    await page.getByTestId('lottery-count').fill('1');
    await page.getByTestId('lottery-draw').click();
    await expect(page.locator('.lottery-result-stage .result-student')).toHaveCount(1);

    fs.writeFileSync(fakeUsbFile, JSON.stringify([{ driveLetter: 'E:', volumeLabel: 'CLASS-A', serialNumber: 'SERIAL-A' }]), 'utf8');
    await expect(page.locator('.lottery-profile-status')).toContainText('SERIAL-A', { timeout: 9000 });
    await expect(page.locator('.lottery-result-stage .result-student')).toHaveCount(3);

    fs.writeFileSync(fakeUsbFile, JSON.stringify([{ driveLetter: 'G:', volumeLabel: 'UNKNOWN', serialNumber: 'SERIAL-X' }]), 'utf8');
    await page.waitForTimeout(3200);
    await expect(page.locator('.lottery-result-stage .result-student')).toHaveCount(3);
    await expect(page.locator('.lottery-profile-status')).toContainText('本机默认档案');
  } finally {
    await app.close();
  }
});

test('锁屏定时解锁按设置自动解除锁定', async ({}, testInfo) => {
  const { app, page } = await launchApp(testInfo);
  try {
    await unlock(page);
    await page.evaluate(async () => {
      const bootstrap = await window.desktopApi.getBootstrap();
      const settings = {
        ...bootstrap.store.settings,
        lockOptions: { ...bootstrap.store.settings.lockOptions, autoUnlockMinutes: 0.05 },
      };
      await window.desktopApi.updateSettings(settings);
    });
    await closeSettings(page);
    const lockWindowPromise = app.waitForEvent('window');
    await page.getByTestId('tool-lock').click();
    const lockPage = await lockWindowPromise;
    await lockPage.waitForSelector('.lock-screen');
    // 3 秒后应自动解除锁定，无需密码。
    await expect.poll(() => app.windows().length, { timeout: 12_000 }).toBe(1);
  } finally {
    await app.close();
  }
});

test('12:20 地面卫生提醒弹出独立置顶窗口', async ({}, testInfo) => {
  const { app, page } = await launchApp(testInfo);
  try {
    await unlock(page);
    const pendingNotice = app.waitForEvent('window', { timeout: 15_000 });
    await setSimulation(page, '2026-09-07T12:20:00');
    await closeSettings(page);
    const notice = await pendingNotice;
    await notice.waitForSelector('.notice-popup');
    await expect(notice.getByTestId('notice-popup')).toContainText('检查地面卫生');
    await notice.screenshot({ path: path.join(screenshots, '10-notice-popup.png') });
    await notice.getByTestId('notice-close').click();
  } finally {
    await app.close();
  }
});

test('设置十一栏齐全且关于页显示版本、协议与联系方式', async ({}, testInfo) => {
  const { app, page } = await launchApp(testInfo);
  try {
    await unlock(page);
    const expected = ['school', 'courses', 'notices', 'overrides', 'roster', 'appearance', 'countdown', 'time', 'security', 'lock', 'about'];
    for (const tab of expected) {
      await expect(page.getByTestId(`settings-tab-${tab}`)).toBeVisible();
    }
    await expect(page.locator('.settings-nav button')).toHaveCount(expected.length);
    await page.getByTestId('settings-tab-about').click();
    await expect(page.getByTestId('about-panel')).toBeVisible();
    await expect(page.getByTestId('about-version')).toHaveText('v1.5.1');
    await expect(page.getByTestId('about-license')).toHaveText('GPL-3.0');
    await expect(page.getByTestId('about-email')).toHaveText('2696790695@qq.com');
    await expect(page.getByTestId('about-bilibili')).toHaveText('1811271842');
    await expect(page.getByTestId('about-qq')).toHaveText('2696790695');
    await page.getByTestId('settings-tab-courses').click();
    await expect(page.locator('.week-editor-row')).toHaveCount(12);
    await expect(page.getByTestId('week-cell-1-11')).toBeVisible();
    await page.getByTestId('settings-tab-security').click();
    await expect(page.getByLabel('U 盘卷标')).toBeVisible();
    await page.getByTestId('settings-tab-time').click();
    await expect(page.getByTestId('simulation-datetime')).toBeVisible();
    await page.getByTestId('settings-tab-lock').click();
    await expect(page.locator('.lock-background-note')).toContainText('红楼');
  } finally {
    await app.close();
  }
});

test('课程表可增删节次与周六周日课程，修改后重启仍保持', async ({}, testInfo) => {
  const { app, page, dataDir } = await launchApp(testInfo);
  try {
    await unlock(page);
    await page.getByTestId('settings-tab-courses').click();
    await expect(page.locator('.week-editor-row')).toHaveCount(12);
    await page.getByTestId('period-add').click();
    await expect(page.locator('.week-editor-row')).toHaveCount(13);
    await page.getByTestId('period-note-5').fill('含眼保健操');
    await page.getByTestId('period-remove-13').click();
    await expect(page.locator('.week-editor-row')).toHaveCount(12);
    await page.getByTestId('weekend-0-add').click();
    await page.getByTestId('weekend-0-course-0').fill('数学');
    await page.getByTestId('weekend-0-start-0').fill('09:00');
    await page.getByTestId('weekend-0-end-0').fill('09:40');
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
    await page.getByRole('button', { name: '关闭设置' }).click();
    await app.close();
    const restarted = await launchApp(testInfo, { dataDir });
    await unlock(restarted.page);
    await restarted.page.getByTestId('settings-tab-courses').click();
    await expect(restarted.page.getByTestId('period-note-5')).toHaveValue('含眼保健操');
    await expect(restarted.page.getByTestId('weekend-0-course-0')).toHaveValue('数学');
    await expect(restarted.page.locator('.week-editor-row')).toHaveCount(12);
  } finally {
    await app.close();
  }
});

test('值日时段弹出顶部小栏，锁屏键盘可收起与展开', async ({}, testInfo) => {
  const { app, page } = await launchApp(testInfo);
  try {
    await unlock(page);
    await page.getByTestId('settings-tab-time').click();
    await page.getByTestId('simulation-enabled').click();
    await page.getByTestId('simulation-datetime').fill('2026-09-07T17:55');
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
    const overlay = await app.waitForEvent('window', { timeout: 15000 });
    await overlay.waitForSelector('[data-testid="duty-bar"]');
    await expect(overlay.getByTestId('duty-bar-text')).toContainText('值日');
  } finally {
    await app.close();
  }
});

test('锁屏键盘可收起与展开', async ({}, testInfo) => {
  const { app, page } = await launchApp(testInfo);
  try {
    await unlock(page);
    await setSimulation(page, '2026-09-07T07:55:00');
    await closeSettings(page);
    const lockWindowPromise = app.waitForEvent('window');
    await page.getByTestId('tool-lock').click();
    const lockPage = await lockWindowPromise;
    await lockPage.waitForSelector('.lock-screen');
    await expect(lockPage.locator('.lock-keypad')).toBeVisible();
    await lockPage.getByTestId('lock-keypad-toggle').click();
    await expect(lockPage.locator('.lock-keypad')).toHaveCount(0);
    await lockPage.getByTestId('lock-keypad-toggle').click();
    await expect(lockPage.locator('.lock-keypad')).toBeVisible();
    // 通过主窗口解除锁定，避免锁屏页在 evaluate 过程中被销毁。
    await page.evaluate(() => window.desktopApi.forceUnlockComputer());
    await expect.poll(() => app.windows().length, { timeout: 10_000 }).toBe(1);
  } finally {
    await app.close();
  }
});
