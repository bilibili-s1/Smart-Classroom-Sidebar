import { test, expect, _electron as electron } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const root = path.resolve(__dirname, '../..');
const packagedExe = process.env.CLASSROOM_PACKAGED_EXE || path.join(root, 'release', 'win-unpacked', 'ClassroomSidebar.exe');

test('打包产物视觉复核：顶部无横条', async () => {
  test.skip(!fs.existsSync(packagedExe), '未找到打包产物，跳过（先执行 npm run dist）');
  const dataDir = path.join(root, 'tests', 'runtime', `packaged-${Date.now()}`);
  fs.mkdirSync(dataDir, { recursive: true });
  const app = await electron.launch({
    executablePath: packagedExe,
    args: [],
    cwd: path.dirname(packagedExe),
    env: {
      ...process.env,
      CLASSROOM_SIDEBAR_TEST: '1',
      CLASSROOM_SIDEBAR_DATA_DIR: dataDir,
      CLASSROOM_SIDEBAR_FAKE_USB_FILE: '',
      CLASSROOM_SIDEBAR_AUTH_TIMEOUT_MS: '',
    },
  });

  const page = await app.firstWindow();
  await page.waitForSelector('.schedule-card');
  await page.screenshot({ path: path.join(process.env.CLASSROOM_SCREENSHOTS_DIR || path.join(root, 'screenshots'), '11-packaged-no-topbar.png') });
  expect(await page.locator('.class-info-bar, .class-info-bar-restore').count()).toBe(0);
  await app.close();
});

test('Windows 正式悬浮层在密码输入、解锁设置及关闭后均无系统标题栏', async () => {
    test.skip(process.platform !== 'win32' || !fs.existsSync(packagedExe), '需要 Windows 打包产物');
    fs.mkdirSync(path.join(root, 'tests', 'runtime'), { recursive: true });
    const dataDir = fs.mkdtempSync(path.join(root, 'tests', 'runtime', 'native-frame-'));
    const app = await electron.launch({
      executablePath: packagedExe, cwd: path.dirname(packagedExe),
      env: { ...process.env, CLASSROOM_SIDEBAR_TEST: '0', CLASSROOM_SIDEBAR_DATA_DIR: dataDir },
    });
    try {
      const page = await app.firstWindow();
      await expect(page.getByTestId('settings-button')).toBeVisible();
      // Paint a known desktop colour beneath our controls. Unlike a page screenshot,
      // the Win32 probe also sees a system caption drawn outside the renderer.
      const background = await page.addStyleTag({ content: 'html { background: #283343 !important; }' });
      const handle = await app.evaluate(({ BrowserWindow }) => {
        const sidebar = BrowserWindow.getAllWindows()[0];
        sidebar.moveTop();
        return sidebar.getNativeWindowHandle().readUInt32LE();
      });
      const check = (phase: string) => {
        const metrics = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive',
          '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'sidebar-frame.ps1'), String(handle)], { encoding: 'utf8' }));
        console.log(phase, metrics);
        expect(metrics.caption, phase).toBe(0);
        expect(metrics.titleLength, phase).toBe(0);
        expect(metrics.inset, phase).toBe(0);
        expect(metrics.whiteFraction, phase).toBeLessThan(0.05);
      };
      check('启动');
      await page.getByTestId('settings-button').click();
      await expect(page.getByTestId('password-input')).toBeFocused();
      check('密码框');
      await background.evaluate(style => style.parentNode?.removeChild(style) && undefined);
      await page.getByTestId('password-input').pressSequentially('123456');
      await page.getByTestId('password-input').press('Enter');
      await expect(page.getByTestId('settings-panel')).toBeVisible();
      check('解锁设置');
      await page.addStyleTag({ content: 'html { background: #283343 !important; }' });
      await page.getByRole('button', { name: '关闭设置' }).click();
      await expect(page.getByTestId('settings-panel')).toHaveCount(0);
      check('关闭设置');
    } finally { await app.close(); }
});
