import { describe, expect, it } from 'vitest';
import type { UserWidget } from '../src/api/types';
import { widgetStatusText } from '../src/widgets/userWidgets';

const w = (p: Partial<UserWidget>): UserWidget => ({
  id: 'vitals',
  suggest: ['Char.Vitals'],
  enabled: false,
  loaded: false,
  all: false,
  suggested: false,
  ...p,
});

describe('widgetStatusText', () => {
  it('says plainly why a widget is on, offered, held back or off', () => {
    expect(widgetStatusText(w({ enabled: true }), 'Achaea')).toBe('On in Achaea');
    expect(widgetStatusText(w({ enabled: true, all: true }), 'Achaea')).toBe('On in all worlds');
    expect(widgetStatusText(w({ suggested: true }), 'Achaea')).toContain('This game sends Char.Vitals');
    expect(widgetStatusText(w({ held: 'it is not suggested for MUSH-type games' }), 'Dune')).toBe(
      'Off. Not suggested here: it is not suggested for MUSH-type games',
    );
    expect(widgetStatusText(w({}), 'Dune')).toBe('Off');
    expect(widgetStatusText(w({ missing: 'the package x is not installed' }), 'Dune')).toBe(
      'the package x is not installed',
    );
  });
});
