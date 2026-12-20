// npm run a11y:inspect [-- --update] [-- --only id,id] [-- --skip-journeys]
// Renders the accessible shell in headless Chrome in every state, writes reading transcripts, tab orders, check results,
// the live-region log and the journey walkthroughs under docs/inspection/. Without --update it compares with the files
// already there (the golden files) and exits 1 on any difference. Reads no private data: the mock engine only.
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { start } from './session.mjs';
import { RULES, finish } from './checks.mjs';
import { STATES } from './states.mjs';
import { scrub, openPage, readTranscript, tabWalk, focusNow, fmtStop, runPageChecks, runAxe, idleWatch, closeWithEscape, dialogOpen, sleep, dismissAway } from './lib.mjs';
import { runLive } from './live.mjs';
import { runJourneys } from './journeys.mjs';
import { runActivation } from './activation.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const OUT = join(root, 'docs/inspection');
const args = process.argv.slice(2);
const update = args.includes('--update');
const only = (args.find((a) => a.startsWith('--only='))?.slice(7) ?? '').split(',').filter(Boolean);
const skipJourneys = args.includes('--skip-journeys');

const files = new Map(); // relative path -> text
const put = (path, text) => ((text = scrub(text)), files.set(path, text.endsWith('\n') ? text : text + '\n'));

const RULE_ORDER = Object.keys(RULES);

async function inspectState(s, def) {
  const page = await openPage(s, def.query ?? '');
  try {
    const res = (await def.setup(page)) ?? {};
    await sleep(500);
    const dialogUp = !!def.dialog && (await dialogOpen(page));
    const initial = await focusNow(page);
    const lines = await readTranscript(page, { textCap: def.id === 'flood-5000' ? 4 : 6 });
    const tab = await tabWalk(page, { fromCurrent: !!def.dialog, max: 250 });
    // reached or not
    const unreached = await page.evaluate((dialog) => {
      const H = window.__h;
      const walk = window.__insp.walk;
      const root = dialog ? document.querySelector('[role=dialog],[role=alertdialog]') ?? document.body : document.body;
      const vis = (e) => { for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const c = getComputedStyle(n); if (c.display === 'none' || c.visibility === 'hidden' || n.hasAttribute('hidden') || n.hasAttribute('inert') || n.getAttribute('aria-hidden') === 'true') return false; } const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const out = [];
      root.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,summary').forEach((e) => {
        if (e.disabled || !vis(e) || e.__walk === walk) return;
        if (e.closest('[role=toolbar],[role=menu],[role=listbox],[role=tablist],[role=radiogroup],.finder-list,.sr-only')) return;
        if (e.type === 'radio' && e.name && [...root.querySelectorAll('input[type=radio]')].some((r) => r.name === e.name && r.__walk === walk)) return; // a radio group is one stop, the arrows do the rest
        out.push(`${e.tagName.toLowerCase()} "${H.name(e)}"${e.tabIndex < 0 ? ' (tabindex -1)' : ''}`);
      });
      return out;
    }, !!def.dialog);
    const rev = await tabWalk(page, { fromCurrent: false, shift: true, max: 1 });
    const raw = await runPageChecks(page, { dialog: dialogUp });
    const axe = await runAxe(page);
    const idle = def.id === 'flood-5000' || def.standard ? [] : await idleWatch(page);
    const results = {};
    const set = (id, details, info) => (results[id] = finish(id, details, { info }));
    for (const id of RULE_ORDER) if (raw[id]) set(id, raw[id]);
    set('axe', axe);
    set('live-quiet', idle);
    if (!def.dialog) set('tab-budget', tab.stops.filter((x) => !x.body).length >= 20 ? [`${tab.stops.filter((x) => !x.body).length} tab stops (links in the game output: ${tab.stops.filter((x) => x.role === 'link' && !/^Skip/.test(x.name)).length})`] : []);
    set('reachable', unreached);
    // the walk
    const stops = tab.stops.filter((x) => !x.body);
    set('focus-visible-element', stops.filter((x) => x.hidden).map((x) => `${fmtStop(x)} is ${x.hidden}`));
    set('focus-ring', stops.filter((x) => !x.ring || x.ring.startsWith('thin')).map((x) => `${fmtStop(x)}: ${x.ring || 'no focus indicator'}`));
    set('focus-not-obscured', stops.filter((x) => x.obscured).map((x) => `${fmtStop(x)} covered by ${x.obscured}`));
    // dialogs
    if (def.dialog) {
      if (!dialogUp) {
        for (const id of ['dialog-semantics', 'dialog-focus-in', 'dialog-focus-restore', 'dialog-no-trap']) set(id, ['no dialog opened']);
      } else {
        set('dialog-focus-in', initial.body ? ['focus stayed on the page body'] : initial.inDialog ? [] : [`focus is outside the dialog: ${fmtStop(initial)}`]);
        const left = tab.stops.filter((x) => x.body || (x.inDialog === '' && !x.hidden));
        const noExit = [];
        if (left.length) noExit.push(`Tab left the dialog: ${left.slice(0, 2).map(fmtStop).join(' / ')}`);
        set('dialog-no-trap', noExit);
        // the life cycle on a fresh page (the walk above moved the focus about)
        const page2 = await openPage(s, def.query ?? '');
        let lc;
        try {
          await def.setup(page2);
          await sleep(500);
          lc = await closeWithEscape(page2, res.opener);
        } finally {
          await page2.close();
        }
        const det = [];
        if (!lc.closed) det.push('Escape does not close it');
        if (lc.closed && res.opener === 'Menu' && lc.focusAfter === '(document body)') det.push(`focus fell to the page body (the Menu item that opened the dialog is gone)`);
        else if (lc.closed && res.opener !== undefined && res.opener !== '' && res.opener !== 'Menu' && !lc.restored) det.push(`focus after closing: ${lc.focusAfter} (expected "${res.opener}")`);
        if (lc.closed && res.opener === '' && lc.focusAfter === '(document body)') det.push('focus fell to the page body');
        results['dialog-focus-restore'] = { id: 'dialog-focus-restore', status: det.some((d) => !/Escape does not/.test(d)) ? 'fail' : 'pass', detail: det.filter((d) => !/Escape does not/.test(d)) };
        if (!lc.closed) results['dialog-no-trap'] = { id: 'dialog-no-trap', status: 'fail', detail: [...(results['dialog-no-trap']?.detail ?? []), 'Escape does not close it'] };
        res.lifecycle = lc;
      }
    }
    for (const id of RULE_ORDER) results[id] ??= { id, status: 'na', detail: [] };
    if (page.__errors.length) results.axe.detail.push(...page.__errors.map((e) => `page error: ${e}`));
    return { def, lines, tab, rev, results, initial, readout: raw._readout?.[0] ?? '', opener: res.opener };
  } finally {
    await page.close();
  }
}

function stateText(r) {
  const { def } = r;
  const o = [];
  o.push(`# State: ${def.id}`, `# ${def.title}`, '');
  o.push('## READING TRANSCRIPT (browse-mode order from Chrome\'s accessibility tree)', '');
  o.push(...r.lines, '');
  o.push(`## TAB ORDER (${def.dialog ? 'starting at the dialog\'s first focus' : 'from the top of the page'}; ${r.tab.wrapped ? 'wraps' : 'did not wrap within the limit'})`, '');
  r.tab.stops.forEach((f, i) => o.push(`${String(i + 1).padStart(2)}. ${fmtStop(f)}${f.inDialog ? '' : ''}`));
  o.push('', `Shift+Tab from the top of the page lands on: ${r.rev.stops[0] ? fmtStop(r.rev.stops[0]) : '(nothing)'}`);
  if (def.dialog) o.push(`Focus when it opened: ${fmtStop(r.initial)}`, `Open readout: ${r.readout || 'n/a'}`);
  return o.join('\n');
}

function checksText(all) {
  const o = [];
  o.push('# Check results', '', 'pass / FAIL / info per state and rule. "na" is shown as a dash. Rule ids and the document each comes from are in docs/accessibility-inspection.md.', '');
  const ids = all.map((r) => r.def.id);
  o.push(['rule'.padEnd(26), ...ids.map((i, k) => String(k + 1).padStart(3))].join(' '), ids.map((i, k) => `${k + 1}=${i}`).join('  '), '');
  for (const id of RULE_ORDER) {
    const cells = all.map((r) => ({ pass: ' ok', fail: 'FAIL', info: 'inf', na: '  -' })[r.results[id].status].padStart(3).slice(-4));
    o.push([id.padEnd(26), ...cells].join(' '));
  }
  o.push('');
  for (const id of RULE_ORDER) {
    const bad = all.filter((r) => r.results[id].status === 'fail' || r.results[id].status === 'info');
    if (!bad.length) continue;
    o.push(`## ${id}: ${RULES[id].title}  [${RULES[id].doc}]`);
    for (const r of bad) {
      o.push(`- ${r.def.id}:`);
      for (const d of r.results[id].detail.slice(0, 6)) o.push(`    ${d}`);
      if (r.results[id].detail.length > 6) o.push(`    ... and ${r.results[id].detail.length - 6} more`);
    }
    o.push('');
  }
  return o.join('\n');
}

const s = await start();
let failed = 0;
try {
  const defs = STATES.filter((d) => !only.length || only.includes(d.id));
  const all = [];
  for (const def of defs) {
    process.stdout.write(`state ${def.id} ... `);
    let r;
    try {
      r = await inspectState(s, def);
    } catch (e) {
      console.log(`FAILED: ${e.message}`);
      put(`states/${def.id}.txt`, `# State: ${def.id}\n# ${def.title}\n\nThe harness could not reach this state: ${e.message}\n`);
      continue;
    }
    all.push(r);
    if (args.includes('--print')) console.log(stateText(r));
    put(`states/${def.id}.txt`, stateText(r));
    const f = Object.values(r.results).filter((x) => x.status === 'fail').length;
    console.log(`${r.lines.length} lines, ${r.tab.stops.length} tab stops, ${f} failing rules`);
  }
  if (!only.length) put('checks.txt', checksText(all));
  if (!only.length) put('checks.json', JSON.stringify(Object.fromEntries(all.map((r) => [r.def.id, Object.fromEntries(Object.entries(r.results).map(([k, v]) => [k, v.status]))])), null, 1));
  if (!only.length) {
    console.log('activation ...');
    put('activation.txt', await runActivation(s).catch((e) => `# Keyboard activation\n\nThe harness could not finish this part: ${e.message}\n`));
    console.log('live regions ...');
    for (const [name, text] of Object.entries(await runLive(s).catch((e) => ({ 'live-log-dom.txt': `could not run: ${e.message}`, 'live-log-ariaNotify.txt': `could not run: ${e.message}` })))) put(name, text);
    if (!skipJourneys) {
      console.log('journeys ...');
      put('journeys.txt', await runJourneys(s).catch((e) => `could not run: ${e.message}`));
    }
  }
} finally {
  await s.close();
}

// write or compare
mkdirSync(join(OUT, 'states'), { recursive: true });
if (update) {
  if (!only.length) for (const f of readdirSync(join(OUT, 'states'))) rmSync(join(OUT, 'states', f));
  for (const [p, t] of files) writeFileSync(join(OUT, p), t);
  console.log(`wrote ${files.size} files to docs/inspection/`);
} else {
  for (const [p, t] of files) {
    const path = join(OUT, p);
    const old = existsSync(path) ? readFileSync(path, 'utf8') : null;
    if (old === t) continue;
    failed++;
    console.log(`DIFFERENT: docs/inspection/${p}${old === null ? ' (new)' : ''}`);
    if (old !== null) {
      const a = old.split('\n');
      const b = t.split('\n');
      let shown = 0;
      for (let i = 0; i < Math.max(a.length, b.length) && shown < 8; i++)
        if (a[i] !== b[i]) {
          console.log(`  line ${i + 1}\n    was: ${a[i] ?? '(end)'}\n    now: ${b[i] ?? '(end)'}`);
          shown++;
        }
    }
  }
  console.log(failed ? `${failed} file(s) differ: what assistive technology sees has changed. Review, then run with --update.` : 'No difference from the golden files.');
  process.exitCode = failed ? 1 : 0;
}
