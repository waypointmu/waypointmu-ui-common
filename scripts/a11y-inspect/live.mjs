// The live-region log: what enters aria-live, role=status, role=log and role=alert regions (and calls to ariaNotify) while a script
// plays game lines, state changes and commands. Run twice: with ariaNotify off (the DOM regions speak) and on (where the engine has it).
import { settle, openPage, dismissAway, press, focusName, liveCount, liveSlice, fmtLive, sleep, focusNow, fmtStop } from './lib.mjs';

async function segment(page, out, title, act, wait = 1200, cap = 8) {
  const n0 = await liveCount(page);
  const t0 = Date.now();
  await act();
  await sleep(wait);
  await settle(page, 1800, 9000); // the speech pacer holds and coalesces: let it finish before the next segment
  const { entries } = await liveSlice(page, n0);
  const e = entries.filter((x) => x.politeness !== 'off');
  out.push(`### ${title}`);
  if (!e.length) out.push('  (nothing entered a live region)');
  e.slice(0, cap).forEach((x, i) => out.push(`  ${i + 1}. ${fmtLive(x)}`));
  if (e.length > cap) out.push(`  ... and ${e.length - cap} more (${e.length} in all, ${e.reduce((n, x) => n + x.text.length, 0)} characters)`);
  const f = await focusNow(page);
  out.push(`  focus afterwards: ${fmtStop(f)}`);
  out.push('');
}

async function play(s, notify) {
  const page = await openPage(s, notify ? '?notify=1' : '');
  await dismissAway(page);
  await sleep(800);
  const o = [];
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  try {
    o.push(`# Live-region log, ${notify ? 'ariaNotify on (the browser call is used where it exists)' : 'ariaNotify off (the DOM live regions speak)'}`, '', `ariaNotify present in this Chrome: ${await ev(() => typeof document.ariaNotify === 'function')}`, '', 'Each line is one addition to a live region: [via politeness] region: text. "focus afterwards" is where the keyboard focus is when the segment ends.', '');
    await page.evaluate(() => document.querySelector('.inputline textarea,.inputline input')?.focus());
    await segment(page, o, 'Three lines arrive in the front world (Hogwarts MUSH)', () => ev(() => window.__h.lines('Hogwarts MUSH', ['You see a tall figure by the door.', 'Dov says, "Good evening."', 'The lamp flickers.'])));
    await segment(page, o, 'A burst of 40 lines in the front world', () => ev(() => window.__h.flood('Hogwarts MUSH', 40)), 2000);
    await segment(page, o, 'Two lines arrive in another world (Moon Base Alpha)', () => ev(() => window.__h.lines('Moon Base Alpha', ['The reactor hums.', 'An alarm sounds in the distance.'])), 2500);
    await segment(page, o, 'A page arrives in another world (an important line)', () => ev(() => window.__h.lines('Moon Base Alpha', ['Dov pages you: "Are you there?"'])), 2500);
    await segment(page, o, 'Another world disconnects (Login Demo)', () => ev(() => window.__h.engine.disconnect(window.__h.byName('Login Demo'))), 1500);
    await segment(page, o, 'The player types "look" and presses Enter', async () => {
      await page.keyboard.type('look');
      await page.keyboard.press('Enter');
    }, 1500);
    for (const [name, label] of [['Status', 'Status button'], ['Time', 'Time button'], ['Activity in other worlds', 'Activity button'], ['Read last lines', 'Read last lines button'], ['Read newest line', 'Read newest line button'], ['Stop speech', 'Stop speech button']]) {
      await segment(page, o, label, async () => {
        await focusName(page, name, 'button');
        await page.keyboard.press('Enter');
      }, 900);
    }
    await segment(page, o, 'Alt+Shift+Q while many lines are queued', async () => {
      await ev(() => window.__h.flood('Hogwarts MUSH', 30));
      await sleep(300);
      await press(page, 'Alt+Shift+Q', 50);
    }, 1500);
    await segment(page, o, 'An error message appears (toast)', () => ev(() => window.__h.stores.useUi.getState().toast('error', 'Could not reach moon.example.org: connection refused.')), 900);
    await segment(page, o, 'An information message appears (toast)', () => ev(() => window.__h.stores.useUi.getState().toast('info', 'World list saved.')), 900);
    await segment(page, o, 'The player switches to Moon Base Alpha (Enter on its button)', async () => {
      await focusName(page, 'Moon Base Alpha, connected, 14 new lines', 'button').catch(async () => {
        await page.evaluate(() => [...document.querySelectorAll('nav[aria-label=Worlds] button')].find((b) => /^Moon/.test(b.textContent))?.focus());
      });
      await page.keyboard.press('Enter');
    }, 2000);
    await segment(page, o, 'The review pane opens (Alt+Shift+R)', () => press(page, 'Alt+Shift+R', 50), 1200);
    await segment(page, o, 'The review pane closes (Escape)', () => press(page, 'Escape', 50), 1000);
    await segment(page, o, 'The front world disconnects', () => ev(() => window.__h.engine.disconnect(window.__h.fgId())), 2000);
    await segment(page, o, 'Idle for 3 seconds', () => sleep(3000), 100);
  } finally {
    await page.close();
  }
  return o.join('\n');
}

export async function runLive(s) {
  return { 'live-log-dom.txt': await play(s, false), 'live-log-ariaNotify.txt': await play(s, true) };
}
