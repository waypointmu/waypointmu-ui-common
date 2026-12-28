import { useRef, type CSSProperties, type KeyboardEvent } from 'react';
import type { WidgetProps } from '../NodeView';
import { useDebounced, useDialogValue, useSynced } from '../hooks';
import { typingAt, typingHelp, useAutocorrect } from '../typing';
import { clamp, isObj, list, num, text } from '../values';
import { MenuItems, menuKeys } from './menu';

const merge = (...s: CSSProperties[]): CSSProperties => Object.assign({}, ...s) as CSSProperties;
import { Runs, asRuns } from './runs';

export function Button({ p, base, session, fire }: WidgetProps) {
  const hold = num(p.hold_ms, 0);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const cancel = (): void => clearTimeout(timer.current);
  return (
    <button
      {...base}
      type="button"
      className={`mw-button ${base.className}${hold > 0 ? ' mw-hold' : ''}`}
      style={merge(base.style, hold > 0 ? ({ '--mw-hold': `${hold}ms` } as CSSProperties) : {})}
      disabled={p.enabled === false}
      aria-pressed={p.state === 'down' ? true : p.state === 'up' ? false : undefined}
      aria-keyshortcuts={typeof p.key === 'string' && p.key ? p.key : undefined}
      onPointerDown={
        hold > 0
          ? () => {
              cancel();
              timer.current = setTimeout(() => fire('click'), hold);
            }
          : undefined
      }
      onPointerUp={cancel}
      onPointerLeave={(e) => {
        cancel();
        base.onPointerLeave?.(e);
      }}
      // a held button fires from the pointer only when held; the keyboard presses it at once
      onClick={(e) => {
        if (hold <= 0 || e.detail === 0) fire('click');
      }}
    >
      {Array.isArray(p.runs) ? (
        <span className="mw-button-runs">
          <Runs runs={asRuns(p.runs.flat())} session={session} onLink={() => fire('click')} />
        </span>
      ) : (
        text(p.text)
      )}
    </button>
  );
}

export function Toggle({ node, p, base, fire }: WidgetProps) {
  const [on, setOn] = useSynced(!!p.value && p.value !== 'false');
  useDialogValue(node.id, 'value', on);
  const check = p.look === 'check';
  return (
    <label {...base} role={undefined} className={`mw-toggle ${base.className}${check ? ' mw-check' : ''}`}>
      <input
        type="checkbox"
        role={check ? undefined : 'switch'}
        checked={on}
        disabled={p.enabled === false}
        onChange={(e) => {
          setOn(e.target.checked);
          fire('change', e.target.checked);
        }}
      />
      {!check && <span className="mw-switch" aria-hidden="true" />}
      {text(p.text)}
    </label>
  );
}

export function Select({ node, p, base, fire }: WidgetProps) {
  const options = list(p.options).map((o) =>
    isObj(o)
      ? { value: o.value ?? o.id ?? o.label, label: text(o.label ?? o.text ?? o.value) }
      : { value: o, label: text(o) },
  );
  const [value, setValue] = useSynced<unknown>(p.value);
  useDialogValue(node.id, 'value', value);
  const at = options.findIndex((o) => text(o.value) === text(value));
  return (
    <label {...base} className={`mw-field ${base.className}`}>
      {typeof p.label === 'string' && <span>{p.label}</span>}
      <select
        value={at}
        disabled={p.enabled === false}
        onChange={(e) => {
          const v = options[Number(e.target.value)]?.value;
          setValue(v);
          fire('change', v);
        }}
      >
        {at < 0 && <option value={-1} disabled />}
        {options.map((o, i) => (
          <option key={i} value={i}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Sends "change" when the thumb comes to rest, not at every step of a drag. */
export function Slider({ node, p, base, fire }: WidgetProps) {
  const min = num(p.min, 0);
  const max = num(p.max, 100);
  const [value, setValue] = useSynced(clamp(num(p.value, min), min, max));
  const later = useDebounced(150);
  useDialogValue(node.id, 'value', value);
  return (
    <label {...base} className={`mw-field ${base.className}`}>
      {typeof p.label === 'string' && <span>{p.label}</span>}
      <input
        type="range"
        min={min}
        max={max}
        step={num(p.step, 1) || 'any'}
        value={value}
        disabled={p.enabled === false}
        aria-label={base['aria-label'] ?? node.id}
        onChange={(e) => {
          const v = Number(e.target.value);
          setValue(v);
          later.call(() => fire('change', v));
        }}
        onPointerUp={later.flush}
        onKeyUp={later.flush}
        onBlur={later.flush}
      />
      <output>{value}</output>
    </label>
  );
}

export function Input({ node, p, base, fire }: WidgetProps) {
  const [value, setValue] = useSynced(text(p.value));
  const later = useDebounced(300);
  useAutocorrect();
  useDialogValue(node.id, 'value', value);
  return (
    <label {...base} className={`mw-field ${base.className}`}>
      {typeof p.label === 'string' && <span>{p.label}</span>}
      <input
        type={p.secret === true ? 'password' : 'text'}
        value={value}
        placeholder={text(p.placeholder) || undefined}
        disabled={p.enabled === false}
        aria-label={base['aria-label'] ?? (text(p.placeholder) || node.id)}
        autoComplete="off"
        {...typingHelp(value, 'chat', p.secret === true)}
        onFocus={() => typingAt('chat')}
        onChange={(e) => {
          const v = e.target.value;
          setValue(v);
          later.call(() => fire('change', v));
        }}
        onBlur={later.flush}
        onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
          later.flush();
          fire('submit', e.currentTarget.value);
          // the line goes to the script; the box then shows what the engine says (its value prop), which a script that took the
          // line leaves empty and one that refused it sets back to the text: typed text is not kept for a line that was sent
          setValue(text(p.value));
        }}
      />
    </label>
  );
}

export function CmdLine({ p, base, fire }: WidgetProps) {
  const [value, setValue] = useSynced(text(p.value));
  return (
    <label {...base} className={`mw-field ${base.className}`}>
      {typeof p.prompt === 'string' && <span className="mw-prompt">{p.prompt}</span>}
      <input
        value={value}
        placeholder={text(p.placeholder) || undefined}
        disabled={p.enabled === false}
        aria-label={base['aria-label'] ?? `Command line ${text(p.target)}`.trim()}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
          e.preventDefault();
          fire('submit', value);
          setValue('');
        }}
      />
    </label>
  );
}

export function Menu({ p, base, fire }: WidgetProps) {
  return (
    <div {...base} role="menu" tabIndex={-1} onKeyDown={menuKeys}>
      <MenuItems items={list(p.items)} onPick={(id) => fire('pick', id)} />
    </div>
  );
}
