import { test, expect, _electron as electron, type ElectronApplication, type Page, type TestInfo } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

const root = path.resolve(__dirname, '../..');
const screenshots = process.env.CLASSROOM_SCREENSHOTS_DIR || path.join(root, 'screenshots');
fs.mkdirSync(screenshots, { recursive: true });

async function launchApp(testInfo: TestInfo, options: { fakeUsb?: boolean; shortAuth?: boolean; dataDir?: string } = {}): Promise<{ app: ElectronApplication; page: Page; dataDir: string; fakeUsbFile: string }> {
  const dataDir = options.dataDir || path.join(root, 'tests', 'runtime', `${testInfo.project.name || 'electron'}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const fakeUsbFile = path.join(dataDir, 'fake-usb.json');
  fs.mkdirSync(dataDir, { recursive: true });
  const packagedExe = process.env.CLASSROOM_PACKAGED_EXE;
  const app = await electron.launch({
    args: packagedExe ? [] : ['.'],
    ...(packagedExe ? { executablePath: packagedExe } : {}),
    cwd: packagedExe ? path.dirname(packagedExe) : root,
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
    await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
    await closeSettings(page);
    await expect(page.locator('.app-root')).toHaveClass(/position-right/);
    await expect(page.locator('.sidebar-right')).toBeVisible();
    await page.getByTestId('settings-button').click();
    await page.getByTestId('settings-tab-appearance').click();
    await page.getByTestId('position-top').click();
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
    await closeSettings(page);
    await expect(page.locator('.sidebar-top')).toBeVisible();
    await page.getByTestId('settings-button').click();
    await page.getByTestId('settings-tab-appearance').click();
    await page.getByTestId('position-left').click();
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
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

test('课程表减号收缩为标题栏，加号恢复高度并保留视图、位置及重新加载状态', async ({}, testInfo) => {
  const { app, page } = await launchApp(testInfo);
  try {
    await page.evaluate(() => window.desktopApi.verifyPassword('123456'));
    for (const [height, scale] of [[900, 1], [720, 1.2]]) {
      await app.evaluate(({ BrowserWindow }, height) => {
        const window = BrowserWindow.getAllWindows()[0];
        window.setResizable(true);
        window.setContentSize(1440, height);
      }, height);
      await expect.poll(() => page.evaluate(() => window.innerHeight)).toBe(height);
      await page.evaluate(async scale => {
        const { store } = await window.desktopApi.getBootstrap();
        if (store.settings.cardScale !== scale) {
          const result = await window.desktopApi.updateSettings({ ...store.settings, cardScale: scale });
          if (!result.ok) throw new Error(result.error || 'Cannot configure card scale');
        }
      }, scale);
      for (const view of ['day', 'week'] as const) {
        for (const detached of [false, true]) {
          await page.evaluate(async ({ view, detached }) => {
            const { store } = await window.desktopApi.getBootstrap();
            await window.desktopApi.updateLayout({ ...store.layout, scheduleView: view,
              cards: { ...store.layout.cards, schedule: {
                ...store.layout.cards.schedule, open: true, detached, collapsed: false, x: 220, y: 96,
              } } });
          }, { view, detached });
          await page.reload();
          const card = page.locator('.schedule-card');
          await expect(card).toBeVisible();
          const expanded = await card.boundingBox();
          expect(expanded!.height).toBeCloseTo(height * 0.7 * scale, 1);
          for (let cycle = 0; cycle < 2; cycle++) {
            await card.getByRole('button', { name: '收起卡片内容' }).click();
            await expect(card).toHaveClass(/is-collapsed/);
            await expect(card.locator('.card-body')).toHaveCount(0);
            const collapsed = await card.boundingBox();
            const headerHeight = await card.evaluate((element, scale) => {
              const style = getComputedStyle(element);
              return element.querySelector('.card-header')!.getBoundingClientRect().height
                + (parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth)) * scale;
            }, scale);
            expect(collapsed!.height).toBeCloseTo(headerHeight, 1);
            expect(collapsed!.height).toBeLessThanOrEqual(62 * scale + 0.05);
            expect(collapsed!.width).toBeCloseTo(expanded!.width, 1);
            expect(collapsed!.x).toBeCloseTo(expanded!.x, 1);
            expect(collapsed!.y).toBeCloseTo(expanded!.y, 1);
            if (cycle === 0) {
              await page.reload();
              await expect(card).toHaveClass(/is-collapsed/);
              expect((await card.boundingBox())!.height).toBeCloseTo(headerHeight, 1);
            }
            await card.getByRole('button', { name: '展开卡片内容' }).click();
            await expect(card.locator('.card-body')).toBeVisible();
            expect((await card.boundingBox())!.height).toBeCloseTo(expanded!.height, 1);
            await expect(card).toHaveClass(detached ? /is-detached/ : /is-docked/);
            await expect(page.getByTestId('toggle-schedule-view')).toHaveText(view === 'day' ? '周课表' : '今日');
          }
        }
      }
    }
  } finally { await app.close(); }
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
    await expect(page.getByTestId('tool-duty')).toHaveCount(0);
    await page.getByTestId('tool-notices').click();
    await expect(page.getByTestId('active-notices')).toContainText('欢迎使用课堂侧边栏');
  } finally {
    await app.close();
  }
});

test('学校班级保存与重启一致，高考基于系统时间自动计算且不受模拟时间影响', async ({}, testInfo) => {
  let { app, page, dataDir } = await launchApp(testInfo);
  try {
    await unlock(page);
    await page.getByTestId('settings-tab-school').click();
    await page.getByLabel('学校全称', { exact: true }).fill('测试学校');
    await page.getByLabel('侧边栏简称', { exact: true }).fill('测试校');
    await expect(page.getByTestId('settings-tab-class')).toHaveCount(0);
    await expect(page.getByTestId('class-grade').locator('option')).toHaveCount(12);
    await page.getByTestId('class-grade').selectOption('10');
    await page.getByTestId('class-number').fill('5');
    const systemNow = new Date();
    const nextExam = new Date(systemNow.getFullYear(), 5, 7, 9);
    const examYear = systemNow.getFullYear() + (systemNow >= nextExam ? 1 : 0) + 2;
    await page.getByTestId('settings-tab-countdown').click();
    await expect(page.getByTestId('exam-target-gaokao')).toHaveValue(`${examYear}-06-07T09:00`);
    await page.getByTestId('settings-tab-time').click();
    await page.getByTestId('simulation-enabled').check();
    await page.getByTestId('simulation-datetime').fill('2040-01-01T08:10');
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
    await closeSettings(page);
    await expect(page.locator('.school-copy strong')).toHaveText('测试校');
    await expect(page.getByTestId('sidebar-class')).toHaveText('高一（5）班');
    await expect(page.locator('.schedule-toolbar .eyebrow')).toHaveText('高一（5）班');
    await expect(page.getByTestId('sidebar-countdown')).toContainText('高考');
    const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'store.json'), 'utf8'));
    expect(saved.settings).toMatchObject({ schoolName: '测试学校', schoolShortName: '测试校', grade: 10, classNumber: '5' });
    await app.close();
    ({ app, page } = await launchApp(testInfo, { dataDir }));
    await expect(page.getByTestId('sidebar-class')).toHaveText('高一（5）班');
    await expect(page.locator('.school-copy strong')).toHaveText('测试校');
    await page.getByTestId('settings-button').click();
    await page.getByTestId('password-input').fill('123456');
    await page.getByTestId('password-submit').click();
    await expect(page.getByTestId('settings-panel')).toBeVisible();
    await page.getByTestId('settings-tab-school').click();
    await expect(page.getByTestId('class-grade')).toHaveValue('10');
    await expect(page.getByTestId('class-number')).toHaveValue('5');
    await page.getByTestId('settings-tab-countdown').click();
    await expect(page.getByTestId('exam-target-gaokao')).toHaveValue(`${examYear}-06-07T09:00`);
  } finally { await app.close(); }
});

test('中高考同时显示、月日时刻可配置、隐藏开关及高中限制重启后保持', async ({}, testInfo) => {
  let { app, page, dataDir } = await launchApp(testInfo);
  try {
    await expect(page.locator('.sidebar-countdown')).toHaveCount(2);
    await expect(page.locator('.sidebar-countdown[data-countdown-id="zhongkao"]')).toContainText('中考倒计时');
    await expect(page.locator('.sidebar-countdown[data-countdown-id="gaokao"]')).toContainText('高考倒计时');
    await unlock(page);
    await page.getByTestId('settings-tab-countdown').click();
    await page.getByTestId('exam-day-zhongkao').selectOption('16');
    await page.getByTestId('exam-time-zhongkao').fill('08:30');
    await page.getByTestId('exam-month-gaokao').selectOption('7');
    await page.getByTestId('exam-day-gaokao').selectOption('1');
    await page.getByTestId('exam-time-gaokao').fill('10:00');
    await page.getByTestId('countdown-show-gaokao').uncheck();
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
    await closeSettings(page);
    await expect(page.locator('.sidebar-countdown')).toHaveCount(1);
    await expect(page.locator('.schedule-footer [data-countdown-id="gaokao"]')).toHaveCount(0);
    await app.close();
    ({ app, page } = await launchApp(testInfo, { dataDir }));
    await expect(page.locator('.sidebar-countdown')).toHaveCount(1);
    await unlock(page);
    await page.getByTestId('settings-tab-countdown').click();
    await expect(page.getByTestId('exam-day-zhongkao')).toHaveValue('16');
    await expect(page.getByTestId('exam-time-zhongkao')).toHaveValue('08:30');
    await expect(page.getByTestId('exam-month-gaokao')).toHaveValue('7');
    await expect(page.getByTestId('exam-time-gaokao')).toHaveValue('10:00');
    await expect(page.getByTestId('countdown-show-gaokao')).not.toBeChecked();
    await page.getByTestId('countdown-show-zhongkao').uncheck();
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.sidebar-countdown')).toHaveCount(0);
    await page.getByTestId('countdown-show-gaokao').check();
    await page.getByTestId('countdown-show-zhongkao').check();
    await page.getByTestId('settings-tab-school').click();
    await page.getByTestId('class-grade').selectOption('10');
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.sidebar-countdown')).toHaveCount(1);
    await expect(page.locator('.sidebar-countdown')).toContainText('高考倒计时');
    await page.getByTestId('settings-tab-countdown').click();
    await expect(page.getByTestId('countdown-show-zhongkao')).toBeDisabled();
    await page.getByTestId('settings-tab-school').click();
    await page.getByTestId('class-grade').selectOption('1');
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.sidebar-countdown')).toHaveCount(2);
  } finally { await app.close(); }
});

test('侧栏按钮间隔和上下留白为原来的三分之一，图标文字大小不变', async ({}, testInfo) => {
  const { app, page } = await launchApp(testInfo);
  const measure = () => page.evaluate(() => {
    const nav = document.querySelector('.tool-nav')!;
    return {
      gap: parseFloat(getComputedStyle(nav).gap),
      buttons: Array.from(nav.querySelectorAll('.tool-button')).map(button => {
        const bounds = button.getBoundingClientRect();
        const icon = button.querySelector('.tool-icon')!.getBoundingClientRect();
        const svg = button.querySelector('svg')!.getBoundingClientRect();
        const label = button.querySelector('.tool-icon + span')!.getBoundingClientRect();
        return { whitespace: bounds.height - (label.bottom - icon.top),
          iconWidth: svg.width, iconHeight: svg.height, fontSize: getComputedStyle(button).fontSize };
      }),
    };
  });
  try {
    for (const height of [900, 720]) {
      await app.evaluate(({ BrowserWindow }, height) => { BrowserWindow.getAllWindows()[0].setSize(1440, height); }, height);
      for (const position of ['left', 'right', 'top'] as const) {
        await page.evaluate(async position => {
          const { store } = await window.desktopApi.getBootstrap();
          await window.desktopApi.updateLayout({ ...store.layout, position });
        }, position);
        await page.reload();
        await expect(page.getByTestId('sidebar')).toBeVisible();
        const baseline = await page.addStyleTag({ content: `
        .tool-nav { gap: 8px; }
        .tool-nav .tool-button { min-height: 70px; padding-top: 8px; padding-bottom: 8px; }
        .sidebar-top .tool-nav { gap: 8px; }
        .sidebar-top .tool-button { min-height: 68px; padding-top: 6px; padding-bottom: 6px; }
        .tool-nav .lock-tool { margin-top: 3px; }
        @media (max-height: 780px) { .sidebar-left .tool-button, .sidebar-right .tool-button { min-height: 59px; } }
        ` });
        const before = await measure();
        await baseline.evaluate(style => { style.parentNode?.removeChild(style); });
        const after = await measure();
        expect(after.gap).toBeCloseTo(before.gap / 3, 2);
        for (let i = 0; i < before.buttons.length; i++) {
          expect(Math.abs(after.buttons[i].whitespace - before.buttons[i].whitespace / 3)).toBeLessThan(0.04);
          expect(after.buttons[i].iconWidth).toBe(before.buttons[i].iconWidth);
          expect(after.buttons[i].iconHeight).toBe(before.buttons[i].iconHeight);
          expect(after.buttons[i].fontSize).toBe(before.buttons[i].fontSize);
        }
      }
    }
  } finally { await app.close(); }
});

test('学生名单增删改与抽签值日同步，学号不连续和同名保存后重启保持', async ({}, testInfo) => {
  let running = await launchApp(testInfo);
  try {
    let { page } = running;
    const originalName = await page.evaluate(async () => {
      const data = await window.desktopApi.getBootstrap();
      await window.desktopApi.updateLotteryPool([1]);
      const result = await window.desktopApi.lotteryDraw('students', 1, 'all');
      if (!result.ok) throw new Error(result.error);
      return data.students[1].name;
    });
    await unlock(page);
    await page.getByTestId('settings-tab-roster').click();
    await page.getByTestId('student-edit-1').click();
    await page.getByTestId('student-id-input').fill('101');
    await page.getByTestId('student-name-input').fill('Edited Student');
    await page.getByTestId('student-gender-input').selectOption('female');
    await page.getByTestId('student-save').click();
    await page.getByTestId('student-id-input').fill('70');
    await page.getByTestId('student-name-input').fill(originalName);
    await page.getByTestId('student-gender-input').selectOption('male');
    await page.getByTestId('student-save').click();
    page.once('dialog', dialog => dialog.dismiss());
    await page.getByTestId('student-delete-4').click();
    await expect(page.getByTestId('student-row-4')).toBeVisible();
    page.once('dialog', dialog => dialog.accept());
    await page.getByTestId('student-delete-3').click();
    await expect(page.getByTestId('student-row-3')).toHaveCount(0);
    await page.getByTestId('student-id-input').fill('2');
    await page.getByTestId('student-name-input').fill('Duplicate ID');
    await page.getByTestId('student-save').click();
    await expect(page.getByTestId('student-form-error')).toContainText('已存在');
    await page.getByLabel('起始日期', { exact: true }).fill('2026-09-07');
    await page.getByLabel('起始学号', { exact: true }).fill('1');
    await page.getByTestId('settings-tab-time').click();
    await page.getByTestId('simulation-enabled').check();
    await page.getByTestId('simulation-datetime').fill('2026-09-07T08:10');
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
    const state = await page.evaluate(() => window.desktopApi.getBootstrap());
    expect(state.students).toHaveLength(40);
    expect(state.students.map(student => student.id)).not.toContain(1);
    expect(state.students.map(student => student.id)).not.toContain(3);
    expect(state.students.filter(student => student.name === originalName)).toHaveLength(2);
    expect(state.lottery.pool).toEqual(state.students.map(student => student.id));
    expect(state.lottery.drawn).toEqual([]);
    expect(state.lottery.history[0].students[0].id).toBe(1);
    await closeSettings(page);
    const draw = await page.evaluate(() => window.desktopApi.lotteryDraw('students', 1, 'female'));
    expect(draw.profile!.history[0].students).toEqual([{ id: 101, name: 'Edited Student', gender: 'female' }]);
    const { dataDir } = running;
    await running.app.close();
    running = await launchApp(testInfo, { dataDir });
    page = running.page;
    const restored = await page.evaluate(() => window.desktopApi.getBootstrap());
    expect(restored.students).toEqual(state.students);
    expect(restored.lottery.drawn).toEqual([101]);
    expect(restored.lottery.history).toHaveLength(2);
    await unlock(page);
    await page.getByTestId('settings-tab-roster').click();
    await expect(page.getByTestId('student-row-101')).toContainText('Edited Student');
    await expect(page.getByTestId('student-row-70')).toContainText(originalName);
  } finally { await running.app.close(); }
});

test('空学生名单重启后不恢复默认40人，仍可添加学生和抽小组', async ({}, testInfo) => {
  let running = await launchApp(testInfo);
  try {
    await running.page.evaluate(async () => {
      await window.desktopApi.verifyPassword('123456');
      const { store } = await window.desktopApi.getBootstrap();
      const result = await window.desktopApi.updateSettings({ ...store.settings, students: [] });
      if (!result.ok) throw new Error(result.error);
    });
    const { dataDir } = running;
    await running.app.close();
    running = await launchApp(testInfo, { dataDir });
    const { page } = running;
    await expect.poll(() => page.evaluate(async () => (await window.desktopApi.getBootstrap()).students.length)).toBe(0);
    await page.getByTestId('lottery-ball').dblclick();
    await expect(page.getByTestId('lottery-draw')).toBeDisabled();
    await page.getByRole('button', { name: '抽学习小组', exact: true }).click();
    await page.getByTestId('lottery-draw').click();
    await expect(page.getByTestId('lottery-result')).toContainText('第');
    await page.getByTestId('lottery-collapse').click();
    await unlock(page);
    await page.getByTestId('settings-tab-roster').click();
    await expect(page.getByTestId('empty-student-roster')).toBeVisible();
    await page.getByTestId('student-id-input').fill('500');
    await page.getByTestId('student-name-input').fill('First Student');
    await page.getByTestId('student-save').click();
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
    expect((await page.evaluate(() => window.desktopApi.getBootstrap())).students).toEqual([
      { id: 500, name: 'First Student', gender: '' },
    ]);
  } finally { await running.app.close(); }
});

test('三分钟会话机制的测试短超时自动锁定', async ({ }, testInfo) => {
  const { app, page } = await launchApp(testInfo, { shortAuth: true });
  try {
    await unlock(page);
    await expect(page.getByTestId('settings-panel')).toBeVisible();
    // 超时后只收回授权（按钮回到未解锁），面板保持打开，避免 U 盘枚举波动时面板闪烁。
    await expect(page.getByTestId('settings-button')).toContainText('设置', { timeout: 6000 });
    await expect(page.getByTestId('settings-button')).not.toContainText('设置已解锁');
    await expect(page.getByTestId('settings-panel')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('U 盘按卷标与序列号登记，匹配插入自动解锁和拔出锁定', async ({ }, testInfo) => {
  const { app, page, fakeUsbFile } = await launchApp(testInfo, { fakeUsb: true });
  try {
    await unlock(page);
    await page.getByTestId('settings-tab-security').click();
    await page.getByLabel('U 盘卷标').fill('CLASS-KEY');
    await page.getByTestId('usb-add').click();
    await expect(page.locator('.form-message')).toContainText('至少填写');
    await page.getByTestId('usb-serial-input').fill('SERIAL-A');
    await page.getByTestId('usb-add').click();
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
    await page.getByRole('button', { name: '立即锁定' }).click();
    await expect(page.getByTestId('settings-panel')).toHaveCount(0);
    // 平时不检测 U 盘；点开设置才触发检测，插入已登记 U 盘可自动解锁。
    fs.writeFileSync(fakeUsbFile, JSON.stringify([{ driveLetter: 'E:', volumeLabel: 'CLASS-KEY', serialNumber: 'SERIAL-A' }]), 'utf8');
    await page.getByTestId('settings-button').click();
    await expect(page.getByTestId('settings-panel')).toBeVisible({ timeout: 12000 });
    // 拔出 U 盘只收回授权，面板保持打开；再次点设置按钮需要重新验证。
    fs.writeFileSync(fakeUsbFile, '[]', 'utf8');
    await expect(page.getByTestId('settings-button')).not.toContainText('设置已解锁', { timeout: 12000 });
    await page.getByRole('button', { name: '关闭设置' }).click();
    await expect(page.getByTestId('settings-panel')).toHaveCount(0);
    await page.getByTestId('settings-button').click();
    await expect(page.getByTestId('password-dialog')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('任意盘符的可移动 U 盘都能登记解锁，本地固定磁盘永不触发解锁', async ({ }, testInfo) => {
  const { app, page, fakeUsbFile } = await launchApp(testInfo, { fakeUsb: true });
  try {
    await unlock(page);
    fs.writeFileSync(fakeUsbFile, JSON.stringify([{ driveLetter: 'D:', volumeLabel: 'LOCAL-DISK', driveType: 'FIXED', capacityBytes: 500000000000 }]), 'utf8');
    await page.getByTestId('settings-tab-security').click();
    await page.getByRole('button', { name: '刷新' }).click();
    await expect(page.getByTestId('usb-debug-panel')).toContainText('本地固定磁盘不可登记');
    await page.getByLabel('U 盘卷标').fill('LOCAL-DISK');
    await page.getByTestId('usb-capacity-input').fill('500GB');
    await page.getByTestId('usb-add').click();
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
    fs.writeFileSync(fakeUsbFile, '[]', 'utf8');
    await page.getByRole('button', { name: '立即锁定' }).click();
    await expect(page.getByTestId('settings-panel')).toHaveCount(0);
    // 固定磁盘即使登记了容量与卷标，也不会触发自动解锁。
    fs.writeFileSync(fakeUsbFile, JSON.stringify([{ driveLetter: 'D:', volumeLabel: 'LOCAL-DISK', driveType: 'FIXED', capacityBytes: 500000000000 }]), 'utf8');
    await page.getByTestId('settings-button').click();
    await expect(page.getByTestId('password-dialog')).toBeVisible();
    await page.waitForTimeout(4000);
    await expect(page.getByTestId('password-dialog')).toBeVisible();

    await page.getByRole('button', { name: '取消' }).click();
    fs.writeFileSync(fakeUsbFile, JSON.stringify([{ driveLetter: 'D:', volumeLabel: 'CLASS-KEY', driveType: 'REMOVABLE', capacityBytes: 15900000000 }]), 'utf8');
    await page.getByTestId('settings-button').click();
    await page.getByTestId('password-input').fill('123456');
    await page.getByTestId('password-submit').click();
    await page.getByTestId('settings-tab-security').click();
    await page.getByRole('button', { name: '刷新' }).click();
    await expect(page.getByTestId('usb-debug-panel')).toContainText('可登记');
    await page.getByLabel('U 盘卷标').fill('CLASS-KEY');
    await page.getByTestId('usb-capacity-input').fill('16GB');
    await page.getByTestId('usb-add').click();
    await page.getByTestId('settings-save').click();
    await expect(page.locator('.save-message')).toHaveText('所有修改已保存');
    // 先拔出再锁定，锁定后插入 U 盘才算重新插入，可自动解锁。
    fs.writeFileSync(fakeUsbFile, '[]', 'utf8');
    await page.waitForTimeout(3000);
    await page.getByRole('button', { name: '立即锁定' }).click();
    await expect(page.getByTestId('settings-panel')).toHaveCount(0);
    fs.writeFileSync(fakeUsbFile, JSON.stringify([{ driveLetter: 'D:', volumeLabel: 'CLASS-KEY', driveType: 'REMOVABLE', capacityBytes: 15900000000 }]), 'utf8');
    await page.getByTestId('settings-button').click();
    await expect(page.getByTestId('settings-panel')).toBeVisible({ timeout: 12000 });
  } finally {
    await app.close();
  }
});
