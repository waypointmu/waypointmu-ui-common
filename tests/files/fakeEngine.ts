// A very small preprocessor for tests: #include "x", #ifdef / #ifndef / #else / #endif and #define NAME.
// Each other non-blank line is a command. It stands in for a ProjectPlugin's engine (UMPP, gmpp...), which
// the file manager never imports.
import type { ProjectEngine, ProjectPlugin } from '../../src/files/project';
import type { CondEvent, Command, IncludeUse, ParseOptions, ParseResult, ParseTrace } from '../../src/files/project';

const dirOf = (p: string): string => p.slice(0, Math.max(0, p.lastIndexOf('/')));

export const fakeEngine: ProjectEngine = {
  parse(text: string, o: ParseOptions): ParseResult {
    const file = o.file ?? 'input';
    const defined = new Set<string>([...(o.defines ?? []).map(([n]) => n), ...Object.keys(o.overrides ?? {})]);
    const commands: Command[] = [];
    const includes: IncludeUse[] = [];
    const trace: ParseTrace = { defines: [], undefs: [], conds: [], uses: [], sources: { [file]: text } };
    const run = (src: string, name: string, from: { file: string; line: number }[], depth: number): void => {
      const stack: { on: boolean; parent: boolean; done: boolean }[] = [];
      let on = true;
      src.split('\n').forEach((raw, i) => {
        const line = i + 1;
        const d = /^#\s*(\w+)\s*(.*)$/.exec(raw);
        const site = { file: name, line, includedFrom: from };
        if (d && (d[1] === 'ifdef' || d[1] === 'ifndef')) {
          const t = defined.has(d[2].trim()) === (d[1] === 'ifdef');
          const ev: CondEvent = { ...site, kind: d[1] as 'ifdef' | 'ifndef', arg: d[2].trim(), evaluated: on, taken: on && t };
          trace.conds.push(ev);
          stack.push({ parent: on, on: t, done: t } as never);
          on = on && t;
        } else if (d?.[1] === 'else' && stack.length) {
          const top = stack[stack.length - 1];
          on = top.parent && !top.done;
          top.done = true;
          trace.conds.push({ ...site, kind: 'elif', arg: '', evaluated: top.parent, taken: on });
        } else if (d?.[1] === 'endif' && stack.length) on = stack.pop()!.parent;
        else if (!on) return;
        else if (d?.[1] === 'define') {
          const n = d[2].trim().split(/\s+/)[0];
          defined.add(n);
          trace.defines.push({ ...site, name: n, value: '', kind: 'source' });
        } else if (d?.[1] === 'include' && depth < 20) {
          const inc = /"([^"]+)"/.exec(d[2])?.[1] ?? d[2].trim();
          const path = `${dirOf(name)}/${inc}`;
          const body = o.readFile?.(path);
          const use: IncludeUse = { name: inc, from: { file: name, line }, resolved: body === undefined ? undefined : path };
          includes.push(use);
          if (body !== undefined) {
            trace.sources[path] = body;
            run(body, path, [...from, { file: name, line }], depth + 1);
          }
        } else if (raw.trim() && !d) commands.push({ text: raw, origin: { file: name, line, endLine: line, includedFrom: from } });
      });
    };
    run(text, file, [], 0);
    return { includes, commands, diagnostics: [], defines: {}, fatal: false, trace: o.trace ? trace : undefined };
  },
};

export const fakePlugin = (more: Partial<ProjectPlugin> = {}): ProjectPlugin => ({
  id: 'fake',
  isMainFile: (p) => /\.(mush|minc|umpp)$/i.test(p),
  load: async () => fakeEngine,
  ...more,
});
