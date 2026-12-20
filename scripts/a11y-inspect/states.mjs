// The states of the accessible shell that are inspected. Each set-up drives the real app the way a keyboard user would
// (focus a control, press Enter / a shortcut), so focus handling is exercised, not only the markup.
import { activate, press, byName, focusName, dismissAway, sleep, dialogOpen } from './lib.mjs';

const TOOLBAR = (n) => `${n}, opens a dialog`;
const menu = async (page, item) => {
  await activate(page, 'Menu', 'button');
  await activate(page, item, 'menuitem');
};
const clickText = async (page, re) => {
  const ok = await page.evaluate((src) => {
    const r = new RegExp(src, 'i');
    const b = [...document.querySelectorAll('[role=dialog] button')].find((x) => r.test(x.textContent ?? '') || r.test(x.getAttribute('aria-label') ?? ''));
    if (!b) return false;
    b.focus();
    return true;
  }, re.source);
  if (!ok) throw new Error(`no dialog button matching ${re}`);
  await press(page, 'Enter', 450);
};

/**
 * id, title (what it shows), query (page options), setup(page) -> { opener?: accessible name of the control that opened the dialog }.
 * dialog: the state is a dialog (the Tab walk starts at its first focus and the life cycle is checked).
 */
export const STATES = [
  { id: 'default', title: 'Default: Hogwarts MUSH connected and in front; Moon Base Alpha, Old Realm (disconnected) and Login Demo with unread lines', setup: async (page) => { await dismissAway(page); await page.evaluate(() => (document.activeElement)?.blur?.()); } },
  { id: 'away-dialog', title: 'The "While you were away" dialog the app shows after start-up (kept open)', dialog: true, setup: async () => ({ opener: '' }) },
  { id: 'no-world', title: 'No world open (home console)', setup: async (page) => { await dismissAway(page); await page.evaluate(() => window.__h.stores.useUi.setState({ consoleOpen: true })); await sleep(400); } },
  { id: 'ended-world', title: 'The front world has disconnected (Old Realm): the disconnect notice and how to reconnect', setup: async (page) => { await dismissAway(page); await page.evaluate(() => window.__h.stores.useSessions.getState().setFg(window.__h.byName('Old Realm'))); await sleep(500); } },
  { id: 'review-pane', title: 'Review pane open (Alt+Shift+R)', setup: async (page) => { await dismissAway(page); await press(page, 'Alt+Shift+R', 600); } },
  { id: 'switch-world', title: 'Switch world dialog', dialog: true, setup: async (page) => { await dismissAway(page); await activate(page, TOOLBAR('Switch world'), 'button'); return { opener: TOOLBAR('Switch world') }; } },
  { id: 'quick-access', title: 'Quick Access dialog (Control+K)', dialog: true, setup: async (page) => { await dismissAway(page); await focusName(page, 'Status', 'button'); await press(page, 'Control+K', 500); return { opener: 'Status' }; } },
  { id: 'menu', title: 'Application menu open', setup: async (page) => { await dismissAway(page); await activate(page, 'Menu', 'button'); } },
  { id: 'manager', title: 'Accessibility manager (one page; all sections)', dialog: true, setup: async (page) => { await dismissAway(page); await activate(page, TOOLBAR('Accessibility manager'), 'button'); return { opener: TOOLBAR('Accessibility manager') }; } },
  { id: 'manager-add-filter', title: 'Accessibility manager with the Add a filter form open', dialog: true, setup: async (page) => { await dismissAway(page); await activate(page, TOOLBAR('Accessibility manager'), 'button'); await clickText(page, /^Add a filter$/); return { opener: TOOLBAR('Accessibility manager') }; } },
  { id: 'preferences', title: 'Preferences (one page; all sections)', dialog: true, setup: async (page) => { await dismissAway(page); await menu(page, 'Preferences'); return { opener: 'Menu' }; } },
  { id: 'worlds-page', title: 'Worlds page', dialog: true, setup: async (page) => { await dismissAway(page); await menu(page, 'Saved worlds'); return { opener: 'Menu' }; } },
  { id: 'worlds-add', title: 'Worlds page: Add world form', dialog: true, setup: async (page) => { await dismissAway(page); await menu(page, 'Saved worlds'); await clickText(page, /^Add world$/); return { opener: 'Menu' }; } },
  { id: 'worlds-add-error', title: 'Worlds page: Add world form after Save with nothing filled in', dialog: true, setup: async (page) => { await dismissAway(page); await menu(page, 'Saved worlds'); await clickText(page, /^Add world$/); await clickText(page, /^Save world$/); return { opener: 'Menu' }; } },
  { id: 'rules-step1', title: 'Announcement rules: the dialog opens on step 1 of the builder (no rules yet)', dialog: true, setup: async (page) => { await dismissAway(page); await page.evaluate(() => window.__h.runAccessibilityCommand('rules')); await sleep(600); return { opener: '' }; } },
  { id: 'rules-step2', title: 'Announcement rule builder, step 2', dialog: true, setup: async (page) => { await dismissAway(page); await page.evaluate(() => window.__h.runAccessibilityCommand('rules')); await sleep(600); await clickText(page, /^Next/); return { opener: '' }; } },
  { id: 'rules-step3', title: 'Announcement rule builder, step 3 (test and save)', dialog: true, setup: async (page) => { await dismissAway(page); await page.evaluate(() => window.__h.runAccessibilityCommand('rules')); await sleep(600); await clickText(page, /^Next/); await clickText(page, /^Next/); return { opener: '' }; } },
  { id: 'first-run', title: 'First launch: the question "A screen reader is running" over the standard window (mode still off)', query: '?first=1', dialog: true, standard: true, setup: async (page) => { await dismissAway(page); await page.evaluate(() => window.__h.stores.useA11y.getState().setAskOpen(true)); await sleep(900); return { opener: '' }; } },
  { id: 'help', title: 'Help (from the menu)', dialog: true, setup: async (page) => { await dismissAway(page); await menu(page, 'Help'); await sleep(800); return { opener: 'Menu' }; } },
  { id: 'history', title: 'History dialog', dialog: true, setup: async (page) => { await dismissAway(page); await activate(page, TOOLBAR('History'), 'button'); return { opener: TOOLBAR('History') }; } },
  { id: 'toast-error', title: 'An error message (toast) and an information message', setup: async (page) => { await dismissAway(page); await page.evaluate(() => { const u = window.__h.stores.useUi.getState(); u.toast('error', 'Could not reach moon.example.org: connection refused.'); u.toast('info', 'World list saved.'); }); await sleep(600); } },
  { id: 'flood-5000', title: 'A flood of 5,000 lines into the front world', setup: async (page) => { await dismissAway(page); await page.evaluate(() => window.__h.flood('Hogwarts MUSH', 5000)); await sleep(2500); } },
];
export { clickText, menu };
