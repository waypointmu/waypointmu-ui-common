import { useState } from 'react';
import { CHARSET_CHOICES, OTHER_CHARSET } from '../../lib/charsets';

/** A world's (or the default) text encoding override: a short list, and "Other…" for any charset name. The value written is exactly the string chosen. */
export function EncodingSelect({
  id,
  value,
  onChange,
  disabled,
  label = 'Text encoding',
}: {
  id?: string;
  value: string | undefined;
  onChange: (v: string) => void;
  disabled?: boolean;
  label?: string;
}) {
  const current = value || 'auto';
  const listed = CHARSET_CHOICES.some(([v]) => v === current);
  const [other, setOther] = useState(!listed);
  const [text, setText] = useState(listed ? '' : current);
  const showOther = other || !listed;
  return (
    <>
      <select
        id={id}
        aria-label={label}
        value={showOther ? OTHER_CHARSET : current}
        disabled={disabled}
        onChange={(e) => {
          if (e.target.value === OTHER_CHARSET) {
            setOther(true);
            if (text.trim()) onChange(text.trim());
          } else {
            setOther(false);
            onChange(e.target.value);
          }
        }}
      >
        {CHARSET_CHOICES.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
        <option value={OTHER_CHARSET}>Other…</option>
      </select>
      {showOther && (
        <input
          type="text"
          aria-label={`${label}: charset name`}
          placeholder="e.g. ISO-8859-7"
          value={text}
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value.trim()) onChange(e.target.value.trim());
          }}
        />
      )}
    </>
  );
}
