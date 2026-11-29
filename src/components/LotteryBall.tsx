import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Dices, Grip } from 'lucide-react';

interface Props {
  x: number;
  y: number;
  studentIds: number[];
  onPosition: (x: number, y: number, persist: boolean) => void;
  onDraw: () => Promise<{ id: number; name: string } | null>;
  onExpand: () => void;
}

type BallPhase = 'idle' | 'rolling' | 'result';

export function LotteryBall({ x, y, studentIds, onPosition, onDraw, onExpand }: Props) {
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rollTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const restoreTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapAt = useRef(0);
  const press = useRef({ startX: 0, startY: 0, originX: x, originY: y, moved: false, double: false, pointerId: -1 });
  const [phase, setPhase] = useState<BallPhase>('idle');
  const [rollingNumber, setRollingNumber] = useState(0);
  const [result, setResult] = useState<{ id: number; name: string } | null>(null);

  useEffect(() => () => {
    if (rollTimer.current) clearInterval(rollTimer.current);
    if (restoreTimer.current) clearTimeout(restoreTimer.current);
    if (tapTimer.current) clearTimeout(tapTimer.current);
  }, []);

  function down(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const now = Date.now();
    const isSecond = now - lastTapAt.current < 280 && tapTimer.current !== null;
    if (isSecond && tapTimer.current) {
      clearTimeout(tapTimer.current);
      tapTimer.current = null;
      lastTapAt.current = 0;
    }
    press.current = { startX: event.clientX, startY: event.clientY, originX: x, originY: y, moved: false, double: isSecond, pointerId: event.pointerId };
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    if (press.current.pointerId !== event.pointerId) return;
    const dx = event.clientX - press.current.startX;
    const dy = event.clientY - press.current.startY;
    if (Math.hypot(dx, dy) > 8) press.current.moved = true;
    if (press.current.moved) {
      const maxX = Math.max(8, window.innerWidth - 96);
      const maxY = Math.max(8, window.innerHeight - 96);
      onPosition(Math.max(8, Math.min(maxX, press.current.originX + dx)), Math.max(8, Math.min(maxY, press.current.originY + dy)), false);
    }
  }

  function up(event: PointerEvent<HTMLButtonElement>) {
    if (press.current.pointerId !== event.pointerId) return;
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* Pointer already released. */ }
    if (press.current.moved) {
      onPosition(x, y, true);
      press.current.moved = false;
      return;
    }
    if (press.current.double) {
      press.current.double = false;
      onExpand();
      return;
    }
    lastTapAt.current = Date.now();
    tapTimer.current = setTimeout(() => {
      tapTimer.current = null;
      lastTapAt.current = 0;
      void runDraw();
    }, 300);
  }

  function cancel(event: PointerEvent<HTMLButtonElement>) {
    if (press.current.pointerId !== event.pointerId) return;
    press.current.moved = false;
    press.current.double = false;
  }

  /** 单击抽签：球面文字清空 → 随机滚动学号 1 秒 → 定格学号+姓名 → 10 秒后恢复。 */
  async function runDraw() {
    if (phase === 'rolling') return;
    if (!studentIds.length) { await onDraw(); return; }
    setPhase('rolling');
    setResult(null);
    const rollingId = () => studentIds[Math.floor(Math.random() * studentIds.length)];
    setRollingNumber(rollingId());
    rollTimer.current = setInterval(() => {
      setRollingNumber(rollingId());
    }, 70);
    const started = Date.now();
    const drawn = await onDraw();
    const remaining = Math.max(0, 1000 - (Date.now() - started));
    if (remaining) await new Promise((resolve) => setTimeout(resolve, remaining));
    if (rollTimer.current) clearInterval(rollTimer.current);
    rollTimer.current = null;
    if (!drawn) {
      setPhase('idle');
      return;
    }
    setResult(drawn);
    setPhase('result');
    if (restoreTimer.current) clearTimeout(restoreTimer.current);
    restoreTimer.current = setTimeout(() => {
      setPhase('idle');
      setResult(null);
    }, 10_000);
  }

  return (
    <div className="lottery-ball-anchor" style={{ left: x, top: y }} data-interactive="true">
      <button
        className={`lottery-ball phase-${phase}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
        title="单击抽签，双击展开，拖动可移动"
        data-testid="lottery-ball"
        data-phase={phase}
      >
        <span className="ball-shine" />
        {phase === 'rolling' && (
          <strong className="ball-rolling-number" data-testid="lottery-rolling">{String(rollingNumber).padStart(2, '0')}</strong>
        )}
        {phase === 'result' && result && (
          <strong className="ball-result-text" data-testid="lottery-ball-result">{result.id}号 {result.name}</strong>
        )}
        {phase === 'idle' && (
          <>
            <Dices size={37} strokeWidth={1.8} />
            <strong>抽签</strong>
          </>
        )}
        <Grip className="ball-grip" size={14} />
      </button>
    </div>
  );
}
