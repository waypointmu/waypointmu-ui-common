// The check engine. Each rule names the document that asks for it. Rules run in the page (pageChecks, which must stay
// self-contained: Puppeteer serialises it) or in the driver (the Tab walk, the dialog life cycle, idle observation).
// Results are { id, status: 'pass' | 'fail' | 'info' | 'na', detail: string[] }.

export const NVDA = 'accessibility-nvda-jaws-notes.md';
export const RULES = {
  'no-application': { title: 'No role=application anywhere', doc: `${NVDA} s7 item 3`, wcag: '4.1.2' },
  'radio-fieldset': { title: 'Radios are native, in a fieldset with a legend (no ARIA radiogroup)', doc: `${NVDA} s5(b), s7 item 10` },
  'toolbar-roving': { title: 'Toolbar: 3+ buttons, a label, exactly one tab stop (roving tabindex)', doc: `${NVDA} s5(a), s7 item 7` },
  'names-present': { title: 'Every control has an accessible name', doc: 'accessibility-shell.md (no icon-only control); WCAG 4.1.2', wcag: '4.1.2' },
  'names-unique': { title: 'Control names are unique on the screen', doc: 'accessibility-shell.md voice control row; WCAG 2.5.3 context', wcag: '2.4.6' },
  'label-in-name': { title: 'The name holds the visible text', doc: 'accessibility-shell.md voice control row', wcag: '2.5.3' },
  'no-icon-only': { title: 'No icon-only control (a visible word, not a glyph)', doc: 'accessibility-shell.md "no icon-only control"', wcag: '2.5.3' },
  'no-title-only': { title: 'The name is not the title attribute alone', doc: `${NVDA} s5(g)`, wcag: '4.1.2' },
  'heading-outline': { title: 'One h1, and no heading level skipped', doc: 'accessibility-shell.md (outline)', wcag: '1.3.1, 2.4.6' },
  'landmarks': { title: 'One main, labelled and unique landmarks', doc: 'accessibility-shell.md (landmark table)', wcag: '1.3.1' },
  'content-in-landmarks': { title: 'Text sits inside a landmark', doc: 'accessibility-shell.md (landmark table)', wcag: '1.3.1' },
  'duplicate-ids': { title: 'No duplicate ids', doc: 'WCAG 4.1.1 (obsolete in 2.2; still breaks aria references)', wcag: '4.1.1' },
  'describedby-short': { title: 'aria-describedby is short (20 words or fewer) and its target exists', doc: `${NVDA} s7 item 6, s5(b)` },
  'live-exist': { title: 'Live regions exist and are not hidden', doc: `${NVDA} s7 item 18, s5(d)` },
  'live-quiet': { title: 'Live regions and status text do not change on their own (no timers, no clock)', doc: `${NVDA} s5(d); accessibility-shell.md (no clock)` },
  'tabindex-positive': { title: 'No positive tabindex', doc: 'WCAG 2.4.3', wcag: '2.4.3' },
  'tab-budget': { title: 'A short, predictable tab order: fewer than 20 stops on the page', doc: 'accessibility-shell.md ("under 20 stops"); shell.test.tsx', wcag: '2.4.3' },
  'reachable': { title: 'Every interactive element is reached by Tab (or is in a roving group / menu)', doc: 'WCAG 2.1.1', wcag: '2.1.1' },
  'focus-visible-element': { title: 'Focus lands only on visible, non-inert elements', doc: `${NVDA} s7 item 26` },
  'focus-ring': { title: 'Focus is drawn (outline 2px or more, or a shadow)', doc: `${NVDA} s7 item 28; WCAG 2.4.7`, wcag: '2.4.7' },
  'focus-not-obscured': { title: 'The focused element is not covered by other content', doc: 'WCAG 2.2: 2.4.11', wcag: '2.4.11' },
  'field-labels': { title: 'Fields have labels; invalid fields point at their error', doc: `${NVDA} s5(g), s7 item 24`, wcag: '3.3.1, 3.3.2' },
  'tables': { title: 'Data tables have header cells', doc: 'WCAG 1.3.1', wcag: '1.3.1' },
  'images': { title: 'Images have alt text (or are hidden)', doc: 'WCAG 1.1.1', wcag: '1.1.1' },
  'target-size': { title: 'Targets are 24 by 24 CSS pixels or more', doc: 'WCAG 2.2: 2.5.8', wcag: '2.5.8' },
  'lang-title': { title: 'The page has a language and a title', doc: 'WCAG 3.1.1, 2.4.2', wcag: '3.1.1, 2.4.2' },
  'dialog-semantics': { title: 'Dialog: modal, named, background inert', doc: `${NVDA} s5(b), s7 items 4, 26` },
  'dialog-focus-in': { title: 'Opening a dialog moves focus inside it', doc: `${NVDA} s7 item 5; s5(b)` },
  'dialog-focus-restore': { title: 'Closing a dialog returns focus to the control that opened it', doc: `${NVDA} s7 item 27` },
  'dialog-no-trap': { title: 'No keyboard trap: Escape closes (or a Cancel/Close button exists) and Tab stays inside while open', doc: 'WCAG 2.1.2; ' + NVDA + ' s5(b)', wcag: '2.1.2' },
  'dialog-readout': { title: 'Dialog open readout is short (name + description + first control within 40 words)', doc: `${NVDA} s5(b), s7 item 6` },
  'axe': { title: 'axe-core (WCAG 2.0/2.1/2.2 A and AA, real layout and contrast)', doc: 'accessibility-conformance.md', wcag: 'various' },
};

/** In the page. opts: { dialog: boolean, hasToolbarExpected }. Returns the failing details by rule id. */
export function pageChecks(opts) {
  const H = window.__h;
  const out = {};
  const add = (id, msg) => ((out[id] ??= []).push(msg));
  const touch = (id) => (out[id] ??= []);
  const words = (s) => (s.trim() ? s.trim().split(/\s+/).length : 0);
  const short = (e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}`;
  const hiddenBy = (e) => {
    for (let n = e; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || n.hasAttribute('hidden')) return 'hidden';
      if (n.hasAttribute('inert')) return 'inert';
      if (n.getAttribute('aria-hidden') === 'true') return 'aria-hidden';
    }
    return '';
  };
  const rect = (e) => e.getBoundingClientRect();
  const visible = (e) => !hiddenBy(e) && rect(e).width > 0 && rect(e).height > 0;
  const root = opts.dialog ? document.querySelector('[role=dialog],[role=alertdialog]') ?? document.body : document.body;
  const within = (sel) => [...root.querySelectorAll(sel)];
  const SEL = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=menuitem],[role=link],[role=checkbox],[role=radio],[role=tab],[role=switch],[role=slider],[role=separator][tabindex],[tabindex]';
  const interactive = within(SEL).filter((e) => visible(e) && !e.matches('[tabindex="-1"]:not(button,a,input,select,textarea,[role=button],[role=menuitem],[role=link])'));
  const natural = (e) => e.matches('a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=menuitem],[role=link],[role=checkbox],[role=radio],[role=tab],[role=switch]');
  const named = interactive.filter(natural);

  // no-application
  touch('no-application');
  document.querySelectorAll('[role=application]').forEach((e) => add('no-application', short(e)));

  // radio-fieldset
  touch('radio-fieldset');
  document.querySelectorAll('[role=radiogroup]').forEach((e) => add('radio-fieldset', `ARIA radiogroup ${short(e)}`));
  document.querySelectorAll('input[type=radio]').forEach((r) => {
    const fs = r.closest('fieldset');
    if (!fs || !fs.querySelector(':scope > legend')) add('radio-fieldset', `radio "${H.name(r)}" is not inside a fieldset with a legend`);
  });

  // toolbar-roving
  touch('toolbar-roving');
  document.querySelectorAll('[role=toolbar]').forEach((t) => {
    const b = [...t.querySelectorAll('button')];
    if (b.length < 3) add('toolbar-roving', `toolbar has ${b.length} buttons`);
    if (!t.getAttribute('aria-label') && !t.getAttribute('aria-labelledby')) add('toolbar-roving', 'toolbar has no label');
    const stops = b.filter((x) => x.tabIndex === 0).length;
    if (stops !== 1) add('toolbar-roving', `${stops} tab stops in the toolbar`);
    if (t.querySelector('input,select,textarea')) add('toolbar-roving', 'a field inside the toolbar');
  });

  // names
  touch('names-present');
  touch('names-unique');
  touch('label-in-name');
  touch('no-icon-only');
  touch('no-title-only');
  const seen = new Map();
  for (const e of named) {
    const name = H.name(e);
    const tag = e.tagName.toLowerCase();
    if (!name) add('names-present', `${short(e)} has no name`);
    const vis = tag === 'input' || tag === 'select' || tag === 'textarea' ? '' : (e.textContent ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (vis && /[\p{L}\p{N}]/u.test(vis) && name && !name.toLowerCase().includes(vis)) add('label-in-name', `"${name}" does not contain its visible text "${vis}"`);
    if ((tag === 'button' || tag === 'a') && name && e.querySelector('img,svg') && !/[\p{L}\p{N}]/u.test(e.textContent ?? '')) add('no-icon-only', `"${name}" is drawn as a picture only`);
    if ((tag === 'button' || tag === 'a') && name && (e.textContent ?? '').trim().length > 0 && !/[\p{L}\p{N}]/u.test(e.textContent)) add('no-icon-only', `"${name}" shows only the glyph "${e.textContent.trim()}"`);
    if ((tag === 'button' || tag === 'a') && name && (e.textContent ?? '').trim() === '' && !e.querySelector('img,svg')) add('no-icon-only', `"${name}" has no visible text`);
    if (name && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !(e.textContent ?? '').trim() && !(e.labels && e.labels.length) && e.getAttribute('title') === name) add('no-title-only', `"${name}" is named by title only`);
    const radioish = e.matches('input[type=radio]');
    // links in the game text are a log, not controls: they are out of the tab order in the mode, opened by /accessibility link, and voice control numbers them
    if (tag === 'a' && e.matches('[tabindex="-1"]') && e.closest('.output')) continue;
    const key = (radioish ? (e.closest('fieldset')?.querySelector('legend')?.textContent ?? '') + '|' : '') + name;
    if (name) seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  for (const [k, n] of seen) if (n > 1) add('names-unique', `"${k.split('|').pop()}" x${n}`);

  // headings
  touch('heading-outline');
  const heads = [...(opts.dialog ? root : document).querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')].filter(visible);
  const lvl = (h) => (h.getAttribute('aria-level') ? +h.getAttribute('aria-level') : /^H\d$/.test(h.tagName) ? +h.tagName[1] : 2);
  if (opts.dialog) {
    // a dialog: its own outline starts at h2 (the page behind it carries the h1)
    if (heads.length && lvl(heads[0]) !== 2) add('heading-outline', `the dialog's first heading is h${lvl(heads[0])}, not h2`);
  } else {
    const h1s = heads.filter((h) => lvl(h) === 1 && !h.closest('[role=dialog]'));
    if (h1s.length !== 1) add('heading-outline', `${h1s.length} h1 on the page`);
  }
  let prev = opts.dialog ? 1 : 0;
  for (const h of heads) {
    const l = lvl(h);
    if (prev && l > prev + 1) add('heading-outline', `h${prev} then h${l}: "${h.textContent.trim().slice(0, 40)}"`);
    prev = l;
  }
  if (heads.length === 0) add('heading-outline', 'no headings');

  // landmarks
  touch('landmarks');
  const roleOf = (e) => e.getAttribute('role') || ({ HEADER: 'banner', FOOTER: 'contentinfo', MAIN: 'main', NAV: 'navigation', ASIDE: 'complementary', FORM: 'form', SECTION: 'region' }[e.tagName] ?? '');
  const lms = [...(opts.dialog ? root : document).querySelectorAll('header,footer,main,nav,aside,form,section,[role=banner],[role=contentinfo],[role=main],[role=navigation],[role=complementary],[role=form],[role=region],[role=search]')].filter((e) => visible(e));
  const byRole = {};
  for (const e of lms) {
    let r = roleOf(e);
    if ((e.tagName === 'HEADER' || e.tagName === 'FOOTER') && e.closest('main,article,section,aside,nav,[role=dialog]')) continue;
    if ((r === 'form' || r === 'region') && !H.name(e)) continue; // unnamed form/section is not a landmark
    (byRole[r] ??= []).push(e);
  }
  if (!opts.dialog && (byRole.main?.length ?? 0) !== 1) add('landmarks', `${byRole.main?.length ?? 0} main landmarks`);
  for (const [r, list] of Object.entries(byRole)) {
    if (list.length > 1) {
      const names = list.map((e) => H.name(e));
      if (names.some((n) => !n)) add('landmarks', `${list.length} ${r} landmarks, some unnamed`);
      else if (new Set(names).size !== names.length) add('landmarks', `${r} landmark names repeat`);
    }
    if (r === 'navigation' && list.some((e) => !H.name(e)) && list.length === 1) add('landmarks', 'the navigation has no name');
  }

  // content outside landmarks (text-bearing, not live regions, not skip links, not dialog)
  touch('content-in-landmarks');
  const inLm = (e) => !!e.closest('header,footer,main,nav,aside,form[aria-label],section[aria-label],[role=banner],[role=contentinfo],[role=main],[role=navigation],[role=complementary],[role=dialog],[role=alertdialog],[role=region],[role=status],[role=log],[role=alert],[aria-live],.shell-skips');
  const stray = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode()); ) {
    const t = n.textContent.trim();
    if (!t || !n.parentElement || inLm(n.parentElement) || n.parentElement.closest('script,style,noscript')) continue;
    if (hiddenBy(n.parentElement)) continue;
    stray.push(`${short(n.parentElement)}: "${t.slice(0, 40)}"`);
  }
  [...new Set(stray)].slice(0, 5).forEach((s) => add('content-in-landmarks', s));

  // duplicate ids
  touch('duplicate-ids');
  const ids = {};
  document.querySelectorAll('[id]').forEach((e) => (ids[e.id] = (ids[e.id] ?? 0) + 1));
  Object.entries(ids).filter(([, n]) => n > 1).forEach(([k, n]) => add('duplicate-ids', `#${k} x${n}`));

  // describedby
  touch('describedby-short');
  document.querySelectorAll('[aria-describedby]').forEach((e) => {
    if (hiddenBy(e) === 'hidden') return;
    const refs = e.getAttribute('aria-describedby').split(/\s+/).filter(Boolean);
    let n = 0;
    for (const r of refs) {
      const t = document.getElementById(r);
      if (!t) add('describedby-short', `${short(e)} points at missing #${r}`);
      else n += words(t.textContent ?? '');
    }
    if (n > 20) add('describedby-short', `${short(e)} "${H.name(e).slice(0, 30)}": ${n} words`);
  });

  // live regions
  touch('live-exist');
  const live = [...document.querySelectorAll('[aria-live],[role=status],[role=log],[role=alert]')];
  const have = { polite: 0, assertive: 0 };
  for (const e of live) {
    if (e.getAttribute('aria-live') === 'off') continue;
    const why = hiddenBy(e);
    if (why) add('live-exist', `${short(e)} is ${why}`);
    const pol = e.getAttribute('aria-live') || (e.getAttribute('role') === 'alert' ? 'assertive' : 'polite');
    have[pol] = (have[pol] ?? 0) + 1;
  }
  if (!have.polite) add('live-exist', 'no polite live region');
  if (!have.assertive) add('live-exist', 'no assertive/alert region');

  // tabindex
  touch('tabindex-positive');
  document.querySelectorAll('[tabindex]').forEach((e) => {
    if (+e.getAttribute('tabindex') > 0) add('tabindex-positive', `${short(e)} tabindex=${e.getAttribute('tabindex')}`);
  });

  // reachable: elements that are focusable by tab but sit in a tabindex=-1 only group are checked against the tab walk in the driver; here
  // list the elements a Tab can never reach and no widget pattern explains
  touch('reachable');
  document.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea').forEach((e) => {
    if (!visible(e) || e.disabled) return;
    if (e.tabIndex < 0 && !e.closest('[role=toolbar],[role=menu],[role=listbox],[role=tablist],.finder-list,[role=radiogroup]')) {
      // the finders and lists use one tab stop and arrows: ask the driver to confirm by walk (marked)
      e.setAttribute('data-insp-roving', '1');
    }
  });

  // field labels
  touch('field-labels');
  within('input:not([type=hidden]):not([type=radio]):not([type=checkbox]),select,textarea').filter(visible).forEach((e) => {
    if (!H.name(e)) add('field-labels', `${short(e)} has no label`);
    if (e.getAttribute('aria-invalid') === 'true') {
      const d = (e.getAttribute('aria-describedby') || e.getAttribute('aria-errormessage') || '').trim();
      if (!d) add('field-labels', `"${H.name(e)}" is invalid but points at no error text`);
    }
  });

  // tables
  touch('tables');
  document.querySelectorAll('table').forEach((t) => {
    if (!visible(t)) return;
    if (t.getAttribute('role') === 'presentation' || t.getAttribute('role') === 'none') return;
    if (!t.querySelector('th')) add('tables', `table without th (${short(t)})`);
  });

  // images
  touch('images');
  document.querySelectorAll('img').forEach((i) => {
    if (!visible(i)) return;
    if (!i.hasAttribute('alt') && !i.getAttribute('aria-label') && i.getAttribute('role') !== 'presentation') add('images', `${short(i)} has no alt`);
  });
  document.querySelectorAll('svg').forEach((s) => {
    if (!visible(s) || s.closest('[aria-hidden=true]')) return;
    if (!s.getAttribute('aria-label') && !s.getAttribute('aria-labelledby') && !s.querySelector('title') && s.getAttribute('role') !== 'presentation') add('images', `svg ${short(s)} is neither hidden nor named`);
  });

  // target size
  touch('target-size');
  for (const e of named) {
    if (e.matches('a') && e.closest('p,.line,.row,.text') && !e.closest('nav')) continue; // inline link in text is exempt
    let r = rect(e);
    if (e.matches('input[type=radio],input[type=checkbox]')) {
      // the label is part of the target
      const lab = e.labels && e.labels[0] ? e.labels[0].getBoundingClientRect() : null;
      if (lab) r = { width: Math.max(r.width, lab.width), height: Math.max(r.height, lab.height) };
    }
    if (r.width < 24 || r.height < 24) add('target-size', `"${H.name(e).slice(0, 40)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
  }

  // lang, title
  touch('lang-title');
  if (!document.documentElement.lang) add('lang-title', 'html has no lang');
  if (!document.title.trim()) add('lang-title', 'no page title');

  // dialog semantics
  touch('dialog-semantics');
  touch('dialog-readout');
  if (opts.dialog) {
    const d = document.querySelector('[role=dialog],[role=alertdialog]');
    if (!d) add('dialog-semantics', 'no dialog is open');
    else {
      if (d.getAttribute('aria-modal') !== 'true') add('dialog-semantics', 'aria-modal is not true');
      if (!H.name(d)) add('dialog-semantics', 'no accessible name');
      // background: every focusable thing outside the dialog must be inert or aria-hidden or hidden
      const leaks = [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[tabindex]')].filter((e) => !d.contains(e) && !e.contains(d) && !hiddenBy(e) && e.tabIndex >= 0 && visible(e) && !e.closest('[aria-live],[role=status],[role=alert],.toasts'));
      if (leaks.length) add('dialog-semantics', `${leaks.length} focusable element(s) outside the dialog are not inert: ${leaks.slice(0, 3).map((e) => `"${H.name(e)}"`).join(', ')}`);
      const bgReadable = [...document.querySelectorAll('header,nav,main,footer,form')].filter((e) => !d.contains(e) && !e.contains(d) && !hiddenBy(e));
      if (bgReadable.length) add('dialog-semantics', `${bgReadable.length} landmark(s) behind the dialog stay readable in browse mode (${bgReadable.map((e) => e.tagName.toLowerCase()).join(', ')})`);
      const nm = H.name(d);
      const ds = H.describe(d);
      const a = document.activeElement;
      const first = a && a !== document.body ? `${H.name(a)} ${H.role(a)} ${H.describe(a)}` : '';
      const n = words(nm) + words(ds) + words(first);
      if (n > 40) add('dialog-readout', `${n} words: "${nm}" + "${ds}" + "${first}"`);
      out['_readout'] = [`${n} words`];
    }
  }
  return out;
}

/** The axe-core run, in the page (axe is injected by the driver first). */
export async function axeRun() {
  const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }, resultTypes: ['violations'] });
  return r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} node(s), e.g. ${v.nodes[0].target.join(' ')}  - ${v.help}`);
}

export function finish(id, details, { info = false } = {}) {
  return { id, status: details.length ? (info ? 'info' : 'fail') : 'pass', detail: details };
}
