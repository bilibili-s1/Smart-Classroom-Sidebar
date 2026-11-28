import { BellOff, Pin } from 'lucide-react';
import { getActiveAnnouncements } from '../engine';
import type { Announcement } from '../types';

export function NoticeCard({ now, announcements }: { now: Date; announcements: Announcement[] }) {
  const active = getActiveAnnouncements(announcements, now);
  if (!active.length) return <div className="empty-state compact"><BellOff size={32} /><strong>当前没有公告</strong><span>公告仅在设置的时间范围内显示</span></div>;
  return (
    <div className="notice-list" data-testid="active-notices">
      {active.map((item) => (
        <article className="notice-item" key={item.id}>
          <header><h3>{item.title}</h3><span><Pin size={14} />优先级 {item.priority}</span></header>
          <p>{item.content}</p>
          <footer>{item.startAt.replace('T', ' ')} 至 {item.endAt.replace('T', ' ')}</footer>
        </article>
      ))}
    </div>
  );
}
