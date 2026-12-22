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
    expect(widgetStatusText(w({ suggested: true }), 'Achaea')).toBe('Off. Suggested: the game sends Char.Vitals');
    expect(widgetStatusText(w({ suggested: true, why: 'this is a diku game' }), 'Achaea')).toBe('Off. Suggested: this is a diku game');
    expect(widgetStatusText(w({ online: true, missing: 'the package x is not installed' }), 'Dune')).toBe('Available online, not installed');
    expect(widgetStatusText(w({ online: true, suggested: true, why: 'this is a diku game' }), 'Dune')).toBe('Available online, not installed. Suggested: this is a diku game');
    expect(widgetStatusText(w({ held: 'it is not suggested for MUSH-type games' }), 'Dune')).toBe(
      'Off. Not suggested here: it is not suggested for MUSH-type games',
    );
    expect(widgetStatusText(w({}), 'Dune')).toBe('Off');
    const act = (p: Partial<NonNullable<UserWidget['activation']>>): UserWidget['activation'] => ({ known: true, active: false, byDefault: false, ...p });
    expect(widgetStatusText(w({ enabled: true, all: true, activation: act({ active: true, byDefault: true }) }), 'Dune')).toContain('installed to run everywhere');
    expect(widgetStatusText(w({ enabled: true, all: true, activation: act({ active: true, byDefault: true, choice: 'on' }) }), 'Dune')).toBe('On in all worlds');
    expect(widgetStatusText(w({ enabled: false, all: true, activation: act({ byDefault: true, choice: 'off' }) }), 'Dune')).toBe('Off in Dune; on in the other worlds');
    expect(widgetStatusText(w({ enabled: true, activation: act({ active: true, choice: 'on' }) }), 'Dune')).toBe('On in Dune');
    expect(widgetStatusText(w({ all: true, activation: act({ removed: true, choice: 'off', byDefault: true }) }), 'Dune')).toBe('Turned off in Dune (closed here); on in the other worlds');
    expect(widgetStatusText(w({ missing: 'the package x is not installed' }), 'Dune')).toBe(
      'the package x is not installed',
    );
  });

  it('says a rule match turned it on, and that an explicit off is the player\'s', () => {
    const t = widgetStatusText(w({ enabled: true, auto: true, source: 'rule', label: 'On: matched rule suggested when the game sends Room.Info (the game sends Room.Info)' }), 'trek');
    expect(t).toContain('On: matched rule');
    expect(t).toContain('shows by itself');
    expect(widgetStatusText(w({ source: 'off', label: 'Off: you turned it off' }), 'trek')).toBe('Off: you turned it off');
  });
});
