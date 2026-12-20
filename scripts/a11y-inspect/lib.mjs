// Page helpers of the driver: opening a state, pressing keys the way a keyboard user does, the Tab walk, the live-region log,
// the accessibility tree, the dialog life cycle.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { transcript } from './ax.mjs';
import { pageChecks, axeRun, finish } from './checks.mjs';

const AXE_SRC = readFileSync(fileURLToPath(new URL('../../node_modules/axe-core/axe.min.js', import.meta.url)), 'utf8');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Installed before any script of the page runs: the live-region log. */
function liveHook() {
  window.__live = [];
  const log = (e) => window.__live.push(e);
  const pol = (el) => {
    const a = el.getAttribute('aria-live');
    if (a === 'off') return 'off';
    if (a) return a;
    const r = el.getAttribute('role');
    return r === 'alert' ? 'assertive' : r === 'status' || r === 'log' ? 'polite' : '';
  };
  const region = (n) => {
    const el = n.nodeType === 1 ? n : n.parentElement;
    const r = el?.closest('[aria-live],[role=status],[role=alert],[role=log]');
    return r && pol(r) ? r : null;
  };
  const label = (r) => (r.getAttribute('aria-label') || r.getAttribute('data-testid') || r.getAttribute('role') || r.className || 'live').toString().slice(0, 40);
  const mo = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'characterData') {
        const r = region(m.target);
        if (r && m.target.textContent.trim()) log({ via: 'dom', kind: 'text-change', politeness: pol(r), region: label(r), text: m.target.textContent.trim() });
      }
      for (const n of m.addedNodes) {
        const r = region(n);
        const t = (n.textContent ?? '').trim();
        if (r && t) log({ via: 'dom', kind: 'added', politeness: pol(r), region: label(r), text: t });
      }
    }
  });
  const start = () => mo.observe(document, { childList: true, subtree: true, characterData: true });
  start();
  const wrap = () => {
    if (typeof document.ariaNotify === 'function' && !document.ariaNotify.__w) {
      const o = document.ariaNotify.bind(document);
      const w = (t, opts) => (log({ via: 'ariaNotify', kind: 'call', politeness: opts && opts.priority === 'high' ? 'high' : 'normal', region: 'document', text: String(t) }), o(t, opts));
      w.__w = true;
      document.ariaNotify = w;
    }
  };
  wrap();
  new MutationObserver(wrap).observe(document, { childList: true, subtree: true }); // after the page replaces it
}

export async function openPage(s, query = '', { width = 1100, height = 800 } = {}) {
  const page = await s.browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(liveHook);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(s.base + query, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__h && document.querySelector('[role=toolbar],[role=dialog]'), { timeout: 30000 });
  await sleep(500);
  page.__errors = errors;
  page.__cdp = await page.createCDPSession();
  await page.__cdp.send('Accessibility.enable');
  await settle(page);
  return page;
}

/** Wait until nothing has entered a live region for a while (the start-up announcements are done). */
export async function settle(page, quiet = 700, max = 6000) {
  let last = -1;
  let since = Date.now();
  const t0 = Date.now();
  while (Date.now() - t0 < max) {
    const n = await page.evaluate(() => window.__live.length);
    if (n !== last) {
      last = n;
      since = Date.now();
    } else if (Date.now() - since >= quiet) return;
    await sleep(100);
  }
}

export async function axTree(page) {
  const { nodes } = await page.__cdp.send('Accessibility.getFullAXTree');
  return nodes;
}
export const readTranscript = async (page, opts) => transcript(await axTree(page), opts);

/** An element by its accessible name (Chrome's own computation) and role. */
export async function byName(page, name, role) {
  // the ", opens a dialog" suffix of the toolbar depends on the verbosity: try the name with and without it
  const bare = name.replace(/, opens a dialog$/, '');
  for (const n of [name, bare, `${bare}, opens a dialog`]) {
    const el = await page.$(`::-p-aria([name="${n.replace(/"/g, '\\"')}"]${role ? `[role="${role}"]` : ''})`);
    if (el) return el;
  }
  return null;
}
export async function focusName(page, name, role) {
  const el = await byName(page, name, role);
  if (!el) throw new Error(`no element named "${name}"${role ? ` (${role})` : ''}`);
  await el.focus();
  return el;
}
/** Focus a control and press Enter on it: how a keyboard user opens a dialog. */
export async function activate(page, name, role, key = 'Enter') {
  await focusName(page, name, role);
  await page.keyboard.press(key);
  await sleep(450);
}
export async function press(page, combo, wait = 350) {
  const parts = combo.split('+');
  const key = parts.pop();
  for (const m of parts) await page.keyboard.down(m);
  await page.keyboard.press(key);
  for (const m of parts.reverse()) await page.keyboard.up(m);
  await sleep(wait);
}
export const dialogOpen = (page) => page.evaluate(() => !!document.querySelector('[role=dialog],[role=alertdialog]'));
export const dismissAway = async (page) => {
  const t = await page.evaluate(() => document.querySelector('[role=dialog]')?.textContent ?? '');
  if (/While you were away/.test(t)) {
    await page.evaluate(() => [...document.querySelectorAll('[role=dialog] button')].filter((b) => b.textContent === 'Close').pop()?.focus());
    await press(page, 'Enter', 500);
  }
};

/** What has focus, as a screen reader would say it. */
export function describeFocus() {
  const H = window.__h;
  const a = document.activeElement;
  if (!a || a === document.body || a === document.documentElement) return { body: true };
  window.__insp = window.__insp ?? { n: 0, walk: 0 };
  a.__insp = a.__insp ?? ++window.__insp.n;
  const seenInWalk = a.__walk === window.__insp.walk;
  a.__walk = window.__insp.walk;
  const r = a.getBoundingClientRect();
  const cs = getComputedStyle(a);
  let hidden = '';
  for (let n = a; n && n.nodeType === 1; n = n.parentElement) {
    const c = getComputedStyle(n);
    if (c.display === 'none' || c.visibility === 'hidden' || n.hasAttribute('hidden')) hidden = 'hidden';
    else if (n.hasAttribute('inert')) hidden = hidden || 'inert';
    else if (n.getAttribute('aria-hidden') === 'true') hidden = hidden || 'aria-hidden';
  }
  const cx = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1);
  const cy = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1);
  const top = document.elementFromPoint(cx, cy);
  const obscured = !!top && !(a === top || a.contains(top) || top.contains(a));
  const ring = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2 ? `outline ${cs.outlineWidth}` : cs.boxShadow && cs.boxShadow !== 'none' ? 'shadow' : cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 ? `thin outline ${cs.outlineWidth}` : '';
  const dlg = a.closest('[role=dialog],[role=alertdialog]');
  return {
    id: a.__insp,
    seen: seenInWalk,
    role: H.role(a) || a.tagName.toLowerCase(),
    name: H.name(a),
    desc: H.describe(a),
    tag: a.tagName.toLowerCase(),
    hidden,
    obscured: obscured ? `${top.tagName.toLowerCase()}${top.className && typeof top.className === 'string' ? '.' + top.className.split(' ')[0] : ''}` : '',
    ring,
    inDialog: dlg ? H.name(dlg) : '',
    value: a.matches('input,textarea,select') ? (a.value ?? '').slice(0, 20) : '',
    text: (a.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 90),
    state: [a.getAttribute('aria-expanded') === 'true' ? 'expanded' : a.getAttribute('aria-expanded') === 'false' ? 'collapsed' : '', a.getAttribute('aria-pressed') === 'true' ? 'pressed' : '', a.getAttribute('aria-current') ? 'current' : '', a.checked ? 'checked' : ''].filter(Boolean).join(', '),
  };
}
export const focusNow = (page) => page.evaluate(describeFocus);
export const fmtStop = (f) => (f.body ? '(document body)' : `${f.role} "${f.name || (f.role === 'listitem' || f.role === 'option' ? f.text : '')}"${f.state ? ` (${f.state})` : ''}${f.value ? ` value="${f.value}"` : ''}${f.desc && f.desc !== f.name ? `  -- ${f.desc}` : ''}`);

/** Tab until the focus comes round again. fromCurrent: start at the focused element (a dialog's first stop). */
export async function tabWalk(page, { fromCurrent = false, max = 90, shift = false } = {}) {
  await page.evaluate(() => {
    window.__insp = window.__insp ?? { n: 0, walk: 0 };
    window.__insp.walk++;
  });
  if (!fromCurrent)
    await page.evaluate(() => {
      // the sequential focus starting point: the very top of the page (Chrome otherwise continues from the last focused element)
      document.activeElement?.blur?.();
      const m = document.createElement('span');
      m.id = 'insp-start';
      m.tabIndex = -1;
      document.body.prepend(m);
      m.focus();
    });
  const stops = [];
  if (fromCurrent) {
    const f = await focusNow(page);
    stops.push(f);
  }
  let wrapped = false;
  for (let i = 0; i < max; i++) {
    if (shift) {
      await page.keyboard.down('Shift');
      await page.keyboard.press('Tab');
      await page.keyboard.up('Shift');
    } else await page.keyboard.press('Tab');
    await sleep(25);
    const f = await focusNow(page);
    if (f.body) {
      stops.push(f);
      if (stops.filter((x) => x.body).length > 1) { wrapped = true; break; }
      continue;
    }
    if (f.seen) { wrapped = true; break; }
    stops.push(f);
  }
  await page.evaluate(() => document.getElementById('insp-start')?.remove());
  return { stops, wrapped };
}

export async function runPageChecks(page, { dialog }) {
  const raw = await page.evaluate(pageChecks, { dialog });
  return raw;
}

/** axe in the real page (injected on demand). */
export async function runAxe(page) {
  await page.evaluate(AXE_SRC);
  return page.evaluate(axeRun);
}

/** Idle observation: nothing in a live region or the status text may change by itself. */
export async function idleWatch(page, ms = 2600) {
  const before = await page.evaluate(() => window.__live.length);
  const snap = () => page.evaluate(() => [...document.querySelectorAll('.shell-state,footer,[role=contentinfo],.shell-brand,header')].map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()).join(' | '));
  const s0 = await snap();
  await sleep(ms);
  const s1 = await snap();
  const after = await page.evaluate(() => window.__live.slice());
  const d = [];
  // game text of the front world is spoken as it is paced (a new world is read from its first line): that is not a timer
  const own = after.slice(before).filter((x) => x.region !== 'New game text');
  if (own.length) d.push(...own.map((x) => `${x.region}: "${x.text.slice(0, 60)}" arrived by itself`));
  if (s0 !== s1) d.push('banner/status text changed by itself');
  if (/\b\d{1,2}:\d{2}(:\d{2})?\b/.test(s0)) d.push(`a clock-like time in the banner or status: ${s0.match(/\b\d{1,2}:\d{2}(:\d{2})?\b/)[0]}`);
  return d;
}

export async function liveSlice(page, from) {
  const all = await page.evaluate(() => window.__live.slice());
  return { entries: all.slice(from), n: all.length };
}
export const liveCount = (page) => page.evaluate(() => window.__live.length);
/** Times of day change on every run: shown as HH:MM. */
export const scrub = (t) => t.replace(/\b\d{1,2}:\d{2}(:\d{2})?( [AP]M)?\b/g, 'HH:MM');
export const fmtLive = (e) => scrub(`[${e.via} ${e.politeness}] ${e.region}: ${e.text.length > 160 ? e.text.slice(0, 157) + '...' : e.text}`);

/** A dialog's life cycle: focus inside after opening (measured by the caller), Escape closes, focus comes back. */
export async function closeWithEscape(page, openerName) {
  const had = await dialogOpen(page);
  await page.keyboard.press('Escape');
  await sleep(450);
  const still = await dialogOpen(page);
  const f = await focusNow(page);
  return { had, closed: !still, focusAfter: f.body ? '(document body)' : `${f.role} "${f.name}"`, restored: !f.body && (openerName ? f.name.replace(/, opens a dialog$/, '') === openerName.replace(/, opens a dialog$/, '') : true) };
}

export { finish };
