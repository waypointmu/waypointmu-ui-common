// The main journeys of a blind player, played with real key events. Each step lists the keys, where the focus is afterwards, which
// dialog is open, and what entered a live region (what a reader would speak). Keystrokes are counted; typed characters are counted
// apart. The friction analysis that goes with these traces is in docs/accessibility-inspection.md.
import { scrub, settle, openPage, dismissAway, press, focusName, focusNow, fmtStop, liveCount, liveSlice, sleep } from './lib.mjs';

const clip = (t, n = 90) => (t.length > n ? t.slice(0, n - 3) + '...' : t);

class Trace {
  constructor(page, title, about) {
    this.page = page;
    this.o = [`## ${title}`, about, ''];
    this.keys = 0;
    this.typed = 0;
    this.i = 0;
  }
  async step(label, act, { keys = 1, typed = 0, wait = 700 } = {}) {
    const n0 = await liveCount(this.page);
    await act();
    await sleep(wait);
    await settle(this.page, 1500, 8000);
    const { entries } = await liveSlice(this.page, n0);
    const seen = new Set();
    const heard = [];
    for (const e of entries) {
      if (e.politeness === 'off') continue;
      const t = scrub(e.text.replace(/\s+/g, ' ').trim());
      if (seen.has(t)) continue;
      seen.add(t);
      heard.push(t);
    }
    const dlg = await this.page.evaluate(() => {
      const d = document.querySelector('[role=dialog],[role=alertdialog]');
      return d ? `${window.__h.name(d)}` : '';
    });
    const f = await focusNow(this.page);
    this.keys += keys;
    this.typed += typed;
    this.i++;
    const hs = heard.length ? heard.slice(0, 3).map((h) => `"${clip(h)}"`).join(' | ') + (heard.length > 3 ? ` (+${heard.length - 3} more)` : '') : '(nothing spoken)';
    this.o.push(`${String(this.i).padStart(2)}. ${label}`, `      focus: ${fmtStop(f)}${dlg ? `; dialog: ${dlg}` : ''}`, `      spoken: ${hs}`);
  }
  async tabsTo(re, { shift = false, max = 60 } = {}) {
    let n = 0;
    const path = [];
    for (; n < max; n++) {
      if (shift) await this.page.keyboard.down('Shift');
      await this.page.keyboard.press('Tab');
      if (shift) await this.page.keyboard.up('Shift');
      await sleep(20);
      const f = await focusNow(this.page);
      const d = fmtStop(f);
      path.push(f.body ? '(body)' : f.name || f.text || f.role);
      if (re.test(d)) return { n: n + 1, found: true, path };
    }
    return { n: max, found: false, path };
  }
  note(t) {
    this.o.push(`      note: ${t}`);
  }
  done() {
    this.o.push(`    Keystrokes: ${this.keys}${this.typed ? ` (plus ${this.typed} typed characters)` : ''}`, '');
    return this.o.join('\n');
  }
}

async function fresh(s, q = '') {
  const page = await openPage(s, q);
  await dismissAway(page);
  await sleep(500);
  await page.evaluate(() => document.querySelector('.inputline textarea,.inputline input')?.focus());
  return page;
}
const type = (page, t) => page.keyboard.type(t, { delay: 15 });

export async function runJourneys(s) {
  const out = ['# Journeys of a blind player (generated; the friction analysis is in docs/accessibility-inspection.md)', '', 'Start of each journey: the accessible shell is on, focus is in the command input, as it is after the mode starts. Keys are real key events in Chrome. "spoken" is what entered a live region (duplicates removed); focus changes are spoken by the reader itself and are shown as "focus".', ''];
  const run = async (title, about, fn, q = '', pre) => {
    const page = await fresh(s, q);
    try {
      if (pre) await pre(page);
      const t = new Trace(page, title, about);
      await fn(t, page);
      out.push(t.done());
    } catch (e) {
      out.push(`## ${title}`, `The harness could not play this journey: ${e.message}`, '');
    } finally {
      await page.close();
    }
  };

  // J1
  {
    const page = await openPage(s, '?first=1');
    try {
      const t = new Trace(page, 'J1 First launch and the mode question', 'The standard window shows with Accessibility mode off; the question appears when a screen reader is detected.');
      await t.step('the question opens (set by the harness as the app does on detection)', () => page.evaluate(() => window.__h.stores.useA11y.getState().setAskOpen(true)), { keys: 0, wait: 1200 });
      const r = await page.evaluate(() => [...document.querySelectorAll('[role=dialog] button')].map((b) => b.textContent));
      t.note(`buttons, in order: ${r.join(' | ')}`);
      await t.step('Enter on the focused (primary) button', () => press(page, 'Enter', 50), { wait: 2500 });
      const shell = await page.evaluate(() => !!document.querySelector('.shell'));
      t.note(`accessible shell shown: ${shell}`);
      out.push(t.done());
    } catch (e) {
      out.push('## J1', `The harness could not play this journey: ${e.message}`, '');
    } finally {
      await page.close();
    }
  }
  const pre2 = async (page) => {
    await page.evaluate(async () => {
      const h = window.__h;
      await h.engine.saveWorld({ id: 'w-dungeon', name: 'Dungeon', host: 'dungeon.example', port: 4300, tls: false, tlsVerify: 'strict', encoding: 'auto', via: 'direct' });
      h.stores.useUi.setState({ worlds: await h.engine.listWorlds() });
    });
  };
  const clearInput = async (page) => {
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await page.keyboard.press('Delete');
  };
  await run('J2 Connect to a saved world', 'From the input line. Control+K is the documented shortcut (toolbar: Quick Access, Control+K); then the slash command; then the toolbar button by Shift+Tab.', async (t, page) => {
    await t.step('Control+K from the input line', () => press(page, 'Control+K', 50), { wait: 800 });
    t.note('dialog opened: ' + (await page.evaluate(() => !!document.querySelector('[role=dialog]'))));
    await clearInput(page);
    await t.step('type "/accessibility worlds"', () => type(page, '/accessibility worlds'), { keys: 0, typed: 21, wait: 400 });
    await t.step('Enter', () => press(page, 'Enter', 50), { wait: 900 });
    await t.step('type "dungeon"', () => type(page, 'dungeon'), { keys: 0, typed: 7, wait: 800 });
    await t.step('Enter', () => press(page, 'Enter', 50), { wait: 2000 });
    t.note('front world is now: ' + (await page.evaluate(() => document.querySelector('h1')?.textContent)));
    await page.evaluate(() => document.querySelector('.inputline textarea,.inputline input')?.focus());
    const r = await t.tabsTo(/Switch world/, { shift: true, max: 60 });
    t.note(r.found ? `Shift+Tab x${r.n} from the input line reaches the Switch world button` : `Shift+Tab x60 from the input line did NOT reach the toolbar; it passed: ${[...new Set(r.path)].slice(0, 8).join(' > ')}`);
  }, '', pre2);

  await run('J3 Read incoming text', 'Lines arrive in the front world while the focus is in the input line; then the three ways to hear them again.', async (t, page) => {
    await t.step('three lines arrive', () => page.evaluate(() => window.__h.lines('Hogwarts MUSH', ['A tall figure enters from the north.', 'Dov says, "Good evening."', 'The lamp flickers.'])), { keys: 0, wait: 1800 });
    await t.step('Alt+Shift+L (read newest line)', () => press(page, 'Alt+Shift+L', 50));
    await t.step('Alt+Shift+B (read last lines)', () => press(page, 'Alt+Shift+B', 50));
  });
  await run('J4 Send a command', 'Typing in the input line and the answer.', async (t, page) => {
    await t.step('type "look"', () => type(page, 'look'), { keys: 0, typed: 4, wait: 300 });
    await t.step('Enter', () => press(page, 'Enter', 50), { wait: 1800 });
  });
  await run('J5 Re-read lines that were missed', 'Some lines arrived and were skipped; the review pane.', async (t, page) => {
    await t.step('Alt+Shift+R (review pane)', () => press(page, 'Alt+Shift+R', 50), { wait: 800 });
    for (const k of ['ArrowUp', 'ArrowUp', 'ArrowUp']) await t.step(k, () => press(page, k, 50), { wait: 500 });
    await t.step('Alt+Shift+C (raw lines)', () => press(page, 'Alt+Shift+C', 50), { wait: 600 });
    await t.step('Escape (leave the review pane)', () => press(page, 'Escape', 50), { wait: 600 });
  });
  await run('J6 Switch worlds', 'Alt+digit, then the worlds finder.', async (t, page) => {
    await t.step('Alt+2 (the second world)', () => press(page, 'Alt+2', 50), { wait: 1500 });
    t.note('front world is now: ' + (await page.evaluate(() => document.querySelector('h1')?.textContent)));
    await t.step('type "/accessibility worlds" then Enter', async () => { await type(page, '/accessibility worlds'); await press(page, 'Enter', 50); }, { keys: 1, typed: 21, wait: 900 });
    await t.step('type "hogwarts"', () => type(page, 'hogwarts'), { keys: 0, typed: 8, wait: 700 });
    await t.step('Enter', () => press(page, 'Enter', 50), { wait: 2000 });
    t.note('front world is now: ' + (await page.evaluate(() => document.querySelector('h1')?.textContent)));
  });

  await run('J7 Another world has activity', 'Lines arrive in a world that is not in front.', async (t, page) => {
    await t.step('two lines arrive in Moon Base Alpha', () => page.evaluate(() => window.__h.lines('Moon Base Alpha', ['The reactor hums.', 'An alarm sounds.'])), { keys: 0, wait: 2500 });
    await t.step('Alt+Shift+W (activity)', () => press(page, 'Alt+Shift+W', 50));
    await t.step('Alt+Shift+S (status)', () => press(page, 'Alt+Shift+S', 50));
  });
  await run('J8 The world disconnects, then reconnect', 'The front world closes; getting back.', async (t, page) => {
    await t.step('the connection is lost', () => page.evaluate(() => window.__h.engine.disconnect(window.__h.fgId())), { keys: 0, wait: 2000 });
    const r = await t.tabsTo(/Reconnect/, { shift: false });
    t.note(`Tab x${r.n} from the input line to Reconnect (${r.path.join(' > ')})`);
    if (!r.found) {
      const r2 = await t.tabsTo(/Reconnect/, { shift: true });
      t.note(`Shift+Tab x${r2.n} instead (${r2.path.join(' > ')})`);
      t.keys += r2.n;
    } else t.keys += r.n;
    await t.step('Enter on Reconnect', () => press(page, 'Enter', 50), { wait: 2500 });
  });
  await run('J9 Add an announcement rule', 'Alt+Shift+U (open the rules), then the three steps with the first template.', async (t, page) => {
    await t.step('Alt+Shift+U', () => press(page, 'Alt+Shift+U', 50), { wait: 900 });
    for (let i = 0; i < 4; i++) {
      const r = await t.tabsTo(/button "(Next|Save|Add this rule|Done|Save rule)/, { max: 25 });
      if (!r.found) {
        t.note('no Next/Save button found');
        break;
      }
      t.keys += r.n;
      const label = fmtStop(await focusNow(page));
      t.note(`Tab x${r.n} to ${label}`);
      await t.step(`Enter on ${label}`, () => press(page, 'Enter', 50), { wait: 900 });
      if (/Save|Done|Add this rule/.test(label)) break;
    }
  });

  await run('J10 Adjust the filters', 'Alt+Shift+F, then the form that adds a filter.', async (t, page) => {
    await t.step('Alt+Shift+F', () => press(page, 'Alt+Shift+F', 50), { wait: 900 });
    const r = await t.tabsTo(/Add a filter/, { max: 80 });
    t.note(`Tab x${r.n} to "Add a filter" (${r.path.slice(0, 12).join(' > ')}${r.path.length > 12 ? ' > ...' : ''})`);
    t.keys += r.n;
    await t.step('Enter on Add a filter', () => press(page, 'Enter', 50), { wait: 700 });
    await t.step('type "weather"', () => type(page, 'weather'), { keys: 0, typed: 7, wait: 500 });
  });
  await run('J11 Change a setting', 'Preferences by Control+comma (the shortcut of the standard window), find a setting, change it.', async (t, page) => {
    await t.step('Control+, (comma)', () => press(page, 'Control+,', 50), { wait: 1000 });
    const opened = await page.evaluate(() => !!document.querySelector('[role=dialog]'));
    t.note('Preferences opened: ' + opened);
    if (!opened) {
      const r = await t.tabsTo(/button "Menu"/, { shift: true, max: 60 });
      t.note(r.found ? `Shift+Tab x${r.n} to Menu` : 'Shift+Tab x60 did not reach Menu');
      return;
    }
    await t.step('type "text size"', () => type(page, 'text size'), { keys: 0, typed: 9, wait: 700 });
    const r2 = await t.tabsTo(/Text size/, { max: 40 });
    t.note(`Tab x${r2.n} to the setting (${r2.path.slice(0, 10).join(' > ')})`);
    t.keys += r2.n;
    await t.step('ArrowUp to change it', () => press(page, 'ArrowUp', 50), { wait: 700 });
    await t.step('Escape', () => press(page, 'Escape', 50), { wait: 700 });
  });
  await run('J12 Open help', 'F1 or the menu; then close.', async (t, page) => {
    await t.step('F1', () => press(page, 'F1', 50), { wait: 1500 });
    const opened = await page.evaluate(() => !!document.querySelector('[role=dialog]'));
    t.note('Help opened by F1: ' + opened);
    if (opened) await t.step('Escape', () => press(page, 'Escape', 50), { wait: 700 });
    else {
      await t.step('type "/help" then Enter', async () => { await type(page, '/help'); await press(page, 'Enter', 50); }, { keys: 1, typed: 5, wait: 1500 });
      await t.step('Escape', () => press(page, 'Escape', 50), { wait: 700 });
    }
  });

  await run('J13 Leave the mode', 'Alt+Shift+A.', async (t, page) => {
    await t.step('Alt+Shift+A', () => press(page, 'Alt+Shift+A', 50), { wait: 1500 });
    t.note('shell still shown: ' + (await page.evaluate(() => !!document.querySelector('.shell'))));
  });
  return out.join('\n');
}
