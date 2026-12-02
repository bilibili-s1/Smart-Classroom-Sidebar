import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Award, ChevronLeft, Gift, KeyRound, ListChecks, Plus, RotateCcw, ScrollText, Trash2, Zap } from 'lucide-react';
import type { AuthState, DisciplineRecord, Student } from '../types';

interface Props {
  settings: { rewardItems: string[]; punishmentItems: string[] };
  students: Student[];
  records: DisciplineRecord[];
  auth: AuthState;
  onCreate: (record: DisciplineRecord) => void;
  onDelete: (id: string) => void;
  onUpdateItems: (kind: 'reward' | 'punishment', items: string[]) => void;
}

type Step = 'list' | 'students' | 'choice' | 'pick' | 'wheel';

const PUNISHMENT_DEFAULTS = ['下课禁足', '不做喜欢的事情', '自修课不写作业', '做试卷', '名字公示', '贴照片', '写反思', '抄n遍'];
const WHEEL_SPIN_MS = 3200;

/** 奖惩：列表 + 添加奖励/惩罚（每次需验证 → 学生多选 → 指定条目或圆形转盘抽取）。 */
export function DisciplineCard({ settings, students, records, auth, onCreate, onDelete, onUpdateItems }: Props) {
  const [step, setStep] = useState<Step>('list');
  const [kind, setKind] = useState<'reward' | 'punishment'>('punishment');
  const [selectedStudents, setSelectedStudents] = useState<number[]>([]);
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [drawnItems, setDrawnItems] = useState<string[]>([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [newItem, setNewItem] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [password, setPassword] = useState('');
  const [verifyError, setVerifyError] = useState('');
  const [checking, setChecking] = useState(false);
  const [wheelAngle, setWheelAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const spinTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const items = (kind === 'reward' ? settings.rewardItems : settings.punishmentItems) || [];
  const safeItems = Array.isArray(items) ? items : [];
  const wheelItems = safeItems.length ? safeItems : PUNISHMENT_DEFAULTS;
  const selectedNames = useMemo(() => students.filter(s => selectedStudents.includes(s.id)).map(s => `${s.id}号 ${s.name}`), [students, selectedStudents]);

  useEffect(() => () => { if (spinTimer.current) clearTimeout(spinTimer.current); }, []);

  // 已插入登记 U 盘时免密通过；密码则需手动输入，且每次点击都要重新验证。
  useEffect(() => {
    if (verifying && auth.unlocked && auth.source === 'usb') passVerify();
  }, [verifying, auth]);

  function begin(nextKind: 'reward' | 'punishment') {
    setKind(nextKind);
    setSelectedStudents([]);
    setSelectedItems([]);
    setDrawnItems([]);
    setVerifyError('');
    setPassword('');
    setVerifying(true);
    void window.desktopApi.refreshUsb();
  }

  function passVerify() {
    setVerifying(false);
    setChecking(false);
    setPassword('');
    setStep('students');
  }

  async function submitVerify(event: FormEvent) {
    event.preventDefault();
    setChecking(true);
    const result = await window.desktopApi.verifyPassword(password);
    setChecking(false);
    if (result.ok) passVerify();
    else { setVerifyError(result.error || '密码错误'); setPassword(''); }
  }

  function toggleStudent(id: number) {
    setSelectedStudents(prev => prev.includes(id) ? prev.filter(v => v !== id) : [...prev, id]);
  }

  function toggleItem(item: string) {
    setSelectedItems(prev => prev.includes(item) ? prev.filter(v => v !== item) : [...prev, item]);
  }

  function save(chosen: string[]) {
    if (!selectedStudents.length || !chosen.length) return;
    onCreate({
      id: crypto.randomUUID(), kind, studentIds: [...selectedStudents], studentNames: selectedNames,
      items: [...chosen], createdAt: new Date().toISOString(),
    });
    setStep('list');
  }

  function spin() {
    if (spinning || !wheelItems.length) return;
    setSpinning(true);
    const count = wheelItems.length;
    const index = Math.floor(Math.random() * count);
    const segment = 360 / count;
    // 用绝对角度计算：指针（顶部 0°）必须对准抽中扇区中心，且至少多转 5 圈。
    const current = wheelAngle;
    const final = Math.ceil(current / 360) * 360 + 360 * 5 + (360 - (index * segment + segment / 2));
    setWheelAngle(final);
    if (spinTimer.current) clearTimeout(spinTimer.current);
    spinTimer.current = setTimeout(() => {
      setDrawnItems(prev => [...prev, wheelItems[index]]);
      setSpinning(false);
    }, WHEEL_SPIN_MS);
  }

  if (verifying) {
    return createPortal(
      <div className="dialog-backdrop discipline-overlay" data-interactive="true">
        <form className="password-dialog" onSubmit={submitVerify} data-testid="discipline-password">
          <div className="password-icon"><KeyRound size={30} /></div>
          <span className="eyebrow">奖惩管理</span>
          <h2>添加{kind === 'reward' ? '奖励' : '惩罚'}前请验证</h2>
          <p>每次添加都需要重新验证：输入密码，或插入已登记的 U 盘自动解锁。</p>
          <label><span>设置密码</span><div className="password-input"><KeyRound size={20} /><input autoFocus type="password" value={password} onChange={(event) => { setPassword(event.target.value); setVerifyError(''); }} placeholder="请输入密码" data-testid="discipline-password-input" /></div></label>
          {verifyError && <div className="form-error" data-testid="discipline-password-error">{verifyError}</div>}
          <button className="button primary" type="submit" disabled={!password || checking} data-testid="discipline-password-submit">{checking ? '正在验证…' : '验证并继续'}</button>
          <button className="button text-button" type="button" onClick={() => setVerifying(false)}>取消</button>
        </form>
      </div>,
      document.body,
    );
  }

  if (step === 'list') {
    return (
      <div className="discipline-root" data-testid="discipline-list">
        <div className="discipline-toolbar">
          <button className="button reward" onClick={() => begin('reward')} data-testid="discipline-add-reward"><Gift size={18} />添加奖励</button>
          <button className="button punish" onClick={() => begin('punishment')} data-testid="discipline-add-punishment"><Zap size={18} />添加惩罚</button>
          <button className="button ghost" onClick={() => setEditorOpen(true)} data-testid="discipline-edit-items"><ListChecks size={17} />编辑条目</button>
        </div>
        <div className="discipline-records">
          {records.length === 0 && <p className="muted-text">暂无奖惩记录</p>}
          {records.map(record => (
            <div className="discipline-record" key={record.id} data-testid="discipline-record">
              <div className={`discipline-kind ${record.kind}`}>{record.kind === 'reward' ? '奖励' : '惩罚'}</div>
              <div className="discipline-record-body">
                <strong>{record.studentNames.join('、') || '未指定学生'}</strong>
                <span>{record.items.join('、')}</span>
                <small>{new Date(record.createdAt).toLocaleString('zh-CN')}</small>
              </div>
              <button className="icon-button danger" onClick={() => onDelete(record.id)} aria-label="删除奖惩"><Trash2 size={17} /></button>
            </div>
          ))}
        </div>
        {editorOpen && <ItemEditor kind={kind} items={safeItems} defaults={PUNISHMENT_DEFAULTS} newItem={newItem} setNewItem={setNewItem}
          onSwitch={setKind} onSave={onUpdateItems} onClose={() => setEditorOpen(false)} />}
      </div>
    );
  }

  if (step === 'students') {
    return (
      <div className="discipline-root" data-testid="discipline-students">
        <div className="discipline-step-head"><button className="button ghost sm" onClick={() => setStep('list')}><ChevronLeft size={15} />返回</button><strong>第 1 步 · 要给谁{kind === 'reward' ? '奖励' : '惩罚'}？</strong></div>
        <div className="discipline-picker">
          {students.length === 0 && <p className="muted-text">暂无学生，请先在名单设置中添加</p>}
          {students.map(student => (
            <button key={student.id} className={`discipline-chip ${selectedStudents.includes(student.id) ? 'selected' : ''}`}
              onClick={() => toggleStudent(student.id)} data-testid={`discipline-student-${student.id}`}>
              {student.id}号 {student.name}
            </button>
          ))}
        </div>
        <div className="discipline-step-foot"><span>已选 {selectedStudents.length} 人</span><button className="button primary" disabled={!selectedStudents.length} onClick={() => setStep('choice')} data-testid="discipline-students-next">继续</button></div>
      </div>
    );
  }

  if (step === 'choice') {
    return (
      <div className="discipline-root" data-testid="discipline-choice">
        <div className="discipline-step-head"><button className="button ghost sm" onClick={() => setStep('students')}><ChevronLeft size={15} />返回</button><strong>第 2 步 · 要{kind === 'reward' ? '奖励' : '惩罚'}什么？</strong></div>
        <div className="discipline-choice-buttons">
          <button className="button secondary" onClick={() => setStep('pick')} data-testid="discipline-specify"><ListChecks size={18} />指定{kind === 'reward' ? '奖励' : '惩罚'}条目</button>
          <button className="button secondary" onClick={() => { setDrawnItems([]); setStep('wheel'); }} data-testid="discipline-draw"><Award size={18} />抽取{kind === 'reward' ? '奖励' : '惩罚'}</button>
        </div>
      </div>
    );
  }

  if (step === 'pick') {
    return (
      <div className="discipline-root" data-testid="discipline-pick">
        <div className="discipline-step-head"><button className="button ghost sm" onClick={() => setStep('choice')}><ChevronLeft size={15} />返回</button><strong>选择条目（可多选）</strong></div>
        <div className="discipline-picker">
          {safeItems.length === 0 && <p className="muted-text">暂无条目，请先在设置中添加</p>}
          {safeItems.map(item => (
            <button key={item} className={`discipline-chip ${selectedItems.includes(item) ? 'selected' : ''}`} onClick={() => toggleItem(item)} data-testid={`discipline-item-${item}`}>{item}</button>
          ))}
        </div>
        <div className="discipline-step-foot"><span>已选 {selectedItems.length} 项</span><button className="button primary" disabled={!selectedItems.length} onClick={() => save(selectedItems)} data-testid="discipline-pick-next">继续</button></div>
      </div>
    );
  }

  const segment = 360 / wheelItems.length;
  const wheelGradient = `conic-gradient(${wheelItems.map((_, index) => `${index % 2 ? '#e3ecfb' : '#f8fbff'} ${index * segment}deg ${(index + 1) * segment}deg`).join(',')})`;
  return (
    <div className="discipline-root" data-testid="discipline-wheel">
      <div className="discipline-step-head"><button className="button ghost sm" onClick={() => setStep('choice')}><ChevronLeft size={15} />返回</button><strong>抽取{kind === 'reward' ? '奖励' : '惩罚'}</strong></div>
      <div className="wheel-stage">
        <div className="wheel-pointer" />
        <div className="wheel-disc" style={{ transform: `rotate(${wheelAngle}deg)`, background: wheelGradient }} data-testid="discipline-wheel-disc">
          {wheelItems.map((item, index) => (
            <span key={item} className="wheel-label" style={{ transform: `rotate(${index * segment + segment / 2}deg) translateY(-72px) rotate(${-(index * segment + segment / 2)}deg)` }}>{item}</span>
          ))}
        </div>
        <button className="wheel-center" onClick={spin} disabled={spinning} data-testid="discipline-spin">{spinning ? '…' : '抽'}</button>
      </div>
      <div className="discipline-wheel-actions">
        <button className="button primary" onClick={spin} disabled={spinning} data-testid="discipline-spin-text">{spinning ? '抽取中…' : '抽签'}</button>
        {drawnItems.length > 0 && <button className="button secondary" onClick={spin} disabled={spinning} data-testid="discipline-spin-again"><RotateCcw size={16} />再抽一个</button>}
        <button className="button primary" disabled={!drawnItems.length || spinning} onClick={() => save(drawnItems)} data-testid="discipline-wheel-confirm">确定</button>
      </div>
      {drawnItems.length > 0 && <p className="discipline-drawn" data-testid="discipline-drawn">已抽取：{drawnItems.join('、')}</p>}
    </div>
  );
}

function ItemEditor({ kind, items, defaults, newItem, setNewItem, onSwitch, onSave, onClose }: {
  kind: 'reward' | 'punishment'; items: string[]; defaults: string[]; newItem: string; setNewItem: (v: string) => void;
  onSwitch: (kind: 'reward' | 'punishment') => void; onSave: (kind: 'reward' | 'punishment', items: string[]) => void; onClose: () => void;
}) {
  const safeItems = Array.isArray(items) ? items : [];
  const [draft, setDraft] = useState<string[]>(safeItems.length ? safeItems : kind === 'punishment' ? [...defaults] : []);
  useEffect(() => { setDraft(safeItems.length ? safeItems : kind === 'punishment' ? [...defaults] : []); }, [kind, safeItems, defaults]);
  return createPortal(
    <div className="dialog-backdrop discipline-overlay" data-interactive="true">
      <div className="discipline-modal-box" data-testid="discipline-editor">
        <div className="discipline-modal-head"><ScrollText size={20} /><h3>编辑{kind === 'reward' ? '奖励' : '惩罚'}条目</h3><button className="icon-button" onClick={onClose} aria-label="关闭条目编辑">×</button></div>
        <div className="choice-row">
          <button className={kind === 'reward' ? 'selected' : ''} onClick={() => onSwitch('reward')} data-testid="discipline-editor-reward">奖励条目</button>
          <button className={kind === 'punishment' ? 'selected' : ''} onClick={() => onSwitch('punishment')} data-testid="discipline-editor-punish">惩罚条目</button>
        </div>
        <div className="discipline-picker editable">
          {draft.length === 0 && <p className="muted-text">还没有条目，在下方添加</p>}
          {draft.map(item => <button key={item} className="discipline-chip selected" onClick={() => setDraft(draft.filter(v => v !== item))} title="点击删除" data-testid={`discipline-editor-item-${item}`}>{item} ×</button>)}
        </div>
        <div className="discipline-add-row">
          <input value={newItem} onChange={e => setNewItem(e.target.value)} placeholder="输入新条目名称，如：做试卷" data-testid="discipline-new-item"
            onKeyDown={e => { if (e.key === 'Enter') { const v = newItem.trim(); if (v && !draft.includes(v)) setDraft([...draft, v]); setNewItem(''); } }} />
          <button className="button primary sm" onClick={() => { const v = newItem.trim(); if (v && !draft.includes(v)) setDraft([...draft, v]); setNewItem(''); }}><Plus size={15} />添加</button>
        </div>
        <div className="discipline-modal-actions">
          <button className="button secondary" onClick={onClose}>取消</button>
          <button className="button primary" onClick={() => { onSave(kind, draft); onClose(); }} data-testid="discipline-editor-save">保存条目</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
