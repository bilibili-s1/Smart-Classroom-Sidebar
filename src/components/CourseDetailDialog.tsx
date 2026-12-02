import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, KeyRound, MapPin, PackageCheck, Pencil, Save, StickyNote, Trash2, UserRound, X } from 'lucide-react';
import type { AuthState, CourseDetail, CourseOccurrence } from '../types';
import { DAY_NAMES } from '../engine';

interface Props {
  course: CourseOccurrence;
  /** 科目级统一信息（所有同种科目共享）。 */
  detail?: CourseDetail;
  /** 仅今天这一节课的单次覆盖。 */
  lessonDetailOnce?: CourseDetail;
  /** 每周这一天这一节课的永久覆盖。 */
  lessonDetailWeekly?: CourseDetail;
  onceKey: string;
  weeklyKey: string;
  /** 当前生效的独立信息（单次优先于每周）。 */
  effectiveLesson?: CourseDetail;
  onSaveLesson: (key: string, detail: CourseDetail) => void;
  onRemoveLesson: (key: string) => void;
  auth: AuthState;
  onClose: () => void;
}

const EMPTY: CourseDetail = { teacher: '', location: '', supplies: '', notes: '' };

/** 课程详情：默认只读；点击“修改本节课信息”验证密码后进入编辑，可选单次（仅今天）或永久（每周这节课）。 */
export function CourseDetailDialog({ course, detail, lessonDetailOnce, lessonDetailWeekly, onceKey, weeklyKey, effectiveLesson, onSaveLesson, onRemoveLesson, auth, onClose }: Props) {
  const [editorOpen, setEditorOpen] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [password, setPassword] = useState('');
  const [verifyError, setVerifyError] = useState('');
  const [checking, setChecking] = useState(false);
  const [mode, setMode] = useState<'once' | 'weekly'>(lessonDetailOnce ? 'once' : 'weekly');
  const [draft, setDraft] = useState<CourseDetail>(effectiveLesson || EMPTY);

  useEffect(() => { setDraft(effectiveLesson || EMPTY); }, [onceKey, effectiveLesson]);

  // 已插入登记 U 盘时免密通过；密码则需手动输入，每次进入编辑都重新验证。
  useEffect(() => {
    if (verifying && auth.unlocked && auth.source === 'usb') passVerify();
  }, [verifying, auth]);

  function beginEdit() {
    setMode(lessonDetailOnce ? 'once' : 'weekly');
    setDraft(effectiveLesson || EMPTY);
    setVerifyError('');
    setPassword('');
    setVerifying(true);
  }

  function passVerify() {
    setVerifying(false);
    setChecking(false);
    setPassword('');
    setEditorOpen(true);
  }

  async function submitVerify(event: FormEvent) {
    event.preventDefault();
    setChecking(true);
    const result = await window.desktopApi.verifyPassword(password);
    setChecking(false);
    if (result.ok) passVerify();
    else { setVerifyError(result.error || '密码错误'); setPassword(''); }
  }

  const unified = ['任课老师', '上课地点', '准备物品', '备注'];

  if (verifying) {
    return (
      <div className="dialog-backdrop discipline-overlay" data-interactive="true">
        <form className="password-dialog" onSubmit={submitVerify} data-testid="lesson-password">
          <div className="password-icon"><KeyRound size={30} /></div>
          <span className="eyebrow">课程信息</span>
          <h2>修改本节课信息前请验证</h2>
          <p>输入密码，或插入已登记的 U 盘自动解锁。</p>
          <label><span>设置密码</span><div className="password-input"><KeyRound size={20} /><input autoFocus type="password" value={password} onChange={(event) => { setPassword(event.target.value); setVerifyError(''); }} placeholder="请输入密码" data-testid="lesson-password-input" /></div></label>
          {verifyError && <div className="form-error" data-testid="lesson-password-error">{verifyError}</div>}
          <button className="button primary" type="submit" disabled={!password || checking} data-testid="lesson-password-submit">{checking ? '正在验证…' : '验证并编辑'}</button>
          <button className="button text-button" type="button" onClick={() => setVerifying(false)}>取消</button>
        </form>
      </div>
    );
  }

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
          {unified.map((label) => {
            const lessonValue = !editorOpen && effectiveLesson ? pickField(effectiveLesson, label) : undefined;
            const value = lessonValue ?? pickField(detail, label);
            return (
              <div className="detail-field" key={label}>
                {labelIcon(label)}
                <span>{label}</span>
                <strong>{value || '未设置'}</strong>
                {lessonValue && <em className="lesson-badge">本节课</em>}
              </div>
            );
          })}
        </div>

        {!editorOpen && (
          <button className="button secondary" onClick={beginEdit} data-testid="lesson-edit-button"><Pencil size={17} />修改本节课信息</button>
        )}

        {editorOpen && (
          <div className="lesson-editor" data-testid="lesson-editor">
            <div className="lesson-editor-head"><span>本节课独立信息（优先于统一信息）</span></div>
            <div className="lesson-mode-row" data-testid="lesson-mode">
              <label><input type="radio" name="lesson-mode" checked={mode === 'once'} onChange={() => setMode('once')} />仅这一节（{course.date}）</label>
              <label><input type="radio" name="lesson-mode" checked={mode === 'weekly'} onChange={() => setMode('weekly')} />永久：每周{DAY_NAMES[course.day]}这一节</label>
            </div>
            <div className="lesson-editor-grid">
              <label><UserRound size={16} /><span>老师</span><input value={draft.teacher} onChange={(e) => setDraft({ ...draft, teacher: e.target.value })} placeholder={detail?.teacher || '未设置'} data-testid="lesson-teacher" /></label>
              <label><MapPin size={16} /><span>地点</span><input value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} placeholder={detail?.location || '未设置'} data-testid="lesson-location" /></label>
              <label><PackageCheck size={16} /><span>准备物品</span><input value={draft.supplies} onChange={(e) => setDraft({ ...draft, supplies: e.target.value })} placeholder={detail?.supplies || '未设置'} data-testid="lesson-supplies" /></label>
              <label><StickyNote size={16} /><span>备注</span><input value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} placeholder={detail?.notes || '未设置'} data-testid="lesson-notes" /></label>
            </div>
            <div className="lesson-editor-actions">
              <button className="button primary" onClick={() => onSaveLesson(mode === 'once' ? onceKey : weeklyKey, draft)} data-testid="lesson-save"><Save size={17} />保存</button>
              {lessonDetailOnce && <button className="button ghost sm" onClick={() => onRemoveLesson(onceKey)} data-testid="lesson-remove-once"><Trash2 size={15} />删除单次</button>}
              {lessonDetailWeekly && <button className="button ghost sm" onClick={() => onRemoveLesson(weeklyKey)} data-testid="lesson-remove-weekly"><Trash2 size={15} />删除每周</button>}
              <button className="button text-button" onClick={() => setEditorOpen(false)}>收起编辑</button>
            </div>
            <p className="detail-hint">“仅这一节”只对 {course.date} 生效；“永久”对每周{DAY_NAMES[course.day]}这一节生效，不影响同一科目的其它课。统一信息仍在「设置 → 课程与课表」中编辑。</p>
          </div>
        )}
      </section>
    </div>
  );
}

function pickField(source: CourseDetail | undefined, label: string): string {
  if (!source) return '';
  if (label === '任课老师') return source.teacher;
  if (label === '上课地点') return source.location;
  if (label === '准备物品') return source.supplies;
  return source.notes;
}

function labelIcon(label: string) {
  if (label === '任课老师') return <UserRound size={20} />;
  if (label === '上课地点') return <MapPin size={20} />;
  if (label === '准备物品') return <PackageCheck size={20} />;
  return <StickyNote size={20} />;
}
