// The invented corpus: tests/speechfilter/corpus/NAME.in.txt, and the options each one is run with.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SpeechFilterOptions } from '../../src/a11y/speechfilter';
import { runLines, visible } from './helpers';

export const CORPUS_DIR = join(__dirname, 'corpus');

const T1: SpeechFilterOptions = { tier1: true };
const MAP: SpeechFilterOptions = { tier2: { map: true } };

export const FIXTURES: Record<string, SpeechFilterOptions> = {
  channels: {},
  rooms: {},
  'who-list': T1,
  'stats-table': T1,
  inventory: T1,
  combat: T1,
  unread: T1,
  bars: T1,
  maps: { ...MAP, tier1: false },
  exits: T1,
  login: MAP,
  noise: {},
  markup: {},
  emoji: T1,
  tabs: {},
  blank: {},
  unicode: {},
  numbers: {},
  long: {},
};

export function readLines(name: string): string[] {
  const text = readFileSync(join(CORPUS_DIR, `${name}.in.txt`), 'utf8');
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

export function render(name: string, options: SpeechFilterOptions): string {
  const lines = readLines(name);
  const outs = runLines(lines, options);
  const rows: string[] = [];
  for (const o of outs) {
    const clip = (s: string): string => (s.length > 160 ? `${s.slice(0, 160)}... (${s.length} characters)` : s);
    rows.push(`IN : ${clip(visible(o.raw))}`);
    rows.push(`OUT: ${o.speech === null ? '<silent>' : clip(visible(o.speech))}`);
    if (o.review !== (o.speech ?? '')) rows.push(`REV: ${clip(visible(o.review))}`);
    if (o.changes.length > 0) rows.push(`BY : ${[...new Set(o.changes.map((c) => c.rule))].join(' ')}`);
    rows.push('');
  }
  return rows.join('\n');
}

