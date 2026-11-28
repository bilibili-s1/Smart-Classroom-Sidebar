import { Clock3, UserRoundCheck, UsersRound } from 'lucide-react';
import { dateKey, getDutyInfo } from '../engine';
import type { DutySettings } from '../types';

interface Props {
  now: Date;
  settings: DutySettings;
  studentNames?: string[];
}

export function DutyCard({ now, settings, studentNames = [] }: Props) {
  const duty = getDutyInfo(dateKey(now), now, settings, studentNames);
  return (
    <div className="duty-content" data-testid="duty-visible">
      <div className="duty-time"><span>今日班务</span><strong>值日时段 17:50 - 18:00</strong></div>
      <div className="duty-person monitor"><UserRoundCheck size={26} /><div><span>今日值日班长</span><strong>{duty.monitorName}</strong></div></div>
      <div className="duty-person"><UsersRound size={26} /><div><span>今日值日生</span><strong>{duty.students.length ? duty.students.join('、') : '未配置值日生名单'}</strong></div></div>
      <p className="muted-text">值日班长按自然日递增，学号 1 - 40 循环；值日生支持轮换名单和手动指定。</p>
    </div>
  );
}
