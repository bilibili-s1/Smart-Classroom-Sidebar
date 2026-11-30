// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { bridge, byId, click, el, pointer, render, tick } from './uiHarness';

it('值日时段显示顶部值日栏，离开时段后隐藏', async () => {
  vi.setSystemTime(new Date(2026, 8, 7, 17, 55));
  const { api } = bridge();
  await render();
  await tick(50);
  expect(api.showDutyBar).toHaveBeenCalled();
  const text = String((api.showDutyBar as ReturnType<typeof vi.fn>).mock.calls[0][0].text);
  expect(text).toContain('值日班长');

  api.hideDutyBar.mockClear();
  vi.setSystemTime(new Date(2026, 8, 7, 10, 0));
  await tick(2000);
  expect(api.hideDutyBar).toHaveBeenCalled();
});

it('PPT 正在放映时不弹出上课提示', async () => {
  vi.setSystemTime(new Date(2026, 8, 7, 8, 0));
  const { api } = bridge();
  api.getPptStatus.mockResolvedValue({ presenting: true });
  await render();
  await tick(50);
  expect(api.showQuickToast).not.toHaveBeenCalled();
});

it('上课时弹出上课提示', async () => {
  vi.setSystemTime(new Date(2026, 8, 7, 8, 0));
  const { api } = bridge();
  api.getPptStatus.mockResolvedValue({ presenting: false });
  await render();
  await tick(50);
  const texts = (api.showQuickToast as ReturnType<typeof vi.fn>).mock.calls.map((call) => call[0].text);
  expect(texts).toContain('上课了');
});

it('预备铃弹出准备课本提示', async () => {
  vi.setSystemTime(new Date(2026, 8, 7, 8, 48));
  const { api } = bridge();
  await render();
  await tick(50);
  const texts = (api.showQuickToast as ReturnType<typeof vi.fn>).mock.calls.map((call) => call[0].text);
  expect(texts).toContain('马上要上课了，请准备好课本');
});

it('下课提示带弹出U盘按钮', async () => {
  vi.setSystemTime(new Date(2026, 8, 7, 8, 40));
  const { api } = bridge();
  api.refreshUsb.mockResolvedValue([{ driveLetter: 'E:', volumeLabel: 'CLASS', serialNumber: 'S1' }]);
  await render();
  await tick(50);
  const dismiss = (api.showQuickToast as ReturnType<typeof vi.fn>).mock.calls.at(-1)!;
  expect(dismiss[0].text).toBe('下课了！');
  expect(dismiss[0].actions).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'eject-usb', label: '弹出U盘' }),
  ]));
});

it('收起侧边栏后展开按钮可沿边缘拖动并记住位置', async () => {
  const { api } = bridge();
  await render();
  await click(el('[aria-label="收起侧边栏"]'));
  const button = byId('expand-sidebar');
  pointer(button, 'down');
  pointer(button, 'move', 10, 120);
  pointer(button, 'up', 10, 120);
  expect(api.updateLayout).toHaveBeenCalled();
  expect(api.updateLayout.mock.lastCall![0].expandButton).toMatchObject({ y: expect.any(Number) });
});
