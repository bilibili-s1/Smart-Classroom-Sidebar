export type WeekParity = 'odd' | 'even';
export type SidebarPosition = 'left' | 'right' | 'top';
export type WindowLevel = 'top' | 'desktop';
export type ToolId = 'schedule' | 'current' | 'duty' | 'notices' | 'discipline' | 'lock' | 'lottery';
export type CourseStatus = 'current' | 'next' | 'future' | 'ended';
export type Gender = '' | 'male' | 'female';
export type SchoolGrade = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export interface Period {
  period: number;
  name: string;
  start: string;
  end: string;
  preparationBell: string | null;
  note?: string;
}

export interface TimetableData {
  school: string;
  academicYear: string;
  term: string;
  sourceName: string;
  periods: Period[];
  routines: Array<{ start: string; end: string | null; name: string; section: string }>;
  saturdayLunch: { start: string; end: string; name: string };
}

export type CourseValue = string | { odd: string; even: string };
export interface CourseDetail {
  teacher: string;
  location: string;
  supplies: string;
  notes: string;
}

export interface CourseData {
  school: string;
  className: string;
  sourceDate: string;
  weekdays: Record<string, CourseValue[]>;
  saturday: WeekendCourse[];
  sunday?: WeekendCourse[];
  courseDetails: Record<string, CourseDetail>;
  transcriptionNotes: string[];
}

export interface WeekParitySettings {
  referenceDate: string;
  referenceParity: WeekParity;
}

export interface DutySettings {
  monitorStartDate: string;
  monitorStartNumber: number;
  roster: string;
  rotationStartDate: string;
  rotationList: string;
  dailyCount: number;
  manualAssignments: Record<string, string[]>;
}

export interface UsbKey {
  id: string;
  name: string;
  volumeLabel: string;
  capacity?: string;
  serialNumber?: string;
  driveLetter?: string;
  fileSystem?: string;
  driveType?: string;
  diskModel?: string;
  hardwareSerial?: string;
  pnpDeviceId?: string;
  volumeGuid?: string;
}

export interface CountdownItem {
  id: string;
  name: string;
  // Exam countdowns use only the month, day and time; the year is calculated.
  target: string;
  showCountdown: boolean;
  notify: boolean;
  popupSeconds: number;
}

export interface ReminderItem {
  id: string;
  time: string;
  text: string;
  enabled: boolean;
}

export interface LockOptions {
  autoUnlockAt: string;
  autoUnlockMinutes: number;
  showHookStatus: boolean;
  showNextCourse: boolean;
  displayText: string;
}

export interface PeriodTime {
  start: string;
  end: string;
}

export interface WeekendCourse {
  period: number;
  course: string;
  start: string;
  end: string;
  note?: string;
}
export type SaturdayCourse = WeekendCourse;

export interface AppSettings {
  schoolName: string;
  schoolShortName: string;
  grade: SchoolGrade;
  classNumber: string;
  badgeText: string;
  gaokaoTarget: string;
  weekParity: WeekParitySettings;
  theme: 'light' | 'dark';
  fontScale: number;
  sidebarWidth: number;
  sidebarHeight: number;
  sidebarHeightRatio: number;
  cardScale: number;
  cardOpacity: number;
  simulation: { enabled: boolean; dateTime: string };
  courseDetails: Record<string, CourseDetail>;
  fixedCourseOverrides: Record<string, CourseValue>;
  courseColors: Record<string, string>;
  duty: DutySettings;
  usbKeys: UsbKey[];
  lockBackground: string;
  studentGenders: Record<string, Gender>;
  students?: Student[];
  preparationBellMinutes: number;
  periodTimes: Record<string, PeriodTime>;
  periods?: Period[];
  saturdayCourses: SaturdayCourse[];
  sundayCourses?: WeekendCourse[];
  countdowns: CountdownItem[];
  reminders: ReminderItem[];
  eveningSupervisor?: string;
  lockOptions: LockOptions;
  classInfoBarVisible: boolean;
  statusIndicatorVisible: boolean;
  windowLevel: WindowLevel;
  dayOverrides: DayOverride[];
  classAlertsEnabled: boolean;
  courseLessonOverrides?: Record<string, CourseDetail>;
  rewardItems: string[];
  punishmentItems: string[];
}

export interface CardLayout {
  open: boolean;
  detached: boolean;
  x: number;
  y: number;
  collapsed: boolean;
  windowLevel?: 'top' | 'desktop';
}

export interface LotteryBallLayout {
  visible: boolean;
  x: number;
  y: number;
  expanded: boolean;
}

export interface AppLayout {
  position: SidebarPosition;
  collapsed: boolean;
  scheduleView: 'day' | 'week';
  cards: Record<ToolId, CardLayout>;
  lotteryBall: LotteryBallLayout;
  expandButton?: { x: number; y: number };
}

export interface TemporaryOverride {
  id: string;
  date: string;
  period: number;
  course: string;
  start?: string;
  end?: string;
  expiresAt: string;
}

export interface DayOverride {
  id: string;
  date: string;
  name: string;
  type: 'holiday' | 'makeup';
  sourceDay?: number;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  startAt: string;
  endAt: string;
  priority: number;
  enabled: boolean;
}

export interface DisciplineRecord {
  id: string;
  kind: 'reward' | 'punishment';
  studentIds: number[];
  studentNames: string[];
  items: string[];
  createdAt: string;
}

export interface AppStore {
  version: number;
  settings: AppSettings;
  discipline: DisciplineRecord[];
  layout: AppLayout;
  overrides: TemporaryOverride[];
  announcements: Announcement[];
  password: { salt: string; hash: string };
}

export interface CourseOccurrence {
  id: string;
  date: string;
  day: number;
  period: number;
  periodName: string;
  course: string;
  start: string;
  end: string;
  startAt: Date;
  endAt: Date;
  preparationBell: string | null;
  note?: string;
  source: 'fixed' | 'override';
}

export interface DutyInfo {
  visible: boolean;
  dutyWindow: boolean;
  monitorNumber: number;
  monitorName: string;
  students: string[];
}

export interface UsbDrive {
  driveLetter: string;
  volumeLabel: string;
  serialNumber: string;
  fileSystem?: string;
  driveType?: string;
  registerable?: boolean;
  reason?: string;
  capacityBytes?: number;
  diskModel?: string;
  hardwareSerial?: string;
  pnpDeviceId?: string;
  volumeGuid?: string;
}

export interface NoticeRequest {
  title: string;
  text: string;
  seconds?: number;
  actions?: Array<{ id: string; label: string }>;
  tone?: 'info' | 'warn';
}

export interface AuthState {
  unlocked: boolean;
  source: 'none' | 'password' | 'usb';
}

export interface Student {
  id: number;
  name: string;
  gender: Gender;
}

export interface StudentData {
  version: number;
  className: string;
  students: Student[];
  groups: Array<{ id: number; name: string }>;
  notes: string[];
}

export interface LotteryHistoryEntry {
  id: string;
  at: string;
  kind: 'students' | 'groups';
  students: Student[];
  groups: number[];
}

export interface LotteryProfile {
  version: number;
  binding: { volumeLabel: string; serialNumber: string } | null;
  storage: 'local' | 'usb';
  location: string;
  pool: number[];
  rosterIds?: number[];
  drawn: number[];
  settings: { excludeDrawn: boolean; allowRepeat: boolean };
  history: LotteryHistoryEntry[];
}

export type LotteryFilter = 'all' | 'male' | 'female';
export type LotteryKind = 'students' | 'groups';

export interface LockStatus {
  locked: boolean;
  hookActive: boolean;
  hookMessage: string;
  shortcutRegistered: boolean;
}

export interface LockBackground {
  dataUrl: string | null;
  source: string;
}

export interface Bootstrap {
  store: AppStore;
  timetable: TimetableData;
  courses: CourseData;
  students: Student[];
  studentError: string;
  usbDrives: UsbDrive[];
  auth: AuthState;
  dataPath: string;
  platform: string;
  testMode: boolean;
  alphaHitTest: boolean;
  lottery: LotteryProfile;
  lock: LockStatus;
}

export interface DesktopApi {
  getBootstrap: () => Promise<Bootstrap>;
  verifyPassword: (password: string) => Promise<{ ok: boolean; auth?: AuthState; error?: string }>;
  lockSettings: () => Promise<AuthState>;
  activity: () => Promise<void>;
  updateSettings: (settings: AppSettings) => Promise<{ ok: boolean; error?: string; warning?: string }>;
  updateLayout: (layout: AppLayout) => Promise<void>;
  updateData: (data: { overrides: TemporaryOverride[]; announcements: Announcement[]; discipline?: DisciplineRecord[] }) => Promise<{ ok: boolean; error?: string }>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  refreshUsb: () => Promise<UsbDrive[]>;
  setUsbWatch: (active: boolean) => Promise<UsbDrive[]>;
  backup: () => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
  restore: () => Promise<{ ok: boolean; store?: AppStore; canceled?: boolean; error?: string }>;
  hideToTray: () => Promise<void>;
  showSidebar: () => Promise<void>;
  setIgnoreMouse: (ignore: boolean) => Promise<void>;
  getIgnoreMouse: () => Promise<boolean>;
  onPointerSample: (callback: (sample: { x: number; y: number; ignore: boolean }) => void) => () => void;
  quit: () => Promise<void>;
  startComputerLock: () => Promise<{ ok: boolean; error?: string }>;
  unlockComputerWithPassword: (password: string) => Promise<{ ok: boolean; error?: string }>;
  forceUnlockComputer: () => Promise<{ ok: boolean }>;
  getLockBackground: () => Promise<LockBackground>;
  getLockStatus: () => Promise<LockStatus>;
  lotteryDraw: (kind: LotteryKind, count: number, filter: LotteryFilter) => Promise<{ ok: boolean; profile?: LotteryProfile; error?: string }>;
  updateLotteryPool: (pool: number[]) => Promise<{ ok: boolean; profile?: LotteryProfile; error?: string }>;
  updateLotterySettings: (settings: LotteryProfile['settings']) => Promise<{ ok: boolean; profile?: LotteryProfile; error?: string }>;
  resetLotteryDrawn: () => Promise<{ ok: boolean; profile?: LotteryProfile }>;
  clearLotteryHistory: () => Promise<{ ok: boolean; profile?: LotteryProfile }>;
  getLotteryProfile: () => Promise<LotteryProfile>;
  showNotice: (notice: NoticeRequest) => Promise<void>;
  closeNotice: () => Promise<void>;
  showDutyBar: (payload: { text: string }) => Promise<{ ok: boolean; error?: string }>;
  hideDutyBar: () => Promise<{ ok: boolean }>;
  showQuickToast: (payload: { text: string; tone?: 'bell' | 'class' | 'dismiss' | string; actions?: Array<{ id: string; label: string }> }) => Promise<{ ok: boolean; error?: string }>;
  closeQuickToast: () => Promise<{ ok: boolean }>;
  runOverlayAction: (actionId: string) => Promise<{ ok: boolean; error?: string }>;
  getPptStatus: () => Promise<{ presenting: boolean }>;
  exitPpt: () => Promise<{ ok: boolean; error?: string }>;
  ejectUsb: (driveLetter?: string) => Promise<{ ok: boolean; count?: number; error?: string }>;
  syncWindowLevel: () => Promise<{ ok: boolean }>;
  openFloatWindow: (cardId: ToolId, rect: { x: number; y: number; width: number; height: number }) => Promise<{ ok: boolean }>;
  closeFloatWindow: (cardId: ToolId) => Promise<{ ok: boolean }>;
  onLayoutChanged: (listener: (layout: AppLayout) => void) => () => void;
  setWindowFocusable: (focusable: boolean) => Promise<void>;
  getMigrationNotes: () => Promise<string[]>;
  onAuthChanged: (callback: (auth: AuthState) => void) => () => void;
  onUsbChanged: (callback: (drives: UsbDrive[]) => void) => () => void;
  onOverlayUpdate: (callback: (value: { kind: string; text: string }) => void) => () => void;
  onLotteryChanged: (callback: (profile: LotteryProfile) => void) => () => void;
  onLockChanged: (callback: (status: LockStatus) => void) => () => void;
}
