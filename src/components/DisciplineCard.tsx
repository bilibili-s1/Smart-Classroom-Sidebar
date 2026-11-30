import { useEffect, useMemo, useRef, useState } from 'react';
import { Award, ChevronLeft, Gift, Plus, RotateCcw, ScrollText, Trash2, Zap } from 'lucide-react';
import type { DisciplineRecord, Student } from '../types';

interface Props {
  settings: { rewardItems: string[]; punishmentItems: string[] };
  students: Student[];
  records: DisciplineRecord[];
  unlocked: boolean;
  onUnlock: () => void;
  onCreate: (record: DisciplineRecord) => void;
  onDelete: (id: string) => void;
  onUpdateItems: (kind: 'reward' | 'punishment', items: string[]) => void;
}

type Step = 'list' | 'students' | 'choice' | 'pick' | 'wheel';

const PUNISHMENT_DEFAULTS = ['下课禁足', '不做喜欢的事情', '自修课不写作业', '做试卷', '名字公示', '贴照片', '写反思', '抄n遍'];

/** 奖惩：列表 + 添加奖励/惩罚（学生多选 → 指定条目或圆形抽签盘）。 */
export function DisciplineCard({ settings, students, records, unlocked, onUnlock, onCreate, onDelete, onUpdateItems }: Props) {
  const [step, setStep] = useState<Step>('list');
  const [kind, setKind] = useState<'reward' | 'punishment'>('punishment');
  const [selectedStudents, setSelectedStudents] = useState<number[]>([]);
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [drawnItems, setDrawnItems] = useState<string[]>([]);
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [editorOpen, setEditorOpen] = useState(false);
  const [newItem, setNewItem] = useState('');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const items = (kind === 'reward' ? settings.rewardItems : settings.punishmentItems) || [];
  const wheelItems = items.length ? items : PUNISHMENT_DEFAULTS;
  const selectedNames = useMemo(() => students.filter(s => selectedStudents.includes(s.id)).map(s => `${s.id}号 ${s.name}`), [students, selectedStudents]);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  function begin(nextKind: 'reward' | 'punishment') {
    if (!unlocked) { onUnlock(); return; }
    setKind(nextKind);
    setSelectedStudents([]);
    setSelectedItems([]);
    setDrawnItems([]);
    setStep('students');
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
    let ticks = 0;
    const total = 24 + Math.floor(Math.random() * 14);
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => {
      setRotation(prev => prev + 360 / wheelItems.length);
      if (++ticks >= total) {
        if (timer.current) clearInterval(timer.current);
        timer.current = null;
        const picked = wheelItems[Math.floor(Math.random() * wheelItems.length)];
        setDrawnItems(prev => [...prev, picked]);
        setSpinning(false);
      }
    }, 70);
  }

  if (step === 'list') {
    return (
      <div className="discipline-root" data-testid="discipline-list">
        <div className="discipline-toolbar">
          <button className="button primary" onClick={() => begin('reward')} data-testid="discipline-add-reward"><Gift size={18} />添加奖励</button>
          <button className="button secondary" onClick={() => begin('punishment')} data-testid="discipline-add-punishment"><Zap size={18} />添加惩罚</button>
          <button className="mini-button" onClick={() => setEditorOpen(true)} data-testid="discipline-edit-items"><ScrollText size={15} />编辑条目</button>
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
        {editorOpen && <ItemEditor kind={kind} items={items} defaults={PUNISHMENT_DEFAULTS} newItem={newItem} setNewItem={setNewItem}
          onSwitch={setKind} onSave={onUpdateItems} onClose={() => setEditorOpen(false)} />}
      </div>
    );
  }

  if (step === 'students') {
    return (
      <div className="discipline-root" data-testid="discipline-students">
        <div className="discipline-step-head"><button className="mini-button" onClick={() => setStep('list')}><ChevronLeft size={15} />返回</button><strong>{kind === 'reward' ? '要给谁奖励？' : '要给谁惩罚？'}</strong></div>
        <div className="discipline-picker">
          {students.length === 0 && <p className="muted-text">暂无学生，请先在名单设置中添加</p>}
          {students.map(student => (
            <button key={student.id} className={`discipline-chip ${selectedStudents.includes(student.id) ? 'selected' : ''}`}
              onClick={() => toggleStudent(student.id)} data-testid={`discipline-student-${student.id}`}>
              {student.id}号 {student.name}
            </button>
          ))}
        </div>
        <button className="button primary" disabled={!selectedStudents.length} onClick={() => setStep('choice')} data-testid="discipline-students-next">继续</button>
      </div>
    );
  }

  if (step === 'choice') {
    return (
      <div className="discipline-root" data-testid="discipline-choice">
        <div className="discipline-step-head"><button className="mini-button" onClick={() => setStep('students')}><ChevronLeft size={15} />返回</button><strong>{kind === 'reward' ? '要奖励什么？' : '要惩罚什么？'}</strong></div>
        <div className="discipline-choice-buttons">
          <button className="button secondary" onClick={() => setStep('pick')} data-testid="discipline-specify"><ScrollText size={18} />指定{kind === 'reward' ? '奖励' : '惩罚'}条目</button>
          <button className="button secondary" onClick={() => { setDrawnItems([]); setStep('wheel'); }} data-testid="discipline-draw"><Award size={18} />抽取{kind === 'reward' ? '奖励' : '惩罚'}</button>
        </div>
      </div>
    );
  }

  if (step === 'pick') {
    return (
      <div className="discipline-root" data-testid="discipline-pick">
        <div className="discipline-step-head"><button className="mini-button" onClick={() => setStep('choice')}><ChevronLeft size={15} />返回</button><strong>选择条目（可多选）</strong></div>
        <div className="discipline-picker">
          {items.length === 0 && <p className="muted-text">暂无条目，请先在设置中添加</p>}
          {items.map(item => (
            <button key={item} className={`discipline-chip ${selectedItems.includes(item) ? 'selected' : ''}`} onClick={() => toggleItem(item)} data-testid={`discipline-item-${item}`}>{item}</button>
          ))}
        </div>
        <button className="button primary" disabled={!selectedItems.length} onClick={() => save(selectedItems)} data-testid="discipline-pick-next">继续</button>
      </div>
    );
  }

  return (
    <div className="discipline-root" data-testid="discipline-wheel">
      <div className="discipline-step-head"><button className="mini-button" onClick={() => setStep('choice')}><ChevronLeft size={15} />返回</button><strong>抽取{kind === 'reward' ? '奖励' : '惩罚'}</strong></div>
      <div className="wheel-wrap">
        <div className="wheel" style={{ transform: `rotate(${rotation}deg)` }} data-testid="discipline-wheel-disc">
          {wheelItems.map((item, index) => (
            <span key={item} className="wheel-label" style={{ transform: `rotate(${index * 360 / wheelItems.length}deg) translateY(-58px) rotate(${-index * 360 / wheelItems.length}deg)` }}>{item}</span>
          ))}
        </div>
        <div className="wheel-pointer" />
      </div>
      <div className="discipline-wheel-actions">
        <button className="button primary" disabled={spinning} onClick={spin} data-testid="discipline-spin">{spinning ? '抽取中…' : '抽签'}</button>
        {drawnItems.length > 0 && <button className="button secondary" onClick={spin} disabled={spinning} data-testid="discipline-spin-again"><RotateCcw size={16} />再抽一个</button>}
        <button className="button primary" disabled={!drawnItems.length} onClick={() => save(drawnItems)} data-testid="discipline-wheel-confirm">确定</button>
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
  return (
    <div className="discipline-modal" data-interactive="true">
      <div className="discipline-modal-box">
        <h3>编辑条目</h3>
        <div className="choice-row">
          <button className={kind === 'reward' ? 'selected' : ''} onClick={() => onSwitch('reward')}>奖励条目</button>
          <button className={kind === 'punishment' ? 'selected' : ''} onClick={() => onSwitch('punishment')}>惩罚条目</button>
        </div>
        <div className="discipline-picker">
          {draft.map(item => <button key={item} className="discipline-chip selected" onClick={() => setDraft(draft.filter(v => v !== item))} data-testid={`discipline-editor-item-${item}`}>{item} ×</button>)}
        </div>
        <div className="discipline-add-row">
          <input value={newItem} onChange={e => setNewItem(e.target.value)} placeholder="新条目名称" data-testid="discipline-new-item" />
          <button className="mini-button" onClick={() => { const v = newItem.trim(); if (v && !draft.includes(v)) setDraft([...draft, v]); setNewItem(''); }}><Plus size={15} />添加</button>
        </div>
        <div className="discipline-modal-actions">
          <button className="button secondary" onClick={onClose}>取消</button>
          <button className="button primary" onClick={() => { onSave(kind, draft); onClose(); }} data-testid="discipline-editor-save">保存</button>
        </div>
      </div>
    </div>
  );
}
