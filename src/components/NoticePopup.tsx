import { useEffect, useMemo, useState } from 'react';
import { BellRing, Clock3, X } from 'lucide-react';

function readParam(name: string, fallback = ''): string {
  try {
    return new URLSearchParams(window.location.search).get(name) ?? fallback;
  } catch {
    return fallback;
  }
}

export function NoticePopup() {
  const title = useMemo(() => readParam('title', '定时提醒'), []);
  const text = useMemo(() => readParam('text', ''), []);
  const tone = useMemo(() => readParam('tone', 'info'), []);
  const seconds = Number(readParam('seconds', '12')) || 12;
  const [remaining, setRemaining] = useState(seconds);

  useEffect(() => {
    const timer = setInterval(() => {
      setRemaining((value) => {
        if (value <= 1) {
          clearInterval(timer);
          void window.desktopApi.closeNotice();
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <main className={`notice-popup ${tone === 'warn' ? 'is-warn' : 'is-info'}`} data-testid="notice-popup" onClick={() => void window.desktopApi.closeNotice()}>
      <header>
        <span className="notice-icon"><BellRing size={30} /></span>
        <div><span className="eyebrow">定时提醒</span><h1>{title}</h1></div>
        <button className="notice-close" onClick={(event) => { event.stopPropagation(); void window.desktopApi.closeNotice(); }} aria-label="关闭提醒" data-testid="notice-close"><X size={26} /></button>
      </header>
      <p className="notice-text">{text}</p>
      <footer><Clock3 size={18} /><span>{remaining} 秒后自动关闭，可点击任意位置提前关闭</span></footer>
    </main>
  );
}
