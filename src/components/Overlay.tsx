import { useEffect, useMemo, useState } from 'react';
import { BellRing, ClipboardCheck, Usb } from 'lucide-react';

function readParams(): Record<string, string> {
  try {
    return Object.fromEntries(new URLSearchParams(window.location.search).entries());
  } catch {
    return {};
  }
}

/** 浮层窗口：顶部值日小栏 + 右下角上下课提示。 */
export function Overlay() {
  const params = useMemo(() => readParams(), []);
  const kind = params.kind === 'duty-bar' ? 'duty-bar' : 'quick';
  const [text, setText] = useState(params.text || '');
  const tone = ['bell', 'class', 'dismiss'].includes(params.tone) ? params.tone : 'info';
  const actions = useMemo(() => {
    try {
      const list = JSON.parse(params.actions || '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }, [params.actions]);

  useEffect(() => {
    const off = window.desktopApi.onOverlayUpdate((value) => {
      if (value?.kind === 'duty-bar') setText(String(value.text || ''));
    });
    return off;
  }, []);

  if (kind === 'duty-bar') {
    return (
      <main className="duty-bar" data-testid="duty-bar">
        <span className="duty-bar-icon"><ClipboardCheck size={22} /></span>
        <strong>今日值日</strong>
        <span className="duty-bar-text" data-testid="duty-bar-text">{text}</span>
      </main>
    );
  }

  return (
    <main className={`quick-toast is-${tone}`} data-testid="quick-toast">
      <div className="quick-toast-body">
        <span className="quick-toast-icon"><BellRing size={26} /></span>
        <strong data-testid="quick-toast-text">{text}</strong>
      </div>
      {actions.length > 0 && (
        <div className="quick-toast-actions">
          {actions.map((action) => (
            <button key={action.id} onClick={() => void window.desktopApi.runOverlayAction(action.id)} data-testid={`quick-action-${action.id}`}>
              {action.id === 'eject-usb' ? <Usb size={17} /> : null}
              {action.label}
            </button>
          ))}
        </div>
      )}
    </main>
  );
}
