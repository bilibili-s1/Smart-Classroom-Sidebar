// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { bridge, button, byId, click, el, fill, fixture, pointer, render, tap, tick } from './uiHarness';

it('distinguishes dragging, a quick draw, and double tapping to expand', async () => {
  const data = fixture();
  const { api } = bridge(data);
  api.lotteryDraw.mockResolvedValue({ ok: true, profile: { ...data.lottery, history: [{
    id: 'draw', kind: 'students', at: new Date().toISOString(), students: [data.students[1]], groups: [],
  }] } });
  await render();
  const ball = byId('lottery-ball');
  pointer(ball, 'down');
  pointer(ball, 'move', -1000, -1000);
  pointer(ball, 'up');
  expect(api.updateLayout.mock.lastCall![0].lotteryBall).toMatchObject({ x: 8, y: 8 });
  expect(api.lotteryDraw).not.toHaveBeenCalled();
  pointer(ball, 'down');
  pointer(ball, 'move', 50, 60);
  pointer(ball, 'cancel');
  await tick(300);
  expect(api.lotteryDraw).not.toHaveBeenCalled();
  tap(ball);
  await tick(300);
  expect(ball.dataset.phase).toBe('rolling');
  expect(api.lotteryDraw).toHaveBeenCalledWith('students', 1, 'all');
  await tick(1000);
  expect(byId('lottery-ball-result').textContent).toBe('2号 同学2');
  await tick(10000);
  expect(ball.dataset.phase).toBe('idle');
  api.lotteryDraw.mockResolvedValue({ ok: false, error: 'Pool empty' });
  tap(ball);
  await tick(1300);
  expect(ball.dataset.phase).toBe('idle');
  expect(el('.global-toast').textContent).toContain('Pool empty');
  tap(ball);
  tap(ball);
  await tick(300);
  expect(byId('lottery-window')).toBeTruthy();
  expect(api.lotteryDraw).toHaveBeenCalledTimes(2);
  await click(byId('lottery-collapse'));
  expect(byId('lottery-ball').dataset.phase).toBe('idle');
});

it('edits the candidate pool and draw rules; displays bridge results and history by draw type', async () => {
  const data = fixture();
  data.store.settings.studentGenders = { '1': 'female', '2': 'male' };
  let profile = data.lottery;
  const { api, lottery } = bridge(data);
  api.updateLotteryPool.mockImplementation(async pool => ({ ok: true, profile: profile = { ...profile, pool } }));
  api.updateLotterySettings.mockImplementation(async settings => ({ ok: true, profile: profile = { ...profile, settings } }));
  api.lotteryDraw.mockImplementation(async kind => ({ ok: true, profile: profile = {
    ...profile, drawn: [1], history: [{
      id: kind, kind, at: new Date().toISOString(),
      students: kind === 'students' ? [data.students[0]] : [], groups: kind === 'groups' ? [3] : [],
    }, ...profile.history],
  } }));
  api.resetLotteryDrawn.mockImplementation(async () => ({ ok: true, profile: profile = { ...profile, drawn: [] } }));
  api.clearLotteryHistory.mockImplementation(async () => ({ ok: true, profile: profile = { ...profile, history: [] } }));
  await render();
  tap(byId('lottery-ball')); tap(byId('lottery-ball'));
  await fill(el('[aria-label="按性别筛选人选池"]'), 'female');
  expect(document.querySelectorAll('.student-pool button')).toHaveLength(1);
  await click(el('.student-pool button'));
  expect(api.updateLotteryPool).toHaveBeenLastCalledWith([2, 3]);
  await click(button('反选'));
  expect(api.updateLotteryPool).toHaveBeenLastCalledWith([1]);
  await click(button('全选'));
  await click(el('.lottery-rules input'));
  expect(api.updateLotterySettings).toHaveBeenCalledWith({ allowRepeat: false, excludeDrawn: false });
  await click(button('只抽女生'));
  await click(byId('lottery-draw'));
  expect(api.lotteryDraw).toHaveBeenLastCalledWith('students', 1, 'female');
  expect(byId('lottery-result').textContent).toContain('同学1');
  await click(button('抽学习小组'));
  await fill(byId('lottery-count'), '10');
  expect((byId('lottery-count') as HTMLInputElement).value).toBe('8');
  await fill(byId('lottery-count'), '1');
  api.lotteryDraw.mockResolvedValueOnce({ ok: false, error: 'Try again' });
  await click(byId('lottery-draw'));
  expect(byId('lottery-error').textContent).toContain('Try again');
  await click(byId('lottery-draw'));
  expect(byId('lottery-result').textContent).toContain('第3组');
  expect(document.querySelectorAll('.history-list article')).toHaveLength(2);
  await click(button('重置已抽'));
  expect(button('重置已抽').disabled).toBe(true);
  await click(el('.history-heading'));
  expect(document.querySelector('.history-list')).toBeNull();
  await click(el('.history-heading'));
  vi.stubGlobal('confirm', () => true);
  await click(button('清空记录'));
  expect(el('.history-empty')).toBeTruthy();
  lottery.emit({ ...profile, storage: 'usb', binding: { serialNumber: 'fixture-key', volumeLabel: 'CLASS' } });
  expect(el('.lottery-profile-status').textContent).toContain('fixture-key');
});

it('uses actual non-contiguous IDs for rolling and limits draw counts to current roster size', async ({ onTestFinished }) => {
  const data = fixture();
  data.store.settings.students = [{ id: 70, name: 'A', gender: 'female' }, { id: 99, name: 'B', gender: '' }];
  const { api } = bridge(data);
  api.lotteryDraw.mockResolvedValue({ ok: true, profile: { ...data.lottery, pool: [70, 99], history: [{
    id: 'new', kind: 'students', at: new Date().toISOString(), students: [data.store.settings.students[0]], groups: [],
  }] } });
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
  onTestFinished(() => random.mockRestore());
  await render();
  tap(byId('lottery-ball'));
  await tick(370);
  expect(byId('lottery-rolling').textContent).toBe('99');
  await tick(1000);
  expect(byId('lottery-ball-result').textContent).toBe('70号 A');
  tap(byId('lottery-ball')); tap(byId('lottery-ball'));
  await fill(byId('lottery-count'), '999');
  expect((byId('lottery-count') as HTMLInputElement).value).toBe('2');
  await click(button('只抽女生'));
  await click(byId('lottery-draw'));
  expect(api.lotteryDraw).toHaveBeenLastCalledWith('students', 2, 'female');
});

it('empty rosters do not roll fictitious IDs or allow student draws, but still allow group draws', async () => {
  const data = fixture();
  data.store.settings.students = [];
  const { api } = bridge(data);
  api.lotteryDraw.mockResolvedValue({ ok: false, error: '学生名单为空' });
  await render();
  tap(byId('lottery-ball'));
  await tick(300);
  expect(byId('lottery-ball').dataset.phase).toBe('idle');
  expect(document.querySelector('[data-testid="lottery-rolling"]')).toBeNull();
  expect(el('.global-toast').textContent).toContain('学生名单为空');
  tap(byId('lottery-ball')); tap(byId('lottery-ball'));
  expect((byId('lottery-draw') as HTMLButtonElement).disabled).toBe(true);
  expect(el('.lottery-controls').textContent).toContain('暂无学生');
  await click(button('抽学习小组'));
  expect((byId('lottery-draw') as HTMLButtonElement).disabled).toBe(false);
  await click(byId('lottery-draw'));
  expect(api.lotteryDraw).toHaveBeenLastCalledWith('groups', 1, 'all');
});
