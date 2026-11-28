import { test, expect, _electron as electron, type ElectronApplication, type Page, type TestInfo } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

const root = path.resolve(__dirname, '../..');
const screenshots = process.env.CLASSROOM_SCREENSHOTS_DIR || path.join(root, 'screenshots');
fs.mkdirSync(screenshots, { recursive: true });

async function launchApp(testInfo: TestInfo, options: { fakeUsb?: boolean; shortAuth?: boolean } = {}): Promise<{ app: ElectronApplication; page: Page; dataDir: string; fakeUsbFile: string }> {
  const dataDir = path.join(root, 'tests', 'runtime', `${testInfo.project.name || 'electron'}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const fakeUsbFile = path.join(dataDir, 'fake-usb.json');
  fs.mkdirSync(dataDir, { recursive: true });
  const app = await electron.launch({
    args: ['.'],
    cwd: root,
    env: {
      ...process.env,
      CLASSROOM_SIDEBAR_TEST: '1',
      CLASSROOM_SIDEBAR_DATA_DIR: dataDir,
      CLASSROOM_SIDEBAR_FAKE_USB_FILE: options.fakeUsb ? fakeUsbFile : '',
      CLASSROOM_SIDEBAR_AUTH_TIMEOUT_MS: options.shortAuth ? '1500' : '',
      NODE_OPTIONS: '--use-system-ca',
    },
  });
  const page = await app.firstWindow();
  await page.waitForSelector('.schedule-card');
  return { app, page, dataDir, fakeUsbFile };
}

async function unlock(page: Page, password = '123456') {
  await page.getByTestId('settings-button').click();
  await page.getByTestId('password-input').fill(password);
  await page.getByTestId('password-submit').click();
  if (password === '123456') await expect(page.getByTestId('settings-panel')).toBeVisible();
}

async function setSimulation(page: Page, value: string) {
  await page.getByTestId('settings-tab-time').click();
  const enabled = page.getByTestId('simulation-enabled');
  if (!(await enabled.isChecked())) await enabled.check();
  await page.getByTestId('simulation-datetime').fill(value);
  await page.getByTestId('settings-save').click();
  await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
}

async function closeSettings(page: Page) {
  await page.getByRole('button', { name: '关闭设置' }).click();
  await expect(page.getByTestId('settings-panel')).toHaveCount(0);
}

test('密码、模拟今日状态、位置、收起和截图', async ({ }, testInfo) => {
  const { app, page } = await launchApp(testInfo);
  try {
    await expect(page.locator('.course-row.status-current')).toHaveCount(0);
    await page.getByTestId('settings-button').click();
    await page.getByTestId('password-input').fill('wrong-password');
    await page.getByTestId('password-submit').click();
    await expect(page.getByTestId('password-error')).toContainText('密码错误');
    await expect(page.getByTestId('settings-panel')).toHaveCount(0);
    await page.getByTestId('password-input').fill('123456');
    await page.getByTestId('password-submit').click();
    await expect(page.getByTestId('settings-panel')).toBeVisible();
    await page.screenshot({ path: path.join(screenshots, '04-settings.png') });
    await setSimulation(page, '2026-09-07T08:10:00');
    await closeSettings(page);
    await expect(page.getByTestId('course-1')).toHaveClass(/status-current/);
    await expect(page.getByTestId('course-2')).toHaveClass(/next-while-current/);
    await expect(page.getByTestId('course-3')).toHaveClass(/status-future/);
    await expect(page.getByTestId('course-1')).toContainText('距下课');
    await expect(page.getByTestId('course-2')).toContainText('距上课');
    // 12 节（含两节晚自习）都应出现在今日列表中。
    await expect(page.locator('.course-row')).toHaveCount(12);
    await expect(page.getByTestId('course-12')).toContainText('晚自习');
    await expect(page.getByTestId('course-12')).toContainText('19:00 - 19:50');
    await expect(page.locator('.schedule-footer')).toContainText('距放学');
    await page.screenshot({ path: path.join(screenshots, '01-today-light.png') });

    await page.getByRole('button', { name: '收起侧边栏' }).click();
    await expect(page.getByTestId('expand-sidebar')).toBeVisible();
    await expect(page.locator('.schedule-card')).toHaveCount(0);
    await page.getByTestId('expand-sidebar').click();
    await expect(page.getByTestId('sidebar')).toBeVisible();
    await expect(page.locator('.schedule-card')).toBeVisible();

    await page.getByTestId('settings-button').click();
    await page.getByTestId('settings-tab-appearance').click();
    await page.getByTestId('position-right').click();
    await page.getByTestId('settings-save').click();
    await closeSettings(page);
    await expect(page.locator('.app-root')).toHaveClass(/position-right/);
    await expect(page.locator('.sidebar-right')).toBeVisible();
    await page.getByTestId('settings-button').click();
    await page.getByTestId('settings-tab-appearance').click();
    await page.getByTestId('position-top').click();
    await page.getByTestId('settings-save').click();
    await closeSettings(page);
    await expect(page.locator('.sidebar-top')).toBeVisible();
    await page.getByTestId('settings-button').click();
    await page.getByTestId('settings-tab-appearance').click();
    await page.getByTestId('position-left').click();
    await page.getByTestId('settings-save').click();
    await closeSettings(page);
  } finally {
    await app.close();
  }
});

test('工具单击贴边、双击浮窗、拖动和关闭', async ({ }, testInfo) => {
  const { app, page } = await launchApp(testInfo);
  try {
    await page.getByTestId('tool-current').click();
    const card = page.locator('.current-card');
    await expect(card).toBeVisible();
    await expect(card).toHaveClass(/is-docked/);
    await page.getByTestId('tool-current').dblclick();
    await expect(card).toHaveClass(/is-detached/);
    const handle = card.locator('.can-drag');
    const before = await card.boundingBox();
    const box = await handle.boundingBox();
    await page.mouse.move(box!.x + 100, box!.y + 20);
    await page.mouse.down();
    await page.mouse.move(box!.x + 190, box!.y + 75, { steps: 6 });
    await page.mouse.up();
    const after = await card.boundingBox();
    expect(after!.x).toBeGreaterThan(before!.x + 40);
    expect(after!.y).toBeGreaterThan(before!.y + 25);
    expect(after!.x).toBeGreaterThanOrEqual(0);
    expect(after!.y).toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: path.join(screenshots, '05-floating-card.png') });
    await card.getByRole('button', { name: '收起卡片内容' }).click();
    await expect(card).toHaveClass(/is-collapsed/);
    await card.getByRole('button', { name: '关闭当前 / 下一节' }).click();
    await expect(card).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('周六课程和深色周课表截图', async ({ }, testInfo) => {
  const { app, page } = await launchApp(testInfo);
  try {
    await unlock(page);
    await setSimulation(page, '2026-09-12T11:55:00');
    await page.getByTestId('settings-tab-appearance').click();
    await page.getByTestId('theme-select').selectOption('dark');
    await page.getByTestId('settings-save').click();
    await closeSettings(page);
    await expect(page.locator('.course-row')).toHaveCount(7);
    await expect(page.getByTestId('course-5')).toContainText('英语听力');
    await expect(page.getByTestId('course-5')).toContainText('11:50 - 12:10');
    await expect(page.getByTestId('course-7')).toContainText('13:00 - 13:40');
    await expect(page.locator('.schedule-footer')).toContainText('1小时 45分');
    await page.screenshot({ path: path.join(screenshots, '03-saturday-dark.png') });
    await page.getByTestId('toggle-schedule-view').click();
    await expect(page.locator('.week-table')).toBeVisible();
    await expect(page.locator('.week-course').filter({ hasText: '英语听力' })).toHaveCount(1);
    await page.screenshot({ path: path.join(screenshots, '02-week-dark.png') });
  } finally {
    await app.close();
  }
});

test('班级信息在侧边栏常驻显示，且顶部不出现横条', async ({ }, testInfo) => {
  const { app, page } = await launchApp(testInfo);
  try {
    await unlock(page);
    await setSimulation(page, '2026-09-01T17:50:00');
    await closeSettings(page);
    await expect(page.getByTestId('sidebar-info')).toBeVisible();
    await expect(page.getByTestId('sidebar-info')).toContainText('1号');
    await expect(page.getByTestId('sidebar-info')).toContainText('于骏楠');
    await expect(page.getByTestId('sidebar-info')).toContainText('欢迎使用课堂侧边栏');
    await expect(page.getByTestId('sidebar-info')).not.toContainText('值日生');
    // 屏幕顶部不再渲染任何横条。
    await expect(page.locator('.class-info-bar')).toHaveCount(0);
    await expect(page.locator('.class-info-bar-restore')).toHaveCount(0);
    await page.getByTestId('tool-duty').click();
    await expect(page.getByTestId('duty-visible')).toBeVisible();
    await expect(page.getByTestId('duty-visible')).toContainText('1号 于骏楠');
    await page.getByTestId('tool-notices').click();
    await expect(page.getByTestId('active-notices')).toContainText('欢迎使用课堂侧边栏');
  } finally {
    await app.close();
  }
});

test('三分钟会话机制的测试短超时自动锁定', async ({ }, testInfo) => {
  const { app, page } = await launchApp(testInfo, { shortAuth: true });
  try {
    await unlock(page);
    await expect(page.getByTestId('settings-panel')).toBeVisible();
    await expect(page.getByTestId('settings-panel')).toHaveCount(0, { timeout: 6000 });
    await page.getByTestId('settings-button').click();
    await expect(page.getByTestId('password-dialog')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('U 盘盘符限制、匹配插入自动解锁和拔出锁定', async ({ }, testInfo) => {
  const { app, page, fakeUsbFile } = await launchApp(testInfo, { fakeUsb: true });
  try {
    await unlock(page);
    await page.getByTestId('settings-tab-security').click();
    await page.getByLabel('U 盘卷标').fill('CLASS-KEY');
    await page.getByTestId('usb-drive-input').fill('C:');
    await page.getByTestId('usb-add').click();
    await expect(page.locator('.form-message')).toContainText('不能添加 C: 或 D:');
    await page.getByTestId('usb-drive-input').fill('E:');
    await page.getByTestId('usb-add').click();
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
    await page.getByRole('button', { name: '立即锁定' }).click();
    await expect(page.getByTestId('settings-panel')).toHaveCount(0);
    fs.writeFileSync(fakeUsbFile, JSON.stringify([{ driveLetter: 'E:', volumeLabel: 'CLASS-KEY' }]), 'utf8');
    await expect(page.getByTestId('settings-button')).toContainText('设置已解锁', { timeout: 9000 });
    await page.getByTestId('settings-button').click();
    await expect(page.getByTestId('settings-panel')).toBeVisible();
    fs.writeFileSync(fakeUsbFile, '[]', 'utf8');
    await expect(page.getByTestId('settings-panel')).toHaveCount(0, { timeout: 9000 });
    await page.getByTestId('settings-button').click();
    await expect(page.getByTestId('password-dialog')).toBeVisible();
  } finally {
    await app.close();
  }
});
