import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  CircleHelp,
  Dices,
  Group,
  History,
  RotateCcw,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import type { LotteryFilter, LotteryKind, LotteryProfile, Student } from '../types';

interface Props {
  profile: LotteryProfile;
  students: Student[];
  studentError: string;
  onDraw: (kind: LotteryKind, count: number, filter: LotteryFilter) => Promise<string | null>;
  onUpdatePool: (pool: number[]) => Promise<void>;
  onUpdateSettings: (settings: LotteryProfile['settings']) => Promise<void>;
  onResetDrawn: () => Promise<void>;
  onClearHistory: () => Promise<void>;
  onCollapse: () => void;
}

export function LotteryWindow({ profile, students, studentError, onDraw, onUpdatePool, onUpdateSettings, onResetDrawn, onClearHistory, onCollapse }: Props) {
  const [kind, setKind] = useState<LotteryKind>('students');
  const [count, setCount] = useState(1);
  const [filter, setFilter] = useState<LotteryFilter>('all');
  const [poolFilter, setPoolFilter] = useState<LotteryFilter>('all');
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState('');
  const [showHistory, setShowHistory] = useState(true);
  const maleCount = students.filter((student) => student.gender === 'male').length;
  const femaleCount = students.filter((student) => student.gender === 'female').length;
  const hasAnyGender = maleCount + femaleCount > 0;
  const selectedSet = useMemo(() => new Set(profile.pool), [profile.pool]);
  const visibleStudents = students.filter((student) => poolFilter === 'all' || student.gender === poolFilter);
  const currentResult = profile.history.find((entry) => entry.kind === kind);
  const maxCount = kind === 'students' ? Math.max(1, students.length) : 8;

  async function draw() {
    setDrawing(true);
    setError('');
    const message = await onDraw(kind, Math.max(1, Math.min(maxCount, count)), filter);
    if (message) setError(message);
    setDrawing(false);
  }

  function changeKind(next: LotteryKind) {
    setKind(next);
    setCount(1);
    setError('');
  }

  async function toggleStudent(id: number) {
    const next = selectedSet.has(id) ? profile.pool.filter((item) => item !== id) : [...profile.pool, id].sort((a, b) => a - b);
    await onUpdatePool(next);
  }

  return (
    <div className="lottery-window-backdrop" data-interactive="true">
      <section className="lottery-window lottery-ref-style" role="dialog" aria-modal="true" aria-label="抽签球完整窗口" data-testid="lottery-window">
        <header className="lottery-window-header">
          <div className="lottery-heading">
            <span className="lottery-logo"><Dices size={27} /></span>
            <div><span className="eyebrow">课堂随机点名</span><h2>抽签球</h2></div>
          </div>
          <div className="lottery-profile-status">
            <strong>{profile.storage === 'usb' ? 'U 盘专属档案' : '本机默认档案'}</strong>
            <span>{profile.storage === 'usb' ? `${profile.binding?.volumeLabel || ''} · 序列号 ${profile.binding?.serialNumber || ''}` : '未使用已登记 U 盘档案'}</span>
          </div>
          <button className="button primary collapse-ball-button" onClick={onCollapse} data-testid="lottery-collapse"><CircleHelp size={19} />收回为球</button>
          <button className="icon-button" onClick={onCollapse} aria-label="收回抽签球"><X size={24} /></button>
        </header>

        <div className="lottery-body">
          <div className="lottery-main">
            {studentError && <div className="student-error"><CircleHelp size={19} /><strong>学生名单校验失败：</strong>{studentError}</div>}
            <div className="lottery-controls">
              <div className="lottery-tabs">
                <button className={kind === 'students' ? 'active' : ''} onClick={() => changeKind('students')}><UsersRound size={21} />抽学生</button>
                <button className={kind === 'groups' ? 'active' : ''} onClick={() => changeKind('groups')}><Group size={21} />抽学习小组</button>
              </div>
              <div className="count-control">
                <span>{kind === 'students' ? '抽取人数' : '抽取组数'}</span>
                <div><button onClick={() => setCount(Math.max(1, count - 1))}>−</button><input type="number" min={1} max={maxCount} value={count} onChange={(event) => setCount(Math.max(1, Math.min(maxCount, Number(event.target.value) || 1)))} data-testid="lottery-count" /><button onClick={() => setCount(Math.min(maxCount, count + 1))}>＋</button></div>
              </div>
              {kind === 'students' && (
                <div className="gender-filter">
                  <span>抽取范围</span>
                  <div>
                    <button className={filter === 'all' ? 'selected' : ''} onClick={() => setFilter('all')}>全部</button>
                    <button className={filter === 'male' ? 'selected' : ''} disabled={maleCount === 0} onClick={() => setFilter('male')}>只抽男生</button>
                    <button className={filter === 'female' ? 'selected' : ''} disabled={femaleCount === 0} onClick={() => setFilter('female')}>只抽女生</button>
                  </div>
                  {!hasAnyGender && <small data-testid="gender-hint">请先在设置中补充性别</small>}
                </div>
              )}
              <button className="lottery-draw-button" onClick={draw} disabled={drawing || (kind === 'students' && (Boolean(studentError) || !students.length))} data-testid="lottery-draw"><Dices size={26} />{drawing ? '正在抽取…' : kind === 'students' ? '开始抽学生' : '开始抽小组'}</button>
              {kind === 'students' && !students.length && !studentError && <p className="muted-text">暂无学生，请先在名单设置中添加学生。</p>}
            </div>

            {error && <div className="lottery-alert" data-testid="lottery-error"><CircleHelp size={18} />{error}</div>}

            <div className={`lottery-result-stage ${drawing ? 'is-drawing' : ''}`} data-testid="lottery-result">
              {currentResult ? (
                <>
                  <span className="result-caption">{new Date(currentResult.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} · {currentResult.kind === 'students' ? `抽中 ${currentResult.students.length} 人` : `抽中 ${currentResult.groups.length} 组`}</span>
                  {currentResult.kind === 'students' ? (
                    <div className={`result-students ${currentResult.students.length > 8 ? 'many' : ''}`}>
                      {currentResult.students.map((student, index) => <div className="result-student" key={`${student.id}-${index}`}><b>{String(student.id).padStart(2, '0')}</b><strong>{student.name}</strong></div>)}
                    </div>
                  ) : <div className="result-groups">{currentResult.groups.map((group) => <div key={group}><span>第</span><strong>{group}</strong><span>组</span></div>)}</div>}
                </>
              ) : <div className="result-placeholder"><Dices size={50} /><strong>准备就绪</strong><span>点击上方按钮开始课堂随机点名</span></div>}
            </div>

            <div className="lottery-rules">
              <label><input type="checkbox" checked={profile.settings.excludeDrawn} onChange={(event) => void onUpdateSettings({ ...profile.settings, excludeDrawn: event.target.checked })} /><span><strong>抽过的人暂时排除</strong><small>默认开启；全部抽完后可重置</small></span></label>
              <label><input type="checkbox" checked={profile.settings.allowRepeat} onChange={(event) => void onUpdateSettings({ ...profile.settings, allowRepeat: event.target.checked })} /><span><strong>允许重复抽取</strong><small>开启后不限制已抽过的人</small></span></label>
              <div className="drawn-progress"><span>已抽 {profile.drawn.length} / {profile.pool.length}</span><button onClick={() => void onResetDrawn()} disabled={!profile.drawn.length}><RotateCcw size={16} />重置已抽</button></div>
            </div>

            <div className="pool-panel">
              <header><div><h3><UserRound size={19} />自定义人选池</h3><p>勾选参与抽签的学生，配置自动保存到当前档案。</p></div><div className="pool-actions"><button onClick={() => void onUpdatePool(students.map((student) => student.id))}>全选</button><button onClick={() => void onUpdatePool(students.filter((student) => !selectedSet.has(student.id)).map((student) => student.id))}>反选</button><select value={poolFilter} onChange={(event) => setPoolFilter(event.target.value as LotteryFilter)} aria-label="按性别筛选人选池"><option value="all">全部性别</option><option value="male" disabled={maleCount === 0}>男生</option><option value="female" disabled={femaleCount === 0}>女生</option></select></div></header>
              <div className="student-pool">
                {visibleStudents.map((student) => <button key={student.id} className={selectedSet.has(student.id) ? 'selected' : ''} onClick={() => void toggleStudent(student.id)}><span className="pool-id">{student.id}</span><span className="pool-name">{student.name}</span>{student.gender && <em>{student.gender === 'male' ? '男' : '女'}</em>}{selectedSet.has(student.id) && <Check className="pool-check" size={15} />}</button>)}
              </div>
            </div>
          </div>

          <aside className={`lottery-history ${showHistory ? '' : 'collapsed'}`}>
            <button className="history-heading" onClick={() => setShowHistory(!showHistory)}><History size={20} /><strong>本次会话记录</strong><span>{profile.history.length}</span><ChevronDown size={17} /></button>
            {showHistory && <>
              <div className="history-list">
                {profile.history.map((entry) => <article key={entry.id}><header><span>{new Date(entry.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span><em>{entry.kind === 'students' ? '学生' : '小组'}</em></header>{entry.kind === 'students' ? entry.students.map((student) => <p key={student.id}><b>{student.id}</b>{student.name}</p>) : <p><b>组</b>{entry.groups.join('、')}</p>}</article>)}
                {!profile.history.length && <div className="history-empty">本次会话还没有抽取记录</div>}
              </div>
              <button className="button secondary clear-history" onClick={() => confirm('确定清空本次抽签历史吗？已抽名单不会自动重置。') && void onClearHistory()} disabled={!profile.history.length}>清空记录</button>
            </>}
          </aside>
        </div>
        <footer className="lottery-footer">
          <span><Dices size={15} />档案保存在当前 U 盘或本机数据目录，可随设置备份一起导出</span>
          <span>{profile.location}</span>
        </footer>
      </section>
    </div>
  );
}
