import { expect, it } from 'vitest';
import defaults from '../data/app-defaults.json';
import coursesJson from '../data/courses.json';
import { courseValueText, getEffectiveCourseData, getFixedCourseValue } from './data';
import type { AppSettings, CourseData } from './types';

it('inherits Saturday lessons without sharing editable objects with the source', () => {
  const base: CourseData = structuredClone(coursesJson);
  const settings = { ...defaults.settings, grade: 7, theme: 'light',
    weekParity: { referenceDate: '2026-09-07', referenceParity: 'odd' },
    dayOverrides: [], saturdayCourses: undefined, sundayCourses: undefined,
    fixedCourseOverrides: { '1-1': 'Art', '9-1': 'Ignored' } } as unknown as AppSettings;
  const effective = getEffectiveCourseData(base, settings);
  expect(effective.saturday).toEqual(base.saturday);
  expect(getEffectiveCourseData(base, { ...settings, saturdayCourses: [] }).saturday).toEqual([]);
  expect(effective.weekdays['1'][0]).toBe('Art');
  effective.saturday[0].course = 'Changed';
  effective.weekdays['1'][0] = 'Changed';
  expect(base.saturday[0].course).toBe(coursesJson.saturday[0].course);
  expect(base.weekdays['1'][0]).toBe(coursesJson.weekdays['1'][0]);
});

it('reads fixed lessons and returns empty text for missing days or periods', () => {
  const courses: CourseData = { ...coursesJson, weekdays: { '1': ['Art', { odd: 'Music', even: 'Lab' }] } };
  expect(getFixedCourseValue(courses, 1, 1)).toBe('Art');
  expect(getFixedCourseValue(courses, 1, 2)).toEqual({ odd: 'Music', even: 'Lab' });
  expect(getFixedCourseValue(courses, 1, 3)).toBe('');
  expect(getFixedCourseValue(courses, 0, 1)).toBe('');
  expect(courseValueText(getFixedCourseValue(courses, 1, 1))).toEqual({ odd: 'Art', even: 'Art' });
  expect(courseValueText(getFixedCourseValue(courses, 1, 2))).toEqual({ odd: 'Music', even: 'Lab' });
});
