import { readFileSync, readdirSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { buildHelp, compareVersions, filterFrontEnd, parseOnly } from '../src/help/build/core.mjs';
import { HELP_NOT_INSTALLED, helpFrontEnd, installHelp } from '../src/help/load';
import { TOPICS, getTopic, setHelpData } from '../src/help/data';
import topics from '../src/help/generated/topics.json';
import index from '../src/help/generated/search-index.json';

const fm = (extra: string, body = 'x', title = `T${Math.random().toString(36).slice(2)}`) =>
  `---\ntitle: ${title}\nsection: Start here\n${extra}---\n# ${title}\n\n${body}\n`;
const build = (shared: [string, string][], clientVersion = '') =>
  (
    buildHelp({ authoredFiles: [], sharedFiles: shared, clientVersion }).topicsFile as {
      topics: { id: string; body: string }[];
    }
  ).topics;

describe('the help package in the window', () => {
  afterAll(() => setHelpData(topics as never, index as never));

  it('keeps the gui part of a topic and leaves out tui topics', () => {
    expect(filterFrontEnd('a\n<!-- tui -->\nCtrl-O\n<!-- gui -->\nthe menu\n<!-- end -->\nb', 'gui')).toBe(
      'a\nthe menu\nb',
    );
    const ids = build([
      ['both.md', fm('', 'one\n<!-- tui -->\nterminal\n<!-- end -->\ntwo')],
      ['term.md', fm('only: tui\n')],
      ['desk.md', fm('only: gui\n')],
    ]);
    expect(ids.map((t) => t.id)).toEqual(expect.arrayContaining(['both', 'desk']));
    expect(ids.some((t) => t.id === 'term')).toBe(false);
    expect(ids.find((t) => t.id === 'both')?.body).toBe('one\ntwo');
  });

  it('knows four front ends: only: lists, a block for each, the web does not borrow gui', () => {
    const buildFor = (frontEnd: string, shared: [string, string][], v = '') =>
      (
        buildHelp({ authoredFiles: [], sharedFiles: shared, clientVersion: v, frontEnd }).topicsFile as {
          topics: { id: string; body: string }[];
        }
      ).topics;
    const body = 'a\n<!-- tui -->\nt\n<!-- gui -->\ng\n<!-- web -->\nw\n<!-- mobile -->\nm\n<!-- end -->\nz';
    expect(filterFrontEnd(body, 'web')).toBe('a\nw\nz');
    expect(filterFrontEnd(body, 'mobile')).toBe('a\nm\nz');
    expect(filterFrontEnd(body, 'gui')).toBe('a\ng\nz');
    expect(parseOnly('Web, gui, web')).toEqual(['gui', 'web']);
    expect(() => parseOnly('gui, pc')).toThrow(/not tui, gui, web or mobile/);
    expect(() => parseOnly(',')).toThrow(/empty/);
    const shared: [string, string][] = [
      ['all.md', fm('', body)],
      ['g.md', fm('only: gui\n')],
      ['w.md', fm('only: web\n')],
      ['m.md', fm('only: mobile\n')],
      ['gw.md', fm('only: gui, web\n')],
      ['vw.md', fm('since: waypointmu-web 0.3.0, waypointmu-client 1.0\n')],
    ];
    const ids = (fe: string, v = '') => buildFor(fe, shared, v).map((t) => t.id);
    expect(ids('gui')).toEqual(expect.arrayContaining(['all', 'g', 'gw']));
    expect(ids('gui')).not.toContain('w');
    expect(ids('web')).toEqual(expect.arrayContaining(['all', 'w', 'gw']));
    expect(ids('web').some((i) => i === 'g' || i === 'm')).toBe(false);
    expect(ids('mobile')).toEqual(expect.arrayContaining(['all', 'm']));
    expect(ids('mobile').some((i) => ['g', 'w', 'gw'].includes(i))).toBe(false);
    expect(buildFor('web', shared).find((t) => t.id === 'all')?.body).toBe('a\nw\nz');
    expect(ids('web', '0.2.0')).not.toContain('vw');
    expect(ids('web', '0.3.0')).toContain('vw');
    expect(ids('gui', '0.9')).not.toContain('vw'); // waypointmu-client 1.0
    expect(() => buildFor('gui', [['x.md', fm('only: pc\n')]])).toThrow(/not tui, gui, web or mobile/);
    expect(() => buildFor('gui', [['x.md', fm('since: tf 1.0\n')]])).toThrow(/unknown client/);
    expect(helpFrontEnd()).toBe('gui');
  });

  it('honours only: in the client authored topics too', () => {
    const authored = (only: string, id: string) =>
      [`${id}.md`, `---\ntitle: ${id}\n${only}---\nBody ${id}.\n`] as [string, string];
    const run = (fe: string, files: [string, string][], shared: [string, string][] = []) =>
      (
        buildHelp({ authoredFiles: files, sharedFiles: shared, frontEnd: fe }).topicsFile as {
          topics: { id: string; source: string }[];
        }
      ).topics;
    const files = [
      authored('only: web\n', 'webonly'),
      authored('only: gui\n', 'desktoponly'),
      authored('only: gui, web\n', 'both'),
      authored('', 'plain'),
      authored('only: mobile\n', 'phoneonly'),
    ];
    const has = (fe: string) =>
      run(fe, files)
        .filter((t) => t.source === 'authored')
        .map((t) => t.id)
        .sort();
    expect(has('web')).toEqual(['both', 'plain', 'webonly']);
    expect(has('gui')).toEqual(['both', 'desktoponly', 'plain']);
    expect(has('mobile')).toEqual(['phoneonly', 'plain']);
    expect(() => run('gui', [authored('only: pc\n', 'bad')])).toThrow(/not tui, gui, web or mobile/);
    // a web-only authored topic replaces the shared one of its id on the web only
    const shared: [string, string][] = [['webonly.md', fm('')]];
    expect(run('web', files, shared).filter((t) => t.id === 'webonly').map((t) => t.source)).toEqual(['authored']);
    expect(run('gui', files, shared).filter((t) => t.id === 'webonly').map((t) => t.source)).toEqual(['shared']);
  });

  it('shows a topic for this client version only between since and until', () => {
    const files: [string, string][] = [
      ['new.md', fm('since: waypointmu-client 2.0, wpmu 0.1\n')],
      ['old.md', fm('until: waypointmu-client 2.0\n')],
    ];
    const has = (v: string, id: string) => build(files, v).some((t) => t.id === id);
    expect(has('1.9.0', 'new')).toBe(false);
    expect(has('1.9.0', 'old')).toBe(true);
    expect(has('2.0.0', 'new')).toBe(true);
    expect(has('2.0.0', 'old')).toBe(false);
    expect(has('dev', 'new') && has('dev', 'old')).toBe(true);
    expect(compareVersions('0.10.0', '0.9.1')).toBe(1);
  });

  it('builds the installed package with this client topics, and says how to install it when it is missing', () => {
    const dir = 'testdata/libs/help/topics';
    const pkg = Object.fromEntries(readdirSync(dir).map((f) => [f, readFileSync(`${dir}/${f}`, 'utf8')]));
    expect(installHelp({ found: true, client: '0.0.1', topics: pkg })).toBe(true);
    expect(getTopic('cmd-def')?.title).toBe('/def');
    expect(getTopic('tui-help')).toBeUndefined();
    expect(TOPICS.length).toBeGreaterThan(150);
    expect(installHelp({ found: false, client: '0.0.1' })).toBe(false);
    expect(TOPICS).toHaveLength(1);
    expect(TOPICS[0].body).toContain(HELP_NOT_INSTALLED);
  });
});
