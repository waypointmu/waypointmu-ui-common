import { analyzeProject, homeRelative, outlineOf, type IncludeNode } from '../../src/files/project/model';
import { fakeEngine as umpp } from './fakeEngine';

const reader = (files: Record<string, string>, log: string[] = []) => async (p: string) => {
  log.push(p);
  return files[p];
};
const flat = (n: IncludeNode): string[] => n.children.flatMap((c) => [`${c.name}:${c.state}${c.repeated ? ':repeated' : ''}`, ...flat(c)]);

const files = {
  'p/main.mush': '#include "a.minc"\n#include "a.minc"\n#include "gone.minc"\n#ifdef DEBUG\n#include "dbg.minc"\n#define DBG 1\n#endif\n&CMD_X me=$x:@pemit %#=hi\n',
  'p/a.minc': '#include "b.minc"\n#define NAME Bob\n&A obj=NAME\n',
  'p/b.minc': '#include "a.minc"\n',
  'p/dbg.minc': 'think dbg\n',
};

describe('project model', () => {
  it('confines paths to home', () => {
    expect(homeRelative('/home/waypoint/p/../x')).toBe('x');
    expect(homeRelative('/home/waypoint/../secret')).toBeNull();
    expect(homeRelative('/etc/passwd')).toBeNull();
    expect(homeRelative('/home/waypointx/a')).toBeNull();
  });

  it('builds the include tree with missing, repeated, cyclic and switched-off entries', async () => {
    const m = await analyzeProject(umpp, {
      main: 'p/main.mush',
      // without guards this cycle runs until the read limit; the guard makes it finite
      readFile: reader({ ...files, 'p/b.minc': '#ifndef B\n#define B\n#include "a.minc"\n#endif\n' }),
    });
    const tree = flat(m.tree);
    expect(tree).toContain('a.minc:ok');
    expect(tree).toContain('a.minc:ok:repeated');
    expect(tree).toContain('a.minc:cycle');
    expect(tree).toContain('gone.minc:missing');
    expect(tree).toContain('dbg.minc:off');
    expect(m.offLines['p/main.mush']).toEqual([5, 6]);
    expect(outlineOf(m, 'p/main.mush').map((o) => [o.name, o.line, o.off])).toEqual([['DBG', 6, true], ['CMD_X', 8, false]]);
    expect(m.result.commands.some((c) => c.origin.file === 'p/a.minc')).toBe(true);
  });

  it('switching a flag on brings its block in', async () => {
    const m = await analyzeProject(umpp, { main: 'p/main.mush', readFile: reader(files), options: { overrides: { DEBUG: '1' } } });
    expect(flat(m.tree)).toContain('dbg.minc:ok');
    expect(m.offLines['p/main.mush']).toEqual([]);
  }, 20000);

  it('stops a file that includes itself twice', async () => {
    const m = await analyzeProject(umpp, { main: 'bomb.mush', readFile: reader({ 'bomb.mush': '#include "s.minc"\n', 's.minc': '#include "s.minc"\n#include "s.minc"\n' }) });
    expect(m.problems.join()).toMatch(/circles/);
  }, 20000);

  it('asks before leaving the main folder and never leaves home', async () => {
    const f = { 'p/main.mush': '#include "../lib/x.minc"\n#include "../../etc/passwd"\n', 'lib/x.minc': 'think x\n' };
    const log: string[] = [];
    const no = await analyzeProject(umpp, { main: 'p/main.mush', readFile: reader(f, log) });
    expect(flat(no.tree)).toEqual(['../lib/x.minc:needs-ok', '../../etc/passwd:outside']);
    expect(log).toEqual(['p/main.mush']);
    const yes = await analyzeProject(umpp, { main: 'p/main.mush', readFile: reader(f, log), allowed: new Set(['lib/x.minc']) });
    expect(flat(yes.tree)[0]).toBe('../lib/x.minc:ok');
    expect(log.every((p) => !p.includes('..') && !p.startsWith('/'))).toBe(true);
  });

  it('reads a missing include from the file pointed at', async () => {
    const f = { 'p/main.mush': '#include "x.minc"\n', 'old/y.minc': 'think y\n' };
    const m = await analyzeProject(umpp, { main: 'p/main.mush', readFile: reader(f), pointers: { 'p/x.minc': 'old/y.minc' } });
    expect(m.tree.children[0]).toMatchObject({ state: 'ok', path: 'old/y.minc' });
    expect(m.result.commands[0].origin.file).toBe('old/y.minc');
  });
});
