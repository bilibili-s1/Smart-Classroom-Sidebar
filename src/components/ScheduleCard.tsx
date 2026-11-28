import { CalendarRange, ChevronRight, GraduationCap, School, TimerReset } from 'lucide-react';
import {
  DAY_NAMES,
  dateKey,
  findNextSameCourse,
  formatDuration,
  getCourseStatuses,
  getCoursesForDate,
  getDismissal,
  getWeekParity,
  mondayOf,
  addDays,
} from '../engine';
import type { AppSettings, CourseData, CourseOccurrence, TemporaryOverride, TimetableData } from '../types';

interface Props {
  now: Date;
  timetable: TimetableData;
  courses: CourseData;
  settings: AppSettings;
  overrides: TemporaryOverride[];
  view: 'day' | 'week';
  onViewChange: (view: 'day' | 'week') => void;
  onOpenCourse: (course: CourseOccurrence) => void;
}

export function ScheduleCard({ now, timetable, courses, settings, overrides, view, onViewChange, onOpenCourse }: Props) {
  const today = dateKey(now);
  const parity = getWeekParity(today, settings.weekParity);
  const dayCourses = getCoursesForDate(today, timetable, courses, settings.weekParity, overrides, now, settings.dayOverrides);
  const statuses = getCourseStatuses(dayCourses, now);
  const hasCurrent = Object.values(statuses).some((status) => status === 'current');
  const dismissal = getDismissal(dayCourses);
  const countdown = (settings.countdowns || [])
    .filter((item) => item.showCountdown && new Date(item.target).getTime() > now.getTime())
    .sort((a, b) => new Date(a.target).getTime() - new Date(b.target).getTime())[0]
    || { id: 'gaokao', name: '高考', target: settings.gaokaoTarget };
  const gaokao = new Date(countdown.target);

  function countdownText(course: CourseOccurrence): string {
    const status = statuses[course.id];
    if (status === 'current') return `距下课 ${formatDuration(course.endAt.getTime() - now.getTime())}`;
    if (status !== 'ended') return `距上课 ${formatDuration(course.startAt.getTime() - now.getTime())}`;
    const next = findNextSameCourse(course.course, now, timetable, courses, settings.weekParity, overrides, settings.dayOverrides);
    if (!next) return '14天内无';
    const dayLabel = next.date === today ? '今天' : `${DAY_NAMES[next.day]} ${next.date.slice(5)}`;
    return `下次 ${dayLabel} ${next.start}`;
  }

  return (
    <div className="schedule-content">
      <div className="schedule-toolbar">
        <div>
          <span className="eyebrow">{courses.className}</span>
          <h3>{view === 'day' ? `${now.getMonth() + 1}月${now.getDate()}日 · ${DAY_NAMES[now.getDay()]}` : '一周课程总览'}</h3>
        </div>
        <div className="toolbar-actions">
          <span className="parity-chip">{parity === 'odd' ? '单周' : '双周'}</span>
          <button className="segmented-button" onClick={() => onViewChange(view === 'day' ? 'week' : 'day')} data-testid="toggle-schedule-view">
            <CalendarRange size={18} />{view === 'day' ? '周课表' : '今日'}
          </button>
        </div>
      </div>

      {view === 'day' ? (
        <>
          <div className="course-list" data-testid="day-course-list">
            {dayCourses.length === 0 && <div className="empty-state"><School size={36} /><strong>今日无课程</strong><span>可以切换到周课表查看其他日期</span></div>}
            {dayCourses.map((course) => {
              const status = statuses[course.id];
              return (
                <button
                  key={course.id}
                  className={`course-row status-${status} ${status === 'next' && hasCurrent ? 'next-while-current' : ''}`}
                  onClick={() => onOpenCourse(course)}
                  data-testid={`course-${course.period}`}
                >
                  <span className="status-dot" aria-label={status} />
                  <span className="course-main">
                    <span className="course-name">{course.course}{course.source === 'override' && <em>调</em>}</span>
                    <span className="course-time">{course.start} - {course.end}</span>
                  </span>
                  <span className={`course-countdown ${status === 'ended' ? 'next-same' : ''}`}>{countdownText(course)}</span>
                  <ChevronRight className="row-chevron" size={17} />
                </button>
              );
            })}
          </div>
          {now.getDay() === 6 && <div className="saturday-lunch">午餐、通风 {timetable.saturdayLunch.start} - {timetable.saturdayLunch.end} · 按作息表保留</div>}
          <footer className="schedule-footer">
            <div><TimerReset size={20} /><span>距放学</span><strong>{dismissal && dismissal > now ? formatDuration(dismissal.getTime() - now.getTime()) : '今日已放学'}</strong></div>
            <div><GraduationCap size={20} /><span>距 {countdown.name}</span><strong>{gaokao > now ? formatDuration(gaokao.getTime() - now.getTime(), false) : '已到目标时间'}</strong></div>
          </footer>
        </>
      ) : (
        <WeekView now={now} timetable={timetable} courses={courses} settings={settings} overrides={overrides} onOpenCourse={onOpenCourse} />
      )}
    </div>
  );
}

interface WeekViewProps extends Omit<Props, 'view' | 'onViewChange'> {}

function WeekView({ now, timetable, courses, settings, overrides, onOpenCourse }: WeekViewProps) {
  const monday = mondayOf(now);
  const days = Array.from({ length: 6 }, (_, index) => dateKey(addDays(monday, index)));
  const coursesByDay = days.map(day => new Map(
    getCoursesForDate(day, timetable, courses, settings.weekParity, overrides, now, settings.dayOverrides)
      .map(course => [course.period, course]),
  ));
  return (
    <div className="week-table-wrap">
      <table className="week-table">
        <thead><tr><th>节次</th>{days.map((day, index) => <th key={day} className={day === dateKey(now) ? 'is-today' : ''}><span>{DAY_NAMES[index + 1]}</span><small>{day.slice(5)}</small></th>)}</tr></thead>
        <tbody>
          {timetable.periods.map((period) => (
            <tr key={period.period}>
              <th><strong>{period.period}</strong><small>{period.start}</small></th>
              {days.map((day, index) => {
                const occurrence = coursesByDay[index].get(period.period);
                if (!occurrence) return <td key={day}><span className="empty-cell">—</span></td>;
                const color = settings.courseColors[occurrence.course] || '#64748b';
                return (
                  <td key={day}>
                    <button
                      className={`week-course ${occurrence.source === 'override' ? 'has-override' : ''}`}
                      style={{ '--course-color': color } as React.CSSProperties}
                      onClick={() => onOpenCourse(occurrence)}
                    >
                      <strong>{occurrence.course}</strong>
                      {day === days[5] && <small>{occurrence.start}-{occurrence.end}</small>}
                      {occurrence.source === 'override' && <em>临时</em>}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="week-caption">课程颜色可配置 · 点击课程查看详情 · 临时调课优先于单双周固定课表</p>
    </div>
  );
}
