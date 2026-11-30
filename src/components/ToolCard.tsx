import { useRef, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { Minus, Monitor, Pin, Plus, X } from 'lucide-react';
import type { CardLayout, SidebarPosition } from '../types';

interface ToolCardProps {
  title: string;
  icon: ReactNode;
  layout: CardLayout;
  position: SidebarPosition;
  dockIndex: number;
  sidebarWidth: number;
  sidebarHeight: number;
  scale: number;
  opacity: number;
  className?: string;
  children: ReactNode;
  onChange: (patch: Partial<CardLayout>, persist?: boolean) => void;
  onClose: () => void;
}

export function ToolCard({
  title,
  icon,
  layout,
  position,
  dockIndex,
  sidebarWidth,
  sidebarHeight,
  scale,
  opacity,
  className = '',
  children,
  onChange,
  onClose,
}: ToolCardProps) {
  const cardRef = useRef<HTMLElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; x: number; y: number } | null>(null);
  const row = Math.floor(dockIndex / 2);
  const column = dockIndex % 2;
  const dockedStyle: CSSProperties = position === 'left'
    ? { left: sidebarWidth + 18 + column * 408, top: 82 + row * 420 }
    : position === 'right'
      ? { right: sidebarWidth + 18 + column * 408, top: 82 + row * 420 }
      : { left: 116 + column * 408, top: sidebarHeight + 18 + row * 420 };
  const style: CSSProperties = {
    ...(layout.detached ? { left: layout.x, top: layout.y } : dockedStyle),
    '--card-opacity': opacity,
    '--card-scale': scale,
  } as CSSProperties;

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!layout.detached || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: layout.x, y: layout.y };
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const card = cardRef.current;
    if (!drag || !card || drag.pointerId !== event.pointerId) return;
    const x = Math.min(window.innerWidth - 48, Math.max(8 - card.offsetWidth + 96, drag.x + event.clientX - drag.startX));
    const y = Math.min(window.innerHeight - 48, Math.max(0, drag.y + event.clientY - drag.startY));
    onChange({ x, y }, false);
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    onChange({}, true);
  }

  return (
    <section
      ref={cardRef}
      className={`tool-card ${layout.detached ? 'is-detached' : 'is-docked'} ${layout.collapsed ? 'is-collapsed' : ''} ${className}`}
      style={style}
      data-interactive="true"
      data-testid={`card-${title}`}
    >
      <header className="card-header">
        <div
          className={`card-drag-handle ${layout.detached ? 'can-drag' : ''}`}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          title={layout.detached ? '按住此处拖动浮窗' : '贴边卡片'}
        >
          <span className="card-title-icon">{icon}</span>
          <h2>{title}</h2>
          {layout.detached && <span className="floating-badge">浮窗</span>}
        </div>
        <div className="card-actions">
          {layout.detached && (
            <button
              className={`icon-button small layer-button ${layout.windowLevel === 'desktop' ? 'is-desktop' : ''}`}
              onClick={() => onChange({ windowLevel: layout.windowLevel === 'desktop' ? 'top' : 'desktop' }, true)}
              aria-label={layout.windowLevel === 'desktop' ? '切换为置顶浮窗' : '切换为桌面层浮窗'}
              title={layout.windowLevel === 'desktop' ? '当前桌面层：不遮挡其它窗口，点此改为置顶' : '当前置顶：点此改为桌面层（返回桌面仍可见）'}
              data-testid={`card-layer-${title}`}
            >
              {layout.windowLevel === 'desktop' ? <Monitor size={18} /> : <Pin size={18} />}
            </button>
          )}
          <button className="icon-button small" onClick={() => onChange({ collapsed: !layout.collapsed })} aria-label={layout.collapsed ? '展开卡片内容' : '收起卡片内容'}>
            {layout.collapsed ? <Plus size={18} /> : <Minus size={18} />}
          </button>
          <button className="icon-button small close-button" onClick={onClose} aria-label={`关闭${title}`}><X size={20} /></button>
        </div>
      </header>
      {!layout.collapsed && <div className="card-body">{children}</div>}
    </section>
  );
}
