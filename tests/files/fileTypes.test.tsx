// The file type registry, its stream modes and format actions, and the real CodeMirror editor behind
// the tabs.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { redo, undo } from '@codemirror/commands';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import CodeArea, { indentFold } from '../../src/files/CodeArea';
import { FILE_TYPES, formatsFor, respaceJson, typeForPath } from '../../src/files/fileTypes';
import { registerFilesExtensions } from '../../src/files/extensions';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tokens = async (typeId: string, doc: string): Promise<string[]> => {
  const ext = await FILE_TYPES.find((t) => t.id === typeId)!.load!();
  const state = EditorState.create({ doc, extensions: ext });
  const out: string[] = [];
  ensureSyntaxTree(state, doc.length, 5000)!.iterate({
    enter: (n) => void (n.name !== 'Document' && out.push(`${n.name}:${doc.slice(n.from, n.to)}`)),
  });
  return out;
};

describe('file types', () => {
  it('come from the name', () => {
    const want = {
      'a.js': 'javascript', 'a.JSON': 'json', 'a.lua': 'lua', 'a.sh': 'shell', 'a.xml': 'xml', 'a.yml': 'yaml',
      'a.toml': 'toml', 'a.c': 'lpc', 'a.h': 'lpc', 'a.lpc': 'lpc', 'a.minc': 'mush', 'a.mush': 'mush',
      'a.tf': 'tf', '.tfrc': 'tf', 'd/tiny.world': 'tf', 'a.moo': 'moo', 'a.mob': 'text', 'tf': 'text',
    };
    for (const [name, id] of Object.entries(want)) expect([name, typeForPath(name)]).toEqual([name, id]);
  });

  it('every highlighter loads', async () => {
    for (const t of FILE_TYPES) if (t.load) expect(await t.load()).toBeTruthy();
    expect(await tokens('lua', 'local x = 1')).toContain('keyword:local');
    expect(await tokens('lpc', 'mapping m;')).toContain('typeName:mapping');
  });

  it('highlights TF and MOO, and offers no TF formatting', async () => {
    const tf = await tokens('tf', '; note\n/def hi = /echo %{1}%; say "x"');
    expect(tf).toEqual(expect.arrayContaining(['comment:; note', 'keyword:/def', 'keyword:/echo', 'variableName:%{1}', 'string:"x"']));
    expect(FILE_TYPES.find((t) => t.id === 'tf')!.formats).toBeUndefined();
    const moo = await tokens('moo', 'if (x == #3) /* a\nb */ return "s"; endif');
    expect(moo).toEqual(expect.arrayContaining(['keyword:if', 'atom:#3', 'comment:/* a', 'comment:b */', 'string:"s"']));
  });

  it('respaces JSON without touching values', () => {
    const src = '{"a":1.50,"a":[],"s":"{ , }","o":{"b":null}}\n';
    const long = respaceJson(src, 2);
    expect(long).toContain('"a": 1.50,');
    expect(long).toContain('"s": "{ , }"');
    expect(respaceJson(long, 0)).toBe(src);
    expect(() => respaceJson('{a:1}', 2)).toThrow('Not changed');
  });

  it('takes MUSH highlighting and format actions from the shell, and has none without one', async () => {
    registerFilesExtensions({});
    expect(await formatsFor('mush')).toEqual([]);
    expect(await FILE_TYPES.find((t) => t.id === 'mush')!.load!()).toEqual([]);
    registerFilesExtensions({ formats: async (id) => (id === 'mush' ? [{ id: 'x', label: 'X', run: (t) => ({ text: t.toUpperCase() }) }] : []) });
    const [x] = await formatsFor('mush');
    expect((await x.run('a')).text).toBe('A');
    expect(await formatsFor('json')).toHaveLength(2); // the type's own actions stay
    registerFilesExtensions({});
  });

  it('folds by indentation', () => {
    const state = EditorState.create({ doc: 'a {\n  b\n\n  c\n}\n' });
    expect(indentFold(state, 0)).toEqual({ from: 3, to: state.doc.line(4).to });
    expect(indentFold(state, 4)).toBeNull();
  });
});

describe('the editor', () => {
  // jsdom lays nothing out
  beforeAll(() => {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  });
  it('keeps each file its own undo history and cursor', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const texts = new Map([[1, 'one'], [2, 'two']]);
    const show = async (id: number): Promise<void> => {
      await act(async () =>
        root.render(
          <CodeArea id={id} open={[1, 2]} value={texts.get(id)!} typeId="text" ariaLabel="x" onChange={(i, v) => void texts.set(i, v)} />,
        ),
      );
    };
    const view = (): EditorView => EditorView.findFromDOM(host.querySelector('.cm-editor')!)!;
    await show(1);
    act(() => view().dispatch({ changes: { from: 3, insert: '!' }, selection: { anchor: 2 }, userEvent: 'input' }));
    await show(2);
    expect(view().state.doc.toString()).toBe('two');
    await show(1);
    expect(view().state.doc.toString()).toBe('one!');
    expect(view().state.selection.main.head).toBe(2);
    act(() => void undo(view()));
    expect(texts.get(1)).toBe('one');
    act(() => void redo(view()));
    // text set from outside (a format action) can be undone
    texts.set(1, 'formatted');
    await show(1);
    act(() => void undo(view()));
    expect(texts.get(1)).toBe('one!');
    expect(texts.get(2)).toBe('two');
    act(() => root.unmount());
    host.remove();
  });
});
