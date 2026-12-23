import { useEffect, useId, useState } from 'react';
import { create } from 'zustand';
import type { EngineAPI } from '../../api/types';
import { useUi } from '../../state/stores';
import { Dialog } from './Dialog';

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
  kind: 'text' | 'password' | 'number' | 'textarea' | 'check' | 'choice' | 'list' | 'color' | 'label' | 'separator' | 'button';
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

const fieldsOf = (f: OpenForm): FormField[] => f.spec.fields.map((x) => ({ ...x, ...(x.id ? f.patches[x.id] : {}) }));

function FormView({ form }: { form: OpenForm }) {
  const uid = useId();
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
      case 'color':
        return <input {...common} type="color" value={String(v || '#000000')} onChange={(e) => change(f, e.target.value)} />;
      case 'password':
        return <input {...common} type="password" autoComplete="off" value={String(v ?? '')} onChange={(e) => change(f, e.target.value)} />;
      default:
        return <input {...common} type="text" value={String(v ?? '')} onChange={(e) => change(f, e.target.value)} />;
    }
  };
  return (
    <Dialog
      title={form.spec.title || 'Form'}
      size="medium"
      onClose={() => finish(cancel?.id ?? '', true)}
      footer={form.spec.buttons.map((b) => (
        <button key={b.id} type="button" className={b.default ? 'primary' : undefined} onClick={() => press(b)}>
          {b.label}
        </button>
      ))}
    >
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Enter in a field presses the default button; the buttons are real buttons */}
      <div data-testid="wpmu-form" onKeyDown={onKey}>
        <p className="hint" data-testid="wpmu-form-from">
          From {form.owner}
        </p>
        {form.spec.description && <p>{form.spec.description}</p>}
        {fields.map((f, i) => {
          const id = `${uid}-${f.id ?? i}`;
          if (f.kind === 'separator') return <hr key={i} />;
          if (f.kind === 'label') return <p key={i}>{f.label}</p>;
          if (f.kind === 'button')
            return (
              <button key={i} type="button" disabled={f.disabled} onClick={() => f.id && answer({ id: form.id, event: 'change', field: f.id, values: form.values })}>
                {f.label || f.id}
              </button>
            );
          const err = (f.id && (form.errors[f.id] || local[f.id])) || '';
          return (
            <div key={f.id ?? i} className="field" data-testid={`form-field-${f.id}`}>
              <label className="lbl" htmlFor={id}>
                {f.label || f.id}
                {f.required ? ' *' : ''}
              </label>
              {input(f, id)}
              {(f.hint || f.help) && <span className="hint">{f.hint || f.help}</span>}
              {err && (
                <span role="alert" className="error">
                  {err}
                </span>
              )}
            </div>
          );
        })}
        {form.message && (
          <p role="status" className="hint">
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
