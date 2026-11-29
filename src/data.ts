import type { AppSettings, CourseData, CourseValue } from './types';
import { getClassDisplayName } from './engine';

export function getEffectiveCourseData(base: CourseData, settings: AppSettings): CourseData {
  const weekdays = Object.fromEntries(Object.entries(base.weekdays).map(([day, values]) => [day, [...values]]));
  for (const [key, value] of Object.entries(settings.fixedCourseOverrides || {})) {
    const [day, periodText] = key.split('-');
    const period = Number(periodText);
    if (weekdays[day] && period >= 1 && period <= weekdays[day].length) weekdays[day][period - 1] = value;
  }
  const saturday = settings.saturdayCourses !== undefined
    ? settings.saturdayCourses.map((item) => ({ ...item }))
    : (base.saturday ?? []).map((item) => ({ ...item }));
  const sunday = settings.sundayCourses !== undefined
    ? settings.sundayCourses.map((item) => ({ ...item }))
    : (base.sunday ?? []).map((item) => ({ ...item }));
  return { ...base, school: settings.schoolName, className: getClassDisplayName(settings),
    weekdays, saturday, sunday, courseDetails: settings.courseDetails || base.courseDetails };
}

export function getFixedCourseValue(courses: CourseData, day: number, period: number): CourseValue {
  return courses.weekdays[String(day)]?.[period - 1] || '';
}

export function courseValueText(value: CourseValue): { odd: string; even: string } {
  return typeof value === 'string' ? { odd: value, even: value } : value;
}

/** 周课表单元格文本：单周/双周用 “/” 分隔。 */
export function subjectText(value: CourseValue | undefined): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  return value.odd === value.even ? value.odd : `${value.odd}/${value.even}`;
}

export function parseSubjectText(text: string): CourseValue {
  const parts = String(text || '').split('/').map((item) => item.trim()).filter(Boolean);
  if (!parts.length) return '';
  if (parts.length === 1) return parts[0];
  return { odd: parts[0], even: parts[1] };
}

export function uniqueCourseNames(courses: CourseData, settings: AppSettings): string[] {
  const names = new Set<string>(Object.keys(courses.courseDetails));
  Object.values(courses.weekdays).flat().forEach((value) => {
    if (typeof value === 'string') names.add(value);
    else {
      names.add(value.odd);
      names.add(value.even);
    }
  });
  courses.saturday.forEach((item) => names.add(item.course));
  (courses.sunday ?? []).forEach((item) => names.add(item.course));
  Object.keys(settings.fixedCourseOverrides || {}).forEach((key) => {
    const value = settings.fixedCourseOverrides[key];
    if (typeof value === 'string') names.add(value);
    else {
      names.add(value.odd);
      names.add(value.even);
    }
  });
  return [...names].filter(Boolean).sort((a, b) => a.localeCompare(b, 'zh-CN'));
}
