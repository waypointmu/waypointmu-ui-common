// Keyboard activation of every control of the default state: what Enter, Space and the documented shortcut do, as heard and as focus moves.
import { scrub, settle, openPage, dismissAway, activate, press, focusName, focusNow, fmtStop, liveCount, liveSlice, fmtLive, sleep, dialogOpen } from './lib.mjs';

const TOOL = ['Switch world, opens a dialog', 'Review output', 'Read last lines', 'Read newest line', 'Status', 'Time', 'Activity in other worlds', 'Stop speech', 'Accessibility manager, opens a dialog', 'History, opens a dialog', 'Quick Access, opens a dialog'];
const KEYS = { 'Switch world, opens a dialog': 'Alt+Shift+V', 'Review output': 'Alt+Shift+R', 'Read last lines': 'Alt+Shift+B', 'Read newest line': 'Alt+Shift+L', Status: 'Alt+Shift+S', Time: 'Alt+Shift+T', 'Activity in other worlds': 'Alt+Shift+W', 'Stop speech': 'Alt+Shift+Q', 'Accessibility manager, opens a dialog': 'Alt+Shift+F', 'Quick Access, opens a dialog': 'Control+K' };

async function fresh(s) {
  const page = await openPage(s);
  await dismissAway(page);
  return page;
}
async function effect(page, act) {
  const n0 = await liveCount(page);
  await act();
  await sleep(700);
  await settle(page, 1500, 8000);
  const { entries } = await liveSlice(page, n0);
  const dlg = await page.evaluate(() => {
    const d = document.querySelector('[role=dialog],[role=alertdialog]');
    return d ? window.__h.name(d) : '';
  });
  const review = await page.evaluate(() => !!document.querySelector('[aria-label="Review pane"],.review,[role=region][aria-label*="eview"]'));
  const f = await focusNow(page);
  const all = entries.filter((e) => e.politeness !== 'off').map((e) => scrub(e.text.replace(/\s+/g, ' ')).slice(0, 110));
  const heard = all.length > 4 ? [...all.slice(0, 3), `(and ${all.length - 3} more announcements)`] : all;
  return { heard, dialog: dlg, review, focus: fmtStop(f) };
}
const fmt = (e) => `heard: ${e.heard.length ? e.heard.map((h) => `"${h}"`).join(' | ') : '(nothing)'}; dialog: ${e.dialog || 'none'}; focus then: ${e.focus}`;

export async function runActivation(s) {
  const o = ['# Keyboard activation (default state)', '', 'Each control is focused, then pressed with the keys shown. "heard" is what entered a live region (polite or assertive) during the next 0.7 s; a dialog or the review pane is named when it opened.', ''];
  // toolbar: Enter, Space, shortcut
  o.push('## Toolbar buttons: Enter, Space, and the documented shortcut from the input line', '');
  for (const name of TOOL) {
    const row = [];
    for (const key of ['Enter', 'Space']) {
      const page = await fresh(s);
      try {
        await focusName(page, name, 'button');
        const e = await effect(page, async () => press(page, key, 50));
        row.push(`  ${key}: ${fmt(e)}`);
      } finally {
        await page.close();
      }
    }
    if (KEYS[name]) {
      const page = await fresh(s);
      try {
        await page.evaluate(() => window.__h && document.querySelector('.inputline textarea,.inputline input')?.focus());
        const e = await effect(page, async () => press(page, KEYS[name], 50));
        row.push(`  ${KEYS[name]} from the input line: ${fmt(e)}`);
      } finally {
        await page.close();
      }
    }
    o.push(`- ${name}`, ...row);
  }
  // toolbar navigation
  {
    const page = await fresh(s);
    try {
      o.push('', '## Toolbar keys', '');
      await focusName(page, TOOL[0], 'button');
      const seq = [['ArrowRight', 'one right'], ['ArrowRight', 'another right'], ['End', 'End'], ['ArrowRight', 'right at the end (wraps?)'], ['Home', 'Home'], ['ArrowLeft', 'left at the start (wraps?)'], ['Escape', 'Escape (first press)'], ['Escape', 'Escape (second press)']];
      for (const [k, what] of seq) {
        await press(page, k, 80);
        o.push(`- ${k} (${what}): focus on ${fmtStop(await focusNow(page))}`);
      }
      await page.keyboard.press('Tab');
      o.push(`- Tab from the input line: focus on ${fmtStop(await focusNow(page))}`);
    } finally {
      await page.close();
    }
  }
  // menu
  {
    const page = await fresh(s);
    try {
      o.push('', '## Menu', '');
      await focusName(page, 'Menu', 'button');
      for (const [k, what] of [['Enter', 'open'], ['ArrowDown', 'down'], ['End', 'End'], ['Home', 'Home'], ['Escape', 'Escape closes']]) {
        await press(page, k, 150);
        o.push(`- ${k} (${what}): focus on ${fmtStop(await focusNow(page))}`);
      }
      await focusName(page, 'Menu', 'button');
      await press(page, 'Space', 200);
      o.push(`- Space on Menu: focus on ${fmtStop(await focusNow(page))}`);
      await press(page, 'Escape', 150);
      await focusName(page, 'Menu', 'button');
      await press(page, 'ArrowDown', 200);
      o.push(`- ArrowDown on the closed Menu button: focus on ${fmtStop(await focusNow(page))}`);
    } finally {
      await page.close();
    }
  }
  // worlds list, skip links
  for (const [label, name, role] of [['Skip to input', 'Skip to input', 'link'], ['Skip to output', 'Skip to output', 'link'], ['Skip to worlds', 'Skip to worlds', 'link'], ['World button Moon Base Alpha', 'Moon Base Alpha, connected, 12 new lines', 'button']]) {
    const page = await fresh(s);
    try {
      if (role === 'button') await page.evaluate(() => [...document.querySelectorAll('nav[aria-label=Worlds] button')].find((b) => /^Moon/.test(b.textContent))?.focus());
      else await focusName(page, name, role);
      const e = await effect(page, async () => press(page, 'Enter', 50));
      o.push('', `## ${label}: Enter`, `- ${fmt(e)}`);
      const afterName = await page.evaluate(() => document.querySelector('h1')?.textContent);
      o.push(`- heading 1 is now: ${afterName}`);
    } finally {
      await page.close();
    }
  }
  // turning the mode off, and the other global keys
  {
    const page = await fresh(s);
    try {
      o.push('', '## Leaving the mode', '');
      const e = await effect(page, async () => press(page, 'Alt+Shift+A', 50));
      o.push(`- Alt+Shift+A: ${fmt(e)}`);
      const sr = await page.evaluate(() => ({ shell: !!document.querySelector('.shell'), mode: window.__h.stores.useA11y.getState().enabled }));
      o.push(`- the accessible shell is ${sr.shell ? 'still shown' : 'gone'}; mode flag ${sr.mode}`);
    } finally {
      await page.close();
    }
  }
  return o.join('\n');
}
