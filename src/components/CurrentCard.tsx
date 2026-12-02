import { ArrowRight, MapPin, PackageCheck } from 'lucide-react';
import { dateKey, formatDuration, getCourseStatuses, getCoursesForDate } from '../engine';
import { getLessonDetail } from '../data';
import type { AppSettings, CourseData, TemporaryOverride, TimetableData } from '../types';

interface Props {
  now: Date;
  timetable: TimetableData;
  courses: CourseData;
  settings: AppSettings;
  overrides: TemporaryOverride[];
}

export function CurrentCard({ now, timetable, courses, settings, overrides }: Props) {
  const todayCourses = getCoursesForDate(dateKey(now), timetable, courses, settings.weekParity, overrides, now, settings.dayOverrides);
  const statuses = getCourseStatuses(todayCourses, now);
  const current = todayCourses.find((course) => statuses[course.id] === 'current');
  const upcoming = todayCourses.filter((course) => course.startAt > now).slice(0, 2);
  const featured = current || upcoming[0];
  const detail = featured ? (getLessonDetail(settings, featured) ?? courses.courseDetails[featured.course]) : undefined;

  if (!featured) {
    return <div className="empty-state compact"><strong>今日课程已结束</strong><span>今日没有正在或即将进行的课程</span></div>;
  }

  return (
    <div className="current-content">
      <div className={`current-hero ${current ? 'in-class' : 'before-class'}`}>
        <span className="eyebrow">{current ? '正在上课' : '当前无课 · 下一节'}</span>
        <h3>{featured.course}</h3>
        <strong>{current ? `距下课 ${formatDuration(featured.endAt.getTime() - now.getTime())}` : `距上课 ${formatDuration(featured.startAt.getTime() - now.getTime())}`}</strong>
        <span>{featured.start} - {featured.end}</span>
      </div>
      <div className="preparation-list">
        <div><MapPin size={19} /><span>地点</span><strong>{detail?.location || '未设置'}</strong></div>
        <div><PackageCheck size={19} /><span>准备</span><strong>{detail?.supplies || '未设置'}</strong></div>
      </div>
      <div className="upcoming-section">
        <span className="section-label">{current ? '接下来' : '后续课程'}</span>
        {(current ? upcoming : upcoming.slice(1)).map((course, index) => (
          <div className="upcoming-row" key={course.id}>
            <span className="upcoming-index">{index + 1}</span>
            <div><strong>{course.course}</strong><span>{course.start} - {course.end}</span></div>
            <ArrowRight size={17} />
          </div>
        ))}
        {(current ? upcoming : upcoming.slice(1)).length === 0 && <p className="muted-text">之后没有其他课程</p>}
      </div>
    </div>
  );
}
