# Screen-reader accessibility: general principles, a streaming-text client, and the plan for our client

Date: 2026-12-19. Read-only review (no code edited, nothing committed). Companion to `accessibility-research.md` and `accessibility-audit.md` in this folder. Scope: CLIENT side only; the website guide for game developers is a separate file (`screen-reader-friendly-games.md`).

Confidence tags: [H] primary page read this session; [M] secondary source, search summary, or a page that could not be fetched in full; [B] background knowledge, not verified; [inf] our inference; [code] read in the local source (path given). Web searches used generic terms only.

Paths: U = waypointmu-ui-common, D = waypointmu-ui-desktop, C = waypointmu-client, E = waypointmu (engine).

## How this report is organised

1. **PART 1: General principles and practical tips** for screen-reader-accessible applications (any desktop or web app), 80 sourced tips in 10 groups. This is the largest part and the justification for everything after it.
2. **PART 2: What that means for a streaming-text client** (a MUD/MUSH client is one case study next to terminals, chat apps, log viewers, IDE screen reader modes and accessible games).
3. **PART 3: The concrete plan for our client**: 3A whole-app classification, 3B the speech (output) filter, 3C the MTTS screen reader flag, then open questions and the summaries.

---

# PART 1: General principles and practical tips for screen-reader-accessible applications

### 1.1 The model in one page

- A screen reader does not read pixels. The operating system and the app build an **accessibility tree** (every element with a role, an accessible name, states, and sometimes values and text), and the screen reader reads and navigates that tree, and listens to **events** (focus moved, value changed, live announcement). On Windows the framework is UI Automation: it "provides programmatic access to most user interface (UI) elements on the desktop", exposes every element as a node in a tree with the desktop as the root, with a control type and **control patterns** for behaviour, and uses events for changes. [H: Microsoft, UI Automation Overview, https://learn.microsoft.com/en-us/dotnet/framework/ui-automation/ui-automation-overview , read 2026-12-19] macOS uses NSAccessibility; Linux uses AT-SPI [B/M: see 1.10].
- Web content in a web view is exposed through the engine's accessibility tree built from the DOM and ARIA, so for an app in a web view "normal web accessibility work applies" [research doc, NVDA guide H]. The UIA concept "Name" is the same idea as the HTML `alt` or button text: all map to one Name property. [H: UIA overview]
- The most important thing the tree needs is an **accessible name for every element**. [H: Microsoft Learn, Accessibility overview for Windows apps, https://learn.microsoft.com/en-us/windows/apps/design/accessibility/accessibility-overview , updated 2026-12-14]
- Accessibility is about people with disabilities **and** preference, work style and situation. Provide: keyboard and screen reader support, user customisation (font, zoom, colour, high contrast), and alternative or supplemental UI. [H: same Microsoft page]
- The screen reader is the third party in a three-party handshake (user, reader, app): the user sends keys to the reader, the reader passes them to the app, the app acts, and the reader reports what happened. Your job is to make the app's side of that handshake correct and explicit.

### 1.2 Practical tips (80, each with its source)

Source key: [H] primary page read 2026-12-19; [M] secondary source or search summary (page not read in full); [B] background knowledge, not verified; [inf] our inference from the sources (no direct source).

**A. Structure and semantics**
1. Give every element an accessible name; it is the most important information a screen reader needs. [H: Microsoft Learn, Accessibility overview for Windows apps]
2. Not all screen readers support all automation properties, so test each property you rely on with several readers. [H: same page]
3. Use native controls and native semantics first. [H: W3C APG "Read Me First", https://www.w3.org/WAI/ARIA/apg/practices/read-me-first/]
4. "No ARIA is better than bad ARIA": wrong ARIA misrepresents the interface to a screen reader user. [H: APG Read Me First]
5. A role is a promise: if you mark a `div` as a `button` you must add the keyboard behaviour users expect. [H: APG Read Me First]
6. Do not override native semantics with ARIA (a link given `role="menuitem"`, a `ul` given `role="navigation"`): it breaks the structure. [H: APG Read Me First]
7. Use the correct text element: using the wrong one exposes the wrong role and confuses assistive technology users. [H: Microsoft Learn, Accessibility overview]
8. Use real headings: 71.6% of surveyed screen reader users start with headings on a long page, 88.8% find heading levels useful. [H: WebAIM Screen Reader User Survey 10, https://webaim.org/projects/screenreadersurvey10/ , n=1,539]
9. Landmarks help but only 3.7% of respondents use them first (31.8% often): do not rely on landmarks alone for orientation. [H: WebAIM survey 10]
10. Do not use colour alone to carry meaning; combine icon and colour, or add text; pair visual alerts with sound. [H: Microsoft Learn, "Design for alternative UI"; Game Accessibility Guidelines "Ensure no essential information is conveyed by a fixed colour alone", https://gameaccessibilityguidelines.com/full-list/]
11. Content hosted in a surface the platform cannot see (for example DirectX hosted in XAML) "is not accessible" by default; you must give it its own automation peer or an alternative. [H: Microsoft Learn, Accessibility overview] Same for canvas and WebGL: provide a text equivalent.
12. Provide an alternative accessible UI that removes nonessential visuals and animation and simplifies interaction flows; Microsoft's own example swaps one control for another based on a user setting. [H: Microsoft Learn, "Design for alternative UI"] This is exactly the pattern of an Accessibility mode.

**B. Keyboard and focus**
13. Every function must be reachable by keyboard: "No functionality should only be accessed by mouse." [H: VS Code wiki, Accessibility Guidelines, https://github.com/microsoft/vscode/wiki/Accessibility-Guidelines]
14. For composite widgets use one tab stop and arrow keys inside, via roving tabindex or `aria-activedescendant`. [H: APG keyboard interface, https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/]
15. Do not reuse key combinations that assistive technology reserves: Caps Lock, Insert, Scroll Lock plus any key, and Ctrl+Option on macOS; also avoid modifier+Tab/Enter/Space/Escape OS conflicts. [H: APG keyboard interface]
16. Never rely on a shortcut alone: every shortcut target must also be reachable by standard navigation. [H: APG keyboard interface]
17. Keep focus visible and never let it drop to `body`; when a dialog closes or an item is deleted, move focus to a logical target. [H: APG keyboard interface]
18. Separate focus from selection (`aria-selected`). [H: APG keyboard interface]
19. Do not trap keyboard focus; Esc should release; return focus to the opener when a dialog closes; tell users about unusual exit keys. [H: WebAIM, Keyboard Accessibility, https://webaim.org/techniques/keyboard/]
20. Do not use positive `tabindex`; do not add `tabindex` to non-interactive elements; build the DOM in the order you want to tab. [H: WebAIM keyboard]
21. Provide a "skip to main content" style link and a clear structure to cut tabbing. [H: WebAIM keyboard]
22. Never remove outlines without a replacement; a 2px solid outline meets the minimum area, aim for 3:1 contrast; outlines (unlike background changes) survive forced-colours modes. [H: Sara Soueidan, focus indicators, https://www.sarasoueidan.com/blog/focus-indicators/]
23. Keep focused elements unobscured by sticky headers, footers or non-modal dialogs (WCAG 2.4.11, AA). [H: https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html]
24. Offer fast jumps between big regions: Slack made F6 move focus between sections with Tab inside each section, let Up arrow move from the message box to the message list, and made toolbars arrow-key navigable with Home and End. [M: Slack blog, "New accessibility features", Aug 2022, via search summary, https://slack.com/blog/news/slack-updates-accessible-equitable]
25. Give chat-style apps direct keys for "messages list", "latest message", "message box", "list of chats": Microsoft Teams documents Ctrl+M, Ctrl+J, Ctrl+R and Ctrl+L. [M: Microsoft Support, "Use a screen reader to chat in Microsoft Teams", via search summary]
26. Anti-pattern from user reports: in one popular chat app, navigation keys do not reach the message entry field and users fall back on "just start typing", and the message actions menu is hard to reach. Make typing from anywhere return to the input and make per-message actions keyboard reachable. [M: freeCodeCamp guide and a user thread via search summary; anecdotal]
27. In forms and dialogs use the least destructive control as initial focus for irreversible actions. [H: APG modal dialog, https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/]

**C. Announcements and live regions**
28. Create the live region before you change its content; assistive technology generally announces only dynamic changes; if you add the region with script, defer the first update to a later task. [H: MDN, Live regions, https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions]
29. Do not hide a live region (`hidden`, `aria-hidden`, `display:none`): it stopped announcing in every tested setup. [H: Adrian Roselli, https://adrianroselli.com/2026/01/live-region-support.html]
30. Use `role="log"` for chat, error and game logs and add a redundant `aria-live="polite"`; use `role="status"` with `aria-live="polite"` for status. [H: MDN live regions]
31. `role="alert"` content is announced even when injected; do not add `aria-live="assertive"` on top (double speaking in VoiceOver on iOS). [H: MDN live regions]
32. Alerts differ per reader (some prepend "alert", some interrupt and re-read, Orca does not announce it at all): keep them for rare, important messages. [H: Roselli, Jan 2026]
33. An alert must not move focus, should not disappear on its own, and should be infrequent (WCAG 2.2.3, 2.2.4). [H: APG alert pattern, https://www.w3.org/WAI/ARIA/apg/patterns/alert/]
34. `aria-live="assertive"` interrupts speech: use it sparingly for time-critical information. [H: MDN live regions]
35. `aria-atomic` defaults to false (only changed parts announced); with true the whole region is announced; without atomic a clock changing "17:33" to "17:34" may be heard as "34". [H: MDN live regions]
36. `aria-relevant` defaults to `additions text`; use `additions` only for append-only logs. [H: MDN live regions]
37. Live-region updates are read as plain text; do not rely on them to convey links, buttons or other semantics. [H: MDN live regions]
38. `timer` and `marquee` roles have implicit `aria-live="off"`: a ticking clock should not be a live region. [H: MDN live regions]
39. Do not rely on `aria-describedby` changes or `<output>` for announcements (Narrator on Edge never announced `<output>`, VoiceOver on macOS announced it twice). [H: Roselli]
40. Reader behaviours differ: JAWS announces polite regions at the first break, NVDA polite and assertive as polite, Narrator after the sentence, Orca after the first visual line, VoiceOver loses polite regions during read-all. Test the pairs you support. [H: Roselli]
41. Prefer announcing through focus movement; use alerts only when focus cannot carry the message. [H: VS Code wiki, Accessibility Guidelines]
42. macOS: `NSAccessibilityAnnouncementRequested` posts a string that VoiceOver speaks or brailles (nothing if VoiceOver is off); it must target a window; VoiceOver listens for announcements from the frontmost active window; use announcements minimally and as a last resort; consecutive announcements may skip. [M: Apple developer documentation title page (body unreadable); Apple accessibility-dev mailing list 2013-2017; Apple Developer Forums thread 709501, via search summaries]
43. Orca lets users override a region's politeness, jump to the most recent live region and review the last nine messages: so give your own message history instead of relying on the reader's. [H: https://help.gnome.org/orca/howto_live_regions.html]
44. `ariaNotify()` may help but "Baseline only means a feature is exposed not that it works as intended": feature-detect and keep a live-region fallback. [H: Roselli]

**D. Custom widgets (dialogs, menus, tabs, lists, trees, tables)**
45. Modal dialog: move focus inside on open; Tab and Shift+Tab cycle inside; Esc closes; on close return focus to the opener (or a logical element if it is gone); label with `aria-labelledby`/`aria-label`; include a visible close or cancel button; `aria-modal="true"` only if outside content is really blocked and obscured. [H: APG dialog (modal)]
46. Tabs: `tablist`/`tab`/`tabpanel`, `aria-selected`, `aria-controls`, panel `aria-labelledby`; Left/Right arrows move between tabs (Up/Down for vertical), Home/End optional; use manual activation (Space/Enter) unless the panel shows with no latency; give a tabpanel `tabindex="0"` if its first content is not focusable. [H: APG tabs pattern, https://www.w3.org/WAI/ARIA/apg/patterns/tabs/]
47. Interactive widgets that do not behave as expected rank #2 among problems reported by screen reader users; unclear links and buttons #3; content that changes unexpectedly #4; lack of keyboard accessibility #5. So follow the APG patterns exactly and never move focus or content by yourself. [H: WebAIM survey 10]
48. For custom controls implement or extend an automation peer/provider so the control reports the right class and behaviour, and validate by testing. [H: Microsoft Learn, Accessibility overview; Custom automation peers]
49. Controls should expose multiple patterns where they have multiple behaviours (a combo box has expand/collapse plus selection patterns). [H: UIA overview]
50. Provide a command finder (palette) as a combobox with `aria-activedescendant` rather than a list that only changes visual highlight. [inf: from APG keyboard interface + combobox pattern; the audit found our Quick Access lacks this]
51. Use real table/list/tree roles with headers (`scope`, captions) so readers can navigate by row and column. [B: APG table, grid patterns; not read this session]

**E. Text-heavy and streaming content**
52. Windows Terminal dispatches UIA events when cursor, text output or selection changes and sends a UIA notification for new output so the reader can speak it at once; the older console lacks an equivalent, so readers must diff the buffer themselves. [M: Microsoft Terminal docs and issues via search summary: https://github.com/microsoft/terminal/issues/13666 and doc/terminal-a11y-2023.md]
53. When a program redraws its whole output, the screen reader reads all of it again: append instead of redrawing. [M: terminal issue reports via search summary]
54. Microsoft's proposal for a VT sequence for screen reader control lets a command-line app pause, resume and announce a specific string, and notes that the reader resumes on any key press and that NVDA ignored UIA notifications unless a setting was enabled. Lesson: give users and scripts an explicit flush/announce control. [M: spec #13666 via search summary]
55. VS Code's **Accessible View** shows any content a reader cannot otherwise read well (terminal output, notifications, hovers, chat responses, debug console) in a plain read-by-line or by-character view, and in the terminal allows moving between commands. [H: https://code.visualstudio.com/docs/configure/accessibility/accessibility]
56. VS Code's **screen reader optimized mode** is detected automatically (`editor.accessibilitySupport` auto/on/off), shown with a status bar indicator, and switches off folding and the minimap. [H: same page]
57. A shell-integration prompt marker (OSC 133, or GA/EOR for telnet) lets a client or reader move command by command and hear success or failure; add severity words so colour is not the only carrier. [H: django-moo accessibility doc, https://django-moo.readthedocs.io/en/latest/how-to/accessibility.html]
58. A quiet mode that strips colour and ANSI escapes avoids "garbage" being spoken and helps scripts. [H: django-moo doc]
59. Do not auto-scroll away from what the user is reviewing: the central complaint in a long-running classic MUD client thread. [M: gammon.com.au/forum/threads/14343.html, read earlier]
60. Blank lines and repeated lines are handled badly by some readers/clients on Windows (NVDA repeats lines in one client where Narrator does not): do not emit empty announcements. [M: Mudlet wiki "Screen Readers" via search summary; page 403]
61. Chat apps load only a window of history (Teams loads the 20 newest messages by default and you navigate backward for older ones): a windowed, reviewable history is accepted practice. [M: Microsoft Support Teams pages via search summary]
62. Let users choose the order and content of per-message metadata that is announced (sender, time, status): Slack added this. [M: Slack blog, Aug 2022, via search summary]
63. Review commands matter: the Mudlet accessibility effort delivered line/word/letter review, selection, and a hotkey to move focus between input and output. [M: Mudlet issue 3342 and the 4.17 release note, see research doc]

**F. Dialogs and notifications**
64. Toasts: do not auto-dismiss important messages quickly; errors persist until acknowledged. [H: APG alert pattern: avoid disappearing alerts; inf for toasts]
65. Do not hijack focus for notifications; if you must interrupt use an alert dialog. [H: APG alert pattern]
66. Keep announcements short: assertive messages can cut other speech. [H: Roselli]
67. Put the most important information first in labels and announcements; separate details with commas. [H: VS Code wiki guidelines]

**G. Settings and customisation**
68. Support user customisation: font, zoom (magnification), colour and high-contrast settings; do not block high-contrast theme resources with hard-coded colours. [H: Microsoft Learn, Accessibility overview]
69. Respect system text and display scaling, especially for text-heavy UIs; start with a reasonable default size. [H: Microsoft Learn]
70. Contrast targets: 4.5:1 for text (7:1 recommended for high-contrast themes). [H: VS Code wiki guidelines]
71. Offer a verbosity setting per feature plus a help page describing the keys of the focused feature. [H: VS Code wiki guidelines]
72. VS Code **accessibility signals**: audio cues and spoken announcements as separate toggles per event, possibly automatic when a reader is attached, with commands to list and preview the signals; use audio only when focus and labels are not enough. [H: VS Code docs; VS Code wiki guidelines]
73. Game accessibility: separate volume or mutes for effects, speech and background; remappable controls; screen reader support including menus and installers; no essential information by sound alone. [H: https://gameaccessibilityguidelines.com/full-list/]
74. Auto-detect a screen reader only to adapt the UI; let the user override (VS Code auto/on/off; Electron: system assistive tech overrides the app preference). [H: VS Code docs; Electron accessibility doc, https://www.electronjs.org/docs/latest/tutorial/accessibility]

**H. Performance**
75. Chromium builds its browser-side accessibility tree only when it detects assistive technology (Windows probe with WM_GETOBJECT; macOS via `AXEnhancedUserInterface`); the cost is paid only when on. So performance with a reader running can differ from your normal tests: test with it on. [H: https://www.chromium.org/developers/design-documents/accessibility/]
76. UIA providers can raise events selectively depending on whether any client is listening, which improves performance. [H: UIA overview]
77. Batch announcement updates (for example 150-250 ms windows) and cap the DOM; this is our engineering inference, not a documented rule. [inf]
78. Virtualised lists expose only the rows that exist in the DOM, so a screen reader's own review cannot see the rest: provide a separate reviewable view of a bounded recent history. [inf; consistent with items 55 and 61]

**I. Testing**
79. Combine automated tests (axe, WAVE, Accessibility Insights) with manual testing and with disabled users; add assistive-technology testing to your audit before public beta. [H: GOV.UK Service Manual, https://www.gov.uk/service-manual/helping-people-to-use-your-service/testing-for-accessibility]
80. Treat verification as continuous engineering, not a final QA pass: run automated checks on every build and targeted manual validation for critical user journeys. [H: Microsoft Learn, Accessibility overview]
81. Test with several readers: 71.6% of desktop screen reader respondents use more than one (JAWS+Chrome 24.7%, NVDA+Chrome 21.3%; Windows 86.1%, Mac 9.6%, Linux 2.9%). [H: WebAIM survey 10]
82. Inspection tools: Accessibility Insights for Windows, Inspect and AccScope for the UIA tree; `chrome://accessibility` and Accessibility Inspector on macOS. [M: Microsoft docs via search summary; H: Chromium doc for chrome://accessibility]
83. New features should be tried with a screen reader to see whether they need an explanation (help text, verbosity). [H: VS Code wiki guidelines]
84. Test the packaged app with the reader started before the app and started after it, because accessibility may be enabled lazily. [inf from tip 75]

**J. Platform specifics**
85. **Windows / UIA**: elements, control types, patterns, events; a reader may support only some properties. [H: UIA overview; Microsoft Learn]
86. **Windows / WebView2**: a WebView2 app is read by NVDA as a web page (browse mode); an NVDA guide warns that app developers using WebView2 must follow web accessibility standards, that newer runtimes may not match an older reader, and that custom NVDA app modules named like the WebView2 process break NVDA's own support. Microsoft's own WebView2 documentation on host accessibility was not found in this research. [M/H: NVDA users list guide, 26 Dec 2025, https://groups.google.com/a/nvaccess.org/g/nvda-users/c/Pq9qw56miSQ]
87. **Chromium on Windows**: native UIA is on by default from Chrome 138. [M: developer.chrome.com "Native UI Automation for Windows in Chromium"; effect inside WebView2 unconfirmed]
88. **NVDA**: developers and add-on authors can write per-app modules; the NVDA developer guide's WebView2 example turns browse mode off by default for that app: keep your app correct in both browse and focus mode and do not tell users to toggle modes manually. [H: https://download.nvaccess.org/documentation/developerGuide.html]
89. **macOS / NSAccessibility / WKWebView**: VoiceOver reads the web accessibility tree from WKWebView like Safari; native menus are fully accessible; announcements are fragile (tip 42). Apple's AppKit accessibility pages could not be read. [M/B]
90. **Linux / AT-SPI / Orca**: WebKitGTK builds its accessibility tree in web content processes and exposes it over AT-SPI; Orca treats live regions as polite after the first visual line; users can override politeness. Orca's own README for application developers was not read. Evidence for Linux is the thinnest: test it. [M: GNOME blogs and WebKit bug 240517 via earlier research; H: Roselli and Orca help]
91. **Electron/Chromium**: Electron turns accessibility on automatically when it detects a reader, offers `app.setAccessibilitySupportEnabled()` for an app preference, and third-party tools can set `AXManualAccessibility` on macOS. `--force-renderer-accessibility` and `chrome://accessibility` help testing. [H: Electron doc; Chromium doc]
92. **Wails apps** (our case): the page runs in WebView2 / WKWebView / WebKitGTK; no Wails-specific accessibility source was found, so every platform claim above must be confirmed by running the real app with each reader. [gap]

### 1.3 Common mistakes (what screen reader users report most)

- From the WebAIM survey 10, ranked problems: CAPTCHA; interactive widgets that do not behave as expected; unclear link or button purpose; content that changes unexpectedly; lack of keyboard accessibility; missing/improper alt text; complex forms; missing/improper headings. [H: https://webaim.org/projects/screenreadersurvey10/]
- Others seen in the sources: a ticking live region (tip 38), hidden live regions (29), replacing the whole region content on each update (35), `role=alert` for ordinary messages (31-33), traps and lost focus (17-19), removed focus outlines (22), colour-only meaning (10), redrawing instead of appending (53), re-reading everything after a refresh (53), hard-to-reach per-item actions (26), announcements that depend on one reader's quirks (40).

### 1.4 How the research was limited

Pages that could not be read (403/404/DNS or body empty): Apple AppKit accessibility and `announcementRequested` pages (title only), Microsoft UIA notification event page, Windows Terminal accessibility page, WebView2 accessibility docs (none found), Mudlet wiki "Screen Readers" (403), Achaea forum thread (404), community guide site (DNS), Orca developer README (not fetched), a11ysupport.io, JAWS scripting docs, Qt/GTK guides, Emacspeak/Speakup/brltty, specific articles by Leonie Watson, Heydon Pickering (index only), Marcy Sutton, Deque. Where I rely on a search summary the tip says [M].

---

# PART 2: What that means for a streaming-text client

A MUD/MUSH client is a **streaming log, an input line and a few dialogs**. Comparable products show the same problems:
- **Terminals** (Windows Terminal): new output arrives continuously; the reader must learn what changed (tips 52-54); redraws are re-read (53).
- **Chat apps** (Slack, Teams, Discord): fast jumps between regions, a message list, a message box, windowed history, announced metadata (24-26, 61-62).
- **Log/trace viewers and IDE terminals** (VS Code): an Accessible View, screen reader mode, verbosity and signals (55-56, 71-72).
- **Accessible games**: sound as information, separate volumes, remappable keys, no colour-only meaning (73).

From Part 1 follow these rules for our client (each is realised in Part 3):
1. **Append, never redraw.** The live region and review list only grow at the end (28, 36, 53).
2. **Two surfaces**: a visual output and a bounded, non-virtualised, read-only review view of recent history (55, 61, 78). Never rely on the virtualised DOM.
3. **The announcer is a single, central, persistent live region** (28, 29, 30) with a fixed, short phrasing (66, 67) and batching (77); `assertive` only for rare events (34).
4. **No clocks or counters in live regions** (38); status changes announced only on transition.
5. **Focus model**: the input is home; typing anywhere returns to it (26); Tab leaves it (19); fast keys to input, output review, world tabs, command finder (24, 25).
6. **Own history, own commands**: repeat last N, read prompt, raw line, copy, timestamp on request (43, 62, 63) because readers differ (40).
7. **Flood control and a flush key** (54): the user or a script can stop and clear speech.
8. **Filter decoration for speech, not for display** (58, 12): clean view plus raw view.
9. **Sound as information, not decoration**: earcons with per-event toggles and separate volume (72, 73).
10. **Accessibility mode is an alternative, simpler UI** (12) with an auto/on/off model and a visible indicator (56, 74): do not mount graphical widgets, provide text equivalents (11).
11. **Dialogs, tabs, menus follow APG patterns exactly** (45, 46, 47).
12. **Test with real readers, with the app started before and after the reader, and with a blind tester** (79-84).

---

# PART 3: The concrete plan for our client

Parts 3A (whole-app classification) and 3B (speech filter) follow, then 3C (MTTS flag). Each classification is justified by the numbered tips above where relevant.

## PART 3A: whole-app classification for Accessibility mode

### A.0 How to read the table

Class codes: **K** keep as is; **F** keep but fix for screen readers; **S** simplify in accessibility mode; **O** off (not mounted) in accessibility mode; **T** transform (replace with a text/speech equivalent).
Effort: S (under a day), M (days), L (a week or more). Priority: 1 do first, 2 next, 3 later.
"Not mounted" means the component is not rendered at all, so it cannot be tabbed into or announced. The user can still turn each back on from the Accessibility preferences ("Show visual extras").

Principle for every row: a blind player wants (1) fast reliable speech of game text, (2) quick re-reading, (3) a short predictable keyboard path, (4) no surprise sound or focus movement, (5) every optional feature still reachable but never in the way. Anything whose only purpose is visual layout (docking, arranging, themes, graphics) is off by default in the mode but kept reachable.

### A.1 Screens, chrome and the play loop

| Feature / screen (source) | Class | What to do, and why (blind player view) | Effort / Pri |
|---|---|---|---|
| Output pane, virtualised log (`U components/output/OutputPane.tsx`) | T | Keep for sighted display, but the screen reader must never depend on it: add the review pane and append-only live region (Phase 1 worker). Virtualised DOM means NVDA/JAWS browse mode sees about 50-100 rows [audit O1]. | L / 1 |
| LiveRegion (`output/LiveRegion.tsx`) | F | Append-only per-line children, no truncation, no dedupe of identical text, flood summary (audit P1.2). Feed it from the speech filter (Part 3B), not the raw line. | M / 1 |
| Review pane (new) | T | Non-virtualised, read-only list of the last N lines with per-line commands; raw/clean toggle (B.9). The Mush Reader "notepad" idea without the accidental-edit flaw. | L / 1 |
| Input line (`input/InputLine.tsx`, `lib/keymap.ts`) | F | Tab must leave the input, Esc must not wipe text, history recall announced with position, prompt tied via `aria-describedby` (audit I1-I4). | S-M / 1 |
| Type-to-input redirect | F | Printable key in the review pane returns focus to the input and inserts the character (VIPMud behaviour reported by the tester). | S / 1 |
| Multi-line "editor" mode of the input | S | Hide the toggle by default; keep Shift+Enter documented. | S / 2 |
| Emoji picker and `:shortcode:` popup (`input/EmojiPicker.tsx`, `lib/emoji.ts`) | O (picker) / F (popup) | Picker is mouse-first; do not mount. The shortcode popup already uses combobox/listbox correctly; keep, announce "N suggestions" once. | S / 3 |
| Speech to text microphone (`input/SpeechConsent.tsx`, E `app/engine/speech.go`, build tag `wpmu_speech`) | K | Dictation helps some blind and motor-impaired players. Keep; label the consent dialog; announce listening state; never auto-on. Speech-to-text only: there is no text-to-speech in the app [audit section 6]. | S / 3 |
| Status bar (`statusbar/StatusBar.tsx`) | F | Remove the per-second tick from any live region; silent clock plus transition-only announcer (audit P1.1). | S / 1 |
| Header, menu bar, window controls (`D chrome/DesktopHeader.tsx`, `menu/MenuBar.tsx`, `window/WindowControls.tsx`) | F | On Windows/Linux the frameless integrated title bar is custom; in the mode default to the system frame (audit P2.10). Keep web menu roles. macOS native NSMenu: keep. | S / 2 |
| World tabs (`tabs/TabBar.tsx`, `TabMenu.tsx`) | F | Roving tabindex, arrows, tabpanel, state and unread count in the accessible name, switching announces the world (audit P2.3). | S-M / 2 |
| Ended/Reconnect banners (`tabs/EndedBanner.tsx`, `EndedNote.tsx`, `reconnect.ts`) | F | Announce once "Disconnected from NAME"; offer a one-key reconnect. | S / 2 |
| Toasts (`App.tsx` ~137) | F | Errors persist until dismissed, announced once; no 6 s auto-dismiss of important items (APG alert: avoid auto-disappearing [H]). | S / 2 |
| Busy indicator (`busy/BusyIndicator.tsx`) | K | Already has an sr-only polite announcer; announce start/end only. | S / 3 |
| Quick Access palette (`D chrome/QuickPalette.tsx`, Cmd/Ctrl+K) | F (and promote) | The main "command finder" in this mode (worlds, tabs, package menu items, commands). Needs combobox + activedescendant + trap + restore (audit P2.4). Highest-value dialog to get right. | S / 1 |
| Dialog base (`dialogs/Dialog.tsx`) | F | `inert` on the rest of the app, focus restore to opener or input, keyboard resize (audit P2.5). | S / 2 |
| ErrorBoundary | K | Error text `role=alert` once. | S / 3 |
| Skip links, landmarks | F | Add "Skip to output review", "Skip to world tabs" (audit P2.6). | S / 2 |
| Window title (`document.title`, Wails `WindowSetTitle`) | F | "WORLD, connected, 3 unread" so window switching announces state (audit P2.8). | S / 2 |

### A.2 Worlds, connections, remote

| Feature (source) | Class | What / why | Effort / Pri |
|---|---|---|---|
| World Manager (`dialogs/WorldManager.tsx`, `RelayGroups.tsx`, E `world_resolve.go`, `worldcmds.go`) | S + F | Many fields (charset, TLS, packages, relay groups, game type). In the mode show a short "Connect / Add / Edit name, host, port, login" view first, "More settings" collapsed; real table or listbox roles. | M / 2 |
| New Connection / Quick Connect (`dialogs/QuickConnect.tsx`, Cmd/Ctrl+N) | K + F | Small form; verify labels, Enter submits, focus goes to the new tab's input, "Connected to NAME" announced. | S / 1 |
| Connection Settings (`SessionSettings.tsx`) | S | Show the three common items, rest behind "More". | S / 3 |
| TLS prompt, login (`TlsPrompt.tsx`, `PasswordInput.tsx`) | K | Already labelled. Trust prompts read the certificate summary in plain text, default on the safe choice. | S / 2 |
| Away dialog (`AwayDialog.tsx`) | K | Label check only. | S / 3 |
| Remote attach, relays, Suspend/Resume, Tailscale (`C internal/app/app_attach.go`, `app_relays.go`, `D remote/RemoteControl.tsx`, E `relays.go`) | K | Plumbing. Keep reachable; state as text ("Attached to relay NAME"), announced; no visual-only status dots. | S / 3 |
| Reconnect (E `reconnect.go`) | K | Optional spoken/sound "reconnected" cue. | S / 3 |

### A.3 Output, history, search, copy

| Feature | Class | What / why | Effort / Pri |
|---|---|---|---|
| Scrollback ring (20000 lines; `U state/buffer.ts`, E `output.go`) | K | Never "fills up"; good against the Mush Reader complaint. Review pane windows over it. | - |
| `--More--` / pause on scroll (`lib/pause.ts`, `more.ts`) | F | Do not auto-pause when the review pane is used; announce pause/resume (audit P1.6). Offer "never pause" in the mode. | S / 1 |
| Search bar (`search/SearchBar.tsx`, Ctrl+F) | F | Results go to the review pane ("3 matches"); next/previous speaks the matched line with context. | M / 2 |
| History browser (`history/HistoryBrowser.tsx`, `HistoryList.tsx`) | F | Listbox, Enter inserts; same search over scrolled output (A.7). | S / 2 |
| Persistent scrollback / logs (E design 23) | K | Add "Open log folder" and "copy last N lines". | S / 3 |
| Timestamps toggle | F | Currently `aria-hidden` [audit O7]. Provide "speak timestamp on request" and optional prefix. | S / 2 |
| Wide-line wrapping (`lib/widelines.ts`) | S | One logical line = one announcement (join soft-wrapped pieces). | S / 3 |
| Box drawing renderer (`lib/boxdraw.ts`, `StyledRuns.tsx`) | T | Visual substitution is harmless; the speech filter strips box characters from speech. | via Part 3B |
| Linkify / MXP link runs (`lib/linkify.ts`, `lib/mxplinks.ts`) | T | "List links in recent output" command (listbox, Enter activates). Hover-only titles are unreachable [audit O9]. | M / 2 |
| Images/pictures (`PictureRun.tsx`, `lib/pictures.ts`, E `media/picture`) | S | Speak `alt` if present, else "image", once per line; do not decode large images in the mode unless asked. | S / 2 |
| Colour/ANSI | T | Keep rendering; optional "colour words" in speech (B.6). | M / 2 |
| Upload / file drop (`upload/*`) | K | Keyboard path via the file manager; label check. | S / 3 |

### A.4 Macros, triggers, scripting, packages

| Feature | Class | What / why | Effort / Pri |
|---|---|---|---|
| TinyFugue interpreter: /def, /trig, /gag, /hilite, /sub, /bind, /repeat (E `lang/tf`, gtfparser) | K, expose | These ARE the accessibility power tools (macros, mute, triggers). Keep; add friendly front ends (an "Accessibility rules" page that writes them) and speech/sound actions. [B] for the exact TF command set; confirm in `lang/tf/commands.go`. | M / 1 |
| Lua/JS scripting and `wpmu.*` (E `lang/lua`, `lang/js`; `prefs/scripting.tsx`) | K | `wpmu.line.gag/replace/text`, `wpmu.media.play`, `wpmu.clipboard.set`, `wpmu.gmcp.get`, `wpmu.timer.*` exist [code: E docs/guide grep]. Add `wpmu.a11y.speak(text, opts)` / `wpmu.line.a11y{mute=...}` (B.8). | M / 2 |
| Mudlet compatibility mode (`D mudlet/MudletLayer.tsx`, E `lang/lua/mudlet`) | S | Mudlet packages draw GUI labels/consoles with no accessible tree. In the mode mount only the main-console equivalents; surface package output via the normal pipeline; warn when a package draws UI. Scripts keep running. | M / 3 |
| Script Log (`ScriptLogDialog.tsx`) | K | Plain list; label; announce error count. | S / 3 |
| Packages, Package Manager, versions, permissions (`PackageDialogs.tsx`, `PackageSettings.tsx`, `PermissionPrompt.tsx`, `WorldPackagesSection.tsx`) | F | Tables lack `scope`/caption [audit F5]; permission prompts read what is asked in one sentence, default deny. | S-M / 2 |
| Libraries dialog, Extensions prefs | K | Labels only. | S / 3 |
| Widget Manager, user widgets, region editor (`widgets/*`, `D widgets/WidgetSpace.tsx`, `RegionEditor.tsx`) | O (visual) / T | A grid of draggable widgets is a visual layout. Do not mount WidgetSpace; offer text versions of the data sources widgets show (vitals, room, inventory, chat) via the "status" commands (A.7). Widget Manager stays reachable, flagged "visual". | M / 2 |
| Package menu items (`menu/worldMenus.ts`, E `menus.go`) | K | Already in Quick Access. | - |

### A.5 MXP/Pueblo, GMCP+, graphics, sound

| Feature | Class | What / why | Effort / Pri |
|---|---|---|---|
| MXP/Pueblo (E `mxp.go`, `line/pueblo.go`, `net/proto/mxp`) | S | Keep parsing (tags never show as text); speak text and link labels only; filter removes tag leftovers. Menus/gauges become text on request. | S / 2 |
| GMCP/MSDP data (E `gmcp/*`, `wpmu.gmcp.get`) | T | The key client-side asset: structured vitals/room/chat can be spoken or read on demand without parsing ASCII. Build the "status" commands on it. | M / 1 |
| GMCP+ presentation: layouts, views, textport (E `gplus/*`, `U gplus/*`, `Viewscreen.tsx`, `LayoutPanel.tsx`) | O + T | View roles are `vitals, room, map, inventory, chat, group, status, other` [code: E gplus/summary.go]. In the mode do not mount the dock or viewscreen; map each role to a text provider read by commands/review. `<textport/>` (the player's own output and input) is the only screen. | L / 2 |
| Viewscreen, 3D scene, particles, gfx (`U gfx/*`, `model/scene3d.tsx`, `ModelWindows.tsx`, `GfxHost.tsx`) | O | Pure visuals; not mounted (also saves CPU). One-line description if the package supplies alt text. | S / 2 |
| Layout/arrangement, docking, panel windows (`model/dock.ts`, `PanelMenu.tsx`, `D model/panelWindow.tsx`; View menu Next/Previous Panel, Arrange Panel) | O | Arranging is a mouse activity. Keep Next/Previous Panel keys, drop Arrange. | S / 3 |
| Sound: sound engine, categories, recipes, bell (`U audio/engine.ts`, E `media/cue.go`, prefs "Sound & media", `soundMute.ts`, `SoundButtons.tsx`) | F | Engine exists: categories, master volume, per-world mute, 16 voices, bell, synthesised recipes. Sound is information for a blind player, so keep it ON, add a separate "speech cue" category (ambience down, earcons up), add client-owned earcons (A.7). No auto music at connect in the mode. | M / 1 |
| Maps (GMCP room data, package maps) | T | Text alternative: room name, exits on request; map pane not mounted. | M / 2 |

### A.6 Files, editors, developer, help, updates, preferences

| Feature | Class | What / why | Effort / Pri |
|---|---|---|---|
| File Manager, Workbench, Object Editor (`U files/*`, `D files/FileManagerScreen.tsx`, `screens/objectEditor.ts`, CodeMirror) | O by default; F later | Owner: CodeMirror is not an accessibility target. In the mode these are not in the default menus or Quick Access unless "Show developer tools" is on. If opened, they still work; apply audit F1-F5 later; consider a plain textarea editor. | M / 3 |
| DevTools (`D devtools/*`, Ctrl+Alt+I) | O | Dense developer panel; not mounted; shortcut disabled (AltGr collision, audit I7). | S / 3 |
| Bug report (`BugReportDialog.tsx`, `ScreenshotEditor.tsx`) | S | Screenshot editor off; the form stays. | S / 2 |
| Diagnostics, Diag log, Safe Mode | K | Text; add "Copy diagnostics". | S / 3 |
| Updates (`prefs/Updates.tsx`, E `appupdate.go`) | F | Announce "Update available" once; never steal focus; progress as text at 10% steps. | S / 2 |
| About, Brand, themes (`AboutDialog.tsx`, `brand/*`, `themes/*`) | O (brand art) / K | Decorative art unmounted/`aria-hidden`. Keep high-contrast themes; add forced-colours CSS (audit P2.9). | S / 2 |
| Preferences (`SettingsDialog.tsx`, 12 tabs: General, Appearance, Display, Input & editor, Connection, Sound & media, Scripting, Packages, Extensions, Security, Accessibility, Advanced) | S | In the mode open on "Accessibility", show a simple subset first (General, Input, Sound, Accessibility, Connection) with "All settings" for the rest. Search box exists. | S / 2 |
| Help browser (`help/*`, `/help`) | K + F | Topic tree and search work for readers if headings are right (71.6% of readers start with headings [H: WebAIM survey 10]). Add an "Accessibility" topic with the key list. | S / 1 |
| `/accessibility` command | new | `/accessibility on|off|status|keys|verbosity|mtts auto|always|never`. | S / 1 |

### A.7 Features that help blind players and are MISSING (or partial)

Present today: nothing speaks without the opt-in live region; sound engine exists; TF/Lua triggers exist; history browser exists; clipboard API exists.

| Missing feature | Proposal | Effort / Pri |
|---|---|---|
| Per-line earcons | Rule action `sound` per pattern; ~10 built-in synthesised recipes (tell, page, hit-you, hit-them, error, connect, disconnect, new-mail, prompt-ready). Recipes in `audio/engine.ts` need no asset files. VS Code ships separate sound and spoken-announcement toggles per event plus a "list signal sounds" command [H]. | M / 1 |
| Configurable speech by category | Classify each line: channel/say, page/tell, combat, system, room, prompt, other. Per category: speak / speak with prefix / sound only / silent (kept in review). Detection by user rules; by GMCP `Comm.Channel.Text` if the game sends it. | M / 1 |
| Timestamps on request | Key: speak time of the current review line; setting: prefix spoken lines. | S / 2 |
| Repeat last N lines | Keys: last line, last 5, last N, all new since I last looked; interruptible. | S / 1 |
| Read current room / prompt | `/room` or hotkey: last room block (GMCP `Room.Info` first, else block detector B.5); `/prompt`: last prompt line. | M / 1 |
| Line-numbered review | Lines exposed as "N: text"; go to line N; jump to previous/next prompt or marker. | M / 2 |
| History search of output | Search in review pane with next/previous speaking the line. | S-M / 2 |
| Hotkeys/macros for common commands | "Quick keys" page: F-keys/Alt+digits to look, exits, inventory, score; writes TF `/bind`. Avoid Insert/CapsLock/Ctrl+Option [H: APG]. | S / 2 |
| Mute / gag | One key on the review pane's current line creates a per-world speech-mute rule; "unmute last". | S / 1 |
| Triggers that speak/play sounds | `speak` and `sound` rule actions; `wpmu.a11y.speak/sound` for scripts. | M / 1 |
| Spoken status/vitals on request | Hotkey speaks "HP 120 of 150, mana 40 of 60, exits n e" from GMCP `Char.Vitals`/`Room.Info` when sent, else from the user's prompt pattern. | M / 1 |
| Accessible alternatives to panels | Maps, vitals, inventory, group, chat as text commands/lists (A.5). | M / 2 |
| Copy last output | Keys: copy line, last N lines, last block (`wpmu.clipboard.set` exists). | S / 1 |
| Quick world switching with announcement | Alt+1-9 exists; add "NAME, connected, 3 unread" and "next world with activity". | S / 1 |
| Notifications for pages in other worlds | Optional earcon plus one-line announcement when a page/tell matches in a background world; OS toast the reader speaks (not found in code [audit section 6]). | M / 2 |
| Silence / interrupt | Key to stop current speech and clear the queue (clear live-region children). | S / 1 |
| Verbosity presets | Minimal / Normal / Everything. VS Code has `accessibility.verbosity` settings [H: wiki; DeepWiki M]. | S-M / 2 |
| "Raw line" command | Read the original line (B.9). | S / 1 |
| Prompt-end handling | If the game sends GA/EOR, treat as end of block, flush the filter. | S / 2 |

### A.8 Prioritised recommendation list

**Do first**
1. Mode switch, first-run offer, `/accessibility`; an OS screen reader detection only OFFERS the mode (open question 1).
2. Append-only live region fed through a filter hook (pass-through first), flood protection, flush key.
3. Review pane with line commands: previous/next/first/last, repeat last N, copy line/block, raw line, timestamp on request.
4. Focus rules: type-to-input, Tab leaves input, Esc never destroys text, focus restored after dialogs, input focused after every command.
5. Silence the status bar tick; transition-only announcer for connect/disconnect/pause/unread.
6. Quick Access as a proper combobox.
7. Spoken status on request from GMCP (vitals, room), `/room`, `/prompt`.
8. Speech-mute and a minimal rule set (ignore/speak/sound per pattern); Part 3B tier-0 rules on by default.
9. Tell games about the screen reader through MTTS bit 64 (Part 3C), automatic in the mode with an auto/always/never override.
10. Do not mount docks, widgets, viewscreen, gfx, DevTools in the mode.

**Do next**
- Earcon pack, per-category speech, verbosity presets.
- Tabs, dialog `inert`, landmarks, window title, forced-colours CSS, system title bar default.
- Simple World Manager and Preferences; Help "Accessibility" topic; plain-sentence permission prompts.
- Link list; spoken search; background-world page notifications.
- Rules UI with test pane, import/export (B.10).
- Automated tests: jsx-a11y lint, axe tests, live-region contract tests (audit section 7).

**Later**
- Text alternatives for GMCP+ views (map, inventory, group) beyond basics; Mudlet package GUI fallback.
- Optional direct speech layer (Prism/NVDA controller/VoiceOver announcements) [research 3.1].
- File Manager/Object Editor accessibility, plain-text editor mode, accessible diff.
- Rules pack sharing per game; learning from "noise/useful" feedback.

---

## PART 3B: the screen-reader speech filter

### B.1 Goals and non-goals

Goals: make what the screen reader (and braille) receives shorter and clearer by removing decoration and summarising structure, while the raw buffer and normal display are untouched and the original text is always one key away.

Non-goals: rewriting game text for meaning, translating, or "understanding" prose. No network, no ML. Deterministic function of the line (and a few neighbouring lines), plus user rules.

Principle ("never lose information"): the filter produces a **speech form** and a **review form** of each line and never replaces the stored line. Defaults remove only characters that carry no information. Stronger behaviour (summaries, colour words, table reformatting) is opt-in.

### B.2 Where it runs

```
engine -> line events -> ui buffer (raw, unchanged; U/src/state/buffer.ts)
                      |-> OutputPane (normal display, unchanged)
                      |-> speechFilter(line, ctx) -> FilteredLine { speak, review, kind, flags }
                                                   |-> LiveRegion (append-only announcer)  [speak]
                                                   |-> ReviewPane (clean view by default, raw toggle) [review]
                                                   |-> earcon/sound actions
```

- UI layer (TypeScript, ui-common), on plain text and run list of each line, after the engine's own triggers (a TF `/gag` already removed gagged lines; B.8 covers the opposite case).
- Pure functions: `filterLine(line, state, config) -> {out, state}`; tests are table driven; same code runs in headless tests.
- Two outputs: `speak` (may be empty or shorter, e.g. a map summary) and `review` (usually identical, keeps all lines).
- The review pane has a **raw/clean toggle** and a **"read raw line"** command that sends the stored raw text to the announcer. Raw is read from the existing ring; no copy.

### B.3 Pipeline stages

Each stage is a small pure function with id, tier (0 default on, 1 recommended, 2 opt-in), confidence, and a documentation string used by the Settings UI.

1. **Normalise**: runs model to text, NFC, tabs and runs of 2+ spaces inside the line become a separator marker (kept for the table detector), trim trailing spaces, drop control characters except `\n`.
2. **Line classify** (one O(n) pass): counts of letters/digits (L), whitespace, ASCII punctuation (P), box/block characters U+2500-U+259F (B), other symbols/emoji (E). Features: `letterRatio`, `maxRun`, `isAllDecoration`, `leadingBorder`, `trailingBorder`, `pipeCount`, `columnGapCount`, `endsWithColon`, `numberedItem`.
3. **Line rules**: tier 0, then 1, then 2; first match wins within a tier unless a rule says `continue`.
4. **Block detectors** (multi-line, bounded look-behind): table, ASCII art/map, room block, numbered list. Buffer at most K lines (default 40) or 150 ms. A prompt, GA/EOR, or a line with `letterRatio > 0.5` after at least two decoration lines ends the block.
5. **Repeat collapse**: identical consecutive speak strings.
6. **User rules** (per world; B.10): `ignore`/`speak`/`sound` rules take precedence over built-ins so the player can always override.
7. **Verbosity gate and category routing**: speak / sound only / silent.

Every stage appends rule ids to a small `trace` array. A "why was this changed" command prints the trace for the current line (also the failure-mode safety net).

### B.4 Built-in rule set (precise rules and examples)

All examples are invented. "Decoration characters" (DC) = ASCII `= - * ~ # _ + . : ^ " ' ` / \ | < > ( ) [ ] { }` in runs, plus U+2500-U+257F (box drawing), U+2580-U+259F (blocks), U+2800-U+28FF (braille art), U+25A0-U+25FF (geometric shapes) in runs. Letters and digits are never DC.

**Tier 0 (default on): remove only unambiguous decoration**

| ID | Rule | Before | After (speak) |
|---|---|---|---|
| T0-1 | A line of only DC and spaces (letterRatio 0) is silent (review shows `[divider]` in clean mode). | `==============================` | (silent) |
| T0-2 | Inside a line, a run of 4+ identical DC characters becomes a comma boundary (nothing at the edge). | `Name ---- Level ---- Class` | `Name, Level, Class` |
| T0-3 | Strip leading/trailing border runs of a line with letters when the removed part has no letter/digit. | `***** Welcome to Foo *****` | `Welcome to Foo` |
| T0-4 | Banner with title in brackets: `^[DC]{2,}\s*[<\[({]?\s*(.+?)\s*[>\])}]?\s*[DC]{2,}$` | `=====< Inventory >=====` | `Inventory` |
| T0-5 | Strip box/pipe borders of table and box rows (a `\|` or `│` at line start/end or between spaces). | `\| Sword   \| 12 \|` | `Sword, 12` |
| T0-6 | Border-only table lines: `^\+[-=+]+\+$`, `^[╔╗╚╝╠╣╦╩╬═─│┌┐└┘├┤┬┴┼]+$`. | `+------+----+` | (silent) |
| T0-7 | Whitespace: tabs/runs of 2+ spaces between words become a comma pause only when the line shows an alignment pattern (3+ tokens with equal gaps); else one space. | `HP:   120/150     MP:  40/60` | `HP: 120/150, MP: 40/60` |
| T0-8 | Remove invisible/format characters: ZWSP, ZWJ, BOM, variation selectors, bidi marks, soft hyphen. | `Hel\u200blo` | `Hello` |
| T0-9 | Spinner frames: lines of only `\| / - \` or repeated `.`/`..`/`...` frames. | `\|` `/` `-` `\` | (silent) |
| T0-10 | Raw markup leftovers: unparsed `<SAMP>`, `</SAMP>`, `<A>`, `<B>`, `<COLOR ...>` dropped keeping inner text; `&lt;` `&gt;` `&amp;` decoded. | `<SAMP>Exits: n, e</SAMP>` | `Exits: n, e` |
| T0-11 | Empty/whitespace-only lines are not announced and add no blank live-region children (blank lines are reported badly by NVDA on some Mudlet builds [M]). One blank line in review as a paragraph break. | `` | (silent) |
| T0-12 | `--More--`, `[Press ENTER]` become "more" once and drive the pause announcer. | `--More--` | `more` |

**Tier 1 (recommended; on after the first-run question "Simplify decoration, tables and maps?")**

| ID | Rule | Before | After |
|---|---|---|---|
| T1-1 | Table rows to "cell, cell, cell": 2+ cells separated by 2+ spaces, tabs or pipes, with a neighbour of the same cell count. | `Sword    12    5g` | `Sword, 12, 5g` |
| T1-2 | Table with detected header (header row then a border or `---- ---- ----` underline, then 2+ rows of equal count): header spoken once, then `column value` pairs (Normal) or values only (Minimal). | `Item  Qty  Price` / `----  ---  -----` / `Sword  12  5g` | `Columns: Item, Qty, Price.` then `Item Sword, Qty 12, Price 5g` |
| T1-3 | Progress/gauge bars `[#####-----]`, `[====>   ]`, `▓▓▓▓░░░░`: compute fill ratio, speak percent unless a number is adjacent. | `HP [########--] 80%` / `HP [#######---]` | `HP 80%` / `HP 70%` |
| T1-4 | Consecutive identical speak strings: first normally; 2nd..Nth held 300 ms and replaced by one summary. | `You hit the rat.` x5 | `You hit the rat.` then `previous line, 4 more times` |
| T1-5 | 8+ consecutive numbered lines (`N.`, `N)`, `[N]`, increasing by 1): speak count and first three; rest in review. | `1. Foo` ... `47. Zed` | `47 items, 1 to 47. First: Foo. Second: Bar. Third: Baz. Review to read all.` |
| T1-6 | Same, when a header like "N unread" is adjacent: header first. | `47 unread` + numbered lines | `47 unread (1 to 47)` |
| T1-7 | Emoji/symbols to short names (~150 common); unknown emoji "emoji" once per run; emoticons `:)` `;)` `<3` to `smile`, `wink`, `heart`. | `You win! 🎉` / `;)` | `You win! party popper` / `wink` |
| T1-8 | Arrows `->` `=>` `<-` and U+2190-U+21FF to `to`/`from`; leading bullets `*` `-` `•` nothing (Minimal) or `bullet` (Normal). | `-> north door` | `to north door` |
| T1-9 | Exit legends (`[Exits: n s e]`, `Obvious exits: n, s`) with abbreviations expanded, only inside recognised exit lines. | `[Exits: n s u]` | `Exits: north, south, up` |
| T1-10 | Alternating rulers (`-=-=-=-`, period <= 3) treated as DC runs. | `-=-=-=-=-` | (silent) |

**Tier 2 (opt-in, per world)**

| ID | Rule | Notes |
|---|---|---|
| T2-1 | Colour semantics: short word prefix for user-mapped colours (e.g. bright red `danger`, green `good`, yellow `warning`, a channel colour the channel name). | `You are hit for 12.` (red) -> `danger: You are hit for 12.` |
| T2-2 | ASCII map/art block collapse (B.5). | |
| T2-3 | Room block summariser: name and exits only in Minimal, whole description in Normal. | GMCP first |
| T2-4 | Timestamp prefix `HH:MM`. | |
| T2-5 | Important word first: `[Gossip] Bob: hi` -> `Gossip, Bob: hi`. Pure reordering, nothing dropped. | cf. VS Code: "put the most important information first" [H] |
| T2-6 | Number grouping: `HP: 120/150` -> `HP 120 of 150`. | |
| T2-7 | Combat burst summariser (bursts above a rate collapse to one line per second; all lines stay in review). | high risk of losing nuance; user must confirm |

### B.5 Detection

Per-line classifier (always on) with confidences in [0,1]:
- `decoration`: `letterRatio < 0.05` and `len >= 3` (0.95); or `maxRun >= 4` with any letters separate from the run (0.9).
- `bannerTitle`: T0-4 matches and title `letterRatio >= 0.5` (0.9).
- `tableRow`: 2+ cells and same cell count as a neighbour (0.7 with one neighbour, 0.9 with two, 0.95 with a header rule).
- `numbered`: `^\s*(\d{1,4})[.)\]:]\s+\S`.
- Rules act only above their minimum confidence; below it the line passes unchanged (when unsure, speak the line).

Multi-line block detectors:
- **ASCII art/map**: 3+ consecutive lines with mean `symbolRatio = (P+B+E)/nonspace >= 0.6`, mean `letterRatio <= 0.25`, similar widths (stdev <= 25% of mean) or a repeating character set (`# . + @ ~ ^`). Output `map, 9 lines, review to read`; lines go to review as a `[map]` block. A following legend (`# = wall`) is spoken. Prefer GMCP room data when present.
- **Box/table block**: from a corner (`+`, `┌`, `╔`) to the closing corner: strip borders, apply T1-1/T1-2.
- **Room block**: first line matches the user's room-name pattern or GMCP `Room.Info`; ends at the exits line or prompt.
- **Numbered runs**: T1-5.

Learning from feedback (simple): review pane keys "noise" and "useful". "noise" creates a per-world `ignore` rule from the line's template (digits to `#`, runs collapsed), listed for editing/deleting; "useful" adds an allow rule that beats built-ins for that template. No statistics, no model: explicit, visible, reversible (open question 5).

### B.6 Colour semantics

ANSI colour is lost to a reader. Optional T2-1: per-world table `colour -> word` (default empty). The runs model already carries colour (`StyledRuns.tsx`). Announce per line or per leading run only, only for mapped colours. Colour names are not shown in review unless "show colours" is on.

### B.7 Repeat and flood handling

- Identical speak strings within 2 s: hold, then `previous line, N times` (T1-4). Distinct lines are never merged.
- Above 30 lines/s sustained for 1 s: **summary mode**: at most one summary per 500 ms (`N new lines` plus the last line); skipped lines marked in review. The raw ring is never touched. Flush key available.
- Speech queue cap (characters); drop oldest unspoken lines with a spoken "N lines skipped, review to read" (audit P1.2).
- Numbers are initial guesses to tune with the tester.

### B.8 Interplay with the engine's triggers, gags and substitutions

- TF `/gag`, `/hilite`, `/sub` and Lua/JS `wpmu.line.gag/replace` act in the engine's line pipeline (order TF, Lua, JS; `Context.Gagged()` reports an earlier gag) [code: E trigger/README.md]. A gagged line never reaches the window, so the filter never sees it: right for a gag meant for everyone.
- A **speech mute** is different: the player wants the line in display, log and review, but silent. Hence a separate mute, not another gag. Mudlet/MUSHclient users hit the equivalent problem: omitting a line then re-adding it can make the reader read it twice, and "omit from output" triggers needed workarounds to route text to the reader [M: gammon.com.au threads via search summary].
- Reuse, do not duplicate: add one annotation to line events: `line.a11y = { mute?, speak?, sound?, category?, priority? }`, set by TF (a new `/a11y`-style command; syntax is the interpreter owners' decision), Lua/JS (`wpmu.line.a11y{...}`). The UI filter honours it as the highest-priority rule. Existing triggers can drive speech with no second regex engine; the rules UI is a friendly writer of such triggers or of UI-side rules (B.10).
- Dialects: UI-side rules use JavaScript RegExp, TF its own; a rules pack states its dialect.

### B.9 Raw/clean toggle and review commands

- Review shows **clean** text in the mode; a toggle flips to **raw** (remembered per world).
- "Read raw line" announces the stored raw line.
- "Why was this changed" announces rule ids and descriptions ("T0-4 banner title").
- "Filter off for this line / this world / globally" are commands and in Quick Access, with remappable hotkeys avoiding reserved screen reader keys.
- Misfire handling: if the player presses "raw" within 2 s of speech 3 times for the same rule, offer after the session: "Rule T1-2 was overridden 3 times. Turn it off?".

### B.10 User-defined rules, test pane, sharing

Rule record (JSON, per world or global):

```
{ id, name, enabled, scope: "world:NAME" | "all",
  match: { regex, flags, category?, colour?, maxLines? },
  action: "ignore" | "speak" | "replace" | "sound" | "category",
  replace?: "template with $1", speak?: "text", sound?: "recipe-id|file",
  priority: number, comment }
```

- Actions: `ignore` silent in speech (still in display/review); `speak` speak this text instead; `replace` regex replace in speech form; `sound` earcon (optionally also speak); `category` route.
- **Test pane**: textarea of sample lines (last 20 lines or pasted generic text); per line the speech output and rule trace; invalid regex gives a spoken error; a rule that matches every line cannot be saved.
- **Import/export**: `.json` "rules pack" (name, game, version, dialect, rules), shareable per game. A pack is data only (no code); `sound` refers only to built-in recipes or an allow-listed sounds folder; import shows a summary ("12 rules, 3 play sounds").
- Stored with the other prefs (`prefs/model.ts`, `prefs/features.ts`) so per-world override works like other settings.
- Safety: user regexes run only on lines up to 2000 characters, with a lint for nested quantifiers (catastrophic backtracking must never freeze the UI).

### B.11 Performance budget

- Targets (not measured results): at least 5,000 lines/s with default rules; p99 under 50 microseconds per ordinary line via a fast path (one loop counting character classes and checking `maxRun`; no regex when `maxRun < 4` and no border characters).
- Regexes compiled once; user rules bucketed by literal prefix/keyword.
- Block detectors: at most 40 lines and 150 ms.
- Batch aligned with the live-region commit (150-250 ms, audit P1.2); if a batch exceeds 8 ms the rest goes through tier 0 only and a diagnostics counter increments.
- Add a benchmark over a 100,000 line corpus in `U/tests`; do not quote numbers until measured.

### B.12 Failure modes and safeguards

- Raw always available (toggle, raw line command).
- Tier 0 never deletes a letter or digit (B.14).
- Misfire fallback: a rule exception, over-budget, or an empty speak for a line with `letterRatio > 0.3` not covered by an `ignore` falls back to unfiltered text and logs once.
- Block detectors self-correct: if `letterRatio` rises above 0.35 mid-block, flush as individual lines.
- Quick off commands (line/world/global) in Quick Access and hotkeys.
- No line is held more than 150 ms by a block detector; prompt or GA/EOR flushes at once.
- No dependency on the engine for correctness.

### B.13 Settings UI and defaults

Accessibility prefs tab, section "Speech filter":
- Master: Off / Basic / Recommended (Basic until the first-run question; Recommended if accepted).
- Checkboxes per group: dividers and borders (T0, on); tables as "cell, cell" (T1-1/2); bars as percentages (T1-3); repeated lines (T1-4); numbered lists (T1-5/6); emoji names (T1-7); expand exits (T1-9); maps as one announcement (T2-2); colour words with mapping editor (T2-1); timestamps (T2-4).
- Verbosity: Minimal / Normal / Everything.
- Per-world overrides, "Test rules" pane, rules pack import/export, "Reset to defaults".
- Plain checkboxes/selects with real labels, no slider-only controls.
- Conservative default: tier 0 only on first launch of the mode; the first-run question explains tier 1 in one sentence.

### B.14 Test strategy

- **Corpus**: `U/testdata/a11y/corpus/*.txt`, invented generic samples with expected-output siblings: dividers, banners, boxes, tables with/without headers, ASCII maps, progress bars, exit legends, repeats, numbered lists, emoji, spinner frames, markup leftovers, tab-aligned columns, wide Unicode, mixed scripts. No real game text.
- **Golden tests**: line by line and block mode, per tier and verbosity.
- **Property tests** (e.g. fast-check): (1) with tier 0, every alphanumeric token of the input appears in the speak output in order (rules with explicit replacements T0-7/T0-10/T0-12 excepted and listed); (2) idempotence of letters/digits under repeated filtering; (3) output never contains a run of 4+ identical DC characters; (4) no line with `letterRatio >= 0.5` is silenced by tier 0; (5) stored raw equals input; (6) soft throughput check on 100k random lines.
- **Fuzz**: very long lines, only combining marks, RTL, lone surrogates.
- **Manual**: scripted flood (500 lines/s for 10 s), identical lines, a map, a table, with NVDA, JAWS, Narrator, VoiceOver, Orca (as in the audit's verification steps).
- A tester-run "speech log" export (what the filter changed) to tune rules.

### B.15 Where to implement (recommendation)

Recommend **ui-common TypeScript** (`U/src/a11y/speechFilter/`, pure functions, no DOM) as the single implementation. It must see the same line model as the display and review pane (runs, colours, timestamps); the announcer and review pane live there; tests are cheap in vitest; raw is already there. The Go engine contributes only: (a) the optional `line.a11y` annotation from scripts, (b) the MTTS/MNES flag (Part 3C), (c) GMCP data to the UI. A Go twin would duplicate rules and drift. If a headless client later needs it, share the rule table as JSON data, not code.

### B.16 Prior art (what the community does, what to avoid)

| Source | What it shows | Conf. |
|---|---|---|
| Avalon help "reader" (https://www.avalon-rpg.com/help/pages/reader , read 2026-12-19) | Players use `ANSI OFF`, a customised prompt, combat text reduction (`BRIEF`, `CONCENTRATE`), short list commands, and a community MUSHclient sound pack for combat. Shows blind players want short, structured, on-demand information. | H |
| Achaea forum, `CONFIG SCREENREADER ON` (https://forums.achaea.com/discussion/comment/326561 ; 404 on fetch, search summary 2026-12-19) | A game mode that removes text decorations. | M |
| Mudlet manual "Screen Readers" (https://wiki.mudlet.org/w/Screen_Readers ; 403, search summary) | ASCII art on start screens a minor problem; `mudlet access on`, third-party Reader package; Windows blank-line and repeated-line problems; warns that auto-detecting visually impaired players can fingerprint them. | M |
| Mudlet 4.17 post and issue #3342 (see research doc) | Review commands (line/word/letter), hotkey to switch focus between input and output. | M |
| Django-MOO accessibility doc (https://django-moo.readthedocs.io/en/latest/how-to/accessibility.html , read 2026-12-19) | Quiet mode strips colour/ANSI; severity text prefixes (`[ERROR]`, `[WARN]`) so colour is not the only carrier; GA/EOR as the prompt-end signal; line-oriented output, no full-screen pagers; OSC 133 prompt markers. | H |
| MUSHclient forum (https://gammon.com.au/forum/threads/14343.html read earlier; threads 5922, 11920 via search summaries 2026-12-19) | Screen reader callback receives colour-stripped lines; omit-from-output triggers can cause re-reads; users route unwanted lines to another window. | M |
| Aardwolf client package "Text Substitution (sub and gag)" (https://github.com/fiendish/aardwolfclientpackage/wiki/Text-Substitution-(sub-and-gag) , search summary) | `#gag`/`#sub` as the standard user tool for removing noise. | M |
| Community guides (moremoremud.pages.dev, unreachable; search summary) | Triggers that delete matching lines from the speech buffer but keep them in the log; sounds for events. | M |
| TinTin++ (local `/Users/rock/mush/clients/tintin`) | `CONFIG_FLAG_SCREENREADER`, reflected in MTTS bit 64 (`src/telopt_client.c:665`) and in some drawing behaviour (`show.c:502`, `draw.c:1953`). | code |
| BlightMud (local `/Users/rock/mush/clients/blightmud`) | `--reader-mode` / `READER_MODE` setting, exposed to scripts (`lib.rs:203-207`, `:416`), optional TTS build. | code |

What to avoid: editing or re-inserting lines after they were sent to the reader (re-reads, lost review position); silent blanket gagging of anything symbol-heavy (a row of `*` may be a game's only warning); unconfigurable behaviour; making "clean" the only view.

Unverified/gaps: no authoritative blind-gamer survey of filter rules was found; thresholds in B.4/B.5 are our design values to tune with the tester; no source on how popular MUD plugins classify ASCII maps (our heuristic is our own).

---


## PART 3C: telling the game about the screen reader (MTTS)

### C.1 The MTTS screen reader bit (verified)

- The MUD Terminal Type Standard defines bit **64 = "SCREEN READER": "Client is using a screen reader."** [H: https://tintin.mudhalla.net/protocols/mtts/ , read 2026-12-19]. Full bits: 1 ANSI, 2 VT100, 4 UTF-8, 8 256 COLORS, 16 MOUSE TRACKING, 32 OSC COLOR PALETTE, 64 SCREEN READER, 128 PROXY, 256 TRUECOLOR, 512 MNES, 1024 MSLP, 2048 SSL.
- Mechanism [H, same page]: on the **third** TTYPE SEND request the client replies `MTTS <n>` where n is the sum of the supported bits as decimal ASCII (example on the page: ANSI + UTF-8 + 256 colours = `MTTS 13`). The bit set is a capability report, not a request; what a game does with it is up to the game. Caveat: a game may change its output when it sees the bit (shorter, no art, plainer tables). This is the intended effect, and the owner wants it.
- MNES (MUD New-Environ Standard) carries the same number in the NEW-ENVIRON variable `MTTS` [code: `E net/proto/newenv/newenv.go:25,54`, `Names` includes `MTTS`, `Values` uses `ttype.Bits(e)`]; the MNES spec text itself was not re-fetched [B].
- **Current engine behaviour** [code]:
  - `E net/proto/ttype/ttype.go:22-35` defines `Screen = 64` among the MTTS constants.
  - `Bits()` (`:52-66`) starts from `ANSI | VT100` and adds `UTF8`, `Color256`, `TrueColor`, `SSL` from `EnvInfo`; it never sets `Screen`.
  - `EnvInfo` (`E net/telnet/telnet.go:157-183`) has no screen reader field; there is also `Extra map[string]string`.
  - `Replies()` (`:69-78`) answers `TINYFUGUE`, terminal name, `MTTS <bits>`, `WPMU`.
  - Relays/hosts: `E net/proto/ttype/ceiling.go` answers TTYPE/MTTS once per host as a ceiling over its displays (`CapsCeiling`, `CapsGUI`...), so the bit must also be handled there (below).
  - Because MTTS is part of connect-time negotiation, a change takes effect on the next connection.

### C.2 How it should be controlled

Proposal (matches the owner's wish: automatic while Accessibility mode is on, with an override):

- Setting: **Accessibility > "Tell games I use a screen reader (MTTS)"**: `Auto` (default), `Always`, `Never`.
  - **Auto**: send bit 64 exactly while Accessibility mode is on.
  - **Always**: send it even when the mode is off (a player who uses their reader with the standard UI).
  - **Never**: never send it (privacy, or a game that misbehaves with it).
- Per-world override with the same three values (World Manager "More settings"), default "use the global value". Slash command `/accessibility mtts auto|always|never` and `/accessibility status` printing the current value and what was last sent to each connected world.
- Wiring: add `ScreenReader bool` to `telnet.EnvInfo`; `ttype.Bits()` ORs `Screen` (64) when true, so both the TTYPE cycle and the MNES `MTTS` variable carry it automatically. The window setting reaches the Go side with the existing prefs flow that already feeds `EnvInfo` (charset, TLS, colour depth).
- Timing: evaluated at connect (including reconnect). If the mode or setting changes while connected, the value cannot change in the already finished TTYPE cycle; the UI says so once ("Takes effect on the next connection") and offers "Reconnect now". A server may re-ask TTYPE; the answer uses the current value (cheap to support because `Bits` reads the current env).
- Relays and attached displays: with the ceiling logic one host answers for all attached displays, so the host's own setting decides for the connection; do not let one display's mode silently change what another display's player sends. State this in the World Manager text for relay hosts.
- Transparency: show the current value in Connection Settings ("Telling game: screen reader yes/no") and in the diagnostics log of the TTYPE reply.
- Effort: S (EnvInfo field, `Bits`, test in `ttype_test.go`) + S (setting, per-world override, `/accessibility mtts`). Priority: do first.
- Tests: `Bits` with and without the flag equals 64 difference; third TTYPE reply contains `MTTS <n>` with bit 64 set; MNES `MTTS` equals the same; ceiling path.


## Open questions for the owner (max 5)

1. **Auto-switch or ask?** When an OS screen reader is detected at first run, only offer the mode ("We detected a screen reader, switch?") and never switch silently? Recommended: offer only, default "Yes", remembered.
2. **Rule engine location:** OK that the speech filter and user rules live in the UI (TypeScript) with only a small `line.a11y` annotation in the engine, rather than extending TF triggers/gags with speech actions? (Recommended in B.8/B.15.)
3. **Editor in the mode:** For the Object Editor/Workbench if a blind builder opens them: plain textarea editor instead of CodeMirror, or just keep them hidden and fix labels later? (You said builders are not the target; confirm.)
4. **Learning feedback:** Do you want the "noise / useful" keys (creating visible per-world rules), or only explicit rule editing and shared rules packs?
5. **MTTS on relays:** For a relay host with several attached displays, should the host's screen reader setting decide for everyone (recommended), or the first attached display?

---

### Part 1: 8 bullets (general principles)
1. Screen readers consume an accessibility tree (role, accessible name, state, value) plus events; the accessible name of every element is the most important thing to supply (UIA, Microsoft Learn).
2. Use native semantics; "no ARIA is better than bad ARIA"; a role is a promise of keyboard behaviour (APG).
3. Follow APG patterns exactly for dialogs, tabs, comboboxes, menus: widgets that do not behave as expected are the #2 problem screen reader users report (WebAIM survey).
4. Focus: one tab stop per composite, never lose focus to `body`, visible outlines, no traps, return focus to the opener, avoid keys readers reserve (Insert, Caps Lock, Ctrl+Option).
5. Live regions: create them early, never hide them, `log` for streams, `alert` sparingly, no ticking clocks, short messages, and expect different behaviour in NVDA, JAWS, Narrator, VoiceOver, Orca (Roselli, MDN).
6. Provide an alternative simpler UI rather than a pile of toggles (Microsoft), with auto/on/off detection and a visible indicator (VS Code), and verbosity and sound/announcement signals (VS Code).
7. Performance: Chromium builds its accessibility tree only when a reader is detected; test with it on, started before and after the app.
8. Test continuously with several real readers and with blind users; platform evidence for WebView2, WKWebView and WebKitGTK is thin, so verify in the real app.

### Part 2: 5 bullets (streaming-text client)
1. Append only; never redraw; a bounded non-virtualised review view of recent history; windowed history is normal (Teams, terminals).
2. One persistent announcer, batched, with flood summaries and a flush key; no clocks or counters in live regions.
3. The input is home: type-to-input from anywhere, Tab leaves, fast keys to input, review, tabs, command finder (Slack/Teams shortcuts; Discord anti-pattern).
4. Own history and review commands (repeat last N, read prompt, raw line, copy, timestamps) because readers differ and Orca-style review is not universal.
5. Clean view for speech, raw view one key away; sound as optional information with separate volume (Game Accessibility Guidelines).

## Final summary

### Part 3A: 12 recommendations
1. Make Accessibility mode a real switch: offered on first run and via `/accessibility`; mount only the play loop (output, review, input, status, tabs, Quick Access); do not mount docks, widgets, viewscreen/3D/gfx, DevTools, brand art.
2. Replace the screen reader's dependence on the virtualised output with an append-only live region plus a non-virtualised review pane with line commands.
3. Fix focus: type-to-input, Tab leaves the input, Esc never wipes text, focus restored after dialogs, input focused after every command.
4. Silence the ticking status bar; announce only transitions (connect, disconnect, pause, unread).
5. Make Quick Access a proper combobox and the command finder; add `/accessibility`, `/room`, `/prompt`, `/status`.
6. Add the missing blind-player tools: repeat last N lines, read prompt/room/vitals on request (from GMCP), copy line/block, timestamps on request, silence/flush.
7. Speech-mute (not a gag) and triggers/rules with `speak`/`sound` actions, with a friendly rules UI that reuses the TF/Lua engine for power users.
8. Earcons and per-category speech (channels, pages, combat, system) with verbosity presets and a separate speech-cue volume.
9. Simplify World Manager and Preferences (short view first, "More" for the rest); plain-sentence package permission prompts.
10. Text alternatives for graphical panels (maps, vitals, inventory, group) driven by GMCP/GMCP+ roles; Mudlet GUI packages degrade to console output.
11. Keep File Manager/Workbench/Object Editor/DevTools out of the default mode but reachable; apply audit fixes later.
12. Add an automated a11y safety net (jsx-a11y lint, axe tests, live-region contract test) and manual tests with NVDA, JAWS, Narrator, VoiceOver, Orca.

### Part 3B: 12 design points
1. A pure TypeScript speech filter in ui-common sits between the line buffer and the announcer/review pane; the raw buffer and display are never altered.
2. Pipeline: normalise, per-line classify, tiered line rules, bounded multi-line block detectors, repeat collapse, user rules, verbosity routing.
3. Tier 0 (default) removes only unambiguous decoration: dividers, 4+ symbol runs, border characters, banner frames (`=====< Title >=====` becomes `Title`), invisible characters, spinner frames, markup leftovers.
4. Tier 1 (recommended after one question): table rows to "cell, cell" or "column value" with detected headers, bars to percentages, repeats to "previous line, N times", numbered ranges to "47 unread (1 to 47)", emoji names, exit expansion.
5. Tier 2 (opt-in): colour words, ASCII map summary ("map, N lines, review to read"), room summaries, timestamps, combat summaries.
6. Detection uses cheap per-line features with confidences and acts only above a threshold; below it the line is spoken unchanged; maps use symbol/letter ratio over 3+ lines; GMCP data is preferred when present.
7. Raw is always one key away: raw/clean toggle, "read raw line", "why was this changed", per-line/world/global off commands, fallback to unfiltered text on rule error.
8. No second regex engine: a `line.a11y` annotation lets TF/Lua/JS triggers drive speech; a speech-mute is separate from a gag so lines stay in display and log.
9. User rules per world (ignore, speak, replace, sound, category) with a test pane, rules pack import/export per game, and "noise/useful" keys that write visible rules.
10. Performance: fast path for ordinary lines, precompiled regexes, 40-line/150 ms block bound, flood summary above 30 lines/s; targets to be measured.
11. Conservative defaults; settings on the Accessibility tab with plain checkboxes, verbosity presets, per-world overrides.
12. Tests: invented generic corpus with golden files, property tests (alphanumeric tokens preserved by tier 0, idempotence, raw equals input), fuzz, and manual flood tests with the readers.

### Part 3C: 8 points
1. MTTS bit 64 = SCREEN READER is verified on the MTTS spec page; it is sent in the third TTYPE reply as `MTTS <sum>` and mirrored in NEW-ENVIRON `MTTS`.
2. Engine today: `ttype.go` defines `Screen = 64` but `Bits()` never sets it and `EnvInfo` has no field; fix is a bool on `EnvInfo` plus one OR in `Bits()`, which feeds both TTYPE and MNES.
3. Control: setting "Tell games I use a screen reader" with Auto (on exactly while Accessibility mode is on, default) / Always / Never, plus a per-world override and `/accessibility mtts ...`.
4. A game may change its output on seeing the bit; that is the intended effect. Takes effect at connect; changes mid-session need a reconnect, which the UI offers.
5. Relay/ceiling path (`ceiling.go`) answers TTYPE once per host, so the host's setting decides; document it.
6. Show the current value in Connection Settings and diagnostics so the player can see what was sent.
7. VS Code prior art to borrow: auto/on/off screen reader mode with an indicator, an Accessible View (our review pane), separate sound and spoken cues with a "list signals" command, verbosity settings.
8. The sourced practical tips live in Part 1 (92 items, 10 groups); VS Code prior art (screen reader mode, Accessible View, signals, verbosity) is borrowed in 3A/3B.
