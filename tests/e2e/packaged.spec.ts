import { test, expect, _electron as electron } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

const root = path.resolve(__dirname, '../..');
const packagedExe = path.join(root, 'release', 'win-unpacked', 'ClassroomSidebar.exe');

test('打包产物视觉复核：顶部无横条', async () => {
  test.skip(!fs.existsSync(packagedExe), '未找到打包产物，跳过（先执行 npm run dist）');
  const dataDir = path.join(root, 'tests', 'runtime', `packaged-${Date.now()}`);
  fs.mkdirSync(dataDir, { recursive: true });
  const app = await electron.launch({
    executablePath: packagedExe,
    args: [],
    cwd: path.join(root, 'release', 'win-unpacked'),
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
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(root, 'screenshots', '11-packaged-no-topbar.png') });
  const topBarCount = await page.locator('.class-info-bar, .class-info-bar-restore').count();
  const cardBox = await page.locator('.schedule-card').boundingBox();
  const size = await page.evaluate(() => ({ innerWidth: window.innerWidth, innerHeight: window.innerHeight }));
  console.log('PACKAGED', JSON.stringify({ topBarCount, cardBox, size }));
  expect(topBarCount).toBe(0);
  await app.close();
});
