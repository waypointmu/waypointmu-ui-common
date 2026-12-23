import { useEffect, useId, useState } from 'react';
import { create } from 'zustand';
import type { EngineAPI, SlotEntry, SlotItem } from '../../api/types';
import { Entry } from '../../slots/SlotRow';
import './form-dialog.css';
import { useUi } from '../../state/stores';
import { Dialog } from './Dialog';
import { STANDARD_ANSI } from '../../themes/outputColours';

/** What a colour field shows before a value is set: the standard black (the one allowlisted place for colour literals). */
const BLANK_COLOUR = STANDARD_ANSI[0];

/**
 * The window side of wpmu.dialog.form (waypointmu docs/guide/abi/dialog-form.md): a modal form drawn from the spec a
 * script gave, labelled with the package that asked. The engine tells the window with the "form", "form-update" and
 * "form-close" events; the window answers with activations on the tree "wpmu-form".
 */

export interface FormOption {
  value: string;
  label: string;
}
export interface FormField {
  id?: string;
  kind:
    | 'text'
    | 'password'
    | 'number'
    | 'textarea'
    | 'check'
    | 'choice'
    | 'list'
    | 'color'
    | 'range'
    | 'preview'
    | 'section'
    | 'label'
    | 'separator'
    | 'button';
  label?: string;
  hint?: string;
  help?: string;
  pattern?: string;
  patternMessage?: string;
  required?: boolean;
  disabled?: boolean;
  min?: number;
  max?: number;
  options?: FormOption[];
  /** range: the step, the unit shown after the value, tick marks that snap, and whether the value is shown */
  step?: number;
  unit?: string;
  marks?: Array<{ value: number; label: string }>;
  showValue?: boolean;
  /** preview: the row of items, drawn as the shell draws a slot row (the same item spec as wpmu.ui.bar) */
  items?: SlotItem[];
  height?: number;
  variant?: 'blocks' | 'pills';
  density?: SlotEntry['density'];
  fill?: boolean;
  wrap?: boolean;
}
export interface FormButton {
  id: string;
  label: string;
  default?: boolean;
  cancel?: boolean;
  keepOpen?: boolean;
}
export interface FormSpec {
  title: string;
  description?: string;
  fields: FormField[];
  buttons: FormButton[];
  live?: boolean;
  /** the package this form is for: the window shows the package's own title */
  package?: string;
}
export type FormValues = Record<string, unknown>;

export interface OpenForm {
  id: string;
  owner: string;
  spec: FormSpec;
  values: FormValues;
  /** errors the script (or the window's own checks) put on fields */
  errors: Record<string, string>;
  /** a script's changes to a field's label, hint, help, options or disabled */
  patches: Record<string, Partial<FormField>>;
  message: string;
}

interface FormStore {
  forms: OpenForm[];
  open(f: Pick<OpenForm, 'id' | 'owner' | 'spec' | 'values'>): void;
  update(u: { id: string; values?: FormValues; errors?: Record<string, string>; fields?: Record<string, Partial<FormField>>; message?: string }): void;
  setValue(id: string, field: string, v: unknown): void;
  close(id: string): void;
}

export const useForms = create<FormStore>((set) => ({
  forms: [],
  open: (f) => set((s) => ({ forms: [...s.forms.filter((x) => x.id !== f.id), { ...f, errors: {}, patches: {}, message: '' }] })),
  update: (u) =>
    set((s) => ({
      forms: s.forms.map((f) => {
        if (f.id !== u.id) return f;
        const errors = { ...f.errors };
        for (const [k, v] of Object.entries(u.errors ?? {})) {
          if (v) errors[k] = v;
          else delete errors[k];
        }
        const patches = { ...f.patches };
        for (const [k, v] of Object.entries(u.fields ?? {})) patches[k] = { ...patches[k], ...v };
        return { ...f, values: { ...f.values, ...(u.values ?? {}) }, errors, patches, message: u.message ?? f.message };
      }),
    })),
  setValue: (id, field, v) =>
    set((s) => ({ forms: s.forms.map((f) => (f.id === id ? { ...f, values: { ...f.values, [field]: v } } : f)) })),
  close: (id) => set((s) => ({ forms: s.forms.filter((f) => f.id !== id) })),
}));

/** The "form", "form-update" and "form-close" events: returns the undo. */
export function followForms(engine: EngineAPI): () => void {
  const a = engine.on('form', (p) => useForms.getState().open(p));
  const b = engine.on('form-update', (p) => useForms.getState().update(p));
  const c = engine.on('form-close', (p) => useForms.getState().close(p.id));
  return () => {
    a();
    b();
    c();
  };
}

function answer(value: Record<string, unknown>): void {
  void useUi
    .getState()
    .engine?.activate('', { tree: 'wpmu-form', node: '', event: 'activate', value })
    .catch(() => undefined);
}

/** The window's own checks of a field (the engine's rules: required, min, max, pattern); '' when it is fine. */
export function checkField(f: FormField, v: unknown): string {
  if (f.kind === 'label' || f.kind === 'separator' || f.kind === 'button' || f.kind === 'check') return '';
  const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
  if (empty) return f.required ? 'Required' : '';
  if (f.kind === 'number') {
    const n = Number(v);
    if (Number.isNaN(n)) return 'A number is expected';
    if (f.min !== undefined && n < f.min) return `At least ${f.min}`;
    if (f.max !== undefined && n > f.max) return `At most ${f.max}`;
  }
  if (f.pattern && typeof v === 'string') {
    try {
      if (!new RegExp(f.pattern).test(v)) return f.patternMessage || 'Not in the expected form';
    } catch {
      return '';
    }
  }
  return '';
}

/** A range value moved to the nearest tick mark when it is within reach of one (and kept inside min and max). */
export function snapRange(f: Pick<FormField, 'min' | 'max' | 'step' | 'marks'>, v: number): number {
  const lo = f.min ?? 0;
  const hi = f.max ?? 100;
  let out = Math.max(lo, Math.min(hi, v));
  const reach = Math.max((f.step ?? 1) * 2, (hi - lo) * 0.03);
  let best: number | undefined;
  for (const m of f.marks ?? []) if (Math.abs(m.value - out) <= reach && (best === undefined || Math.abs(m.value - out) < Math.abs(best - out))) best = m.value;
  if (best !== undefined) out = best;
  return out;
}

const fieldsOf = (f: OpenForm): FormField[] => f.spec.fields.map((x) => ({ ...x, ...(x.id ? f.patches[x.id] : {}) }));

function FormView({ form }: { form: OpenForm }) {
  const uid = useId();
  const engine = useUi((s) => s.engine);
  const [pkgTitle, setPkgTitle] = useState('');
  useEffect(() => {
    const id = form.spec.package;
    if (!id || !engine) return;
    let live = true;
    void engine
      .library()
      .then((items) => {
        const t = items.find((x) => x.id === id)?.title;
        if (live && t) setPkgTitle(t);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine, form.spec.package]);
  const title = pkgTitle && form.spec.package ? form.spec.title.replace(form.spec.package, pkgTitle) : form.spec.title;
  const [local, setLocal] = useState<Record<string, string>>({});
  const fields = fieldsOf(form);
  const cancel = form.spec.buttons.find((b) => b.cancel);
  const finish = (button: string, cancelled: boolean): void => {
    answer({ id: form.id, event: 'close', button, cancelled, values: form.values });
    useForms.getState().close(form.id);
  };
  const change = (f: FormField, v: unknown): void => {
    if (!f.id) return;
    const values = { ...form.values, [f.id]: v };
    useForms.getState().setValue(form.id, f.id, v);
    const err = checkField(f, v);
    setLocal((l) => ({ ...l, [f.id as string]: err }));
    if (form.spec.live && !err) answer({ id: form.id, event: 'change', field: f.id, values });
  };
  const press = (b: FormButton): void => {
    if (b.keepOpen) {
      answer({ id: form.id, event: 'change', field: b.id, values: form.values });
      return;
    }
    if (!b.cancel) {
      const bad: Record<string, string> = {};
      for (const f of fields) if (f.id) bad[f.id] = checkField(f, form.values[f.id]);
      setLocal(bad);
      if (Object.values(bad).some(Boolean)) return;
    }
    finish(b.id, !!b.cancel);
  };
  // Enter in a single-line field presses the default button
  const onKey = (e: React.KeyboardEvent): void => {
    const t = e.target as HTMLElement;
    if (e.key === 'Enter' && t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'checkbox') {
      const d = form.spec.buttons.find((b) => b.default);
      if (d) {
        e.preventDefault();
        press(d);
      }
    }
  };
  const input = (f: FormField, id: string) => {
    const v = f.id ? form.values[f.id] : undefined;
    const common = { id, disabled: f.disabled, 'aria-invalid': !!(f.id && (local[f.id] || form.errors[f.id])) || undefined } as const;
    switch (f.kind) {
      case 'check':
        return <input {...common} type="checkbox" checked={v === true} onChange={(e) => change(f, e.target.checked)} />;
      case 'choice':
        return (
          <select {...common} value={String(v ?? '')} onChange={(e) => change(f, e.target.value)}>
            {(f.options ?? []).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        );
      case 'list':
        return (
          <select
            {...common}
            multiple
            value={Array.isArray(v) ? (v as string[]) : []}
            onChange={(e) => change(f, Array.from(e.target.selectedOptions).map((o) => o.value))}
          >
            {(f.options ?? []).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        );
      case 'textarea':
        return <textarea {...common} value={String(v ?? '')} rows={4} onChange={(e) => change(f, e.target.value)} />;
      case 'number':
        return (
          <input
            {...common}
            type="number"
            min={f.min}
            max={f.max}
            value={v === null || v === undefined ? '' : String(v)}
            onChange={(e) => change(f, e.target.value === '' ? null : Number(e.target.value))}
          />
        );
      case 'range': {
        const n = typeof v === 'number' ? v : (f.min ?? 0);
        const mark = f.marks?.find((m) => m.value === n);
        const text = `${n}${f.unit ? ` ${f.unit}` : ''}${mark?.label ? ` (${mark.label})` : ''}`;
        const listId = `${id}-ticks`;
        return (
          <div className="fd-range">
            <input
              {...common}
              type="range"
              min={f.min}
              max={f.max}
              step={f.step ?? 1}
              value={n}
              list={f.marks?.length ? listId : undefined}
              aria-valuetext={text}
              onChange={(e) => change(f, snapRange(f, Number(e.target.value)))}
            />
            {f.showValue !== false && (
              <output htmlFor={id} className="fd-range-value">
                {text}
              </output>
            )}
            {f.marks && f.marks.length > 0 && (
              <>
                <datalist id={listId}>
                  {f.marks.map((m) => (
                    <option key={m.value} value={m.value} label={m.label} />
                  ))}
                </datalist>
                <span className="fd-marks">
                  {f.marks.map((m) => (
                    <button key={m.value} type="button" className={m.value === n ? 'on' : undefined} disabled={f.disabled} onClick={() => change(f, m.value)}>
                      {m.label} {m.value}
                    </button>
                  ))}
                </span>
              </>
            )}
          </div>
        );
      }
      case 'color':
        return <input {...common} type="color" value={String(v || BLANK_COLOUR)} onChange={(e) => change(f, e.target.value)} />;
      case 'password':
        return <input {...common} type="password" autoComplete="off" value={String(v ?? '')} onChange={(e) => change(f, e.target.value)} />;
      default:
        return <input {...common} type="text" value={String(v ?? '')} onChange={(e) => change(f, e.target.value)} />;
    }
  };
  return (
    <Dialog
      title={title || 'Form'}
      size="medium"
      onClose={() => finish(cancel?.id ?? '', true)}
      footer={[...form.spec.buttons.filter((b) => !b.default), ...form.spec.buttons.filter((b) => b.default)].map((b) => (
        <button key={b.id} type="button" className={b.default ? 'primary' : undefined} onClick={() => press(b)}>
          {b.label}
        </button>
      ))}
    >
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Enter in a field presses the default button; the buttons are real buttons */}
      <div data-testid="wpmu-form" className="fd" onKeyDown={onKey}>
        <p className="fd-from" data-testid="wpmu-form-from">
          From {form.owner}
        </p>
        {form.spec.description && <p className="fd-desc">{form.spec.description}</p>}
        <div className="fd-grid">
          {fields.map((f, i) => {
            const id = `${uid}-${f.id ?? i}`;
            if (f.kind === 'separator') return <hr key={i} className="fd-wide" />;
            if (f.kind === 'section')
              return (
                <h3 key={i} className="fd-section fd-wide">
                  {f.label}
                </h3>
              );
            if (f.kind === 'label')
              return (
                <p key={i} className="fd-wide">
                  {f.label}
                </p>
              );
            if (f.kind === 'preview') {
              const entry = { package: '', world: '', slot: '', id: 'preview', order: 0, items: f.items ?? [], variant: f.variant, density: f.density, height: f.height, fill: f.fill, wrap: f.wrap } as SlotEntry;
              return (
                <div key={f.id ?? i} className="fd-preview fd-wide" data-testid={`form-preview-${f.id}`} role="group" aria-label={f.label || 'Preview'}>
                  {f.label && <span className="lbl">{f.label}</span>}
                  <div className="fd-preview-box" style={{ pointerEvents: 'none' }}>
                    <Entry e={entry} click={() => undefined} />
                  </div>
                </div>
              );
            }
            if (f.kind === 'button')
              return (
                <button key={i} type="button" disabled={f.disabled} onClick={() => f.id && answer({ id: form.id, event: 'change', field: f.id, values: form.values })}>
                  {f.label || f.id}
                </button>
              );
            const err = (f.id && (form.errors[f.id] || local[f.id])) || '';
            const note = f.hint || f.help;
            const wide = f.kind === 'range' || f.kind === 'textarea' || f.kind === 'list';
            if (f.kind === 'check')
              return (
                <div key={f.id ?? i} className={`fd-field fd-check${wide ? ' fd-wide' : ''}`} data-testid={`form-field-${f.id}`}>
                  <label htmlFor={id}>
                    <span>
                      {f.label || f.id}
                    </span>
                    {input(f, id)}
                  </label>
                  {note && <span className="fd-hint">{note}</span>}
                  {err && (
                    <span role="alert" className="error">
                      {err}
                    </span>
                  )}
                </div>
              );
            return (
              <div key={f.id ?? i} className={`fd-field${wide ? ' fd-wide' : ''}`} data-testid={`form-field-${f.id}`}>
                <label className="lbl" htmlFor={id}>
                  {f.label || f.id}
                  {f.required ? ' *' : ''}
                </label>
                {input(f, id)}
                {note && <span className="fd-hint">{note}</span>}
                {err && (
                  <span role="alert" className="error">
                    {err}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {form.message && (
          <p role="status" className="fd-hint">
            {form.message}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/** The form dialogs that are open, the newest on top. */
export function FormHost() {
  const forms = useForms((s) => s.forms);
  const engine = useUi((s) => s.engine);
  useEffect(() => {
    if (!engine) return;
    return followForms(engine);
  }, [engine]);
  return (
    <>
      {forms.map((f) => (
        <FormView key={f.id} form={f} />
      ))}
    </>
  );
}
