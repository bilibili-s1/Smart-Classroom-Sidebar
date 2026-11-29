import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import {
  BellRing,
  CalendarDays,
  ChevronUp,
  ClipboardCheck,
  Clock3,
  Dices,
  KeyRound,
  LockKeyhole,
  PanelLeftOpen,
  PanelRightOpen,
  Settings,
  X,
} from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { ToolCard } from './components/ToolCard';
import { ScheduleCard } from './components/ScheduleCard';
import { CurrentCard } from './components/CurrentCard';
import { DutyCard } from './components/DutyCard';
import { NoticeCard } from './components/NoticeCard';
import { CourseDetailDialog } from './components/CourseDetailDialog';
import { SettingsPanel } from './components/SettingsPanel';
import { LotteryBall } from './components/LotteryBall';
import { LotteryWindow } from './components/LotteryWindow';
import { getEffectiveCourseData } from './data';
import {
  dateKey,
  getActiveAnnouncements,
  getClassStatus,
  getCoursesForDate,
  getDutyInfo,
  getEffectiveTimetable,
  getReminder,
  getSimulatedNow,
  pad,
  pruneExpiredOverrides,
  type ClassStatus,
} from './engine';
import type {
  AppLayout,
  AppSettings,
  AppStore,
  AuthState,
  Bootstrap,
  CardLayout,
  CourseOccurrence,
  LotteryFilter,
  LotteryKind,
  LotteryProfile,
  SidebarPosition,
  Student,
  ToolId,
  UsbDrive,
} from './types';
import './styles.css';

const DEFAULT_LAYOUT: AppLayout = {
  position: 'left',
  collapsed: false,
  scheduleView: 'day',
  cards: {
    schedule: { open: true, detached: false, x: 136, y: 96, collapsed: false },
    current: { open: false, detached: false, x: 540, y: 100, collapsed: false },
    duty: { open: false, detached: false, x: 540, y: 160, collapsed: false },
    notices: { open: false, detached: false, x: 540, y: 220, collapsed: false },
    lock: { open: false, detached: false, x: 540, y: 280, collapsed: false },
    lottery: { open: false, detached: false, x: 540, y: 340, collapsed: false },
  },
  lotteryBall: { visible: true, x: -1, y: 140, expanded: false },
};

const CARD_TOOLS: ToolId[] = ['schedule', 'current', 'duty', 'notices'];

const toolMeta = {
  schedule: { title: '课程表', icon: CalendarDays },
  current: { title: '当前 / 下一节', icon: Clock3 },
  duty: { title: '值日班务', icon: ClipboardCheck },
  notices: { title: '班级通知', icon: BellRing },
  lock: { title: '锁定电脑', icon: LockKeyhole },
  lottery: { title: '抽签球', icon: Dices },
};

export default function App() {
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [store, setStore] = useState<AppStore | null>(null);
  const [lotteryProfile, setLotteryProfile] = useState<LotteryProfile | null>(null);
  const [loadError, setLoadError] = useState('');
  const [realNow, setRealNow] = useState(() => new Date());
  const [auth, setAuth] = useState<AuthState>({ unlocked: false, source: 'none' });
  const [usbDrives, setUsbDrives] = useState<UsbDrive[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<CourseOccurrence | null>(null);
  const [reminder, setReminder] = useState<{ key: string; text: string; kind: string } | null>(null);
  const [toast, setToast] = useState('');
  const lastReminder = useRef('');
  const lastNotice = useRef('');
  const ignoreMouse = useRef<boolean | null>(null);
  const capturedPointer = useRef<{ target: Element; id: number } | null>(null);

  function isDragging() {
    const captured = capturedPointer.current;
    return captured?.target.isConnected && captured.target.hasPointerCapture(captured.id);
  }

  function routeMouse(ignore: boolean) {
    if (ignoreMouse.current !== ignore) {
      ignoreMouse.current = ignore;
      void window.desktopApi.setIgnoreMouse(ignore);
    }
  }

  useEffect(() => window.desktopApi.onPointerSample(({ x, y, ignore }) => {
    // Hide/show and layout changes need not generate a renderer mousemove.
    ignoreMouse.current = ignore;
    routeMouse(!isDragging() && !document.elementFromPoint(x, y)?.closest('[data-interactive="true"]'));
  }), []);

  useEffect(() => {
    window.desktopApi.getBootstrap().then((value) => {
      setBootstrap(value);
      setStore(value.store);
      setLotteryProfile(value.lottery);
      setAuth(value.auth);
      setUsbDrives(value.usbDrives);
      if (value.studentError) showToast(`学生名单校验失败：${value.studentError}`);
    }).catch((error) => setLoadError(error.message || '无法读取本地数据'));
    const offAuth = window.desktopApi.onAuthChanged((value) => {
      setAuth(value);
      if (!value.unlocked) setSettingsOpen(false);
      if (value.unlocked && value.source === 'usb') showToast('已识别课堂 U 盘钥匙，设置自动解锁');
      if (!value.unlocked && value.source === 'none') setPasswordOpen(false);
    });
    const offUsb = window.desktopApi.onUsbChanged(setUsbDrives);
    const offLottery = window.desktopApi.onLotteryChanged((value) => setLotteryProfile(value));
    const timer = setInterval(() => setRealNow(new Date()), 1000);
    return () => { offAuth(); offUsb(); offLottery(); clearInterval(timer); };
  }, []);

  const now = store ? getSimulatedNow(store.settings.simulation.enabled, store.settings.simulation.dateTime, realNow) : realNow;
  const effectiveCourses = useMemo(() => bootstrap && store ? getEffectiveCourseData(bootstrap.courses, store.settings) : null, [bootstrap, store?.settings]);
  const effectiveTimetable = useMemo(() => bootstrap && store ? getEffectiveTimetable(bootstrap.timetable, store.settings) : null, [bootstrap, store?.settings]);
  const students = useMemo<Student[]>(() => (store?.settings.students ?? bootstrap?.students ?? []).map((student) => {
    const gender = store?.settings.studentGenders?.[String(student.id)];
    return { ...student, gender: store?.settings.students ? student.gender
      : gender === 'male' || gender === 'female' ? gender : student.gender };
  }).sort((a, b) => a.id - b.id), [bootstrap?.students, store?.settings.students, store?.settings.studentGenders]);
  const dayCourses = useMemo(() => bootstrap && store && effectiveCourses && effectiveTimetable
    ? getCoursesForDate(dateKey(now), effectiveTimetable, effectiveCourses, store.settings.weekParity, store.overrides, now, store.settings.dayOverrides)
    : [], [bootstrap, store, effectiveCourses, effectiveTimetable, dateKey(now), now.getHours(), now.getMinutes()]);
  const duty = store ? getDutyInfo(dateKey(now), now, store.settings.duty, students) : null;
  const activeAnnouncements = store ? getActiveAnnouncements(store.announcements, now) : [];
  const classStatus: ClassStatus = useMemo(() => getClassStatus(dayCourses, now), [dayCourses, now]);

  useEffect(() => {
    if (!store || !bootstrap) return;
    const nextReminder = getReminder(now, dayCourses);
    if (nextReminder && nextReminder.key !== lastReminder.current) {
      lastReminder.current = nextReminder.key;
      setReminder(nextReminder);
      const timer = setTimeout(() => setReminder(null), 2000);
      return () => clearTimeout(timer);
    }
  }, [now.getHours(), now.getMinutes()]);

  // 12:20 地面卫生、17:56 晚自习看班老师等预置提醒：侧边栏收起或收进托盘时也用独立置顶窗口显示。
  useEffect(() => {
    if (!store) return;
    const current = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    for (const item of store.settings.reminders || []) {
      if (!item.enabled || item.time !== current) continue;
      const key = `${item.id}-${dateKey(now)}-${item.time}`;
      if (lastNotice.current === key) continue;
      lastNotice.current = key;
      const text = item.id === 'evening-supervisor' && store.settings.eveningSupervisor
        ? `${item.text}：${store.settings.eveningSupervisor}`
        : item.text;
      setReminder({ key, text, kind: 'bell' });
      void window.desktopApi.showNotice({ title: item.text, text, seconds: 12, tone: 'info' });
    }
  }, [now.getHours(), now.getMinutes(), store?.settings.reminders]);

  // 悬浮层默认不抢焦点，避免点击抽签球时把 PPT 等前台窗口切到后台；打开设置时恢复可聚焦。
  useEffect(() => {
    const needsFocus = settingsOpen || passwordOpen || Boolean(selectedCourse);
    void window.desktopApi.setWindowFocusable(needsFocus);
  }, [settingsOpen, passwordOpen, selectedCourse]);

  function showToast(message: string) {
    setToast(message);
    setTimeout(() => setToast(''), 2600);
  }

  function updateLayout(layout: AppLayout, persist = true) {
    if (!store) return;
    setStore({ ...store, layout });
    if (persist) void window.desktopApi.updateLayout(layout);
  }

  function updateCard(id: ToolId, patch: Partial<CardLayout>, persist = true) {
    if (!store) return;
    updateLayout({ ...store.layout, cards: { ...store.layout.cards, [id]: { ...store.layout.cards[id], ...patch } } }, persist);
  }

  function openTool(id: ToolId, detached: boolean) {
    if (!store) return;
    if (id === 'lock') {
      void beginComputerLock();
      return;
    }
    if (id === 'lottery') {
      updateLayout({ ...store.layout, lotteryBall: { ...store.layout.lotteryBall, visible: true, expanded: detached } });
      return;
    }
    const existing = store.layout.cards[id];
    const offset = Object.values(store.layout.cards).filter((card) => card.open).length * 28;
    updateCard(id, { open: true, detached, collapsed: false, ...(detached && !existing.detached ? { x: Math.min(window.innerWidth - 430, 220 + offset), y: 100 + offset } : {}) });
  }

  async function beginComputerLock() {
    showToast('即将锁定课堂电脑');
    await new Promise((resolve) => setTimeout(resolve, 420));
    const result = await window.desktopApi.startComputerLock();
    if (!result.ok) showToast(`锁定失败：${result.error || '未知错误'}`);
  }

  /** 抽签球单击：返回抽中的学生，供球面直接显示学号与姓名。 */
  async function drawFromBall(): Promise<{ id: number; name: string } | null> {
    const result = await window.desktopApi.lotteryDraw('students', 1, 'all');
    if (!result.ok || !result.profile) {
      showToast(result.error || '抽签失败');
      return null;
    }
    setLotteryProfile(result.profile);
    const entry = result.profile.history[0];
    if (!entry || !entry.students.length) return null;
    return { id: entry.students[0].id, name: entry.students[0].name };
  }

  async function saveSettings(settings: AppSettings, overrides: AppStore['overrides'], announcements: AppStore['announcements'], position: SidebarPosition): Promise<boolean> {
    if (!store) return false;
    const activeOverrides = pruneExpiredOverrides(overrides, now);
    const settingsResult = await window.desktopApi.updateSettings(settings);
    if (!settingsResult.ok) { showToast(settingsResult.error || '设置保存失败'); return false; }
    const dataResult = await window.desktopApi.updateData({ overrides: activeOverrides, announcements });
    if (!dataResult.ok) { showToast(dataResult.error || '课表数据保存失败'); return false; }
    const layout = { ...store.layout, position };
    setStore({ ...store, settings, overrides: activeOverrides, announcements, layout });
    if (settings.students && bootstrap) setBootstrap({ ...bootstrap, studentError: '' });
    await window.desktopApi.updateLayout(layout);
    showToast(settingsResult.warning || '设置与课表数据已保存');
    return true;
  }

  function resetLayout() {
    if (!confirm('确定重置侧边栏位置、所有卡片位置和抽签球位置吗？课程与抽签记录不会改变。')) return;
    updateLayout(structuredClone(DEFAULT_LAYOUT));
    setSettingsOpen(false);
    showToast('布局已恢复默认');
  }

  function openSettings() {
    if (auth.unlocked) setSettingsOpen(true);
    else setPasswordOpen(true);
  }

  function onRestored(restored: AppStore) {
    setStore(restored);
    setSettingsOpen(false);
    void window.desktopApi.getBootstrap().then(value => {
      setBootstrap(value);
      setLotteryProfile(value.lottery);
      showToast('备份已恢复，请重新解锁设置');
    }).catch(error => showToast(`恢复后刷新名单失败：${error.message}`));
  }

  async function drawLottery(kind: LotteryKind, count: number, filter: LotteryFilter): Promise<string | null> {
    const result = await window.desktopApi.lotteryDraw(kind, count, filter);
    if (!result.ok || !result.profile) {
      const message = result.error || '抽签失败';
      showToast(message);
      return message;
    }
    setLotteryProfile(result.profile);
    return null;
  }

  async function updatePool(pool: number[]) {
    const result = await window.desktopApi.updateLotteryPool(pool);
    if (result.profile) setLotteryProfile(result.profile);
  }

  async function updateLotterySettings(settings: LotteryProfile['settings']) {
    const result = await window.desktopApi.updateLotterySettings(settings);
    if (result.profile) setLotteryProfile(result.profile);
  }

  async function resetDrawn() {
    const result = await window.desktopApi.resetLotteryDrawn();
    if (result.profile) setLotteryProfile(result.profile);
    showToast('已重置抽签排除名单');
  }

  async function clearLotteryHistory() {
    const result = await window.desktopApi.clearLotteryHistory();
    if (result.profile) setLotteryProfile(result.profile);
  }

  function handleRootMouseMove(event: MouseEvent<HTMLDivElement>) {
    const interactive = Boolean((event.target as Element).closest('[data-interactive="true"]'));
    routeMouse(!interactive && !isDragging());
  }

  if (loadError) return <div className="fatal-error"><strong>应用启动失败</strong><span>{loadError}</span></div>;
  if (!bootstrap || !store || !effectiveCourses || !lotteryProfile) return <div className="loading-screen"><div className="school-badge">校徽</div><strong>课堂侧边栏正在启动…</strong></div>;

  const openToolIds = CARD_TOOLS.filter((id) => store.layout.cards[id].open);
  const rootStyle = { fontSize: `${store.settings.fontScale * 16}px` };
  const ballX = store.layout.lotteryBall.x < 0 ? window.innerWidth - 126 : store.layout.lotteryBall.x;
  const ballY = store.layout.lotteryBall.y;

  return (
    <div
      className={`app-root theme-${store.settings.theme} position-${store.layout.position} ${bootstrap.testMode ? 'test-mode' : ''}`}
      style={rootStyle}
      onMouseMove={bootstrap.alphaHitTest ? undefined : handleRootMouseMove}
      onGotPointerCapture={event => { capturedPointer.current = { target: event.target as Element, id: event.pointerId }; }}
      onLostPointerCapture={event => { if (capturedPointer.current?.id === event.pointerId) capturedPointer.current = null; }}
      onMouseLeave={bootstrap.alphaHitTest ? undefined : () => { if (!isDragging()) routeMouse(true); }}
    >
      {store.layout.collapsed ? (
        <button className={`expand-sidebar expand-${store.layout.position}`} onClick={() => updateLayout({ ...store.layout, collapsed: false })} data-interactive="true" data-testid="expand-sidebar">
          {store.layout.position === 'top' ? <ChevronUp size={25} /> : store.layout.position === 'left' ? <PanelLeftOpen size={25} /> : <PanelRightOpen size={25} />}<span>展开</span>
        </button>
      ) : (
        <Sidebar
          settings={store.settings}
          layout={store.layout}
          now={now}
          realNow={realNow}
          auth={auth}
          classStatus={classStatus}
          announcementCount={activeAnnouncements.length}
          monitorName={duty?.monitorName || ''}
          noticeTitle={activeAnnouncements[0]?.title || ''}
          onOpenTool={openTool}
          onToggleCollapse={() => updateLayout({ ...store.layout, collapsed: true })}
          onOpenSettings={openSettings}
          onHideToTray={() => void window.desktopApi.hideToTray()}
        />
      )}

      {CARD_TOOLS.filter((id) => store.layout.cards[id].open && (!store.layout.collapsed || store.layout.cards[id].detached)).map((id, dockIndex) => {
        const meta = toolMeta[id];
        const Icon = meta.icon;
        return (
          <ToolCard
            key={id}
            title={meta.title}
            icon={<Icon size={21} />}
            layout={store.layout.cards[id]}
            position={store.layout.position}
            dockIndex={dockIndex}
            sidebarWidth={store.settings.sidebarWidth}
            sidebarHeight={store.settings.sidebarHeight}
            scale={store.settings.cardScale}
            opacity={store.settings.cardOpacity}
            className={`${id}-card ${id === 'schedule' && store.layout.scheduleView === 'week' ? 'week-card' : ''}`}
            onChange={(patch, persist) => updateCard(id, patch, persist)}
            onClose={() => updateCard(id, { open: false })}
          >
            {id === 'schedule' && <ScheduleCard now={now} realNow={realNow} timetable={effectiveTimetable!} courses={effectiveCourses} settings={store.settings} overrides={store.overrides} view={store.layout.scheduleView} onViewChange={(scheduleView) => updateLayout({ ...store.layout, scheduleView })} onOpenCourse={setSelectedCourse} />}
            {id === 'current' && <CurrentCard now={now} timetable={effectiveTimetable!} courses={effectiveCourses} settings={store.settings} overrides={store.overrides} />}
            {id === 'duty' && <DutyCard now={now} settings={store.settings.duty} students={students} />}
            {id === 'notices' && <NoticeCard now={now} announcements={store.announcements} />}
          </ToolCard>
        );
      })}

      {store.layout.lotteryBall.visible && !store.layout.lotteryBall.expanded && (
        <LotteryBall
          x={ballX}
          y={ballY}
          studentIds={students.map(student => student.id)}
          onPosition={(x, y, persist) => updateLayout({ ...store.layout, lotteryBall: { ...store.layout.lotteryBall, x, y, visible: true } }, persist)}
          onDraw={drawFromBall}
          onExpand={() => updateLayout({ ...store.layout, lotteryBall: { ...store.layout.lotteryBall, expanded: true } })}
        />
      )}
      {store.layout.lotteryBall.expanded && (
        <LotteryWindow
          profile={lotteryProfile}
          students={students}
          studentError={bootstrap.studentError}
          onDraw={drawLottery}
          onUpdatePool={updatePool}
          onUpdateSettings={updateLotterySettings}
          onResetDrawn={resetDrawn}
          onClearHistory={clearLotteryHistory}
          onCollapse={() => updateLayout({ ...store.layout, lotteryBall: { ...store.layout.lotteryBall, visible: true, expanded: false } })}
        />
      )}

      {bootstrap.studentError && !store.layout.lotteryBall.expanded && <div className="student-validation-warning" data-interactive="true">学生名单校验失败：{bootstrap.studentError}</div>}
      {!store.layout.collapsed && store.settings.simulation.enabled && <div className="simulation-chip">模拟时间 · {dateKey(now)} {String(now.getHours()).padStart(2, '0')}:{String(now.getMinutes()).padStart(2, '0')}</div>}
      {reminder && <div className={`class-reminder ${reminder.kind}`} data-interactive="true" role="status"><Clock3 size={28} /><strong>{reminder.text}</strong></div>}
      {toast && <div className="global-toast" data-interactive="true">{toast}<button onClick={() => setToast('')}><X size={17} /></button></div>}
      {selectedCourse && <CourseDetailDialog course={selectedCourse} detail={effectiveCourses.courseDetails[selectedCourse.course]} onClose={() => setSelectedCourse(null)} />}
      {passwordOpen && <PasswordDialog onCancel={() => setPasswordOpen(false)} onSuccess={(value) => { setAuth(value); setPasswordOpen(false); setSettingsOpen(true); }} />}
      {settingsOpen && <SettingsPanel store={store} timetable={bootstrap.timetable} courses={bootstrap.courses} students={students} now={now} usbDrives={usbDrives} dataPath={bootstrap.dataPath} onSaved={saveSettings} onClose={() => setSettingsOpen(false)} onLock={async () => { setAuth(await window.desktopApi.lockSettings()); setSettingsOpen(false); }} onResetLayout={resetLayout} onRestored={onRestored} />}
    </div>
  );
}

function PasswordDialog({ onCancel, onSuccess }: { onCancel: () => void; onSuccess: (auth: AuthState) => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // App owns the native focus transition; only focus the DOM input here.
  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setChecking(true);
    const result = await window.desktopApi.verifyPassword(password);
    setChecking(false);
    if (result.ok && result.auth) onSuccess(result.auth);
    else { setError(result.error || '密码错误'); setPassword(''); }
  }
  return (
    <div className="dialog-backdrop" data-interactive="true">
      <form className="password-dialog" onSubmit={submit} data-testid="password-dialog">
        <div className="password-icon"><LockKeyhole size={30} /></div>
        <span className="eyebrow">只读模式</span><h2>解锁教师设置</h2><p>修改课表和系统设置前，请验证密码或使用已登记 U 盘。</p>
        <label><span>设置密码</span><div className="password-input"><KeyRound size={20} /><input ref={inputRef} autoFocus type="password" value={password} onChange={(event) => { setPassword(event.target.value); setError(''); }} placeholder="请输入密码" data-testid="password-input" /></div></label>
        {error && <div className="form-error" data-testid="password-error">{error}</div>}
        <button className="button primary" type="submit" disabled={!password || checking} data-testid="password-submit"><Settings size={20} />{checking ? '正在验证…' : '验证并进入设置'}</button>
        <button className="button text-button" type="button" onClick={onCancel}>取消</button>
      </form>
    </div>
  );
}
