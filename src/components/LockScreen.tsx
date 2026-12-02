import { useEffect, useMemo, useState } from 'react';
import { BookOpen, CalendarDays, ChevronDown, ChevronUp, Clock3, MapPin, PackageCheck, ShieldAlert, ShieldCheck, UnlockKeyhole } from 'lucide-react';
import { LockKeypad } from './LockKeypad';
import { getEffectiveCourseData, getLessonDetail } from '../data';
import { DAY_NAMES, dateKey, formatClock, formatDuration, getCoursesForDate, getEffectiveTimetable, getSimulatedNow } from '../engine';
import type { Bootstrap, LockBackground, LockStatus } from '../types';

export function LockScreen() {
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [background, setBackground] = useState<LockBackground>({ dataUrl: null, source: '' });
  const [lockStatus, setLockStatus] = useState<LockStatus | null>(null);
  const [realNow, setRealNow] = useState(() => new Date());
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [keypadVisible, setKeypadVisible] = useState(true);

  useEffect(() => {
    Promise.all([window.desktopApi.getBootstrap(), window.desktopApi.getLockBackground(), window.desktopApi.getLockStatus()])
      .then(([data, image, status]) => { setBootstrap(data); setBackground(image); setLockStatus(status); })
      .catch((reason) => setError(reason.message || '锁定数据加载失败'));
    const timer = setInterval(() => setRealNow(new Date()), 1000);
    const off = window.desktopApi.onLockChanged(setLockStatus);
    return () => { clearInterval(timer); off(); };
  }, []);

  // 实体键盘组合键仍可作为应急手段，但界面不显示、不提示。
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey && event.shiftKey && event.altKey && event.code === 'KeyB') {
        event.preventDefault();
        void window.desktopApi.forceUnlockComputer();
        return;
      }
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        void submitPassword();
        return;
      }
      if (event.key === 'Backspace') {
        event.preventDefault();
        setPassword((value) => value.slice(0, -1));
        return;
      }
      if (event.key.length === 1) {
        event.preventDefault();
        setPassword((value) => value + event.key);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const options = bootstrap?.store.settings.lockOptions;

  const now = bootstrap ? getSimulatedNow(bootstrap.store.settings.simulation.enabled, bootstrap.store.settings.simulation.dateTime, realNow) : realNow;
  const nextCourse = useMemo(() => {
    if (!bootstrap) return null;
    const effective = getEffectiveCourseData(bootstrap.courses, bootstrap.store.settings);
    const timetable = getEffectiveTimetable(bootstrap.timetable, bootstrap.store.settings);
    const courses = getCoursesForDate(dateKey(now), timetable, effective, bootstrap.store.settings.weekParity, bootstrap.store.overrides, now, bootstrap.store.settings.dayOverrides);
    return courses.find((course) => course.startAt > now) || null;
  }, [bootstrap, now]);
  const detail = nextCourse && bootstrap
    ? (getLessonDetail(bootstrap.store.settings, nextCourse) ?? getEffectiveCourseData(bootstrap.courses, bootstrap.store.settings).courseDetails[nextCourse.course])
    : undefined;

  async function submitPassword() {
    if (!password || unlocking) return;
    setUnlocking(true);
    const result = await window.desktopApi.unlockComputerWithPassword(password);
    setUnlocking(false);
    if (!result.ok) {
      setError(result.error || '密码错误，请重试');
      setPassword('');
    }
  }

  const showNextCourse = options?.showNextCourse !== false;
  const showHookStatus = options?.showHookStatus !== false;

  return (
    <main className={`lock-screen ${background.dataUrl ? 'has-background' : 'gradient-background'}`} style={background.dataUrl ? { backgroundImage: `url(${background.dataUrl})` } : undefined}>
      <div className="lock-overlay" />
      <header className="lock-header">
        <div className="lock-school"><div className="school-badge">{bootstrap?.store.settings.badgeText || '校徽'}</div><div><strong>{bootstrap?.store.settings.schoolName || '无锡市第一中学'}</strong><span>课堂电脑临时锁定</span></div></div>
        {showHookStatus && (
          <div className="lock-security"><ShieldCheck size={20} /><span>模拟锁屏 · 非系统级安全桌面</span></div>
        )}
      </header>
      <section className="lock-main">
        <div className="lock-time-panel">
          <span className="lock-date">{now.getFullYear()}年{now.getMonth() + 1}月{now.getDate()}日 · {DAY_NAMES[now.getDay()]}</span>
          <strong className="lock-clock">{formatClock(now)}</strong>
          <div className="lock-welcome"><CalendarDays size={20} /><span>{options?.displayText || '请勿随意操作教学电脑'}</span></div>
        </div>
        {showNextCourse && (
          <div className="lock-next-card">
            <span className="eyebrow">下节课信息</span>
            {nextCourse ? (
              <>
                <div className="lock-course-heading"><h1>{nextCourse.course}</h1><span>{nextCourse.start} - {nextCourse.end}</span></div>
                <div className="lock-countdown"><Clock3 size={23} /><span>距上课还有</span><strong>{formatDuration(nextCourse.startAt.getTime() - now.getTime())}</strong></div>
                <div className="lock-details">
                  <div><MapPin size={21} /><span>地点</span><strong>{detail?.location || '未设置'}</strong></div>
                  <div><PackageCheck size={21} /><span>准备物品</span><strong>{detail?.supplies || '未设置'}</strong></div>
                </div>
              </>
            ) : (
              <div className="lock-no-course"><BookOpen size={31} /><strong>今日课程已结束</strong><span>可以安心离开教室，请记得关闭设备电源</span></div>
            )}
          </div>
        )}
        <div className="lock-unlock-card">
          <div className="lock-unlock-title"><UnlockKeyhole size={26} /><div><strong>教师解锁</strong><span>输入设置密码或插入已登记 U 盘</span></div></div>
          <div className="lock-password-display" data-testid="lock-password-display" aria-label="已输入密码位数">
            {password.length ? '•'.repeat(password.length) : <span className="lock-password-placeholder">请使用下方键盘输入密码</span>}
          </div>
          {error && <div className="lock-error" data-testid="lock-error">{error}</div>}
          <div className="lock-keypad-head">
            <button className="lock-keypad-toggle" onClick={() => setKeypadVisible((value) => !value)} data-testid="lock-keypad-toggle">
              {keypadVisible ? <ChevronDown size={20} /> : <ChevronUp size={20} />}
              {keypadVisible ? '收起键盘' : '展开键盘'}
            </button>
          </div>
          {keypadVisible && <LockKeypad value={password} onChange={(value) => { setPassword(value); setError(''); }} onSubmit={() => void submitPassword()} disabled={unlocking} />}
          <p className="lock-usb-hint">已登记的 U 盘插入后会自动解锁，拔出不会重新锁定。</p>
        </div>
      </section>
      {showHookStatus && (
        <footer className="lock-footer">
          <div className={`hook-status ${lockStatus?.hookActive ? 'active' : 'degraded'}`}>
            {lockStatus?.hookActive ? <ShieldCheck size={17} /> : <ShieldAlert size={17} />}
            <span>{lockStatus?.hookMessage || '正在初始化键盘拦截…'}</span>
          </div>
          <p>此功能用于课堂防误操作，不是 Windows 安全锁屏；Ctrl+Alt+Del 无法被普通应用拦截，任务管理器结束进程也无法完全阻止。</p>
        </footer>
      )}
    </main>
  );
}
