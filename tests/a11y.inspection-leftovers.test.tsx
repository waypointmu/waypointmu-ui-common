// The leftovers of the inspection (docs/accessibility-inspection.md): unique names for repeated help links and the away dialog's
// buttons, a word instead of a glyph on the first-run question, the help windows' topic list name.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { nameDuplicateLinks } from '../src/components/help/TopicPage';
import { renderTopic } from '../src/help/render';
import { getTopic } from '../src/help/data';
import { Dialog } from '../src/components/dialogs/Dialog';
import { resetA11y } from '../src/a11y/store';

afterEach(cleanup);

describe('help links named once', () => {
  const page = (html: string): HTMLElement => {
    const el = document.createElement('div');
    el.innerHTML = html;
    nameDuplicateLinks(el);
    return el;
  };
  it('a topic linked twice says where each link is; a link that is alone keeps its name', () => {
    const el = page('<h2>Where to start</h2><ul><li><a href="#a">Getting started</a></li><li><a href="#b">Glossary</a></li></ul><h2>All topics</h2><ul><li><a href="#a">Getting started</a>: first</li></ul>');
    const names = [...el.querySelectorAll('a')].map((a) => a.getAttribute('aria-label'));
    expect(names).toEqual(['Getting started, in Where to start', null, 'Getting started, in All topics']);
  });
  it('two links in one place get a number, and the visible text is always inside the name', () => {
    const el = page('<h2>Same</h2><p><a href="#a">Keys</a> and <a href="#a">Keys</a></p>');
    const names = [...el.querySelectorAll('a')].map((a) => a.getAttribute('aria-label'));
    expect(names).toEqual(['Keys, in Same', 'Keys, in Same, 2']);
    for (const n of names) expect(n).toContain('Keys');
  });
  it('after it, no two links of the Help home page share a name', () => {
    const home = getTopic('home')!;
    const el = document.createElement('div');
    el.innerHTML = renderTopic(home);
    nameDuplicateLinks(el);
    const names = [...el.querySelectorAll('a[href]')].map((a) => a.getAttribute('aria-label') ?? a.textContent?.trim());
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });
});

describe('the close control of a dialog', () => {
  it('is the word Close when the dialog asks for it, even with the mode off (the first-run question)', () => {
    resetA11y();
    render(
      <Dialog title="Q" onClose={() => undefined} textualClose>
        <p>x</p>
      </Dialog>,
    );
    expect(screen.getByRole('button', { name: 'Close dialog' })).toHaveTextContent('Close');
  });
});
