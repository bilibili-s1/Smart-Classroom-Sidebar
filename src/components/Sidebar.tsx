import { useRef, type PointerEvent } from 'react';
import {
  BellRing,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Dices,
  LockKeyhole,
  Minimize2,
  Settings,
  UnlockKeyhole,
} from 'lucide-react';
import type { AppLayout, AppSettings, AuthState, ToolId } from '../types';
import { formatClock } from '../engine';

/** 侧边栏狭窄，倒计时用紧凑文案：天 / 时分。 */
function compactDuration(milliseconds: number): string {
  const minutes = Math.max(0, Math.floor(milliseconds / 60000));
  const days = Math.floor(minutes / 1440);
  if (days > 0) return `${days} 天`;
  const hours = Math.floor((minutes % 1440) / 60);
  if (hours > 0) return `${hours} 小时`;
  return `${minutes % 60} 分`;
}

interface SidebarProps {
  settings: AppSettings;
  layout: AppLayout;
  now: Date;
  auth: AuthState;
  classStatus: 'rest' | 'soon' | 'class';
  announcementCount: number;
  monitorName: string;
  noticeTitle: string;
  onOpenTool: (id: ToolId, detached: boolean) => void;
  onToggleCollapse: () => void;
  onOpenSettings: () => void;
  onHideToTray: () => void;
}

const tools = [
  { id: 'schedule' as const, label: '今日课程', icon: CalendarDays },
  { id: 'current' as const, label: '当前 / 下一节', icon: Clock3 },
  { id: 'duty' as const, label: '值日班务', icon: ClipboardCheck },
  { id: 'notices' as const, label: '班级通知', icon: BellRing },
  { id: 'lottery' as const, label: '抽签球', icon: Dices },
  { id: 'lock' as const, label: '锁定电脑', icon: LockKeyhole },
];

export function Sidebar({ settings, layout, now, auth, classStatus, announcementCount, monitorName, noticeTitle, onOpenTool, onToggleCollapse, onOpenSettings, onHideToTray }: SidebarProps) {
  const tapRef = useRef<Record<string, { time: number; timer?: ReturnType<typeof setTimeout>; x: number; y: number }>>({});

  function pointerDown(event: PointerEvent<HTMLButtonElement>, id: ToolId) {
    const current = tapRef.current[id] || { time: 0, x: 0, y: 0 };
    current.x = event.clientX;
    current.y = event.clientY;
    tapRef.current[id] = current;
  }

  function pointerUp(event: PointerEvent<HTMLButtonElement>, id: ToolId) {
    if (event.button !== 0) return;
    const current = tapRef.current[id] || { time: 0, x: event.clientX, y: event.clientY };
    if (Math.hypot(event.clientX - current.x, event.clientY - current.y) > 12) return;
    if (id === 'lock') {
      onOpenTool(id, false);
      return;
    }
    const timestamp = Date.now();
    if (current.timer && timestamp - current.time < 340) {
      clearTimeout(current.timer);
      tapRef.current[id] = { time: 0, x: event.clientX, y: event.clientY };
      onOpenTool(id, true);
      return;
    }
    const timer = setTimeout(() => {
      onOpenTool(id, false);
      tapRef.current[id] = { time: 0, x: event.clientX, y: event.clientY };
    }, 280);
    tapRef.current[id] = { time: timestamp, timer, x: event.clientX, y: event.clientY };
  }

  const CollapseIcon = layout.position === 'left' ? ChevronLeft : layout.position === 'right' ? ChevronRight : ChevronDown;
  const statusLabel = classStatus === 'class' ? '上课' : classStatus === 'soon' ? '' : '下课';
  const nextCountdown = (settings.countdowns || [])
    .filter((item) => item.showCountdown && new Date(item.target).getTime() > now.getTime())
    .sort((a, b) => new Date(a.target).getTime() - new Date(b.target).getTime())[0];

  return (
    <aside
      className={`sidebar sidebar-${layout.position}`}
      style={layout.position === 'top' ? { height: settings.sidebarHeight } : { width: settings.sidebarWidth }}
      data-interactive="true"
      data-testid="sidebar"
    >
      <div className="school-brand">
        {settings.statusIndicatorVisible ? (
          <div className={`class-status status-${classStatus}`} data-testid="class-status" data-status={classStatus} aria-label={classStatus === 'soon' ? '即将上课' : statusLabel}>
            <span className="class-status-dot">{statusLabel}</span>
          </div>
        ) : (
          <div className="school-badge" aria-label="校徽占位">{settings.badgeText || '校徽'}</div>
        )}
        <div className="school-copy">
          <strong>{settings.schoolShortName}</strong>
          <span>课堂助手</span>
        </div>
      </div>
      {settings.classInfoBarVisible && (
        <div className="sidebar-info" data-testid="sidebar-info">
          <div className="sidebar-info-row"><span>值日班长</span><strong>{monitorName || '待定'}</strong></div>
          <div className="sidebar-info-row"><span>公告</span><strong>{noticeTitle || '暂无公告'}</strong></div>
        </div>
      )}
      <nav className="tool-nav" aria-label="课堂工具">
        {tools.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={`tool-button ${layout.cards[id].open || (id === 'lottery' && layout.lotteryBall.visible) ? 'is-active' : ''} ${id === 'lock' ? 'lock-tool' : ''}`}
            onPointerDown={(event) => pointerDown(event, id)}
            onPointerUp={(event) => pointerUp(event, id)}
            title={id === 'lock' ? '点击立即锁定课堂电脑' : id === 'lottery' ? '单击显示抽签球，双击展开完整窗口' : `${label}：单击贴边展开，双击浮窗`}
            data-testid={`tool-${id}`}
          >
            <span className="tool-icon"><Icon size={25} strokeWidth={1.8} /></span>
            <span>{label}</span>
            {id === 'notices' && announcementCount > 0 && <b className="tool-count">{announcementCount}</b>}
          </button>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <div className="sidebar-clock"><strong>{formatClock(now).slice(0, 5)}</strong><span>{now.getMonth() + 1}月{now.getDate()}日</span></div>
        {nextCountdown && (
          <div className="sidebar-countdown" data-testid="sidebar-countdown">
            <span>{nextCountdown.name}</span>
            <strong>{compactDuration(new Date(nextCountdown.target).getTime() - now.getTime())}</strong>
          </div>
        )}
        <button className="tool-button settings-button" onClick={onOpenSettings} data-testid="settings-button">
          <span className="tool-icon">{auth.unlocked ? <UnlockKeyhole size={24} /> : <LockKeyhole size={24} />}</span>
          <span>{auth.unlocked ? '设置已解锁' : '设置'}</span>
        </button>
        <button className="collapse-button" onClick={onToggleCollapse} aria-label="收起侧边栏"><CollapseIcon size={22} /><span>收起</span></button>
        <button className="tray-button" onClick={onHideToTray} aria-label="关闭到系统托盘" title="关闭到系统托盘，悬浮层从屏幕隐藏" data-testid="hide-to-tray"><Minimize2 size={18} /><span>托盘</span></button>
      </div>
    </aside>
  );
}
