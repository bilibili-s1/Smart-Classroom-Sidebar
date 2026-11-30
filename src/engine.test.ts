import { describe, expect, it } from 'vitest';
import timetableJson from '../data/timetable.json';
import coursesJson from '../data/courses.json';
import defaults from '../data/app-defaults.json';
import {
  dateKey,
  findNextSameCourse,
  getActiveAnnouncements,
  getClassStatus,
  getCourseStatuses,
  getCoursesForDate,
  getDefaultExpiry,
  getDismissal,
  getDutyInfo,
  getEffectivePeriods,
  getEffectiveTimetable,
  getReminder,
  getWeekParity,
  pruneExpiredOverrides,
  schoolDayOffset,
  getExamTarget,
  getDisplayedCountdowns,
  isSchoolGrade,
} from './engine';
import type { Announcement, AppSettings, CourseData, TemporaryOverride, TimetableData, WeekParitySettings } from './types';

const timetable = timetableJson as TimetableData;
const courses = coursesJson as unknown as CourseData;
const parity: WeekParitySettings = { referenceDate: '2026-09-07', referenceParity: 'odd' };
const noOverrides: TemporaryOverride[] = [];

it('所有年级的高考目标均为6月7日，按系统时间计算并在到期后顺延一年', () => {
  const now = new Date(2026, 10, 29, 9);
  for (let grade = 1; grade <= 12; grade++) {
    if (!isSchoolGrade(grade)) throw new Error('Invalid fixture grade');
    const target = getExamTarget(grade, now, 'gaokao', '2001-06-07T09:00');
    expect([target.getFullYear(), target.getMonth() + 1, target.getDate(), target.getHours()])
      .toEqual([2027 + 12 - grade, 6, 7, 9]);
  }
  expect(getExamTarget(12, new Date(2027, 5, 7, 8, 59), 'gaokao', '2001-06-07T09:00').getFullYear()).toBe(2027);
  expect(getExamTarget(12, new Date(2027, 5, 7, 9), 'gaokao', '2001-06-07T09:00').getFullYear()).toBe(2028);
  expect(getExamTarget(7, new Date(2027, 5, 8), 'gaokao', '2001-06-07T09:00').getFullYear()).toBe(2033);
  expect(getExamTarget(12, new Date(2027, 11, 31), 'gaokao', '2001-06-07T09:00').getFullYear()).toBe(2028);
  expect(() => getExamTarget(12, new Date('invalid'), 'gaokao', '2001-06-07T09:00')).toThrow('年级或系统时间无效');
});

it('考试忽略配置年份与模拟时间，自定义倒计时仍显示最近一个', () => {
  const settings: AppSettings = { ...defaults.settings, grade: 12, theme: 'light',
    weekParity: { referenceDate: '2026-09-07', referenceParity: 'odd' }, dayOverrides: [], windowLevel: 'top', rewardItems: [], punishmentItems: [],
    countdowns: structuredClone(defaults.settings.countdowns) };
  const realNow = new Date(2026, 10, 29, 9);
  const simulatedNow = new Date(2040, 0, 1);
  settings.countdowns[0].target = '2045-06-07T09:00';
  expect(getDisplayedCountdowns(settings, simulatedNow, realNow)[0].target.getFullYear()).toBe(2027);
  settings.countdowns.push({ id: 'quiz', name: 'Quiz', target: '2040-01-02T09:00',
    showCountdown: true, notify: false, popupSeconds: 10 });
  settings.countdowns.push({ id: 'later', name: 'Later', target: '2041-01-02T09:00',
    showCountdown: true, notify: false, popupSeconds: 10 });
  expect(getDisplayedCountdowns(settings, simulatedNow, realNow).map(item => item.name)).toEqual(['Quiz', '高考倒计时']);
  settings.countdowns[2].showCountdown = false;
  expect(getDisplayedCountdowns(settings, simulatedNow, realNow).map(item => item.name)).toEqual(['高考倒计时', 'Later']);
});

it('中考按初三毕业年级推算，配置月日时刻生效，拒绝不存在的年日期', () => {
  const now = new Date(2026, 10, 29, 9);
  for (let grade = 1; grade <= 9; grade++) {
    if (!isSchoolGrade(grade)) throw new Error('Invalid fixture grade');
    const target = getExamTarget(grade, now, 'zhongkao', '2001-06-14T09:00');
    expect([target.getFullYear(), target.getMonth() + 1, target.getDate()]).toEqual([2027 + 9 - grade, 6, 14]);
  }
  const target = getExamTarget(9, new Date(2027, 6, 20, 10, 30), 'zhongkao', '2001-07-20T10:30');
  expect([target.getFullYear(), target.getMonth() + 1, target.getDate(), target.getHours(), target.getMinutes()])
    .toEqual([2028, 7, 20, 10, 30]);
  expect(() => getExamTarget(10, now, 'zhongkao', '2001-06-14T09:00')).toThrow('高中年级不适用');
  for (const invalid of ['2001-02-29T09:00', '2001-02-30T09:00', '2001-06-14T24:00', 'bad']) {
    expect(() => getExamTarget(9, now, 'zhongkao', invalid)).toThrow('考试月日或时间无效');
  }
});

it('小学初中同时显示两种考试，高中仅高考，显示开关互不影响', () => {
  const settings: AppSettings = { ...defaults.settings, grade: 7, theme: 'light',
    weekParity: { referenceDate: '2026-09-07', referenceParity: 'odd' }, dayOverrides: [], windowLevel: 'top', rewardItems: [], punishmentItems: [],
    countdowns: structuredClone(defaults.settings.countdowns) };
  const now = new Date(2026, 10, 29);
  expect(getDisplayedCountdowns(settings, now, now).map(item => item.id)).toEqual(['zhongkao', 'gaokao']);
  settings.grade = 1;
  expect(getDisplayedCountdowns(settings, now, now)).toHaveLength(2);
  settings.grade = 10;
  expect(getDisplayedCountdowns(settings, now, now).map(item => item.id)).toEqual(['gaokao']);
  settings.grade = 7;
  settings.countdowns[0].showCountdown = false;
  expect(getDisplayedCountdowns(settings, now, now).map(item => item.id)).toEqual(['zhongkao']);
  settings.countdowns[1].showCountdown = false;
  expect(getDisplayedCountdowns(settings, now, now)).toHaveLength(0);
  settings.countdowns[0].showCountdown = true;
  expect(getDisplayedCountdowns(settings, now, now).map(item => item.id)).toEqual(['gaokao']);
});

it('值日轮换不含起始日、跳过周日，长跨度与逐日计数相同', () => {
  for (let weekday = 1; weekday <= 7; weekday++) {
    const start = new Date(2026, 1, weekday, 12);
    const cursor = new Date(start);
    let expected = 0;
    for (let offset = 0; offset < 42; offset++) {
      expect(schoolDayOffset(dateKey(start), dateKey(cursor))).toBe(expected);
      cursor.setDate(cursor.getDate() + 1);
      if (cursor.getDay() !== 0) expected++;
    }
  }
  expect(schoolDayOffset('2000-01-01', '2400-01-01')).toBe(146097 * 6 / 7);
  expect(schoolDayOffset('2026-03-01', '2026-02-01')).toBe(0);
  expect(schoolDayOffset('bad', '2026-03-01')).toBe(0);
});

const baseSettings = {
  preparationBellMinutes: 2,
  periodTimes: {
    '11': { start: '18:00', end: '18:50' },
    '12': { start: '19:00', end: '19:50' },
  },
} as unknown as AppSettings;

function lessons(day: string, time: string, overrides = noOverrides) {
  const now = new Date(`${day}T${time}:00`);
  return getCoursesForDate(day, timetable, courses, parity, overrides, now);
}

describe('今日视图状态与倒计时', () => {
  it('正在上课优先，下一节和后续课程状态正确', () => {
    const now = new Date('2026-09-07T08:10:00');
    const statuses = getCourseStatuses(lessons('2026-09-07', '08:10'), now);
    expect(statuses['2026-09-07-1']).toBe('current');
    expect(statuses['2026-09-07-2']).toBe('next');
    expect(statuses['2026-09-07-3']).toBe('future');
  });

  it('课间时上一节已结束，下一节为红色语义对应的 next', () => {
    const now = new Date('2026-09-07T09:35:00');
    const statuses = getCourseStatuses(lessons('2026-09-07', '09:35'), now);
    expect(statuses['2026-09-07-1']).toBe('ended');
    expect(statuses['2026-09-07-2']).toBe('ended');
    expect(statuses['2026-09-07-3']).toBe('next');
    expect(statuses['2026-09-07-4']).toBe('future');
  });

  it('放学由最后一节课程结束时间决定（含两节晚自习）', () => {
    const dismissal = getDismissal(lessons('2026-09-07', '12:00'));
    expect(dismissal).not.toBeNull();
    expect(dateKey(dismissal!)).toBe('2026-09-07');
    expect(dismissal!.getHours()).toBe(19);
    expect(dismissal!.getMinutes()).toBe(50);
  });

  it('已结束课程搜索未来 7 天内最近同名课程', () => {
    const now = new Date('2026-09-07T08:45:00');
    const next = findNextSameCourse('英语', now, timetable, courses, parity, noOverrides);
    expect(next?.date).toBe('2026-09-08');
    expect(next?.period).toBe(3);
    expect(next?.start).toBe('09:40');
    expect(findNextSameCourse('不存在的课程', now, timetable, courses, parity, noOverrides)).toBeNull();
  });

  it('预备铃和下课提醒按作息表分钟触发', () => {
    const atBell = lessons('2026-09-07', '08:48');
    expect(getReminder(new Date('2026-09-07T08:48:10'), atBell)?.kind).toBe('bell');
    expect(getReminder(new Date('2026-09-07T09:30:00'), atBell)?.kind).toBe('dismiss');
    expect(getReminder(new Date('2026-09-07T09:31:00'), atBell)).toBeNull();
  });
});

describe('周六课程', () => {
  it('七节课程、指定时刻和 13:40 放学均正确', () => {
    const saturday = lessons('2026-09-12', '08:00');
    expect(saturday.map((item) => item.course)).toEqual(['物理', '物理', '数学', '数学', '英语听力', '语文', '英语']);
    expect(saturday.map((item) => `${item.start}-${item.end}`)).toEqual([
      '08:00-08:40', '08:50-09:30', '09:40-10:20', '10:30-11:10',
      '11:50-12:10', '12:10-12:50', '13:00-13:40',
    ]);
    expect(getDismissal(saturday)?.getHours()).toBe(13);
    expect(getDismissal(saturday)?.getMinutes()).toBe(40);
    expect(timetable.saturdayLunch).toEqual({ start: '11:45', end: '12:20', name: '午餐、通风' });
  });
});

describe('单双周与临时调课', () => {
  it('按周推算单双周并切换美术/音乐、劳技/心理', () => {
    expect(getWeekParity('2026-09-07', parity)).toBe('odd');
    expect(getWeekParity('2026-09-14', parity)).toBe('even');
    expect(getWeekParity('2026-09-21', parity)).toBe('odd');
    expect(lessons('2026-09-08', '08:00')[8].course).toBe('美术');
    expect(lessons('2026-09-15', '08:00')[8].course).toBe('音乐');
    expect(lessons('2026-09-10', '08:00')[8].course).toBe('劳技');
    expect(lessons('2026-09-17', '08:00')[8].course).toBe('心理');
  });

  it('临时调课优先，过期自动删除并恢复固定课表', () => {
    const override: TemporaryOverride = { id: 'temp', date: '2026-09-07', period: 1, course: '化学', expiresAt: '2026-09-13T00:00' };
    expect(lessons('2026-09-07', '08:00', [override])[0].course).toBe('化学');
    expect(lessons('2026-09-07', '08:00', [override])[0].source).toBe('override');
    expect(pruneExpiredOverrides([override], new Date('2026-09-13T00:00:00'))).toEqual([]);
    expect(lessons('2026-09-07', '08:00', []).at(0)?.course).toBe('英语');
  });

  it('默认识别本周日 00:00 为失效时间', () => {
    expect(getDefaultExpiry(new Date('2026-09-07T08:00:00'))).toBe('2026-09-13T00:00');
    expect(getDefaultExpiry(new Date('2026-09-13T00:00:00'))).toBe('2026-09-20T00:00');
  });

  it('临时调课可以添加固定课表不存在的节次，并按时间排序', () => {
    const override: TemporaryOverride = { id: 'extra', date: '2026-09-12', period: 8,
      course: '实验', expiresAt: '2026-09-13T00:00', start: '14:00', end: '14:40' };
    const result = lessons('2026-09-12', '08:00', [override]);
    expect(result).toHaveLength(courses.saturday.length + 1);
    expect(result.at(-1)).toMatchObject({ period: 8, course: '实验', source: 'override',
      start: '14:00', end: '14:40' });
    expect(getDismissal(result)).toEqual(new Date('2026-09-12T14:40:00'));
  });
});

describe('晚自习、课堂状态与特殊日期', () => {
  it('作息表包含两节晚自习 18:00-18:50 与 19:00-19:50', () => {
    const periods = getEffectivePeriods(timetable, baseSettings);
    expect(periods).toHaveLength(12);
    expect(periods[10]).toMatchObject({ period: 11, start: '18:00', end: '18:50' });
    expect(periods[11]).toMatchObject({ period: 12, start: '19:00', end: '19:50' });
  });

  it('预备铃按设置提前分钟数计算', () => {
    const periods = getEffectivePeriods(timetable, { ...baseSettings, preparationBellMinutes: 3 } as AppSettings);
    expect(periods[1].preparationBell).toBe('08:47');
    expect(periods[10].preparationBell).toBe('17:57');
  });

  it('课堂状态三态：上课 / 即将上课 / 下课', () => {
    const during = lessons('2026-09-07', '09:00');
    expect(getClassStatus(during, new Date('2026-09-07T09:00:00'))).toBe('class');
    expect(getClassStatus(during, new Date('2026-09-07T09:38:30'))).toBe('soon');
    expect(getClassStatus(during, new Date('2026-09-07T09:35:00'))).toBe('rest');
  });

  it('节假日放假当天没有课程，调休按指定星期上课', () => {
    const now = new Date('2026-09-07T08:00:00');
    const holiday = getCoursesForDate('2026-09-07', timetable, courses, parity, noOverrides, now, [{ id: 'h', date: '2026-09-07', name: '国庆', type: 'holiday' }]);
    expect(holiday).toHaveLength(0);
    const makeup = getCoursesForDate('2026-09-07', timetable, courses, parity, noOverrides, now, [{ id: 'm', date: '2026-09-07', name: '调休', type: 'makeup', sourceDay: 3 }]);
    expect(makeup[1].course).toBe('数学');
  });

  it('周日调休按指定星期上课，默认周日仍无课', () => {
    const now = new Date('2026-09-13T08:00:00');
    expect(getCoursesForDate('2026-09-13', timetable, courses, parity, noOverrides, now)).toHaveLength(0);
    const makeup = getCoursesForDate('2026-09-13', timetable, courses, parity, noOverrides, now,
      [{ id: 'm', date: '2026-09-13', name: '调休', type: 'makeup', sourceDay: 3 }]);
    expect(makeup).toHaveLength(12);
    expect(makeup[1].course).toBe('数学');
  });

  it('周日课表与节次备注生效，节次增删后按新的节次渲染', () => {
    const sundayCourses: CourseData = { ...courses, sunday: [
      { period: 1, course: '数学', start: '09:00', end: '09:40', note: '周末补课' },
    ] };
    const sunday = getCoursesForDate('2026-09-13', timetable, sundayCourses, parity, noOverrides,
      new Date('2026-09-13T09:00:00'), [{ id: 'm', date: '2026-09-13', name: '周日课', type: 'makeup', sourceDay: 0 }]);
    expect(sunday).toHaveLength(1);
    expect(sunday[0]).toMatchObject({ course: '数学', note: '周末补课', periodName: '周日第1节' });

    const settings = { ...defaults.settings, periods: [
      { period: 1, name: '第一节课', start: '08:00', end: '08:40', preparationBell: null, note: '' },
      { period: 2, name: '第二节课', start: '08:50', end: '09:30', preparationBell: '08:48', note: '含眼保健操' },
    ], rewardItems: [], punishmentItems: [] } as unknown as AppSettings;
    const effective = getEffectivePeriods(timetable, settings);
    expect(effective).toHaveLength(2);
    expect(effective[1].note).toBe('含眼保健操');
    const lessons = getCoursesForDate('2026-09-07', getEffectiveTimetable(timetable, settings), courses, parity, noOverrides,
      new Date('2026-09-07T08:00:00'));
    expect(lessons).toHaveLength(2);
    expect(lessons[1].note).toBe('含眼保健操');
  });
});

describe('值日与公告', () => {
  const dutySettings = {
    monitorStartDate: '2026-09-01', monitorStartNumber: 1, roster: '', rotationStartDate: '2026-09-01',
    rotationList: '甲、乙、丙、丁', dailyCount: 2, manualAssignments: {},
  };

  it('值日班长按上学日递增（周日不递增），40 个上学日后回到 1', () => {
    const settings = { ...dutySettings, monitorStartDate: '2026-09-07', monitorStartNumber: 1 };
    const at = new Date('2026-10-23T17:50:00');
    const students = Array.from({ length: 40 }, (_, index) => ({ id: index + 1, name: `学生${index + 1}` }));
    expect(getDutyInfo('2026-09-07', at, settings, students).monitorNumber).toBe(1);
    expect(getDutyInfo('2026-09-12', at, settings, students).monitorNumber).toBe(6);
    expect(getDutyInfo('2026-09-13', at, settings, students).monitorNumber).toBe(6);
    expect(getDutyInfo('2026-09-14', at, settings, students).monitorNumber).toBe(7);
    expect(getDutyInfo('2026-10-22', at, settings, students).monitorNumber).toBe(40);
    expect(getDutyInfo('2026-10-23', at, settings, students).monitorNumber).toBe(1);
  });

  it('班级信息栏全天可见，值日时段单独标记，名单按日轮换', () => {
    expect(getDutyInfo('2026-09-01', new Date('2026-09-01T17:49:00'), dutySettings).visible).toBe(true);
    expect(getDutyInfo('2026-09-01', new Date('2026-09-01T17:49:00'), dutySettings).dutyWindow).toBe(false);
    const visible = getDutyInfo('2026-09-01', new Date('2026-09-01T17:50:00'), dutySettings);
    expect(visible.visible).toBe(true);
    expect(visible.dutyWindow).toBe(true);
    expect(visible.students).toEqual(['甲', '乙']);
    expect(getDutyInfo('2026-09-02', new Date('2026-09-02T17:55:00'), dutySettings).students).toEqual(['丙', '丁']);
    expect(getDutyInfo('2026-09-01', new Date('2026-09-01T18:00:00'), dutySettings).dutyWindow).toBe(false);
  });

  it('未填写轮换名单时按 40 人名单自动轮换并自动读取姓名', () => {
    const names = Array.from({ length: 40 }, (_, index) => ({ id: index + 1, name: `学生${index + 1}` }));
    const info = getDutyInfo('2026-09-01', new Date('2026-09-01T10:00:00'), { ...dutySettings, rotationList: '' }, names);
    expect(info.monitorName).toBe('1号 学生1');
    expect(info.students).toEqual(['1号 学生1', '2号 学生2']);
  });

  it('周日不递增值日班长，周一继续按上学日递增', () => {
    const settings = { ...dutySettings, monitorStartDate: '2026-09-04', monitorStartNumber: 1, rotationStartDate: '2026-09-04', rotationList: '' };
    const names = Array.from({ length: 40 }, (_, index) => ({ id: index + 1, name: `学生${index + 1}` }));
    // 2026-09-04 为周五，次日为周六，再下一日为周日。
    expect(getDutyInfo('2026-09-04', new Date('2026-09-04T10:00:00'), settings, names).monitorNumber).toBe(1);
    expect(getDutyInfo('2026-09-05', new Date('2026-09-05T10:00:00'), settings, names).monitorNumber).toBe(2);
    expect(getDutyInfo('2026-09-06', new Date('2026-09-06T10:00:00'), settings, names).monitorNumber).toBe(2);
    expect(getDutyInfo('2026-09-07', new Date('2026-09-07T10:00:00'), settings, names).monitorNumber).toBe(3);
  });

  it('公告按时间范围过滤并按优先级排序', () => {
    const announcements: Announcement[] = [
      { id: 'a', title: '普通', content: '', startAt: '2026-09-01T08:00', endAt: '2026-09-01T18:00', priority: 1, enabled: true },
      { id: 'b', title: '重要', content: '', startAt: '2026-09-01T08:00', endAt: '2026-09-01T18:00', priority: 9, enabled: true },
      { id: 'c', title: '过期', content: '', startAt: '2026-08-01T08:00', endAt: '2026-08-31T18:00', priority: 99, enabled: true },
    ];
    expect(getActiveAnnouncements(announcements, new Date('2026-09-01T09:00:00')).map((item) => item.id)).toEqual(['b', 'a']);
    expect(getActiveAnnouncements(announcements, new Date('2026-09-02T09:00:00'))).toEqual([]);
  });

  it('值日按实际学号轮换，跳过删除的学号，空名单不产生虚构班长', () => {
    const settings = { ...dutySettings, rotationList: '', monitorStartDate: '2026-09-04',
      rotationStartDate: '2026-09-04', monitorStartNumber: 3 };
    const students = [{ id: 101, name: '同名' }, { id: 2, name: '同名' }, { id: 7, name: 'C' }];
    const at = new Date('2026-09-04T17:50');
    expect(getDutyInfo('2026-09-04', at, settings, students)).toMatchObject({
      monitorNumber: 7, monitorName: '7号 C', students: ['2号 同名', '7号 C'],
    });
    expect(getDutyInfo('2026-09-05', at, settings, students).monitorNumber).toBe(101);
    expect(getDutyInfo('2026-09-06', at, settings, students).monitorNumber).toBe(101);
    expect(getDutyInfo('2026-09-07', at, settings, students).monitorNumber).toBe(2);
    expect(getDutyInfo('2026-09-04', at, { ...settings, monitorStartNumber: 999 }, students).monitorNumber).toBe(2);
    expect(getDutyInfo('2026-09-04', at, settings, [])).toMatchObject({
      monitorNumber: 0, monitorName: '未配置学生名单', students: [],
    });
    expect(getDutyInfo('2026-09-04', at, { ...settings, roster: 'A、B、C' }, students).monitorName).toBe('7号 B');
  });
});
