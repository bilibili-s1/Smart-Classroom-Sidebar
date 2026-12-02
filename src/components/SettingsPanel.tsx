import { useMemo, useState, type ReactNode } from 'react';
import packageInfo from '../../package.json';
import {
  BellRing,
  BookOpen,
  CalendarClock,
  Clock3,
  Database,
  Info,
  KeyRound,
  LayoutDashboard,
  LockKeyhole,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  ShieldCheck,
  Timer,
  School,
  Trash2,
  Usb,
  UsersRound,
  X,
  ArrowLeftRight,
} from 'lucide-react';
import { dateKey, getDefaultExpiry, splitList, GRADE_LABELS, getClassDisplayName, getExamTarget, isSchoolGrade, isValidExamTarget, pad } from '../engine';
import { parseSubjectText, subjectText, uniqueCourseNames } from '../data';
import type {
  Announcement,
  AppSettings,
  AppStore,
  CourseData,
  CourseDetail,
  CourseValue,
  CountdownItem,
  DayOverride,
  Gender,
  ReminderItem,
  SidebarPosition,
  Student,
  TemporaryOverride,
  WeekendCourse,
  TimetableData,
  UsbDrive,
  UsbKey,
} from '../types';

type Tab = 'school' | 'courses' | 'notices' | 'overrides' | 'roster' | 'appearance' | 'countdown' | 'time' | 'security' | 'lock' | 'about';

interface Props {
  store: AppStore;
  timetable: TimetableData;
  courses: CourseData;
  students: Student[];
  now: Date;
  usbDrives: UsbDrive[];
  dataPath: string;
  onSaved: (settings: AppSettings, overrides: TemporaryOverride[], announcements: Announcement[], position: SidebarPosition) => Promise<boolean>;
  onClose: () => void;
  onLock: () => void;
  onResetLayout: () => void;
  onRestored: (store: AppStore) => void;
}

const tabs: Array<{ id: Tab; label: string; icon: typeof Settings2 }> = [
  { id: 'school', label: '学校设置', icon: School },
  { id: 'courses', label: '课程表编辑', icon: BookOpen },
  { id: 'notices', label: '公告设置', icon: BellRing },
  { id: 'overrides', label: '调课设置', icon: CalendarClock },
  { id: 'roster', label: '名单设置', icon: UsersRound },
  { id: 'appearance', label: '外观显示', icon: LayoutDashboard },
  { id: 'countdown', label: '定时设置', icon: Timer },
  { id: 'time', label: '时间设置', icon: Clock3 },
  { id: 'security', label: '密码设置', icon: ShieldCheck },
  { id: 'lock', label: '锁屏与系统', icon: LockKeyhole },
  { id: 'about', label: '关于', icon: Info },
];

const WEEKDAYS = [
  { value: 1, label: '周一' },
  { value: 2, label: '周二' },
  { value: 3, label: '周三' },
  { value: 4, label: '周四' },
  { value: 5, label: '周五' },
];

export function SettingsPanel(props: Props) {
  const { store, timetable, courses, now, usbDrives, onClose, onLock } = props;
  const [tab, setTab] = useState<Tab>('courses');
  const [settings, setSettings] = useState<AppSettings>(() => structuredClone(store.settings));
  const [overrides, setOverrides] = useState<TemporaryOverride[]>(() => structuredClone(store.overrides));
  const [announcements, setAnnouncements] = useState<Announcement[]>(() => structuredClone(store.announcements));
  const [position, setPosition] = useState<SidebarPosition>(store.layout.position);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  async function saveAll() {
    const normalized = { ...settings, schoolName: settings.schoolName.trim(),
      schoolShortName: settings.schoolShortName.trim(), classNumber: settings.classNumber.trim() };
    if (!normalized.schoolName || !normalized.schoolShortName || !normalized.classNumber) {
      setMessage('保存失败：请填写学校全称、侧边栏简称和班级');
      return;
    }
    setSaving(true);
    setMessage('');
    const ok = await props.onSaved(normalized, overrides, announcements, position);
    setMessage(ok ? '所有修改已保存' : '保存失败，请检查输入后重试');
    setSaving(false);
    if (ok) {
      setSettings(normalized);
      setTimeout(() => setMessage(''), 2200);
    }
  }

  return (
    <div className="settings-backdrop" data-interactive="true" onPointerDown={() => window.desktopApi.activity()} onKeyDown={() => window.desktopApi.activity()}>
      <section className="settings-panel" role="dialog" aria-modal="true" aria-label="设置" data-testid="settings-panel">
        <header className="settings-header">
          <div><span className="eyebrow">教师管理</span><h2>课堂侧边栏设置</h2><p>3 分钟无操作将自动锁定，修改后请点击底部“保存全部修改”。</p></div>
          <div className="settings-header-actions"><button className="button secondary" onClick={onLock}><LockKeyhole size={19} />立即锁定</button><button className="icon-button" onClick={onClose} aria-label="关闭设置"><X size={25} /></button></div>
        </header>
        <div className="settings-layout">
          <nav className="settings-nav">
            {tabs.map(({ id, label, icon: Icon }) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => { setTab(id); setMessage(''); }} data-testid={`settings-tab-${id}`}><Icon size={20} /><span>{label}</span></button>)}
          </nav>
          <div className="settings-content">
            {tab === 'school' && <SchoolSettings settings={settings} setSettings={setSettings} />}
            {tab === 'courses' && <CourseEditorTab settings={settings} setSettings={setSettings} courses={courses} timetable={timetable} />}
            {tab === 'notices' && <NoticeSettings announcements={announcements} setAnnouncements={setAnnouncements} now={now} />}
            {tab === 'overrides' && <OverrideSettings settings={settings} setSettings={setSettings} overrides={overrides} setOverrides={setOverrides} timetable={timetable} courses={courses} now={now} />}
            {tab === 'roster' && <RosterSettings settings={settings} setSettings={setSettings} students={props.students} now={now} />}
            {tab === 'appearance' && <AppearanceSettings settings={settings} setSettings={setSettings} position={position} setPosition={setPosition} onResetLayout={props.onResetLayout} />}
            {tab === 'countdown' && <CountdownSettings settings={settings} setSettings={setSettings} />}
            {tab === 'time' && <TimeSettings settings={settings} setSettings={setSettings} now={now} />}
            {tab === 'security' && <SecuritySettings settings={settings} setSettings={setSettings} usbDrives={usbDrives} />}
            {tab === 'lock' && <LockSettings settings={settings} setSettings={setSettings} dataPath={props.dataPath} onResetLayout={props.onResetLayout} onRestored={props.onRestored} />}
            {tab === 'about' && <AboutSettings />}
          </div>
        </div>
        <footer className="settings-footer"><span className={message.includes('失败') ? 'form-error' : 'save-message'}>{message}</span><button className="button primary save-all" onClick={saveAll} disabled={saving} data-testid="settings-save"><Save size={20} />{saving ? '正在保存…' : '保存全部修改'}</button></footer>
      </section>
    </div>
  );
}

function SchoolSettings({ settings, setSettings }: { settings: AppSettings; setSettings: (value: AppSettings) => void }) {
  return (
    <SettingsSection title="学校设置" description="侧边栏显示学校简称，锁屏显示学校全称，保存后与界面同步。">
      <div className="form-grid three">
        <Field label="学校全称"><input value={settings.schoolName} onChange={e => setSettings({ ...settings, schoolName: e.target.value })} /></Field>
        <Field label="侧边栏简称"><input value={settings.schoolShortName} onChange={e => setSettings({ ...settings, schoolShortName: e.target.value })} /></Field>
        <Field label="校徽占位文字"><input value={settings.badgeText} maxLength={4} onChange={e => setSettings({ ...settings, badgeText: e.target.value })} /></Field>
      </div>
      <ClassSettings settings={settings} setSettings={setSettings} />
    </SettingsSection>
  );
}

function ClassSettings({ settings, setSettings }: { settings: AppSettings; setSettings: (value: AppSettings) => void }) {
  return (
    <div className="subsection">
      <h3>班级设置</h3>
      <p className="muted-text">选择年级并填写班级编号或名称（不含“班”字），保存后同步侧边栏和课程表。</p>
      <div className="form-grid two">
        <Field label="年级"><select value={settings.grade} onChange={e => {
          const grade = Number(e.target.value);
          if (isSchoolGrade(grade)) setSettings({ ...settings, grade });
        }} data-testid="class-grade">
          {GRADE_LABELS.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
        </select></Field>
        <Field label="班级"><input value={settings.classNumber} placeholder="如 1、实验" onChange={e => setSettings({ ...settings, classNumber: e.target.value })} data-testid="class-number" /></Field>
      </div>
      <p data-testid="class-preview">界面显示：{getClassDisplayName(settings)}</p>
      <p className="muted-text">考试月日、时间和是否显示请在“定时设置”中配置。小学、初中支持中考和高考，高中仅显示高考；年份依年级和系统时间自动计算。</p>
    </div>
  );
}

/* ---------------- 1. 课程表编辑 ---------------- */

function CourseEditorTab({ settings, setSettings, courses, timetable }: { settings: AppSettings; setSettings: (settings: AppSettings) => void; courses: CourseData; timetable: TimetableData }) {
  const names = useMemo(() => uniqueCourseNames(courses, settings), [courses, settings]);
  const [selectedCourse, setSelectedCourse] = useState(names.includes('语文') ? '语文' : names[0]);
  const detail = settings.courseDetails[selectedCourse] || { teacher: '', location: '', supplies: '', notes: '' };
  const patch = (value: Partial<AppSettings>) => setSettings({ ...settings, ...value });

  const periods = settings.periods?.length ? settings.periods : timetable.periods;

  function periodTime(period: number): { start: string; end: string } {
    const base = periods.find((item) => item.period === period);
    return settings.periodTimes?.[String(period)] || { start: base?.start || '08:00', end: base?.end || '08:40' };
  }

  function setPeriodTime(period: number, field: 'start' | 'end', value: string) {
    const current = periodTime(period);
    const times = { ...settings.periodTimes, [String(period)]: { ...current, [field]: value } };
    patch({ periodTimes: times, periods: periods.map((item) => item.period === period ? { ...item, [field]: value } : item) });
  }

  function setPeriodNote(period: number, value: string) {
    patch({ periods: periods.map((item) => item.period === period ? { ...item, note: value } : item) });
  }

  function rebuildPeriods(list: typeof periods) {
    const renumbered = list.map((item, index) => ({ ...item, period: index + 1 }));
    const times = Object.fromEntries(renumbered.map((item) => [String(item.period), { start: item.start, end: item.end }]));
    const overrides: Record<string, CourseValue> = {};
    for (const day of [1, 2, 3, 4, 5]) {
      const values = renumbered.map((_, index) => settings.fixedCourseOverrides[`${day}-${index + 1}`]
        ?? courses.weekdays[String(day)]?.[index]);
      values.forEach((value, index) => {
        const text = subjectText(value);
        if (text) overrides[`${day}-${index + 1}`] = parseSubjectText(text);
      });
    }
    patch({ periods: renumbered, periodTimes: times, fixedCourseOverrides: overrides });
  }

  function addPeriod() {
    const last = periods[periods.length - 1];
    const start = last?.end || '19:00';
    const end = `${String(Math.min(23, Number(start.slice(0, 2)) + 1)).padStart(2, '0')}:00`;
    rebuildPeriods([...periods, { period: periods.length + 1, name: `第${periods.length + 1}节课`, start, end, preparationBell: null, note: '' }]);
  }

  function removePeriod(period: number) {
    rebuildPeriods(periods.filter((item) => item.period !== period));
  }

  function setSubject(day: number, period: number, text: string) {
    const key = `${day}-${period}`;
    const next = { ...settings.fixedCourseOverrides };
    const value = parseSubjectText(text);
    if (!value) delete next[key];
    else next[key] = value;
    patch({ fixedCourseOverrides: next });
  }

  // 调序：直接交换两行的全部内容——科目、上课/下课时间、备注一并互换，节次编号不变。
  const [swapSource, setSwapSource] = useState<number | null>(null);
  function handleSwapRow(period: number) {
    if (swapSource === null) { setSwapSource(period); return; }
    if (swapSource === period) { setSwapSource(null); return; }
    const rowA = periods.find((item) => item.period === swapSource);
    const rowB = periods.find((item) => item.period === period);
    if (!rowA || !rowB) { setSwapSource(null); return; }
    const nextPeriods = periods.map((item) => {
      if (item.period === swapSource) return { ...rowB, period: item.period };
      if (item.period === period) return { ...rowA, period: item.period };
      return item;
    });
    const times = { ...settings.periodTimes };
    times[String(swapSource)] = { start: rowB.start, end: rowB.end };
    times[String(period)] = { start: rowA.start, end: rowA.end };
    const next = { ...settings.fixedCourseOverrides };
    for (const day of WEEKDAYS.map((item) => item.value)) {
      const keyA = `${day}-${swapSource}`;
      const keyB = `${day}-${period}`;
      // 写入两行的实际显示科目（覆盖值或原始课表默认值），确保交换生效。
      const subjectA = next[keyA] ?? courses.weekdays[String(day)]?.[swapSource - 1] ?? '';
      const subjectB = next[keyB] ?? courses.weekdays[String(day)]?.[period - 1] ?? '';
      if (!subjectB) delete next[keyA]; else next[keyA] = subjectB;
      if (!subjectA) delete next[keyB]; else next[keyB] = subjectA;
    }
    patch({ periods: nextPeriods, periodTimes: times, fixedCourseOverrides: next });
    setSwapSource(null);
  }

  function updateDetail(value: Partial<CourseDetail>) {
    patch({ courseDetails: { ...settings.courseDetails, [selectedCourse]: { ...detail, ...value } } });
  }

  const weekend = (day: 6 | 0): WeekendCourse[] => day === 6
    ? (settings.saturdayCourses ?? courses.saturday.map((item) => ({ ...item })))
    : (settings.sundayCourses ?? courses.sunday?.map((item) => ({ ...item })) ?? []);

  function patchWeekend(day: 6 | 0, list: WeekendCourse[]) {
    patch(day === 6 ? { saturdayCourses: list } : { sundayCourses: list });
  }

  function setWeekend(day: 6 | 0, index: number, field: keyof WeekendCourse, value: string) {
    const list = weekend(day).map((item) => ({ ...item }));
    if (!list[index]) return;
    (list[index] as Record<string, string | number>)[field] = field === 'period' ? Number(value) : value;
    patchWeekend(day, list);
  }

  function addWeekend(day: 6 | 0) {
    const list = weekend(day).map((item) => ({ ...item }));
    const last = list[list.length - 1];
    const start = last?.end || '08:00';
    const end = `${String(Math.min(23, Number(start.slice(0, 2)) + 1)).padStart(2, '0')}:00`;
    list.push({ period: list.length + 1, course: '', start, end, note: '' });
    patchWeekend(day, list);
  }

  function removeWeekend(day: 6 | 0, index: number) {
    patchWeekend(day, weekend(day).filter((_, i) => i !== index).map((item, i) => ({ ...item, period: i + 1 })));
  }

  return (
    <SettingsSection title="课程表编辑" description="按周课表直接编辑：每行可改上课时间、下课时间和各科课程，单双周课程用“/”分隔（例如 美术/音乐）。节次旁的调序按钮可直接交换两行课程（两行科目整行互换，时间不变）。原始转录保持不变，本地调整优先应用。">
      <div className="week-editor">
        <div className="week-editor-head">
          <span>节次</span><span>时间</span><span>备注</span>
          {WEEKDAYS.map((day) => <span key={day.value}>{day.label}</span>)}
        </div>
        {periods.map((period) => (
          <div className={`week-editor-row ${swapSource === period.period ? 'is-source' : ''} ${swapSource !== null && swapSource !== period.period ? 'is-target' : ''}`} key={period.period}>
            <span className="week-editor-period"><strong>第 {period.period} 节</strong><small>{period.name}</small>
              <button className="week-swap-button" onClick={() => handleSwapRow(period.period)}
                aria-label={`调序第${period.period}节`} title={swapSource === null ? '点击后选择另一行，交换两行课程' : '点击目标行完成交换'}
                data-testid={`week-swap-row-${period.period}`}><ArrowLeftRight size={13} /></button>
            </span>
            <span className="week-editor-time">
              <input type="time" value={periodTime(period.period).start} onChange={(event) => setPeriodTime(period.period, 'start', event.target.value)} aria-label={`第${period.period}节上课时间`} />
              <input type="time" value={periodTime(period.period).end} onChange={(event) => setPeriodTime(period.period, 'end', event.target.value)} aria-label={`第${period.period}节下课时间`} />
            </span>
            <input className="week-editor-note" value={period.note || ''} onChange={(event) => setPeriodNote(period.period, event.target.value)} placeholder="如：含眼保健操、晚自习" aria-label={`第${period.period}节备注`} data-testid={`period-note-${period.period}`} />
            {WEEKDAYS.map((day) => (
              <input
                key={day.value}
                className="week-editor-cell"
                value={subjectText(settings.fixedCourseOverrides[`${day.value}-${period.period}`] ?? courses.weekdays[String(day.value)]?.[period.period - 1])}
                onChange={(event) => setSubject(day.value, period.period, event.target.value)}
                placeholder="—"
                aria-label={`${day.label}第${period.period}节`}
                data-testid={`week-cell-${day.value}-${period.period}`}
              />
            ))}
            <button className="icon-button danger" onClick={() => removePeriod(period.period)} aria-label={`删除第${period.period}节`} data-testid={`period-remove-${period.period}`}><Trash2 size={16} /></button>
          </div>
        ))}
      </div>
      <div className="row-actions"><button className="button secondary" onClick={addPeriod} data-testid="period-add"><Plus size={18} />添加一节课</button></div>
      <p className="muted-text">每节课的时间与备注均可单独修改；晚自习与其他课一样是普通节次，看班老师请在下方“课程详情”里选择“晚自习”后填写。</p>

      {([6, 0] as const).map((day) => {
        const label = day === 6 ? '周六' : '周日';
        return (
          <div className="subsection" key={day}>
            <div className="subsection-title"><div><h3>{label}课程</h3><p>{label}每节课的时间、课程与备注均可单独增删改。</p></div></div>
            <div className="saturday-editor">
              {weekend(day).map((item, index) => (
                <div className="saturday-row" key={`${day}-${index}`}>
                  <span>第 {item.period} 节</span>
                  <input value={item.course} onChange={(event) => setWeekend(day, index, 'course', event.target.value)} aria-label={`${label}第${item.period}节课程`} data-testid={`weekend-${day}-course-${index}`} />
                  <input type="time" value={item.start} onChange={(event) => setWeekend(day, index, 'start', event.target.value)} aria-label={`${label}第${item.period}节上课时间`} data-testid={`weekend-${day}-start-${index}`} />
                  <input type="time" value={item.end} onChange={(event) => setWeekend(day, index, 'end', event.target.value)} aria-label={`${label}第${item.period}节下课时间`} data-testid={`weekend-${day}-end-${index}`} />
                  <input value={item.note || ''} onChange={(event) => setWeekend(day, index, 'note', event.target.value)} aria-label={`${label}第${item.period}节备注`} data-testid={`weekend-${day}-note-${index}`} />
                  <button className="icon-button danger" onClick={() => removeWeekend(day, index)} aria-label={`删除${label}第${item.period}节`} data-testid={`weekend-${day}-remove-${index}`}><Trash2 size={16} /></button>
                </div>
              ))}
            </div>
            <div className="row-actions"><button className="button secondary" onClick={() => addWeekend(day)} data-testid={`weekend-${day}-add`}><Plus size={18} />添加{label}课程</button></div>
          </div>
        );
      })}

      <div className="subsection">
        <div className="subsection-title"><div><h3>课程详情</h3><p>原图没有这些字段，默认留空，由老师填写。</p></div></div>
        <Field label="选择课程"><select value={selectedCourse} onChange={(e) => setSelectedCourse(e.target.value)}>{names.map((name) => <option key={name}>{name}</option>)}</select></Field>
        <div className="form-grid two"><Field label="任课老师"><input value={detail.teacher} onChange={(e) => updateDetail({ teacher: e.target.value })} placeholder="待填写" /></Field><Field label="上课地点"><input value={detail.location} onChange={(e) => updateDetail({ location: e.target.value })} placeholder="待填写" /></Field></div>
        <Field label="准备物品"><input value={detail.supplies} onChange={(e) => updateDetail({ supplies: e.target.value })} placeholder="如：课本、练习本、文具" /></Field>
        <Field label="备注"><textarea rows={3} value={detail.notes} onChange={(e) => updateDetail({ notes: e.target.value })} /></Field>
      </div>
      <div className="subsection"><div className="subsection-title"><div><h3>周课表颜色</h3><p>颜色只用于周课表，今日视图保持统一状态色。</p></div></div><div className="color-grid">{names.map((name) => <label key={name}><input type="color" value={settings.courseColors[name] || '#64748b'} onChange={(e) => patch({ courseColors: { ...settings.courseColors, [name]: e.target.value } })} /><span>{name}</span></label>)}</div></div>
    </SettingsSection>
  );
}

/* ---------------- 2. 公告设置 ---------------- */

function NoticeSettings({ announcements, setAnnouncements, now }: { announcements: Announcement[]; setAnnouncements: (value: Announcement[]) => void; now: Date }) {
  function update(id: string, patch: Partial<Announcement>) {
    setAnnouncements(announcements.map((item) => item.id === id ? { ...item, ...patch } : item));
  }
  function add() {
    const day = dateKey(now);
    setAnnouncements([...announcements, { id: crypto.randomUUID(), title: '新公告', content: '', startAt: `${day}T08:00`, endAt: `${day}T18:00`, priority: 0, enabled: true }]);
  }
  return (
    <SettingsSection title="公告设置" description="数值越大优先级越高；开始时间后显示，结束时间后自动隐藏，可设置多条并排序。">
      <button className="button primary" onClick={add}><Plus size={19} />添加公告</button>
      <div className="editor-list">{announcements.map((item) => <article className="editor-card" key={item.id}><div className="editor-card-heading"><label className="check-label"><input type="checkbox" checked={item.enabled} onChange={(e) => update(item.id, { enabled: e.target.checked })} />启用</label><button className="icon-button danger" onClick={() => confirm('确定删除这条公告吗？') && setAnnouncements(announcements.filter((entry) => entry.id !== item.id))} aria-label="删除公告"><Trash2 size={19} /></button></div><div className="form-grid two"><Field label="标题"><input value={item.title} onChange={(e) => update(item.id, { title: e.target.value })} /></Field><Field label="优先级"><input type="number" value={item.priority} onChange={(e) => update(item.id, { priority: Number(e.target.value) })} /></Field></div><Field label="公告内容"><textarea rows={3} value={item.content} onChange={(e) => update(item.id, { content: e.target.value })} /></Field><div className="form-grid two"><Field label="开始显示"><input type="datetime-local" value={item.startAt} onChange={(e) => update(item.id, { startAt: e.target.value })} /></Field><Field label="结束显示"><input type="datetime-local" value={item.endAt} onChange={(e) => update(item.id, { endAt: e.target.value })} /></Field></div></article>)}</div>
    </SettingsSection>
  );
}

/* ---------------- 3. 调课设置 ---------------- */

function OverrideSettings({ settings, setSettings, overrides, setOverrides, timetable, courses, now }: {
  settings: AppSettings;
  setSettings: (value: AppSettings) => void;
  overrides: TemporaryOverride[];
  setOverrides: (value: TemporaryOverride[]) => void;
  timetable: TimetableData;
  courses: CourseData;
  now: Date;
}) {
  const names = uniqueCourseNames(courses, settings);
  const [form, setForm] = useState({ date: dateKey(now), period: 1, course: '语文', start: '08:00', end: '08:40', expiresAt: getDefaultExpiry(now) });
  const [dayForm, setDayForm] = useState({ date: dateKey(now), name: '法定节假日', type: 'holiday' as DayOverride['type'], sourceDay: 6 });

  function changePeriod(period: number) {
    const item = timetable.periods[period - 1];
    setForm({ ...form, period, start: item.start, end: item.end });
  }
  function add() {
    if (!form.date || !form.course.trim() || !form.expiresAt || !form.start || !form.end) return alert('请完整填写调课信息');
    if (form.start >= form.end) return alert('结束时间必须晚于开始时间');
    setOverrides([...overrides.filter((item) => !(item.date === form.date && item.period === form.period)), { id: crypto.randomUUID(), ...form, course: form.course.trim() }]);
  }
  function addDayOverride() {
    if (!dayForm.date) return alert('请选择日期');
    const list = (settings.dayOverrides || []).filter((item) => item.date !== dayForm.date);
    list.push({ id: crypto.randomUUID(), date: dayForm.date, name: dayForm.name.trim() || '特殊日期', type: dayForm.type, sourceDay: dayForm.type === 'makeup' ? Number(dayForm.sourceDay) : undefined });
    setSettings({ ...settings, dayOverrides: list });
  }

  return (
    <SettingsSection title="调课设置" description="临时调课优先于固定单双周课表，过期自动删除并恢复固定课程；节假日与调休按日期整体覆盖课表。">
      <div className="editor-card override-form">
        <div className="subsection-title"><div><h3>临时调课</h3><p>默认失效时间为本周日 00:00。</p></div></div>
        <div className="form-grid three"><Field label="日期"><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} data-testid="override-date" /></Field><Field label="节次"><select value={form.period} onChange={(e) => changePeriod(Number(e.target.value))}>{timetable.periods.map((period) => <option key={period.period} value={period.period}>第 {period.period} 节</option>)}</select></Field><Field label="调整为"><input list="course-name-options" value={form.course} onChange={(e) => setForm({ ...form, course: e.target.value })} /><datalist id="course-name-options">{names.map((name) => <option key={name} value={name} />)}</datalist></Field></div>
        <div className="form-grid three"><Field label="开始时间"><input type="time" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></Field><Field label="结束时间"><input type="time" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></Field><Field label="失效时间"><input type="datetime-local" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} /></Field></div>
        <button className="button secondary" onClick={() => setForm({ ...form, expiresAt: getDefaultExpiry(now) })}>设为本周日 00:00</button>
        <button className="button primary" onClick={add}><Plus size={18} />添加 / 替换调课</button>
      </div>
      <div className="editor-list">{overrides.map((item) => <div className="override-list-row" key={item.id}><div><strong>{item.date} · 第 {item.period} 节 → {item.course}</strong><span>{item.start} - {item.end} · 失效 {item.expiresAt.replace('T', ' ')}</span></div><button className="icon-button danger" onClick={() => confirm('确定删除这条临时调课吗？') && setOverrides(overrides.filter((entry) => entry.id !== item.id))}><Trash2 size={19} /></button></div>)}</div>

      <div className="subsection">
        <div className="subsection-title"><div><h3>节假日 / 调休</h3><p>放假当天不上课；调休上课按指定星期的课表执行。</p></div></div>
        <div className="form-grid three">
          <Field label="日期"><input type="date" value={dayForm.date} onChange={(e) => setDayForm({ ...dayForm, date: e.target.value })} /></Field>
          <Field label="类型"><select value={dayForm.type} onChange={(e) => setDayForm({ ...dayForm, type: e.target.value as DayOverride['type'] })}><option value="holiday">节假日（放假）</option><option value="makeup">调休（按指定星期上课）</option></select></Field>
          <Field label="名称"><input value={dayForm.name} onChange={(e) => setDayForm({ ...dayForm, name: e.target.value })} /></Field>
        </div>
        {dayForm.type === 'makeup' && (
          <Field label="调休按哪一天的课表"><select value={dayForm.sourceDay} onChange={(e) => setDayForm({ ...dayForm, sourceDay: Number(e.target.value) })}>{WEEKDAYS.map((day) => <option key={day.value} value={day.value}>{day.label}</option>)}</select></Field>
        )}
        <button className="button primary" onClick={addDayOverride}><Plus size={18} />添加 / 替换特殊日期</button>
        <div className="editor-list">{(settings.dayOverrides || []).map((item) => <div className="override-list-row" key={item.id}><div><strong>{item.date} · {item.name}</strong><span>{item.type === 'holiday' ? '全天放假' : `按${WEEKDAYS.find((day) => day.value === item.sourceDay)?.label || '指定'}课表上课`}</span></div><button className="icon-button danger" onClick={() => setSettings({ ...settings, dayOverrides: (settings.dayOverrides || []).filter((entry) => entry.id !== item.id) })}><Trash2 size={19} /></button></div>)}</div>
      </div>
    </SettingsSection>
  );
}

/* ---------------- 4. 名单设置 ---------------- */

function RosterSettings({ settings, setSettings, students: inheritedStudents, now }: { settings: AppSettings; setSettings: (value: AppSettings) => void; students: Student[]; now: Date }) {
  const genders = settings.studentGenders || {};
  const students = settings.students ?? inheritedStudents.map(student => ({
    ...student, gender: genders[String(student.id)] ?? student.gender,
  }));
  const duty = settings.duty;
  const maleCount = students.filter((student) => student.gender === 'male').length;
  const femaleCount = students.filter((student) => student.gender === 'female').length;
  const [manualDate, setManualDate] = useState(dateKey(now));
  const [manualNames, setManualNames] = useState('');
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [studentForm, setStudentForm] = useState<{ id: string; name: string; gender: Gender }>({ id: '', name: '', gender: '' });
  const [studentError, setStudentError] = useState('');
  const patchDuty = (value: Partial<typeof duty>) => setSettings({ ...settings, duty: { ...duty, ...value } });

  function setRoster(next: Student[]) {
    setSettings({ ...settings, students: next.sort((a, b) => a.id - b.id),
      studentGenders: Object.fromEntries(next.map(student => [String(student.id), student.gender])) });
  }

  function resetStudentForm() {
    setEditingIndex(null);
    setStudentForm({ id: '', name: '', gender: '' });
    setStudentError('');
  }

  function saveStudent() {
    const id = Number(studentForm.id);
    const name = studentForm.name.trim();
    if (!Number.isSafeInteger(id) || id <= 0) { setStudentError('学号必须为正整数'); return; }
    if (!name) { setStudentError('请填写学生姓名'); return; }
    if (students.some((student, index) => student.id === id && index !== editingIndex)) {
      setStudentError(`学号 ${id} 已存在，请使用唯一学号`);
      return;
    }
    const student: Student = { id, name, gender: studentForm.gender };
    setRoster(editingIndex === null ? [...students, student]
      : students.map((item, index) => index === editingIndex ? student : item));
    resetStudentForm();
  }

  return (
    <SettingsSection title="名单设置" description="可添加、删除和修改学生，学号为唯一正整数，可不连续，允许同名。修改后请点击底部“保存全部修改”。">
      <div className="subsection">
        <div className="subsection-title"><div><h3>值日班长</h3><p>按现有学号从小到大轮换，跳过周日；起始学号不存在时从下一个现有学号开始，超出末尾则从首位开始。</p></div></div>
        <div className="form-grid two"><Field label="起始日期"><input type="date" value={duty.monitorStartDate} onChange={(e) => patchDuty({ monitorStartDate: e.target.value })} /></Field><Field label="起始学号"><input type="number" min={1} value={duty.monitorStartNumber} onChange={(e) => patchDuty({ monitorStartNumber: Number(e.target.value) })} /></Field></div>
      </div>
      <div className="subsection">
        <div className="subsection-title"><div><h3>值日生</h3><p>可按名单轮换（留空则按现有学生名单自动轮换），也可手动指定某一天。</p></div></div>
        <div className="form-grid two"><Field label="轮换起始日期"><input type="date" value={duty.rotationStartDate} onChange={(e) => patchDuty({ rotationStartDate: e.target.value })} /></Field><Field label="每日值日人数"><input type="number" min={1} max={10} value={duty.dailyCount} onChange={(e) => patchDuty({ dailyCount: Number(e.target.value) })} /></Field></div>
        <Field label="自定义轮换名单（留空则按现有学生名单轮换，换行、逗号或顿号分隔）"><textarea rows={4} value={duty.rotationList} onChange={(e) => patchDuty({ rotationList: e.target.value })} /></Field>
        <div className="form-grid two"><Field label="手动指定日期"><input type="date" value={manualDate} onChange={(e) => setManualDate(e.target.value)} /></Field><Field label="姓名列表"><input value={manualNames} onChange={(e) => setManualNames(e.target.value)} placeholder="张同学、李同学" /></Field></div>
        <button className="button secondary" onClick={() => { patchDuty({ manualAssignments: { ...duty.manualAssignments, [manualDate]: splitList(manualNames) } }); setManualNames(''); }}><Plus size={18} />添加 / 替换手动安排</button>
      </div>
      <div className="subsection">
        <div className="subsection-title"><div><h3>学生名单与性别</h3><p>性别为空时，抽签中的“只抽男生/只抽女生”保持禁用。</p></div></div>
        <div className="student-gender-summary">
          <span>名单共 <strong>{students.length}</strong> 人</span>
          <span>已设为男生 <strong>{maleCount}</strong> 人</span>
          <span>已设为女生 <strong>{femaleCount}</strong> 人</span>
          <span>未设置 <strong>{students.length - maleCount - femaleCount}</strong> 人</span>
        </div>
        <p className="muted-text">性别请根据班级实际信息填写，不要根据姓名猜测。人数或学号变化保存后，人选池重建为全部现有学生、已抽记录重置，历史结果保留。</p>
        <div className="student-editor">
          <h3>{editingIndex === null ? '添加学生' : '编辑学生'}</h3>
          <div className="form-grid three">
            <Field label="学号"><input type="number" min={1} step={1} value={studentForm.id} onChange={e => setStudentForm({ ...studentForm, id: e.target.value })} data-testid="student-id-input" /></Field>
            <Field label="姓名"><input value={studentForm.name} onChange={e => setStudentForm({ ...studentForm, name: e.target.value })} data-testid="student-name-input" /></Field>
            <Field label="性别"><select value={studentForm.gender} onChange={e => setStudentForm({ ...studentForm, gender: e.target.value as Gender })} data-testid="student-gender-input"><option value="">未设置</option><option value="male">男生</option><option value="female">女生</option></select></Field>
          </div>
          {studentError && <p className="form-error" data-testid="student-form-error">{studentError}</p>}
          <div className="row-actions"><button className="button primary" onClick={saveStudent} data-testid="student-save">{editingIndex === null ? '添加学生' : '应用学生修改'}</button>{editingIndex !== null && <button className="button secondary" onClick={resetStudentForm}>取消编辑</button>}</div>
        </div>
        <div className="gender-student-grid">
          {students.map((student, index) => (
            <div key={student.id} className="gender-student-row" data-testid={`student-row-${student.id}`}>
              <span className="gender-id">{String(student.id).padStart(2, '0')}</span>
              <strong>{student.name}</strong>
              <select value={student.gender} onChange={(event) => setRoster(students.map(item => item.id === student.id ? { ...item, gender: event.target.value as Gender } : item))} aria-label={`${student.name}的性别`}>
                <option value="">未设置</option>
                <option value="male">男生</option>
                <option value="female">女生</option>
              </select>
              <button className="icon-button small" onClick={() => { setEditingIndex(index); setStudentForm({ id: String(student.id), name: student.name, gender: student.gender }); setStudentError(''); }} aria-label={`编辑学号${student.id}`} data-testid={`student-edit-${student.id}`}><Settings2 size={17} /></button>
              <button className="icon-button small danger" onClick={() => {
                if (!confirm(`确定删除学号 ${student.id} 的学生“${student.name}”吗？保存全部修改后生效。`)) return;
                setRoster(students.filter(item => item.id !== student.id));
                resetStudentForm();
              }} aria-label={`删除学号${student.id}`} data-testid={`student-delete-${student.id}`}><Trash2 size={17} /></button>
            </div>
          ))}
        </div>
        {!students.length && <p className="muted-text" data-testid="empty-student-roster">暂无学生，请添加学生后保存。</p>}
        <div className="subsection"><h3>学习小组</h3><p className="muted-text">当前从 8 个组号中随机抽取 1 组或多组。固定成员名单尚未确认，因此不分配学生到小组，也不臆造组员。</p></div>
        <button className="button secondary" onClick={() => confirm('确定清除全部学生性别设置吗？') && setRoster(students.map(student => ({ ...student, gender: '' })))}>清除全部性别设置</button>
      </div>
    </SettingsSection>
  );
}

/* ---------------- 5. 外观显示 ---------------- */

function AppearanceSettings({ settings, setSettings, position, setPosition, onResetLayout }: {
  settings: AppSettings;
  setSettings: (settings: AppSettings) => void;
  position: SidebarPosition;
  setPosition: (position: SidebarPosition) => void;
  onResetLayout: () => void;
}) {
  const patch = (value: Partial<AppSettings>) => setSettings({ ...settings, ...value });
  return (
    <SettingsSection title="外观显示" description="主题、字号、侧边栏位置与宽度、卡片透明度与状态指示器均可调整。">
      <Field label="界面主题"><select value={settings.theme} onChange={(e) => patch({ theme: e.target.value as 'light' | 'dark' })} data-testid="theme-select"><option value="light">浅色</option><option value="dark">深色</option></select></Field>
      <Field label="侧边栏位置">
        <div className="choice-row">{(['left', 'right', 'top'] as const).map((item) => <button key={item} className={position === item ? 'selected' : ''} onClick={() => setPosition(item)} data-testid={`position-${item}`}>{item === 'left' ? '左侧' : item === 'right' ? '右侧' : '上方'}</button>)}</div>
      </Field>
      <div className="slider-grid">
        <RangeField label="全局字号" value={settings.fontScale} min={0.9} max={1.3} step={0.05} display={`${Math.round(settings.fontScale * 100)}%`} onChange={(fontScale) => patch({ fontScale })} />
        <RangeField label="侧边栏宽度" value={settings.sidebarWidth} min={88} max={148} step={4} display={`${settings.sidebarWidth}px`} onChange={(sidebarWidth) => patch({ sidebarWidth })} />
        <RangeField label="侧边栏高度" value={settings.sidebarHeightRatio} min={0.4} max={1} step={0.05} display={`${Math.round(settings.sidebarHeightRatio * 100)}%`} onChange={(sidebarHeightRatio) => patch({ sidebarHeightRatio })} data-testid="sidebar-height-ratio" />
        <RangeField label="上方栏高度" value={settings.sidebarHeight} min={88} max={148} step={4} display={`${settings.sidebarHeight}px`} onChange={(sidebarHeight) => patch({ sidebarHeight })} />
        <RangeField label="卡片大小" value={settings.cardScale} min={0.9} max={1.2} step={0.05} display={`${Math.round(settings.cardScale * 100)}%`} onChange={(cardScale) => patch({ cardScale })} />
        <RangeField label="卡片不透明度" value={settings.cardOpacity} min={0.75} max={1} step={0.01} display={`${Math.round(settings.cardOpacity * 100)}%`} onChange={(cardOpacity) => patch({ cardOpacity })} />
      </div>
      <div className="subsection">
        <div className="subsection-title"><div><h3>常驻显示</h3><p>课堂状态指示器位于原校徽位置；班级信息合并值日与公告，常驻显示在侧边栏内，不占用屏幕顶部。</p></div></div>
        <label className="check-label"><input type="checkbox" checked={settings.statusIndicatorVisible} onChange={(e) => patch({ statusIndicatorVisible: e.target.checked })} data-testid="status-indicator-toggle" />显示课堂状态指示器</label>
        <label className="check-label"><input type="checkbox" checked={settings.classInfoBarVisible} onChange={(e) => patch({ classInfoBarVisible: e.target.checked })} />在侧边栏显示班级信息（值日班长 + 公告）</label>
      </div>
      <button className="button secondary" onClick={onResetLayout} data-testid="reset-layout"><RotateCcw size={19} />重置布局</button>
    </SettingsSection>
  );
}

/* ---------------- 6. 定时设置 ---------------- */

function CountdownSettings({ settings, setSettings }: { settings: AppSettings; setSettings: (value: AppSettings) => void }) {
  const list = settings.countdowns || [];
  const [form, setForm] = useState({ name: '新倒计时', target: '2027-06-07T09:00' });

  function update(id: string, patchValue: Partial<CountdownItem>) {
    setSettings({ ...settings, countdowns: list.map((item) => item.id === id ? { ...item, ...patchValue } : item) });
  }
  function setExamDate(item: CountdownItem, month: number, day: number, time: string) {
    const lastDay = new Date(2001, month, 0).getDate();
    update(item.id, { target: `2001-${pad(month)}-${pad(Math.min(day, lastDay))}T${time}` });
  }
  function add() {
    setSettings({ ...settings, countdowns: [...list, { id: crypto.randomUUID(), name: form.name.trim() || '倒计时', target: form.target, showCountdown: true, notify: false, popupSeconds: 10 }] });
  }
  function addReminder() {
    const reminders = settings.reminders || [];
    setSettings({ ...settings, reminders: [...reminders, { id: crypto.randomUUID(), time: '12:30', text: '新的定时提醒', enabled: true }] });
  }

  return (
    <SettingsSection title="定时设置" description="中考、高考月日和时刻可修改，年份按年级和系统时间自动计算。两者可独立选择显示；高中不显示中考。其他倒计时仍可手工指定完整日期。">
      <div className="subsection">
        <div className="subsection-title"><div><h3>倒计时</h3><p>不显示倒计时但保留提醒：取消“显示倒计时”，保留“到期提醒”。</p></div></div>
        <div className="editor-list">
          {list.map(item => {
            const exam = item.id === 'gaokao' || item.id === 'zhongkao';
            const applicable = item.id !== 'zhongkao' || settings.grade <= 9;
            const month = Number(item.target.slice(5, 7));
            const day = Number(item.target.slice(8, 10));
            const time = item.target.slice(11, 16);
            const target = (item.id === 'gaokao' || item.id === 'zhongkao') && applicable && isValidExamTarget(item.target)
              ? getExamTarget(settings.grade, new Date(), item.id, item.target) : null;
            return (
              <article className="editor-card" key={item.id} data-testid={`countdown-${item.id}`}>
                {exam && <h3>{item.id === 'gaokao' ? '高考倒计时' : '中考倒计时'}</h3>}
                <div className="editor-card-heading"><label className="check-label"><input type="checkbox" checked={item.showCountdown} disabled={!applicable} onChange={e => update(item.id, { showCountdown: e.target.checked })} data-testid={`countdown-show-${item.id}`} />显示倒计时</label><label className="check-label"><input type="checkbox" checked={item.notify} disabled={!applicable} onChange={e => update(item.id, { notify: e.target.checked })} />到期提醒</label>{!exam && <button className="icon-button danger" onClick={() => confirm('确定删除这个倒计时吗？') && setSettings({ ...settings, countdowns: list.filter(entry => entry.id !== item.id) })} aria-label="删除倒计时"><Trash2 size={19} /></button>}</div>
                {exam ? <>
                  <div className="form-grid three">
                    <Field label="考试月份"><select value={month} onChange={e => setExamDate(item, Number(e.target.value), day, time)} data-testid={`exam-month-${item.id}`}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}月</option>)}</select></Field>
                    <Field label="考试日期"><select value={day} onChange={e => setExamDate(item, month, Number(e.target.value), time)} data-testid={`exam-day-${item.id}`}>{Array.from({ length: new Date(2001, month, 0).getDate() }, (_, i) => <option key={i} value={i + 1}>{i + 1}日</option>)}</select></Field>
                    <Field label="考试时刻"><input type="time" value={time} onChange={e => setExamDate(item, month, day, e.target.value)} data-testid={`exam-time-${item.id}`} /></Field>
                  </div>
                  <Field label="提醒持续秒数"><input type="number" min={1} max={600} value={item.popupSeconds} onChange={e => update(item.id, { popupSeconds: Number(e.target.value) })} /></Field>
                  {!applicable ? <p className="muted-text">高中年级不适用中考倒计时；原显示偏好保留，切回小学或初中后生效。</p>
                    : target ? <Field label="自动目标时间"><input type="datetime-local" value={`${dateKey(target)}T${time}`} readOnly data-testid={`exam-target-${item.id}`} /></Field>
                      : <p className="form-error">请选择有效的考试月日和时刻</p>}
                </> : <div className="form-grid three"><Field label="名称"><input value={item.name} onChange={e => update(item.id, { name: e.target.value })} /></Field><Field label="目标时间"><input type="datetime-local" value={item.target} onChange={e => update(item.id, { target: e.target.value })} /></Field><Field label="提醒持续秒数"><input type="number" min={1} max={600} value={item.popupSeconds} onChange={e => update(item.id, { popupSeconds: Number(e.target.value) })} /></Field></div>}
              </article>
            );
          })}
        </div>
        <div className="form-grid two"><Field label="名称"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field><Field label="目标时间"><input type="datetime-local" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} /></Field></div>
        <button className="button primary" onClick={add}><Plus size={18} />添加倒计时</button>
      </div>
      <div className="subsection">
        <div className="subsection-title"><div><h3>定时提醒</h3><p>所有提醒统一显示为右下角小提示，3 秒自动收回。上下课与预备铃共用一个开关，只显示三条：预备铃、上课、下课。</p></div><label className="check-label"><input type="checkbox" checked={settings.classAlertsEnabled !== false} onChange={(e) => setSettings({ ...settings, classAlertsEnabled: e.target.checked })} />上下课与预备铃提醒</label></div>
        <div className="editor-list">
          {(settings.reminders || []).map((item) => (
            <div className="override-list-row" key={item.id}>
              <div><strong>{item.time} · {item.text}</strong><span>{item.enabled ? '已启用' : '已关闭'}</span></div>
              <div className="row-actions">
                <input type="time" value={item.time} onChange={(e) => setSettings({ ...settings, reminders: (settings.reminders || []).map((entry) => entry.id === item.id ? { ...entry, time: e.target.value } : entry) })} aria-label="提醒时间" />
                <input value={item.text} onChange={(e) => setSettings({ ...settings, reminders: (settings.reminders || []).map((entry) => entry.id === item.id ? { ...entry, text: e.target.value } : entry) })} aria-label="提醒文字" />
                <label className="check-label"><input type="checkbox" checked={item.enabled} onChange={(e) => setSettings({ ...settings, reminders: (settings.reminders || []).map((entry) => entry.id === item.id ? { ...entry, enabled: e.target.checked } : entry) })} />启用</label>
                <button className="icon-button danger" onClick={() => confirm('确定删除这条提醒吗？') && setSettings({ ...settings, reminders: (settings.reminders || []).filter((entry) => entry.id !== item.id) })}><Trash2 size={19} /></button>
              </div>
            </div>
          ))}
        </div>
        <button className="button secondary" onClick={addReminder}><Plus size={18} />添加提醒</button>
      </div>
    </SettingsSection>
  );
}

/* ---------------- 7. 时间设置 ---------------- */

function TimeSettings({ settings, setSettings, now }: { settings: AppSettings; setSettings: (value: AppSettings) => void; now: Date }) {
  const patch = (value: Partial<AppSettings>) => setSettings({ ...settings, ...value });

  return (
    <SettingsSection title="时间设置" description="单双周基准、模拟时间与预备铃设置。每节课的时间在“课程表编辑”中单独调整，放学时间按当日最后一节结束时间自动计算。">
      <div className="subsection">
        <div className="subsection-title"><div><h3>单双周</h3><p>选择“某周为单周”作为锚点，本周单双周自动推算。</p></div></div>
        <div className="form-grid two"><Field label="基准日期"><input type="date" value={settings.weekParity.referenceDate} onChange={(e) => patch({ weekParity: { ...settings.weekParity, referenceDate: e.target.value } })} /></Field><Field label="基准日期所在周"><select value={settings.weekParity.referenceParity} onChange={(e) => patch({ weekParity: { ...settings.weekParity, referenceParity: e.target.value as 'odd' | 'even' } })}><option value="odd">单周</option><option value="even">双周</option></select></Field></div>
      </div>
      <div className="subsection">
        <div className="subsection-title"><div><h3>模拟日期时间</h3><p>用于验收不同日期、单双周、课间和值日提醒，不影响系统时钟。</p></div><label className="switch"><input type="checkbox" checked={settings.simulation.enabled} onChange={(e) => patch({ simulation: { ...settings.simulation, enabled: e.target.checked } })} data-testid="simulation-enabled" /><span /></label></div>
        <Field label="模拟时间"><input type="datetime-local" step={1} value={settings.simulation.dateTime} onChange={(e) => patch({ simulation: { ...settings.simulation, dateTime: e.target.value } })} data-testid="simulation-datetime" /></Field>
      </div>
      <div className="subsection">
        <div className="subsection-title"><div><h3>预备铃</h3><p>预备铃默认上课前 2 分钟，可按需要调整。</p></div></div>
        <Field label="预备铃提前分钟数"><input type="number" min={0} max={15} value={settings.preparationBellMinutes} onChange={(e) => patch({ preparationBellMinutes: Math.max(0, Math.min(15, Number(e.target.value) || 0)) })} /></Field>
        <p className="muted-text">放学时间 = 当日最后一节课的结束时间。</p>
      </div>
    </SettingsSection>
  );
}

/* ---------------- 8. 密码设置 ---------------- */

function SecuritySettings({ settings, setSettings, usbDrives }: { settings: AppSettings; setSettings: (value: AppSettings) => void; usbDrives: UsbDrive[] }) {
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [message, setMessage] = useState('');
  const [usbForm, setUsbForm] = useState({ name: '', volumeLabel: '', capacity: '', serialNumber: '', fileSystem: '', diskModel: '', hardwareSerial: '', pnpDeviceId: '', volumeGuid: '' });
  const [drives, setDrives] = useState<UsbDrive[]>(usbDrives);

  async function changePassword() {
    if (passwords.next !== passwords.confirm) return setMessage('两次输入的新密码不一致');
    const result = await window.desktopApi.changePassword(passwords.current, passwords.next);
    setMessage(result.ok ? '密码已修改' : result.error || '修改失败');
    if (result.ok) setPasswords({ current: '', next: '', confirm: '' });
  }
  async function refresh() {
    const result = await window.desktopApi.refreshUsb();
    setDrives(result);
  }
  function addUsb() {
    const volumeLabel = usbForm.volumeLabel.trim();
    const capacity = usbForm.capacity.trim();
    const serialNumber = usbForm.serialNumber.trim();
    const filled = [volumeLabel, capacity, serialNumber].filter(Boolean).length;
    if (filled < 2) return setMessage('请至少填写 U 盘卷标、容量、序列号中的两项（最多留空一项）');
    const key: UsbKey = {
      id: crypto.randomUUID(), name: usbForm.name.trim() || volumeLabel || capacity,
      volumeLabel, capacity, serialNumber,
      fileSystem: usbForm.fileSystem.trim(), diskModel: usbForm.diskModel.trim(),
      hardwareSerial: usbForm.hardwareSerial.trim(), pnpDeviceId: usbForm.pnpDeviceId.trim(), volumeGuid: usbForm.volumeGuid.trim(),
    };
    setSettings({ ...settings, usbKeys: [...settings.usbKeys, key] });
    setMessage('已加入列表，请点击底部保存全部修改');
  }

  /** 一键录入：读取当前检测到的 U 盘全部信息，自动填入表单并登记。 */
  function quickAddUsb(drive: UsbDrive) {
    const volumeLabel = drive.volumeLabel || '';
    const capacity = drive.capacityBytes ? `${(drive.capacityBytes / 1e9).toFixed(2)}GB` : '';
    const serialNumber = drive.serialNumber || '';
    const filled = [volumeLabel, capacity, serialNumber].filter(Boolean).length;
    if (filled < 2) return setMessage('该 U 盘可读信息不足两项，无法一键录入');
    const key: UsbKey = {
      id: crypto.randomUUID(), name: volumeLabel || capacity || 'U 盘钥匙',
      volumeLabel, capacity, serialNumber,
      fileSystem: drive.fileSystem || '', driveType: drive.driveType || '',
      diskModel: drive.diskModel || '', hardwareSerial: drive.hardwareSerial || '',
      pnpDeviceId: drive.pnpDeviceId || '', volumeGuid: drive.volumeGuid || '',
    };
    setSettings({ ...settings, usbKeys: [...settings.usbKeys, key] });
    setMessage('已一键录入当前 U 盘的全部信息，请点击底部保存全部修改');
  }
  const reasonText = (drive: UsbDrive) => {
    if (drive.reason === 'SYSTEM_DRIVE') return '系统盘不可登记';
    if (drive.reason === 'FIXED_DISK' || drive.driveType === 'FIXED') return '本地固定磁盘不可登记';
    if (drive.reason === 'NO_IDENTITY') return '未读取到卷标与序列号';
    return drive.registerable === false ? '不可登记' : '可登记';
  };
  const capacityText = (bytes?: number) => {
    if (!bytes) return '未知';
    return `${(bytes / 1e9).toFixed(2)} GB`;
  };

  return (
    <SettingsSection title="密码设置" description="密码仅保存 scrypt 哈希；U 盘按卷标 + 卷序列号匹配，只读识别，不修改 U 盘内任何文件。">
      <div className="subsection"><h3><KeyRound size={20} />修改密码</h3><div className="form-grid three"><Field label="当前密码"><input type="password" value={passwords.current} onChange={(e) => setPasswords({ ...passwords, current: e.target.value })} /></Field><Field label="新密码（至少 6 位）"><input type="password" value={passwords.next} onChange={(e) => setPasswords({ ...passwords, next: e.target.value })} /></Field><Field label="确认新密码"><input type="password" value={passwords.confirm} onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })} /></Field></div><button className="button secondary" onClick={changePassword}>修改密码</button>{message && <p className="form-message">{message}</p>}</div>

      <div className="subsection">
        <div className="subsection-title"><div><h3><Usb size={20} />U 盘调试面板</h3><p>通过 Windows API（GetLogicalDrives / GetDriveType / GetVolumeInformation）枚举，卷标为空时用序列号 + 文件系统作为标识。</p></div><button className="button secondary" onClick={refresh}>刷新</button></div>
        {drives.length ? (
          <div className="usb-debug-table" data-testid="usb-debug-panel">
            <div className="usb-debug-head"><span>盘符</span><span>卷标</span><span>容量</span><span>卷序列号</span><span>文件系统</span><span>是否可登记</span><span>操作</span></div>
            {drives.map((drive) => (
              <div className="usb-debug-row" key={drive.driveLetter}>
                <span>{drive.driveLetter}</span>
                <span>{drive.volumeLabel || '（无卷标）'}</span>
                <span>{capacityText(drive.capacityBytes)}</span>
                <span>{drive.serialNumber || '未读取'}</span>
                <span>{drive.fileSystem || '未知'}</span>
                <span className={drive.registerable === false ? 'is-blocked' : 'is-ok'}>{reasonText(drive)}</span>
                <span>{drive.registerable !== false && <button className="mini-button" onClick={() => quickAddUsb(drive)} data-testid={`usb-quick-add-${drive.driveLetter}`} title="读取该盘全部信息并录入">一键录入</button>}</span>
              </div>
            ))}
          </div>
        ) : <p className="muted-text">当前未检测到可移动 U 盘。系统会自动刷新。</p>}
      </div>

      <div className="subsection">
        <div className="subsection-title"><div><h3>登记 U 盘钥匙</h3><p>不再登记盘符：任意盘符的可移动 U 盘都可登记，本地固定磁盘不会出现在检测列表里。卷标、容量、序列号三项至少填两项，最多留空一项，未填的那项不参与匹配。</p></div></div>
        <div className="form-grid two"><Field label="钥匙名称"><input value={usbForm.name} onChange={(e) => setUsbForm({ ...usbForm, name: e.target.value })} placeholder="如：办公室钥匙盘" /></Field><Field label="U 盘卷标"><input value={usbForm.volumeLabel} onChange={(e) => setUsbForm({ ...usbForm, volumeLabel: e.target.value })} placeholder="需与 Windows 卷标一致" /></Field><Field label="U 盘容量"><input value={usbForm.capacity} onChange={(e) => setUsbForm({ ...usbForm, capacity: e.target.value })} placeholder="如：16GB" data-testid="usb-capacity-input" /></Field><Field label="卷序列号"><input value={usbForm.serialNumber} onChange={(e) => setUsbForm({ ...usbForm, serialNumber: e.target.value })} placeholder="点击上方检测到的 U 盘自动填入" data-testid="usb-serial-input" /></Field></div>
        <button className="button primary" onClick={addUsb} data-testid="usb-add"><Plus size={18} />添加 U 盘钥匙</button>
        <div className="editor-list">{settings.usbKeys.map((key) => <div className="override-list-row" key={key.id}><div><strong>{key.name}</strong><span>卷标 {key.volumeLabel || '未填写'} · 容量 {key.capacity || '未填写'} · 序列号 {key.serialNumber || '未填写'}</span></div><button className="icon-button danger" onClick={() => confirm('确定删除这个 U 盘钥匙吗？') && setSettings({ ...settings, usbKeys: settings.usbKeys.filter((item) => item.id !== key.id) })}><Trash2 size={19} /></button></div>)}</div>
      </div>
    </SettingsSection>
  );
}

/* ---------------- 9. 锁屏与系统 ---------------- */

function LockSettings({ settings, setSettings, dataPath, onResetLayout, onRestored }: { settings: AppSettings; setSettings: (value: AppSettings) => void; dataPath: string; onResetLayout: () => void; onRestored: (store: AppStore) => void }) {
  const [message, setMessage] = useState('');
  const options = settings.lockOptions;
  const patchOptions = (value: Partial<typeof options>) => setSettings({ ...settings, lockOptions: { ...options, ...value } });
  async function backup() {
    const result = await window.desktopApi.backup();
    setMessage(result.ok ? `备份已保存：${result.path}` : result.canceled ? '已取消备份' : result.error || '备份失败');
  }
  async function restore() {
    if (!confirm('恢复会覆盖当前全部配置和课表调整，且需要重新解锁。确定继续吗？')) return;
    const result = await window.desktopApi.restore();
    if (result.ok && result.store) { onRestored(result.store); setMessage('数据已恢复'); }
    else setMessage(result.canceled ? '已取消恢复' : result.error || '恢复失败');
  }
  return (
    <SettingsSection title="锁屏与系统" description="锁屏是课堂防误操作模拟，不是系统级安全锁屏；数据全部保存在本机，不依赖网络。">
      <div className="subsection">
        <div className="subsection-title"><div><h3>锁屏显示</h3><p>背景图、显示文字与下节课信息都可关闭。</p></div></div>
        <Field label="锁屏背景图路径（相对程序目录或绝对路径，留空使用渐变）"><input value={settings.lockBackground} onChange={(e) => setSettings({ ...settings, lockBackground: e.target.value })} placeholder="assets/campus-honglou.webp" /></Field>
        <p className="muted-text lock-background-note">当前已内置用户提供的红楼照片 assets/campus-honglou.webp；不会联网下载图片。</p>
        <Field label="锁屏提示文字"><input value={options.displayText} onChange={(e) => patchOptions({ displayText: e.target.value })} /></Field>
        <label className="check-label"><input type="checkbox" checked={options.showNextCourse} onChange={(e) => patchOptions({ showNextCourse: e.target.checked })} />锁屏显示下节课信息</label>
        <label className="check-label"><input type="checkbox" checked={options.showHookStatus} onChange={(e) => patchOptions({ showHookStatus: e.target.checked })} />锁屏显示键盘钩子状态</label>
      </div>
      <div className="subsection">
        <div className="subsection-title"><div><h3>定时解锁</h3><p>到点自动解除锁定，不需要输入密码；两种规则同时设置时以更早的时间为准。</p></div></div>
        <div className="form-grid two">
          <Field label="指定日期时间自动解锁"><input type="datetime-local" value={options.autoUnlockAt} onChange={(e) => patchOptions({ autoUnlockAt: e.target.value })} /></Field>
          <Field label="锁定后 N 分钟自动解锁（0 表示关闭）"><input type="number" min={0} max={1440} value={options.autoUnlockMinutes} onChange={(e) => patchOptions({ autoUnlockMinutes: Math.max(0, Math.min(1440, Number(e.target.value) || 0)) })} /></Field>
        </div>
      </div>
      <div className="subsection">
        <div className="subsection-title"><div><h3>系统数据</h3><p>便携版数据目录位于 EXE 同级；升级版本会自动兼容旧配置。</p></div></div>
        <div className="data-path"><Database size={22} /><div><span>当前数据目录</span><strong>{dataPath}</strong></div></div>
        <div className="button-stack"><button className="button secondary" onClick={backup}><Save size={19} />备份全部数据</button><button className="button secondary" onClick={restore}><RotateCcw size={19} />从备份恢复</button><button className="button secondary" onClick={onResetLayout}><LayoutDashboard size={19} />重置布局</button></div>
        <div className="danger-zone"><h3>退出程序</h3><p>退出后可通过桌面或 EXE 重新启动，数据不会丢失。</p><button className="button danger-button" onClick={() => confirm('确定退出课堂侧边栏吗？') && window.desktopApi.quit()}>退出课堂侧边栏</button></div>
        {message && <p className="form-message">{message}</p>}
      </div>
    </SettingsSection>
  );
}

/* ---------------- 公共组件 ---------------- */

function AboutSettings() {
  return (
    <SettingsSection title="关于" description="版本信息、开源协议与作者联系方式。">
      <div className="about-card" data-testid="about-panel">
        <div className="about-brand">
          <div className="about-logo">一中</div>
          <div>
            <h2>无锡市第一中学 · 课堂侧边栏</h2>
            <p>离线课堂辅助工具 · 本机运行，不依赖网络</p>
          </div>
        </div>
        <div className="about-grid">
          <div><span>当前版本</span><strong data-testid="about-version">v{packageInfo.version}</strong></div>
          <div><span>开源协议</span><strong data-testid="about-license">GPL-3.0</strong></div>
          <div><span>邮箱</span><strong data-testid="about-email">2696790695@qq.com</strong></div>
          <div><span>B 站 UID</span><strong data-testid="about-bilibili">1811271842</strong></div>
          <div><span>QQ</span><strong data-testid="about-qq">2696790695</strong></div>
        </div>
        <p className="about-note">本项目按 GNU General Public License v3.0 开源，完整协议文本见仓库根目录的 LICENSE 文件。源码地址：github.com/bilibili-s1/Smart-Classroom-Sidebar</p>
      </div>
    </SettingsSection>
  );
}

function SettingsSection({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <div className="settings-section"><div className="section-heading"><h2>{title}</h2><p>{description}</p></div>{children}</div>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

function RangeField({ label, value, min, max, step, display, onChange, testId }: { label: string; value: number; min: number; max: number; step: number; display: string; onChange: (value: number) => void; testId?: string }) {
  return <label className="range-field"><span>{label}<strong>{display}</strong></span><input type="range" value={value} min={min} max={max} step={step} onChange={(e) => onChange(Number(e.target.value))} data-testid={testId} /></label>;
}
