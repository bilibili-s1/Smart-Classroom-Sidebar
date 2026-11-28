import { useState } from 'react';
import { Delete, Keyboard, Space } from 'lucide-react';

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  disabled?: boolean;
}

const LETTER_ROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const SYMBOL_ROWS = ['!@#$%^&*()', '-_=+[]{}<>', '~`/?\\|,.;', '"\';:'];
const SYMBOL_EXTRA = ['#%&*+=-_/:;,.?!@$^~`"\'()[]{}<>|\\'];

/**
 * 自制触屏键盘：只提供大小写字母、数字与常用符号，
 * 不包含 Ctrl / Alt / Win / Tab / Esc / F1-F12 等系统功能键，也不调用系统软键盘。
 */
export function LockKeypad({ value, onChange, onSubmit, disabled }: Props) {
  const [symbols, setSymbols] = useState(false);
  const [uppercase, setUppercase] = useState(false);

  function press(key: string) {
    if (disabled) return;
    if (key === 'BACK') {
      onChange(value.slice(0, -1));
      return;
    }
    if (key === 'CLEAR') {
      onChange('');
      return;
    }
    if (key === 'SPACE') {
      onChange(`${value} `);
      return;
    }
    onChange(`${value}${key}`);
  }

  const rows = symbols ? SYMBOL_ROWS : LETTER_ROWS;

  return (
    <div className="lock-keypad" data-testid="lock-keypad">
      <div className="keypad-rows">
        {rows.map((row, rowIndex) => (
          <div className="keypad-row" key={row}>
            {row.split('').map((char) => {
              const label = !symbols && /[a-z]/.test(char) && uppercase ? char.toUpperCase() : char;
              return (
                <button key={char} type="button" className="keypad-key" onClick={() => press(label)} disabled={disabled} data-testid={`keypad-${char}`}>
                  {label}
                </button>
              );
            })}
            {rowIndex === 0 && !symbols && (
              <button type="button" className="keypad-key keypad-shift" onClick={() => setUppercase((value) => !value)} data-testid="keypad-shift">
                {uppercase ? '大写' : '小写'}
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="keypad-row keypad-actions">
        <button type="button" className="keypad-key keypad-wide" onClick={() => setSymbols((value) => !value)} data-testid="keypad-symbols">
          <Keyboard size={19} />{symbols ? '字母' : '符号'}
        </button>
        <button type="button" className="keypad-key" onClick={() => press('SPACE')} disabled={disabled} data-testid="keypad-space"><Space size={19} />空格</button>
        <button type="button" className="keypad-key keypad-wide" onClick={() => press('CLEAR')} disabled={disabled} data-testid="keypad-clear">清空</button>
        <button type="button" className="keypad-key" onClick={() => press('BACK')} disabled={disabled} aria-label="退格" data-testid="keypad-backspace"><Delete size={19} /></button>
      </div>
      {symbols && (
        <div className="keypad-row keypad-extra">
          {SYMBOL_EXTRA.map((char) => (
            <button key={char} type="button" className="keypad-key keypad-small" onClick={() => press(char)} disabled={disabled} data-testid={`keypad-${char}`}>{char}</button>
          ))}
        </div>
      )}
      <button type="button" className="lock-unlock-button keypad-submit" onClick={onSubmit} disabled={disabled || !value} data-testid="lock-submit">
        解锁电脑
      </button>
    </div>
  );
}
