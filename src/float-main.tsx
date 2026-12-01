import { StrictMode, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { CalendarDays, Clock3, Monitor, BellRing, ClipboardCheck, X } from 'lucide-react';
import { getSimulatedNow, getEffectiveTimetable } from './engine';
import { getEffectiveCourseData } from './data';
import { ScheduleCard } from './components/ScheduleCard';
import { CurrentCard } from './components/CurrentCard';
import { NoticeCard } from './components/NoticeCard';
import { DisciplineCard } from './components/DisciplineCard';
import type { Bootstrap, ToolId } from './types';
import './styles.css';

const CARD_META: Record<ToolId, { title: string; icon: ReactNode }> = {
  schedule: { title: '今日课程', icon: <CalendarDays size={26} /> },
  current: { title: '当前 / 下一节', icon: <Clock3 size={26} /> },
  notices: { title: '班级通知', icon: <BellRing size={26} /> },
  discipline: { title: '奖惩', icon: <ClipboardCheck size={26} /> },
  duty: { title: '值日班务', icon: <ClipboardCheck size={26} /> },
  lock: { title: '锁定电脑', icon: <ClipboardCheck size={26} /> },
  lottery: { title: '抽签', icon: <ClipboardCheck size={26} /> },
};

/** 桌面层浮窗：独立透明窗口，不随主窗口（侧边栏与置顶浮窗）的层级变化。 */
function FloatWindow() {
  const cardId = useMemo(() => (new URLSearchParams(window.location.search).get('card') || '') as ToolId, []);
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [realNow, setRealNow] = useState(() => new Date());

  useEffect(() => {
    void window.desktopApi.getBootstrap().then(setBootstrap);
    const timer = setInterval(() => setRealNow(new Date()), 1000);
    const offLayout = window.desktopApi.onLayoutChanged((layout) => {
      const card = layout.cards[cardId];
      if (!card || !card.open || card.windowLevel !== 'desktop') window.close();
    });
    return () => { clearInterval(timer); offLayout(); };
  }, [cardId]);

  if (!bootstrap) return <div className="loading-screen"><strong>正在加载浮窗…</strong></div>;
  const store = bootstrap.store;
  const card = store.layout.cards[cardId];
  if (!card) return <div className="loading-screen"><strong>浮窗配置不存在</strong></div>;
  const now = getSimulatedNow(store.settings.simulation.enabled, store.settings.simulation.dateTime, realNow);
  const effectiveTimetable = getEffectiveTimetable(bootstrap.timetable, store.settings);
  const effectiveCourses = getEffectiveCourseData(bootstrap.courses, store.settings);
  const meta = CARD_META[cardId];

  function updateCard(patch: Partial<typeof card>) {
    const next = { ...store.layout, cards: { ...store.layout.cards, [cardId]: { ...card, ...patch } } };
    void window.desktopApi.updateLayout(next);
  }

  let body: ReactNode = null;
  if (cardId === 'schedule') {
    body = <ScheduleCard now={now} realNow={realNow} timetable={effectiveTimetable} courses={effectiveCourses}
      settings={store.settings} overrides={store.overrides} view={store.layout.scheduleView}
      onViewChange={(scheduleView) => void window.desktopApi.updateLayout({ ...store.layout, scheduleView })}
      onOpenCourse={() => undefined} />;
  } else if (cardId === 'current') {
    body = <CurrentCard now={now} timetable={effectiveTimetable} courses={effectiveCourses} settings={store.settings} overrides={store.overrides} />;
  } else if (cardId === 'notices') {
    body = <NoticeCard now={now} announcements={store.announcements} />;
  } else if (cardId === 'discipline') {
    body = <DisciplineCard
      settings={{ rewardItems: store.settings.rewardItems || [], punishmentItems: store.settings.punishmentItems || [] }}
      students={bootstrap.students} records={store.discipline || []} auth={bootstrap.auth}
      onCreate={(record) => {
        const next = [record, ...(store.discipline || [])];
        void window.desktopApi.updateData({ overrides: store.overrides, announcements: store.announcements, discipline: next });
      }}
      onDelete={(recordId) => {
        void window.desktopApi.updateData({ overrides: store.overrides, announcements: store.announcements,
          discipline: (store.discipline || []).filter((item) => item.id !== recordId) });
      }}
      onUpdateItems={(itemKind, updatedItems) => {
        const field = itemKind === 'reward' ? 'rewardItems' : 'punishmentItems';
        void window.desktopApi.updateSettings({ ...store.settings, [field]: updatedItems });
      }}
    />;
  }

  return (
    <div className={`float-window theme-${store.settings.theme}`} data-testid={`float-window-${cardId}`}>
      <section className="tool-card is-detached float-card" data-interactive="true">
        <header className="card-header">
          <div className="card-drag-handle can-drag"><span className="card-title-icon">{meta.icon}</span><h2>{meta.title}</h2><span className="floating-badge">桌面层</span></div>
          <div className="card-actions">
            <button className="icon-button small" onClick={() => updateCard({ windowLevel: 'top' })} aria-label="切换为置顶浮窗"
              title="当前桌面层：点此切回置顶浮窗（回到侧边栏所在窗口）" data-testid={`float-layer-${cardId}`}><Monitor size={18} /></button>
            <button className="icon-button small close-button" onClick={() => updateCard({ open: false })} aria-label={`关闭${meta.title}`}><X size={20} /></button>
          </div>
        </header>
        <div className="card-body">{body}</div>
      </section>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <FloatWindow />
  </StrictMode>,
);
