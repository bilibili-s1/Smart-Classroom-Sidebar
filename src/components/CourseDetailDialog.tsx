import { BookOpen, MapPin, PackageCheck, StickyNote, UserRound, X } from 'lucide-react';
import type { CourseDetail, CourseOccurrence } from '../types';
import { DAY_NAMES } from '../engine';

interface Props {
  course: CourseOccurrence;
  detail?: CourseDetail;
  onClose: () => void;
}

export function CourseDetailDialog({ course, detail, onClose }: Props) {
  const fields = [
    { icon: UserRound, label: '任课老师', value: detail?.teacher },
    { icon: MapPin, label: '上课地点', value: detail?.location },
    { icon: PackageCheck, label: '准备物品', value: detail?.supplies },
    { icon: StickyNote, label: '备注', value: detail?.notes },
  ];
  return (
    <div className="dialog-backdrop" data-interactive="true" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="course-detail-dialog" role="dialog" aria-modal="true" aria-label="课程详情">
        <header>
          <div><span className="eyebrow">课程详情</span><h2>{course.course}</h2></div>
          <button className="icon-button" onClick={onClose} aria-label="关闭课程详情"><X size={24} /></button>
        </header>
        <div className="detail-time"><BookOpen size={21} /><span>{DAY_NAMES[course.day]} · {course.periodName}</span><strong>{course.start} - {course.end}</strong></div>
        {course.source === 'override' && <div className="override-note">本课程来自临时调课，到期后自动恢复固定课表。</div>}
        <div className="detail-grid">
          {fields.map(({ icon: Icon, label, value }) => (
            <div className="detail-field" key={label}><Icon size={20} /><span>{label}</span><strong>{value || '未设置'}</strong></div>
          ))}
        </div>
        <p className="detail-hint">老师、地点、准备物品和备注可在「设置 → 课程与课表」中编辑。</p>
      </section>
    </div>
  );
}
