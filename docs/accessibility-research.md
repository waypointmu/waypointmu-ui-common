# Screen reader accessibility for a desktop MUD/MUSH client: research report

Date of research: 2026-12-19. Method: web search plus page fetches. Where a page could not be fetched (some Mudlet wiki and Patreon pages returned HTTP 403), the claim rests on search-result summaries and is marked lower confidence.

Confidence tags: [H] read on a primary page this session; [M] seen in a secondary source or search summary only; [B] from background knowledge, NOT verified this session (treat as a lead, check before building on it).

## Executive summary

1. The client is a web page inside an OS web view. On Windows, NVDA reads WebView2 apps as if they were web pages (browse mode), so normal web accessibility work applies. [H: NVDA users-list guide, Dec 2025]
2. The accessible output pane should be a named `role="log"` region. `log` defaults to polite announcements, only the added text is read, and new items go at the end. [H: MDN]
3. Live regions are a base layer, not a guarantee. Behaviour differs between NVDA, JAWS, Narrator, Orca and VoiceOver, and VoiceOver can lose content from polite regions. [H: Adrian Roselli, Jan 2026; he did NOT test `role="log"` or flooding]
4. An optional "direct speech" layer is worth planning: it is how VIPMud-style and MUSHclient-plugin setups work (NVDA controller DLL, Tolk, SAPI). Prism (MPL-2.0, C API) is the newest cross-platform library, but it has no Go binding listed. [H: Prism wiki, NVDA readme, Tolk repo]
5. Reproduce the behaviour the blind tester praised: typing while the output pane has focus should move focus to the input and insert the character. This is plain keyboard handling and can be built in the UI. [Design inference, no source needed]
6. The output pane must be read-only but still reviewable by cursor. Avoid an editable text area (the MUSHReader complaint). Use a read-only focusable container with a line-based keyboard review model. [Design inference from the feedback]
7. Cap the DOM (virtualise or trim) but keep a separate, searchable history so the screen reader never "fills up". Trimming a log is explicitly compatible with how `role="log"` works (new items append at the end). [M/inference]
8. CodeMirror 6 does not trap Tab by default; Escape then Tab leaves the editor. It gives the content area `role="textbox"` with no accessible name, so set one. [H: CodeMirror docs; M: Mozilla bug summary]
9. Test with NVDA (free) first, then JAWS (time-limited demo), Narrator, VoiceOver, Orca. WebAIM Survey 11 (2025) has JAWS 69.2% and NVDA 59.3% of respondents using them. Survey 10 (2024) had NVDA 65.6% and JAWS 60.5%. Support both. [M]
10. Linux is the weakest platform for evidence: nothing found on how Wails/WebKitGTK exposes a UI to Orca. Treat Linux as "must be tested" not "assumed to work". [gap]

## 1. Screen reader architectures and accessibility APIs

### 1.1 The "three person handshake"
The tester's model is right. The user presses keys; the screen reader (the assistive technology, AT) is the one reading keys and, in browse mode, the content; the app exposes an accessibility tree (a structured description of every control and text block: name, role, state). The app does not "speak"; it describes itself and the AT speaks. Our client only needs to expose a correct tree and well-behaved focus and updates.

### 1.2 Windows
- Chromium-based web content (which includes WebView2) is exposed to NVDA's browse mode through IAccessible2, while other parts of the UI use UIA (UI Automation, Microsoft's modern accessibility API). [M: NVDA users thread "NVDA advanced settings and chromium based browsers"]
- From Chrome 138, Chromium on Windows enables native UIA by default (a Chromium change; the effect inside WebView2 is not confirmed here). [M: developer.chrome.com "Native UI Automation for Windows in Chromium"]
- WebView2 apps: NVDA treats them as web pages. Ctrl+NVDA+F1 shows developer info; `msedgewebview2.exe` as the UI process means WebView2. NVDA+Space toggles browse and focus mode. Do not tell users to toggle manually: an experienced user advises NVDA usually switches by itself and a manual toggle can leave the app stuck until restart. [H: NVDA users-list guide, 26 Dec 2025, https://groups.google.com/a/nvaccess.org/g/nvda-users/c/Pq9qw56miSQ]
- Browse mode (also called virtual buffer; the screen reader builds its own copy of the page, lets arrow keys read it, and sends letter keys to itself as navigation commands) versus focus mode (keys go to the app) is the root of "my keystrokes do nothing / do something odd". Controls that normally switch the screen reader into focus mode are editable text fields, combo boxes, and elements with widget roles such as `application`, `grid`, `tree`, `menu`. [B: general NVDA/JAWS behaviour; verify with NVDA User Guide]
- Narrator uses "Scan mode" as its browse-mode counterpart. [H: WebAIM Narrator article, https://webaim.org/articles/narrator/]
- Microsoft's UIA has a notification event for apps to ask the AT to speak text. [B: `UiaRaiseNotificationEvent`; not needed from a web view, where ARIA live regions map to it; not verified]

### 1.3 macOS
- Apple documents `NSAccessibility.Notification.announcementRequested`: posts an announcement string (userInfo key `announcement`, optional `priority`) that VoiceOver speaks or brailles; does nothing if VoiceOver is off. Apple's Swift API on macOS 14+ is `AccessibilityNotification.Announcement`. [H/M: developer.apple.com pages via search]
- Old Apple mailing-list threads report VoiceOver only listens to announcements on the frontmost window, so posting must target the window. [M: lists.apple.com 2013-2015; a VoiceOver engineer said to use announcements sparingly]
- Inside WKWebView, VoiceOver reads the web accessibility tree like Safari. We found no macOS-specific WKWebView/VoiceOver problem report; the only hit was an iOS thread. [gap]
- Safari/VoiceOver: aria-live polite regions are not announced during "read all" and content may be lost; assertive regions interrupt speech. [H: Adrian Roselli, 14 Jan 2026, https://adrianroselli.com/2026/01/live-region-support.html]
- VoiceOver rotor (navigate by headings, links, etc.): relies on proper semantics; not researched in depth. [gap]

### 1.4 Linux
- Linux uses AT-SPI (the accessibility bus) and Orca. WebKitGTK builds its accessibility tree inside web-content processes and bridges it. [M: GNOME discourse "An accessibility update"]
- A 2022 WebKit bug reports Orca going silent for WebKitGTK apps due to a missing AT-SPI collection interface; resolution not checked. [M: https://bugs.webkit.org/show_bug.cgi?id=240517]
- Orca "waits for the end of the first visual line" for polite live regions; Orca does not announce `role="alert"` at all in Roselli's tests. [H: Roselli 2026]
- Nothing found about Wails on Linux and screen readers. [gap]

### 1.5 Fast-appending text
- Polite live regions queue; the screen reader speaks them when idle. Roselli's tests show the exact timing differs: NVDA/JAWS announce at the first break, Narrator after the first sentence, Orca after the first line. [H]
- Roselli's post does not test `role="log"` or flooding. a11ysupport.io rates `log` role support as partial (62 of 66 tests) but the table could not be read. [M]
- Patrick Lauke's live-region test page lists screen reader/browser pairs; Safari with VoiceOver on macOS only announced `role="alert"` in one result row. [M: https://patrickhlauke.github.io/aria/tests/live-regions/results.html; extract incomplete, re-read before citing]
- Real-world report: a web audio-game developer saw VoiceOver play a repeated "ding" with live regions and moved to Web Speech API for some output. [M: AppleVis forum "PlayAural"]
- Gammon's MUSHclient thread shows the user-side problem: auto-scrolling output moves the review position and fast text scrolls past before it can be read. [H: https://gammon.com.au/forum/threads/14343.html]

## 2. Streaming-log UI best practices

### 2.1 What the standards say
- `role="log"`: implicit `aria-live="polite"`, `aria-atomic="false"` (only changes announced), needs an accessible name, new info added only at the end. Examples given: chat, game logs, error logs. [H: https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/log_role]
- WCAG 2.2 SC 4.1.3 Status Messages (AA): status messages must be exposed via role or properties so AT can speak them without moving focus; the Understanding doc lists `log` for process progress/sequential updates and warns against `role="alert"`/assertive for unimportant content. [H: https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html]
- `ariaNotify()`: queues an announcement string without needing a DOM change; `priority: "normal"` (queued, like polite) or `"high"` (interrupts, like assertive); usually only the last call is spoken, so combine messages; live regions take priority over it. MDN marks it "Baseline 2026, newly available" but other sources disagree on Chrome/Safari support. Use feature detection and a live-region fallback; a GitHub polyfill exists. [H: MDN https://developer.mozilla.org/docs/Web/API/Element/ariaNotify; M: caniuse / web-features explorer]

### 2.2 Recommended design (our inference; test with real users)
1. Two separate things: a visible, scrollable, reviewable output pane, and an announcer.
2. The announcer is either (a) the output pane itself as `role="log"`, or (b) a visually hidden polite live region fed with batched text. Choosing (b) keeps colour/formatting markup out of what is spoken and lets us batch. Offer a setting: "Speak new text: via screen reader live region / off (I use my own scripts)". Many experienced users want their own control.
3. Batch: collect lines for roughly 50-150 ms and write them as one DOM update so the AT receives one change instead of hundreds. (Timings are our guess; tune with testers.)
4. Never use `assertive` for ordinary game text. Reserve it, optionally, for user-chosen alerts (e.g. tells, low health trigger).
5. Keep the log DOM small (trim oldest nodes) but keep a separate history store for review, search and copy. Do not virtualise by swapping nodes the user is currently reviewing.
6. Do not repaint existing lines (re-rendering old text can be re-announced or move the review cursor). Append only.
7. Strip or neutralise ANSI/box-drawing/ASCII art for the spoken stream; provide a setting for symbol and punctuation verbosity, and a "screen reader mode" in the client.
8. Do not auto-scroll if the user is reviewing older lines (the MUSHclient complaint). Offer "pause output while reviewing" and a clear way to resume.
9. Keyboard commands for review (customisable): previous/next line, read last N lines, first/last line, copy line, copy last N lines, jump to previous prompt, search history. Provide these as app shortcuts that work from the input box so nothing requires leaving it.
10. Return to input: any printable keypress while the output pane has focus moves focus to the input and inserts that character; Escape also returns to input. This matches the behaviour the tester likes in VIPMud. [Source for behaviour: tester feedback; implementation is our design]
11. Output pane: read-only container, `tabindex="0"` or `-1` as chosen, no `contenteditable`, no text area. Browse-mode users can arrow through it; focus-mode users get app review keys.

### 2.3 Unknowns to test
- Exact NVDA/JAWS/Narrator/VoiceOver behaviour of `role="log"` at hundreds of lines per second. No source found; this is the single most important experiment.
- Whether trimming old DOM nodes in a log causes re-announcement. Not found.

## 3. How accessible MUD clients do it

| Client | What we found | Confidence |
|---|---|---|
| MUSHclient | Not screen-reader friendly alone. MushReader is a plugin plus DLL that speaks through whichever supported screen reader is running (JAWS, NVDA, Window-Eyes, System Access). Missing NVDA controller DLL makes it silent (2020 mailing list). Braille_Reader plugin by Nick Gammon caches text and shows 40-char chunks with F6/F7/F8. Gammon thread: auto-scroll and speed problems; NVDA could not read help files. | M/H |
| VIPMud | Built for blind players; Windows, 2007, trial licence; buffers for channels; output filtering; praised by players. Typing-in-output returns to input is per the tester (not independently verified). | M |
| Mudlet | Historically unreadable. 4.17 (4 Apr 2023) made main display and editor readable; funded by 1800 USD bounties. Issue #3342 (opened 15 Feb 2020, closed 5 Sep 2022) added word/line/letter review, selection, hide/mark blank lines, and a hotkey to switch focus between input and output; NVDA user confirmed. Wiki: Windows has a blank-lines problem (NVDA repeats lines, Narrator fine); copy not possible; JAWS not recommended. One forum post says Qt has no live regions, so Mudlet uses a different mechanism. | H (issue, release post) / M (wiki via search) |
| BlightMud | Rust terminal client; README lists optional native TTS and a screen-reader-friendly mode. No detail found. | M |
| TinTin++ | Not researched in depth (terminal client; works with screen readers by reading the terminal). | gap |
| CocoMUD | Advertises native TTS for common Windows screen readers and braille. | M |
| Web clients | One browser client sends output to an ARIA live region and hides maps/gauges in screen-reader mode; another splits game controls into a keyboard zone so letter keys do not clash with screen reader navigation; Sindome tested its webclient ARIA with a blind user. | M |
| Servers | Game-side options: no colour/symbols, severity prefixes, GA/EOR prompt-end markers, GMCP for structured data and sound. One doc claims prompt-end signal lets clients move focus to input; that is its assertion. | M |

Why blind users prefer self-voicing or script-driven clients: they control speed, interruption, filters and sounds via triggers, not the AT's generic reading. This is supported by the community texts above but I found no survey; treat as [M/inference].

### 3.1 Self-voicing libraries
| Library | Notes | Fit for Go/Wails |
|---|---|---|
| NVDA controller client | DLL, LGPL-2.1, x86/x64/arm64; `speakText`, `speakSsml` (NVDA 2024.1+), `isSpeaking` (NVDA 2026.3); calling a newer function on an old NVDA returns error 1717. Check Windows lock screen first. [H: https://github.com/nvaccess/nvda/blob/master/extras/controllerClient/readme.md] | Callable without cgo using Go syscall DLL loading (`golang.org/x/sys/windows`); [B] feasibility, not tested |
| Tolk | Windows only, LGPL-3.0, wraps ZDSR, JAWS, NVDA, Window-Eyes, SuperNova, System Access, ZoomText, SAPI; needs vendor DLLs beside it; the sig-a11y repo has no stable release yet. [H: https://github.com/sig-a11y/tolk] | Possible via DLL calls |
| UniversalSpeech | C/C++ library that picks the best screen reader or synth. [M] | Possible |
| Prism | MPL-2.0; C API, C++23; Windows 10+ (SAPI, NVDA, JAWS, GDK), macOS 11+, Linux (Orca 49+, Speech Dispatcher, Spiel), Android, Web; bindings: .NET, Python, Godot, Rust, Tauri; no Go binding listed; compatibility shims for Tolk, UniversalSpeech, SRAL. [H: https://github.com/ethindp/prism/wiki] | Needs cgo or a small sidecar; an MPL file-level copyleft must be respected |
| JAWS | COM scripting object. [B, not verified; Tolk uses it] | via Tolk/Prism |
| macOS | AVSpeechSynthesizer for plain TTS; VoiceOver announcement notification (see 1.3). [B for AVSpeechSynthesizer; H/M for announcement] | cgo/Objective-C bridge or a helper |
| Linux | Speech Dispatcher (libspeechd). [B; Prism lists it as a backend] | cgo or `spd-say` sidecar |

Feasibility notes: Wails has no built-in speech bridge; the Go side can expose a `Speak(text, interrupt)` binding to the front end. A sidecar process (small helper executable) avoids cgo in the main build. This is design inference. Licensing: LGPL DLLs are fine when dynamically loaded and shipped as separate files; legal review recommended before shipping.

### 3.2 Live regions versus direct speech
- Live regions: free, cross-platform, work with braille, and respect the user's screen reader settings. Risks: inconsistent timing, dropped or merged output, no per-line interrupt control, can echo twice.
- Direct speech: precise control and interruption, but bypasses the user's verbosity settings and braille, only works if the AT supports a controller API, and some users dislike double speech. Make it opt-in, with an automatic "silence the live region while self-voicing is on" setting to avoid doubling.
- Recommendation: ship live regions first; add optional direct speech as phase 2, behind one `Announcer` interface in the front end so both back ends are swappable.

## 4. Standards and checklists

- WCAG 2.2 AA is the target. Items that matter most here: 1.4.3 contrast, 1.4.4 resize text, 1.4.10 reflow, 1.4.11 non-text contrast, 2.1.1 keyboard, 2.1.2 no keyboard trap, 2.4.3 focus order, 2.4.7 and 2.4.11 focus visible/not obscured, 3.3.x forms, 4.1.2 name/role/value, 4.1.3 status messages, and 2.3.3-style reduced motion via `prefers-reduced-motion`. [B for the full list; 4.1.3 verified H]
- Also relevant: colour must not be the only carrier of meaning (game text in ANSI colour; offer prefixes or a screen-reader mode).
- ARIA Authoring Practices (APG) patterns to follow for tabs, dialogs, menus, listbox, tree, combobox, toolbar: https://www.w3.org/WAI/ARIA/apg/patterns/ [B: not fetched]. Key rules: roving tabindex or `aria-activedescendant` inside composite widgets; dialogs trap focus while open, restore focus on close, label with `aria-labelledby`; tabs use arrow keys.
- Do not put `role="application"` on the whole client: it forces focus mode and breaks review. [B]
- CodeMirror 6: by default does not handle Tab, so the default configuration passes the no-keyboard-trap criterion; press Escape then Tab to leave. If you add `indentWithTab`, you must keep an escape route and document it. [H: https://codemirror.net/examples/tab] Content area has `role="textbox"` and no accessible name (Mozilla bug); set one via the `EditorView.contentAttributes` extension [M for the bug; B for the extension name, check CM docs]. A reported regression in a Wikimedia extension shows custom Escape handling can break the Escape-then-Tab exit. [M: Phabricator T418823] Obsidian users report CM6 works with screen readers, unlike CM5. [M: forum post]
- References: Section 508 and EN 301 549 both point to WCAG 2.x for web content; check the current versions before quoting. [B]

## 5. Testing

- NVDA: free, open source; use Speech Viewer to see what is spoken; NVDA+Space toggles modes. [H for toggle; B for Speech Viewer]
- JAWS: Freedom Scientific provides a time-limited evaluation mode on Windows [B: confirm current terms].
- Narrator: built in to Windows (Win+Ctrl+Enter). [B]
- VoiceOver: built into macOS (Cmd+F5); test inside the real packaged app, not only Safari. [B]
- Orca: on GNOME. Test the AppImage/deb build on a real Linux session. [B]
- Automated: axe-core (via `@axe-core/playwright` per Playwright docs), jest-axe, eslint-plugin-jsx-a11y, Playwright `toMatchAriaSnapshot()` / `ariaSnapshot()` for tree assertions. Playwright has no built-in contrast test; the old `page.accessibility.snapshot()` is deprecated. [H/M: https://playwright.dev/docs/aria-snapshots; jest-axe and eslint-plugin not verified this session]
- Windows inspectors: Accessibility Insights for Windows (Live Inspect and automated checks, open source); the older Inspect tool is legacy. [H: https://accessibilityinsights.io/docs/windows/overview and Microsoft docs]. macOS: Accessibility Inspector (Xcode) [B].
- Automated tools find roughly the structural problems only; they cannot judge speech quality. A scripted flood test (e.g. 500 lines/second for 10 seconds) with each screen reader is essential and should be a manual test case.
- Involve blind users early with a short, regular feedback loop: a feedback channel, a build they can run, a named contact, and a changelog entry for every accessibility fix. Things they care about, per the sources: speed and no interruption, configurable verbosity, sounds and sound packs, macros/keyboard shortcuts, triggers, timestamps, channel buffers, gagging/muting, history. [M: Invisible/MUD player guides, VIPMud descriptions, Mudlet issue]

## 6. What the blind-user feedback implies

| Complaint | Requirement for our client |
|---|---|
| Output sits in an editable notepad-like window; typing can change it | Output is a read-only element (no `contenteditable`, no textarea). Review is via keyboard commands and browse mode. Selection and copy still work. Test that no key sequence modifies it. |
| Must Ctrl+Tab manually back to input | Printable key while output has focus moves to input and inserts the character. Escape returns to input. Optional global shortcut to focus input and another to focus output. After sending a command, focus stays in input. Unit-test and screen-reader-test it. |
| Output fills and new text cannot be read | No hard cap that stops output. Trim DOM, keep history in a separate store with scrollback limit setting and on-disk log option. Append-only, never replace. Provide "read last N lines" independent of DOM size. |
| (Implied) Screen reader and client both speak, or text is lost | Provide settings: speak via live region / direct speech / off; do not double. Batch and queue. |
| (Implied) Auto-scroll fights review cursor | Do not move the review position on new output; add a "pause output while reviewing" option. (Gammon thread) |
| (Implied) Key conflicts between app and screen reader | Never bind plain letters globally; use modifier shortcuts that avoid common NVDA/JAWS keys (Insert, CapsLock). Make all shortcuts remappable. [B/inference] |
| VIPMud liked for focus return | Match it as above. |

Further requirements: all dialogs keyboard operable, with focus returned on close; tabs/windows per game announced by name; every icon button labelled; a "screen reader mode" preset toggled at first run; no information by colour only; high contrast and font scaling; sounds with volume and per-event controls.

## Unverified items and gaps

- Behaviour of `role="log"` under heavy load in NVDA, JAWS, Narrator, VoiceOver, Orca: no source found.
- Whether WebView2/WKWebView/WebKitGTK inside Wails behave exactly like standalone Edge/Safari/Epiphany: no Wails-specific accessibility source found.
- Current stable status of `ariaNotify` in Chrome and Safari: sources disagree (MDN says Baseline 2026 newly available; web-features explorer said Chrome/Safari unsupported).
- Mudlet wiki (Screen Readers, Accessibility on Windows) and Patreon post were not fetchable; their content came from search summaries.
- VIPMud's exact focus-return and buffer behaviour: only from the tester and secondary descriptions.
- JAWS COM API, AVSpeechSynthesizer, Speech Dispatcher API details, UIA notification event name, APG pattern details, WCAG criterion list beyond 4.1.3, JAWS trial terms: from background knowledge, not fetched.
- TinTin++ and BlightMud screen reader details: thin.
- WebAIM survey figures: two sources conflicted on "commonly used" versus "primary" in Survey 10; read the survey pages.

## Source list

- MDN log role: https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/log_role
- MDN Element.ariaNotify: https://developer.mozilla.org/docs/Web/API/Element/ariaNotify
- Caniuse ariaNotify: https://caniuse.com/mdn-api_element_arianotify ; web-features: https://web-platform-dx.github.io/web-features-explorer/features/arianotify/
- Microsoft blog on ARIA Notify (5 May 2025): https://blogs.windows.com/blog/2025/05/05/creating-a-more-accessible-web-with-aria-notify/
- WCAG 2.2 Understanding 4.1.3: https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html
- Adrian Roselli, Live Region Support (14 Jan 2026): https://adrianroselli.com/2026/01/live-region-support.html
- a11ysupport.io log role: https://a11ysupport.io/tech/aria/log_role
- Patrick Lauke live region tests: https://patrickhlauke.github.io/aria/tests/live-regions/results.html
- NVDA users list, WebView2 guide (26 Dec 2025): https://groups.google.com/a/nvaccess.org/g/nvda-users/c/Pq9qw56miSQ
- NVDA users list, Chromium and IAccessible2/UIA: https://groups.google.com/a/nvaccess.org/g/nvda-users/c/IHfCTvlltU4
- Chromium native UIA: https://developer.chrome.com/blog/windows-uia-support-update
- WebAIM Narrator: https://webaim.org/articles/narrator/
- WebAIM screen reader surveys: https://webaim.org/projects/screenreadersurvey10/ , https://webaim.org/projects/screenreadersurvey11/
- NVDA controller client readme: https://github.com/nvaccess/nvda/blob/master/extras/controllerClient/readme.md
- Tolk (sig-a11y fork): https://github.com/sig-a11y/tolk ; UniversalSpeech: https://github.com/qtnc/UniversalSpeech
- Prism: https://github.com/ethindp/prism/wiki
- Apple announcementRequested: https://developer.apple.com/documentation/appkit/nsaccessibility-swift.struct/notification/announcementrequested.md ; mailing list: https://lists.apple.com/archives/accessibility-dev/2013/Jul/msg00020.html
- GNOME/GTK accessibility update: https://blog.gtk.org/2025/05/12/an-accessibility-update/ ; WebKit bug: https://bugs.webkit.org/show_bug.cgi?id=240517
- Mudlet issue 3342: https://www.github.com/Mudlet/Mudlet/issues/3342 ; 4.17 post: https://opencollective.com/mudlet/updates/mudlet-4-17-now-more-screenreader-friendly ; wiki: https://wiki.mudlet.org/w/Screen_Readers (not fetched)
- MUSHclient: https://gammon.com.au/forum/threads/14343.html ; https://allinaccess.com/mc ; https://www.mail-archive.com/blind-gamers@groups.io/msg04891.html ; https://materiamagica.com/play/visually-impaired-players
- VIPMud listing: https://audiogames.net/db.php?id=VIP+MUD
- BlightMud: https://github.com/blightmud/blightmud
- django-moo accessibility: https://django-moo.readthedocs.io/en/latest/how-to/accessibility.html
- Accessibility essay: https://inviocean.com/play/when-the-screen-becomes-the-enemy-who-is-locked-out-of-accessible-muds/
- icesus web client: https://icesus.org/accessibility/ ; AppleVis PlayAural: https://applevis.com/forum/ios-ipados-gaming/playaural-open-source-audio-first-multiplayer-gaming-platform
- CodeMirror Tab handling: https://codemirror.net/examples/tab ; Phabricator T418823: https://phabricator.wikimedia.org/T418823
- Playwright aria snapshots: https://playwright.dev/docs/aria-snapshots
- Accessibility Insights for Windows: https://www.accessibilityinsights.io/docs/windows/overview

## Appendix: what to ask a blind tester (one page)

Setup (2 min)
1. Which screen reader and version, which OS, which speech voice and speed? Braille display?
2. Which MUD clients do you use now, and what do you like and dislike about each?

Reading output
3. Does new game text read automatically? Too much, too little, or out of order? Anything repeated or skipped?
4. During a busy fight, can you keep up? What do you do to cope (gag, filter, slow down)?
5. Can you go back and re-read the last line, last 5 lines, last 50 lines? How easy is it? Which keys would you want?
6. Can you copy a line or a block easily?
7. Does the scrolling ever move you away from what you were reading?

Input and focus
8. After sending a command, where is your focus? Anything unexpected?
9. If you are reading output and start typing, does it come back to the input box? Did you ever lose a keystroke or change the text by mistake?
10. Do you ever have to switch between browse and focus mode manually? Where?

Controls and dialogs
11. Can you open, use and close every dialog (settings, worlds, editor) with the keyboard alone? Is each control labelled?
12. In the file editor, can you read, edit, and leave it? Any trap?
13. Tabs/windows: are they announced clearly; can you switch games quickly?

Customisation
14. Which of these do you need: triggers, macros, aliases, timers, sounds/sound packs, gag/mute, channel or chat buffers, timestamps, logging?
15. How much do you want read: prompts, status lines, ASCII art, colours, symbols? What should be silent?
16. Do you prefer the client to speak through your screen reader, or through its own voice? Why?

Overall
17. Rate 1-5: speed, reliability, effort to play for an hour. What is the single most annoying thing?
18. What would make you switch to or away from this client?
19. Anything you tried that did not work at all? Can you repeat it so we can watch the speech viewer?
