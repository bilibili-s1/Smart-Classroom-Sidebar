import type {
  Announcement,
  CourseData,
  CourseOccurrence,
  CourseStatus,
  CourseValue,
  DayOverride,
  DutyInfo,
  DutySettings,
  AppSettings,
  Period,
  TemporaryOverride,
  TimetableData,
  WeekParity,
  WeekParitySettings,
} from './types';

export const DAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseDateKey(value: string): Date {
  return new Date(`${value}T12:00:00`);
}

export function atTime(day: string, time: string): Date {
  const normalized = time.length === 5 ? `${time}:00` : time;
  return new Date(`${day}T${normalized}`);
}

export function addDays(value: string | Date, days: number): Date {
  const date = typeof value === 'string' ? parseDateKey(value) : new Date(value);
  date.setDate(date.getDate() + days);
  return date;
}

export function diffCalendarDays(from: string, to: string): number {
  return Math.round((parseDateKey(to).getTime() - parseDateKey(from).getTime()) / 86_400_000);
}

export function mondayOf(value: string | Date): string {
  const date = typeof value === 'string' ? parseDateKey(value) : new Date(value);
  const day = date.getDay();
  date.setDate(date.getDate() - (day === 0 ? 6 : day - 1));
  return dateKey(date);
}

export function getWeekParity(day: string, settings: WeekParitySettings): WeekParity {
  const weeks = Math.floor(diffCalendarDays(settings.referenceDate, mondayOf(day)) / 7);
  const isReferenceWeek = Math.abs(weeks) % 2 === 0;
  if (isReferenceWeek) return settings.referenceParity;
  return settings.referenceParity === 'odd' ? 'even' : 'odd';
}

export function resolveCourse(value: CourseValue, parity: WeekParity): string {
  return typeof value === 'string' ? value : value[parity];
}

export function isOverrideActive(override: TemporaryOverride, now: Date): boolean {
  return new Date(override.expiresAt).getTime() > now.getTime();
}

export function pruneExpiredOverrides(overrides: TemporaryOverride[], now: Date): TemporaryOverride[] {
  return overrides.filter((item) => isOverrideActive(item, now));
}

export function getDefaultExpiry(now: Date): string {
  const monday = parseDateKey(mondayOf(now));
  let sunday = addDays(monday, 6);
  if (now.getDay() === 0 && now.getTime() >= atTime(dateKey(now), '00:00').getTime()) {
    sunday = addDays(sunday, 7);
  }
  return `${dateKey(sunday)}T00:00`;
}

export function getCoursesForDate(
  day: string,
  timetable: TimetableData,
  courseData: CourseData,
  paritySettings: WeekParitySettings,
  overrides: TemporaryOverride[],
  now = new Date(),
  dayOverrides: DayOverride[] = [],
): CourseOccurrence[] {
  const weekday = parseDateKey(day).getDay();
  if (weekday === 0) return [];
  const special = (dayOverrides || []).find((item) => item.date === day);
  if (special?.type === 'holiday') return [];
  const lookupDay = special?.type === 'makeup' && special.sourceDay ? Number(special.sourceDay) : weekday;
  const parity = getWeekParity(day, paritySettings);
  let occurrences: CourseOccurrence[];

  if (lookupDay === 6) {
    occurrences = courseData.saturday.map((slot) => ({
      id: `${day}-${slot.period}`,
      date: day,
      day: weekday,
      period: slot.period,
      periodName: `周六第${slot.period}节`,
      course: slot.course,
      start: slot.start,
      end: slot.end,
      startAt: atTime(day, slot.start),
      endAt: atTime(day, slot.end),
      preparationBell: minutesToTime(timeToMinutes(slot.start) - 2),
      source: 'fixed',
    }));
  } else {
    const values = courseData.weekdays[String(lookupDay)] ?? [];
    occurrences = values.map((value, index) => {
      const period = timetable.periods[index];
      return {
        id: `${day}-${period.period}`,
        date: day,
        day: lookupDay,
        period: period.period,
        periodName: period.name,
        course: resolveCourse(value, parity),
        start: period.start,
        end: period.end,
        startAt: atTime(day, period.start),
        endAt: atTime(day, period.end),
        preparationBell: period.preparationBell,
        source: 'fixed' as const,
      };
    });
  }

  const active = overrides.filter((item) => item.date === day && isOverrideActive(item, now));
  for (const override of active) {
    const existingIndex = occurrences.findIndex((item) => item.period === override.period);
    const base = occurrences[existingIndex];
    const fallbackPeriod = timetable.periods.find((item) => item.period === override.period);
    const start = override.start || base?.start || fallbackPeriod?.start || '08:00';
    const end = override.end || base?.end || fallbackPeriod?.end || '08:40';
    const replacement: CourseOccurrence = {
      id: `${day}-${override.period}`,
      date: day,
      day: weekday,
      period: override.period,
      periodName: base?.periodName || fallbackPeriod?.name || `第${override.period}节`,
      course: override.course,
      start,
      end,
      startAt: atTime(day, start),
      endAt: atTime(day, end),
      preparationBell: base?.preparationBell || fallbackPeriod?.preparationBell || minutesToTime(timeToMinutes(start) - 2),
      source: 'override',
    };
    if (existingIndex >= 0) occurrences[existingIndex] = replacement;
    else occurrences.push(replacement);
  }

  return occurrences.sort((a, b) => a.startAt.getTime() - b.startAt.getTime() || a.period - b.period);
}

export function getCourseStatuses(courses: CourseOccurrence[], now: Date): Record<string, CourseStatus> {
  const current = courses.find((item) => item.startAt.getTime() <= now.getTime() && item.endAt.getTime() > now.getTime());
  const next = courses
    .filter((item) => item.startAt.getTime() > now.getTime())
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())[0];
  const result: Record<string, CourseStatus> = {};
  for (const course of courses) {
    if (current?.id === course.id) result[course.id] = 'current';
    else if (next?.id === course.id) result[course.id] = 'next';
    else if (course.endAt.getTime() <= now.getTime()) result[course.id] = 'ended';
    else result[course.id] = 'future';
  }
  return result;
}

export function findNextSameCourse(
  courseName: string,
  now: Date,
  timetable: TimetableData,
  courseData: CourseData,
  paritySettings: WeekParitySettings,
  overrides: TemporaryOverride[],
  dayOverrides: DayOverride[] = [],
): CourseOccurrence | null {
  for (let offset = 0; offset <= 7; offset += 1) {
    const day = dateKey(addDays(now, offset));
    const referenceTime = offset === 0 ? now : atTime(day, '00:00');
    const courses = getCoursesForDate(day, timetable, courseData, paritySettings, overrides, referenceTime, dayOverrides);
    const match = courses.find((item) => item.course === courseName && item.startAt.getTime() > now.getTime());
    if (match) return match;
  }
  return null;
}

export function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function minutesToTime(minutes: number): string {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  return `${pad(Math.floor(normalized / 60))}:${pad(normalized % 60)}`;
}

export function formatClock(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatDuration(milliseconds: number, showSeconds = true): string {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}天 ${hours}小时`;
  if (hours > 0) return `${hours}小时 ${pad(minutes)}分`;
  if (showSeconds) return `${minutes}分 ${pad(seconds)}秒`;
  return `${minutes}分钟`;
}

export function getDismissal(courses: CourseOccurrence[]): Date | null {
  if (!courses.length) return null;
  return courses.reduce((latest, item) => item.endAt > latest ? item.endAt : latest, courses[0].endAt);
}

/** 周日不计入值日轮换：统计起始日到目标日之间的非周日天数。 */
export function schoolDayOffset(startDate: string, day: string): number {
  const start = parseDateKey(startDate);
  const end = parseDateKey(day);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  if (end.getTime() <= start.getTime()) return 0;
  const cursor = new Date(start);
  let count = 0;
  while (cursor.getTime() < end.getTime()) {
    cursor.setDate(cursor.getDate() + 1);
    if (cursor.getDay() !== 0) count += 1;
  }
  return count;
}

export function getDutyInfo(day: string, now: Date, settings: DutySettings, studentNames: string[] = []): DutyInfo {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const dutyWindow = minutes >= 17 * 60 + 50 && minutes < 18 * 60;
  const difference = schoolDayOffset(settings.monitorStartDate, day);
  const start = Math.min(40, Math.max(1, Math.trunc(settings.monitorStartNumber) || 1));
  const monitorNumber = ((start - 1 + difference) % 40 + 40) % 40 + 1;
  const roster = splitList(settings.roster);
  const names = roster.length ? roster : studentNames;
  const monitorName = names[monitorNumber - 1]
    ? `${monitorNumber}号 ${names[monitorNumber - 1]}`
    : `${monitorNumber}号 ${studentNames[monitorNumber - 1] || ''}`.trim();

  const manual = settings.manualAssignments[day];
  let students = manual?.length ? manual : [];
  if (!manual?.length) {
    const rotation = splitList(settings.rotationList);
    if (rotation.length) {
      const count = Math.max(1, Math.min(10, Math.trunc(settings.dailyCount) || 1));
      const offset = schoolDayOffset(settings.rotationStartDate, day) * count;
      students = Array.from({ length: Math.min(count, rotation.length) }, (_, index) => {
        const itemIndex = ((offset + index) % rotation.length + rotation.length) % rotation.length;
        return rotation[itemIndex];
      });
    } else if (studentNames.length) {
      const count = Math.max(1, Math.min(10, Math.trunc(settings.dailyCount) || 1));
      const offset = schoolDayOffset(settings.rotationStartDate, day) * count;
      students = Array.from({ length: Math.min(count, studentNames.length) }, (_, index) => {
        const itemIndex = ((offset + index) % studentNames.length + studentNames.length) % studentNames.length;
        return `${itemIndex + 1}号 ${studentNames[itemIndex]}`;
      });
    }
  }
  return { visible: true, dutyWindow, monitorNumber, monitorName, students };
}

export function splitList(value: string): string[] {
  return value.split(/[\n,，、;；]/).map((item) => item.trim()).filter(Boolean);
}

export function getActiveAnnouncements(announcements: Announcement[], now: Date): Announcement[] {
  const time = now.getTime();
  return announcements
    .filter((item) => item.enabled && new Date(item.startAt).getTime() <= time && new Date(item.endAt).getTime() >= time)
    .sort((a, b) => b.priority - a.priority || a.title.localeCompare(b.title, 'zh-CN'));
}

export function getReminder(
  now: Date,
  courses: CourseOccurrence[],
): { key: string; text: string; kind: 'bell' | 'dismiss' } | null {
  const currentTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  for (const course of courses) {
    if (course.preparationBell === currentTime) {
      return { key: `${course.id}-bell`, text: `预备铃：${course.course}将于 ${course.start} 上课`, kind: 'bell' };
    }
    if (course.end === currentTime) {
      return { key: `${course.id}-dismiss`, text: `下课时间：${course.course}已结束`, kind: 'dismiss' };
    }
  }
  return null;
}

export function getSimulatedNow(enabled: boolean, value: string, realNow = new Date()): Date {
  if (!enabled) return realNow;
  const simulated = new Date(value);
  return Number.isNaN(simulated.getTime()) ? realNow : simulated;
}

/** 应用设置中的节次时间覆盖：晚自习等时间可直接在设置里改。 */
export function getEffectivePeriods(timetable: TimetableData, settings: AppSettings): Period[] {
  const times = settings.periodTimes || {};
  const bellMinutes = Number.isFinite(settings.preparationBellMinutes) ? settings.preparationBellMinutes : 2;
  return timetable.periods.map((period) => {
    const override = times[String(period.period)];
    const start = override?.start || period.start;
    const end = override?.end || period.end;
    const bell = period.period === 1
      ? (override ? minutesToTime(timeToMinutes(start) - bellMinutes) : null)
      : minutesToTime(timeToMinutes(start) - bellMinutes);
    return { ...period, start, end, preparationBell: bell };
  });
}

/** 组装带设置覆盖的作息表，供日课表、周课表和锁屏共用。 */
export function getEffectiveTimetable(timetable: TimetableData, settings: AppSettings): TimetableData {
  return { ...timetable, periods: getEffectivePeriods(timetable, settings) };
}

export type ClassStatus = 'rest' | 'soon' | 'class';

/** 课堂状态指示器：正在上课 / 即将上课（预备铃后）/ 下课。 */
export function getClassStatus(courses: CourseOccurrence[], now: Date): ClassStatus {
  const time = now.getTime();
  const current = courses.find((item) => item.startAt.getTime() <= time && item.endAt.getTime() > time);
  if (current) return 'class';
  const soon = courses
    .filter((item) => item.startAt.getTime() > time && item.preparationBell)
    .filter((item) => atTime(item.date, item.preparationBell as string).getTime() <= time)
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())[0];
  return soon ? 'soon' : 'rest';
}

/** 找出下一次同名课程在未来 7 天内的日期，用于“下次该课是什么时候”。 */
export function findNextSameCourseWithinWeek(
  courseName: string,
  now: Date,
  timetable: TimetableData,
  courseData: CourseData,
  paritySettings: WeekParitySettings,
  overrides: TemporaryOverride[],
  dayOverrides: DayOverride[] = [],
): CourseOccurrence | null {
  for (let offset = 0; offset <= 7; offset += 1) {
    const day = dateKey(addDays(now, offset));
    const referenceTime = offset === 0 ? now : atTime(day, '00:00');
    const courses = getCoursesForDate(day, timetable, courseData, paritySettings, overrides, referenceTime, dayOverrides);
    const match = courses.find((item) => item.course === courseName && item.startAt.getTime() > now.getTime());
    if (match) return match;
  }
  return null;
}
