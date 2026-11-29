import { Clock3, UserRoundCheck, UsersRound } from 'lucide-react';
import { dateKey, getDutyInfo } from '../engine';
import type { DutySettings, Student } from '../types';

interface Props {
  now: Date;
  settings: DutySettings;
  students?: Student[];
}

export function DutyCard({ now, settings, students = [] }: Props) {
  const duty = getDutyInfo(dateKey(now), now, settings, students);
  return (
    <div className="duty-content" data-testid="duty-visible">
      <div className="duty-time"><span>今日班务</span><strong>值日时段 17:50 - 18:00</strong></div>
      <div className="duty-person monitor"><UserRoundCheck size={26} /><div><span>今日值日班长</span><strong>{duty.monitorName}</strong></div></div>
      <div className="duty-person"><UsersRound size={26} /><div><span>今日值日生</span><strong>{duty.students.length ? duty.students.join('、') : '未配置值日生名单'}</strong></div></div>
      <p className="muted-text">值日班长按现有学号从小到大轮换，跳过周日；值日生支持轮换名单和手动指定。</p>
    </div>
  );
}
