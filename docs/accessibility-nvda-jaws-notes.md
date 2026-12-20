# Designing for NVDA, JAWS and Narrator: research notes

Compiled 2026-12-19. Read-only research; nothing here is implemented. All "accessed" dates are 2026-12-19.

Source tags: **[H]** = read on the primary page (or primary file/source code); **[M]** = secondary page or search summary only; **[B]** = background knowledge, not re-verified this session. Where a tool summariser, not a human read, produced the text, that is noted. Anything not directly supported is listed in section 9 as unverified.

Target: a Wails app (web UI in WebView2 on Windows, WKWebView on macOS, WebKitGTK on Linux). On Windows the UI is a Chromium (Edge WebView2) document, so NVDA, JAWS and Narrator treat it "as a webpage": NVDA's own developer guide says "apps employing Edge WebView2 ... are displayed as a webpage" [H] and an NVDA-community guide (Dec 2025) calls such apps "glorified webpage presentations" [H].

---

## 1. Sources

| # | Source | Tag | Notes |
|---|---|---|---|
| S1 | NVDA User Guide https://download.nvaccess.org/documentation/userGuide.html | H (partial) | 424k chars, read in 100k windows through a summariser. Browse/focus mode, quick-nav letters, Speech Viewer, Browse Mode & Object Presentation settings, modifier key read. The "Commands Quick Reference" tables and the exact Dialog/ARIA text were NOT retrievable. |
| S2 | NVDA Developer Guide https://download.nvaccess.org/documentation/developerGuide.html | H (first 100k of 118k chars) | Add-ons, app modules, WebView2 note, extension points. Controller-client functions are NOT in this guide. |
| S3 | NVDA controller client readme https://github.com/nvaccess/nvda/blob/master/extras/controllerClient/readme.md (also fetched as the folder page) | H | Versions, security note, **LGPL 2.1**. |
| S4 | NVDA source `source/browseMode.py` (master) https://github.com/nvaccess/nvda/blob/master/source/browseMode.py | H (first 100k of 122k chars) | Exact focus-mode (pass-through) rules by role/state. The most reliable evidence in this document. |
| S5 | NVDA PR #17598 https://github.com/nvaccess/nvda/pull/17598 | H | Removed "Automatically set system focus to focusable elements" (merged 2025-01-22, NVDA 2025.1). |
| S6 | NVDA-users post, WebView2 guide, Dec 2025 https://groups.google.com/a/nvaccess.org/g/nvda-users/c/Pq9qw56miSQ | H | Spotting and using WebView2 apps with NVDA. |
| S7 | JAWS Keystrokes PDF https://www.freedomscientific.com/Content/Documents/Manuals/JAWS/Keystrokes.pdf | H (text decoded locally; undated) | Web-browsing keys, forms keys, table keys, desktop/laptop reading keys. |
| S8 | JAWS ARIA support (Freedom Scientific standards-support) https://freedomscientific.github.io/standards-support/aria.html | H | "Last updated 30 June 2020, work in progress". Repo https://github.com/FreedomScientific/standards-support is the vendor's public support statements plus issue tracker. |
| S9 | JAWS navigation page (same repo) https://freedomscientific.github.io/standards-support/jaws-navigation.html | H | Element navigation, Insert+Shift+F1 element info. No forms/application mode content. |
| S10 | Narrator guide ch.2 https://support.microsoft.com/help/22806 | H | Narrator key, layouts, Ctrl+Alt table keys, "keys Narrator uses". |
| S11 | Narrator guide, scan mode https://support.microsoft.com/help/22809 | H | Scan mode toggle/auto switching, element letters. |
| S12 | WebAIM Narrator article https://webaim.org/articles/narrator/ ; WebAIM NVDA article https://webaim.org/articles/nvda/ | H | Modes, beeps, fieldset/legend, Speech Viewer. |
| S13 | Accessibility Developer Guide, browse/focus modes https://accessibility-developer-guide.com/knowledge/screen-readers/desktop/browse-focus-modes | H | Auto Forms Mode, role=application warning. |
| S14 | Adrian Roselli, "Live Region Support" (Jan 2026) https://adrianroselli.com/2026/01/live-region-support.html | H | JAWS+Chrome, NVDA+Firefox, Narrator+Edge live-region test results. Not NVDA+Chromium. |
| S15 | Microsoft Edge blog, ARIA Notify (2025-05-05) https://blogs.windows.com/msedgedev/2025/05/05/creating-a-more-accessible-web-with-aria-notify/ | H | `ariaNotify(message,{priority})`; origin trial from Edge 136. |
| S16 | Chrome blog, native UIA on Windows https://developer.chrome.com/blog/windows-uia-support | H | Gradual rollout from Chrome 126; IA2/MSAA still supported. (A search result said "enabled by default from Chrome 138": [M].) |
| S17 | WebView2 flags https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/webview-features-flags (updated 2026-10-13) | H | `force-renderer-accessibility` quote. |
| S18 | CoreWebView2Settings https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/winrt/microsoft_web_webview2_core/corewebview2settings | H | `AreBrowserAcceleratorKeysEnabled`, `AcceleratorKeyPressed`. |
| S19 | Chrome shortcuts https://support.google.com/chrome/answer/157179 ; Edge shortcuts https://support.microsoft.com/en-us/microsoft-edge/keyboard-shortcuts-in-microsoft-edge-50d3edab-30d9-c7e4-21ce-37fe2713cfad ; Windows shortcuts https://support.microsoft.com/en-us/windows/keyboard-shortcuts-in-windows-dcc61a57-8ff0-cffe-9796-cb9706c75eec | H | Alt+Shift conflict data. |
| S20 | W3C APG Toolbar pattern https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/ | H | Keyboard model, labelling. |
| S21 | Dequeue NVDA keyboard shortcuts https://dequeuniversity.com/screenreaders/nvda-keyboard-shortcuts | H | Modifier key, common NVDA keys. |
| S22 | Tolk https://github.com/dkager/tolk | H | Cross-screen-reader speech DLL, LGPL, unmaintained. |
| S23 | Various search summaries (JAWS demo mode, role=application, aria-keyshortcuts, toolbar position info, Win Alt+Shift layout switching, a11ysupport log role) | M | See section 9. |

### Pages that could not be read

- freedomscientific.com `SurfsUp/AriaLiveRegions.htm`, `support.freedomscientific.com/SurfsUp/9-Forms.htm`, `.../7-WebVerbosity.htm`, Technical Bulletin 1665 (role=application vs document): HTTP 403. Only search-summary snippets exist ([M]).
- JAWS help-system pages (Virtual Cursor, Forms Mode, Application mode, Settings Center "Speech and Sounds"): not on the public web in a form I could fetch. JAWS dialog reading and live-region switches are therefore [M]/[B].
- JAWS scripting manual (https://support.freedomscientific.com/Content/Documents/Other/ScriptManual/) and FSDN: appeared in search results only; not read. FSAPI/JAWSAPI COM details are [M] (third party).
- Narrator Appendix B (`.../appendix-b-narrator-keyboard-commands...`): 404; chapter 2 (S10) used instead.
- learn.microsoft.com WebView2 "accessibility" concept page: 404. No official WebView2 accessibility page was found; only the flags/settings pages.
- levelaccess.com "How Windows screen readers work on the web": SSL handshake failure ([M] from search only).
- a11ysupport.io result pages: JS-rendered, returned empty.
- NVDA User Guide: see S1 caveat; quick-reference key tables not read.

---

## 2. NVDA

### 2.1 Modifier and keys

- NVDA modifier: Insert (both Insert and numpad Insert) by default; CapsLock can be added as a modifier (first-run option). Desktop vs Laptop layouts [H S1, S12, S21].
- Keys seen (S1/S21): NVDA+Space toggle browse/focus; NVDA+F7 elements list; NVDA+Ctrl+F find; NVDA+F3/Shift+F3 find next/previous; NVDA+Ctrl+Space leave an embedded object; NVDA+F1 log viewer; NVDA+Ctrl+F1 report loaded app module/executable; NVDA+Ctrl+C save config; NVDA+Ctrl+R revert; NVDA+Ctrl+F3 reload plugins; NVDA+5 toggle report dynamic content changes; NVDA+V toggle screen layout; NVDA+U progress bar output; NVDA+D annotation summary; NVDA+Q quit; NVDA+N menu; NVDA+T title; NVDA+B read window; NVDA+Ctrl+Up/Down speech rate [H]. Ctrl alone stops speech [H S21]. Alt+Down opens a combo; Ctrl+Alt+arrows table cells [H S21].
- **No default NVDA command uses Alt+Shift+letter** in anything I read. Every documented NVDA command either uses the NVDA key or is a standard Windows/browse-mode key. This is an absence-of-evidence result: the full quick-reference table was not read (section 9).
- `nvda+8` was freed by the removal of the system-focus option [H S5].

### 2.2 Browse mode vs focus mode

From the User Guide [H S1]:

- "Complex read-only documents such as web pages are browsed in NVDA using browse mode."
- NVDA "will automatically switch to focus mode if you tab to or click on a particular control that requires it"; tabbing/clicking one that does not switches back; Enter or Space on a control that needs focus mode also switches. Escape returns to browse mode **only if NVDA switched automatically**.
- Settings: "Automatic focus mode for focus changes" ("allows focus mode to be invoked if focus changes", e.g. tabbing onto a form) and "Automatic focus mode for caret movement" (arrowing into an edit box). "Audio indication of Focus and Browse modes" plays sounds instead of speaking. "Trap non-command gestures from reaching the document" is enabled by default (browse mode). "Use screen layout" NVDA+V.
- "Automatically set system focus to focusable elements" was **removed** in NVDA 2025.1; NVDA behaves as though it were off (its default) [H S5]. Do not rely on browse-mode cursor movement moving system focus.
- A high beep means focus mode and a lower beep browse mode [H S12].

**Exact rules from the source (`BrowseModeTreeInterceptor.shouldPassThrough`) [H S4]:**

1. Auto pass-through is skipped when `disableAutoPassThrough` is set, or when the reason is FOCUS and "autoPassThroughOnFocusChange" is off, or CARET and "autoPassThroughOnCaretMove" is off. Quick navigation (QUICKNAV) never causes pass-through.
2. EDITABLE state (not unavailable) -> focus mode.
3. Not focusable and not focused (and not a popup menu) -> browse mode.
4. READONLY: browse mode except a focused LISTITEM inside a focusable LIST (Slack/Edge exception) and a few editable-ish roles.
5. **ALWAYS_SWITCH_TO_PASS_THROUGH_ROLES** -> focus mode: COMBOBOX, EDITABLETEXT, LIST, LISTITEM, SLIDER, TABCONTROL, MENUBAR, POPUPMENU, TREEVIEW, TREEVIEWITEM, SPINBUTTON, TABLEROW, TABLECELL, TABLEROWHEADER, TABLECOLUMNHEADER.
6. **When the reason is FOCUS only:** SWITCH_TO_PASS_THROUGH_ON_FOCUS_ROLES -> focus mode: LISTITEM, RADIOBUTTON, TAB, MENUITEM, RADIOMENUITEM, CHECKMENUITEM. And walking up the ancestors, **any TOOLBAR ancestor -> focus mode.**
7. Otherwise browse mode.
8. Not in any list: APPLICATION, DIALOG, plain BUTTON, CHECKBOX, LINK, TABLE (only rows/cells), GROUP/RADIOGROUP. `_shouldSetFocusToObj` excludes application roles and EMBEDDEDOBJECT.

Consequences for us:

- A button inside `role="toolbar"` gets focus mode automatically **when it receives focus** (Tab, `element.focus()` from a shortcut). Arrow keys then reach the page. That is exactly what a roving-tabindex toolbar needs. A button outside a toolbar does not trigger focus mode; arrows would move the virtual cursor, not the app.
- Radio buttons trigger focus mode only on a focus event (Tab into the group, or script focus). Moving by browse-mode arrows over them does not.
- Anything with `role="list"`/`"listitem"` that is focusable triggers focus mode. A static, non-focusable list stays in browse mode. (Reported: NVDA does not treat ARIA listitem like JAWS does [M, NVDA issue 13221 snippet].)
- Checkboxes, buttons, links, `<select>` (COMBOBOX is in the always list), text inputs: text/select -> focus mode; button/checkbox -> stay in browse mode, but Space/Enter activate them.
- `role="application"` is excluded from auto-switching; the ARIA-AT/other sources warn it traps users (section 3.3).

### 2.3 How dialogs are announced (NVDA)

- I could not read an NVDA User Guide section on dialogs. [M]: MDN says screen readers "should announce the dialog's accessible role, name and optionally description once focus moves inside a correctly labeled dialog"; a 2012 W3C thread says NVDA reads the description (aria-describedby) after the label, and when absent tries to compute the dialog's text [M; old, unverified for current NVDA+Chromium].
- NVDA's setting "Report object descriptions" ("Uncheck ... if you don't wish to have the description reported") governs description speech [H S1]. Users who turn it off will not hear aria-describedby.
- Embedded objects: browse mode reports "embedded object", "application" or "dialog"; Enter interacts, NVDA+Ctrl+Space returns to the document [H S1].

### 2.4 Live regions, dynamic content

- "Report dynamic content changes" (NVDA+5): "announcement of new content in particular objects such as terminals" [H S1]; the Advanced option "Report live regions" governs braille output of some live-region changes, default enabled [H S1].
- Behaviour tests (Roselli, NVDA 2024.1 / 2025.3.2, Firefox): polite, assertive and `<output>` all behaved as polite ("announces at first break"); `role="alert"` interrupts, then re-announces the interrupted content, and prefixes "alert"; dynamic `aria-describedby` did not announce; hidden regions announce nothing [H S14]. These are **Firefox** results; NVDA+Chromium was not tested there.
- Older anecdote [M]: with several polite regions NVDA queues them all; with assertive only the last is heard.
- `role="log"`: implicit polite, `aria-atomic=false`, relevant additions [M MDN]. a11ysupport lists it as partially supported [M].

### 2.5 Roles, states and attributes

Evidence available (do not over-read):

| Feature | NVDA evidence |
|---|---|
| toolbar | Focus-mode trigger on focus (S4) [H]. |
| radiogroup / radio | Radio gets focus mode on focus (S4) [H]; group label read on entry (fieldset/legend confirmed for NVDA by WebAIM [H S12]). |
| listbox | LIST/LISTITEM/COMBOBOX in always-pass-through lists [H]. |
| tablist/tab | TABCONTROL always pass-through; TAB on focus [H]. |
| dialog/alertdialog | Not in pass-through lists; behaviour depends on focus placement [H S4, M for speech]. |
| status/alert/log/timer | Live-region roles; see 2.4 [H/M]. |
| switch | Not examined [unverified]. |
| aria-keyshortcuts | NVDA "Report object shortcut keys" is documented for the *accelerator* shortcut (example alt+f) [H S1]; whether it reads `aria-keyshortcuts` was not confirmed. A search summary says screen readers "usually" announce it [M]. |
| aria-current, aria-pressed, aria-expanded, aria-invalid, aria-errormessage, aria-description | Only the user-guide note that "Report aria-description always" is in early development for Chromium 92+ [H S1]. Others: not verified for NVDA this session. |

### 2.6 Speech Viewer and tools

- Speech Viewer: Tools menu; shows all text being spoken; hovering or focusing it pauses updates so text can be copied; can be set to open on startup [H S1, S12].
- Log viewer NVDA+F1. NVDA+Ctrl+F1 reports app module/executable: for WebView2 apps the UI is `msedgewebview2.exe` [H S6].
- Developer Scratchpad / add-ons: appModules and globalPlugins packaged as `.nvda-addon` (zip with `manifest.ini`) [H S2]. An add-on may be named after the app ("whatsapp.root"-style); **never name a module `msedgewebview2.py`** [H S6]. App modules can disable browse mode by default for a WebView2 app [H S2]; NVDA 2024.3+ supports such modules [H S6].

### 2.7 Controller client (talk to NVDA directly)

[H S3]:

- A DLL (`nvdaControllerClient`, with `.lib`, `.exp`, `nvdaController.h`; examples in Python, C, C#, Rust) that "lets an application make NVDA speak or show braille".
- Functions named in the readme: `nvdaController_speakText` (v1.0), `nvdaController_speakSsml` and `nvdaController_getProcessId` (v2.0, NVDA 2024.1+), `nvdaController_isSpeaking` (v3.0, NVDA 2026.3+). Unknown-interface error on older NVDA is 1717 (`RPC_S_UNKNOWN_IF`). Returns 0 on success, otherwise a Windows error code. `cancelSpeech`, `brailleMessage`, `testIfRunning` are the long-standing v1.0 names [B]; the readme only said the header holds the full list.
- **Security: NVDA runs on the lock screen and secure screens; check Windows isn't locked/secure before speaking** [H S3].
- **Licence: LGPL 2.1** ("use in any application; modifications to the library must be contributed back") [H S3]. Dynamic linking of the DLL from a Go/Wails app is the normal pattern; ship the unmodified DLL and licence text.
- Tolk (https://github.com/dkager/tolk) wraps JAWS, NVDA, SuperNova, ZoomText, SAPI; **not Narrator**; LGPL; "not currently being developed" [H S22].
- JAWS: FSAPI.dll COM object ("freedomsci.jawsapi", `SayString`) is described only by third parties [M]; Freedom Scientific's manual calls SayString "obsolete ... should never be used to provide output in completed scripts", mainly for debugging [M]. Treat it as unsupported for production announcements.

---

## 3. JAWS

### 3.1 Modifier and keys [H S7]

- JAWS key: Insert (desktop), Caps Lock (laptop layout) [H S7].
- Web keys: Insert+F7 links list, Insert+F6 headings, Insert+F5 form fields, Insert+F3 virtual HTML features, Insert+F9 frames, Insert+A read address, Insert+X toggle Smart Navigation, Insert+Space then X Flexible Web wizard. **Win+Ctrl+Dash = "ARIA Live Region Text Filter"; Win+Ctrl+Equals = ARIA drag-and-drop** [H S7].
- Quick-nav letters in the virtual cursor: A radio, B button, C combo/list/tree, D different element, E edit, F form field, G graphic, H heading, I list item, J jump to line, K placemarker, L list, M frame, N skip past links, O article, P paragraph, Q main region, R region, S same element, T table, U unvisited link, V visited link, X checkbox, Z division, ' tab control, - separator, / clickable, ; mouse-over. Shift reverses; Ctrl+Insert+letter shows a list [H S7].
- Forms: Enter enters forms mode, **Num Pad Plus exits** [H S7].
- JAWS keys with Ctrl/Alt/Shift but without Insert/Win: Ctrl alone interrupts speech; Alt+Ctrl+arrows table cells; Alt+Ctrl+PageUp/Down temporary voice rate; Ctrl+Shift+Tab; Ctrl+Shift+K placemarkers; Ctrl+Shift+Enter; Alt+Num Pad 5, Alt+Up/Down sentence reading. **The only JAWS key containing Alt+Shift is Alt+Shift+Insert+W (virtualize current control)**, which needs the JAWS key [H S7, whole PDF text searched].
- JAWS also has user-assignable scripts, so conflicts with personal keymaps are possible [B].

### 3.2 Virtual cursor, forms mode, auto forms mode

- Virtual cursor on by default in browsers; Insert+Z toggles; Num Pad Plus returns to the PC cursor [M]. While Forms Mode is active the virtual cursor is disabled [M].
- "Auto Forms Mode is on by default. Pressing Down onto a text input switches JAWS to focus mode and pressing Down again past it returns to browse mode ... distinct beep." JAWS "can still intercept some keys in focus mode" [H S13].
- JAWS 'toolbar' role: "indicated in the virtual buffer by start and end messages" [H S8]. 'radiogroup': statement "unsure" [H S8].
- Because the virtual cursor consumes plain letters (quick-nav keys), **single-letter app shortcuts are unusable** in browse/virtual mode (MDN also warns against them [M]).

### 3.3 Application mode and role=application

- Vendor page: JAWS ARIA doc lists `application` as supported without notes [H S8]. Freedom Scientific Bulletin 1665 (unreadable) is reported to say that with `role="application"` JAWS "slightly changes the behavior of Auto Forms Mode" and applies to form controls inside the container [M].
- Accessibility-developer guide: with role=application "the browser's basic keyboard functionality is turned off ... Esc to leave focus mode is also unavailable ... Screen reader users can get trapped, so developers must add all keyboard handling" [H S13]. Level Access via search summary: role=application on the body prevents NVDA users from entering document mode [M].
- **Recommendation: do not use role=application anywhere**, including the app root.

### 3.4 Dialogs

- JAWS ARIA doc: **dialog "will be announced only when a child of the dialog gets focus"** (JAWS 18/IE11 did not announce on open; Firefox 55 did) [H S8]. So focus must move into the dialog (to the title, a description, or the first control), not just rely on `role=dialog` appearing.
- `alertdialog`: listed supported, no notes [H S8]. `role=alert` "does not appear in either the virtual buffer or Forms Mode", but contents are spoken when visible [H S8].

### 3.5 Live regions

- JAWS doc: `aria-live`, `atomic`, `relevant` "supported ... needs thorough testing"; `log` "functions as a live region", "inserts start and end strings into the virtual buffer"; `status`, `timer` "unsure" [H S8].
- Freedom Scientific's Surf's Up lesson (403; search summary): if aria-live is not "off", JAWS detects changes and speaks all or only what changed; users can override priorities [M].
- Test (JAWS+Chrome, 2026): polite and assertive both polite (first break); `role=alert` did not prepend "alert"; a dynamic `aria-describedby` was announced in Chrome 143 but not Chrome 144; hidden regions silent [H S14].
- Users can filter live regions with Win+Ctrl+Dash [H S7]; a JAWS setting to turn them off exists in Settings Center per [M]; assume users can silence them, so critical info must be reachable elsewhere (review pane).
- Web verbosity Low/Medium/High changes which regions/landmarks are announced [M].

### 3.6 Descriptions, state attributes

- aria-describedby: announced "for form controls"; **Insert+Alt+R reads the description text** [H S8]. aria-invalid supported; aria-current supported; aria-pressed announced as "pressed" in Firefox, and "can also trigger forms mode in some cases" [H S8]; aria-expanded reported in Chrome/Firefox [H S8]. aria-errormessage and aria-keyshortcuts "unsure" [H S8]; aria-description not covered [H S8].

### 3.7 Trial and licence

- Demo/trial = **40-minute session**, restart needed for another (Windows fast boot can stop the timer resetting) [M]. Third-party posts debate commercial/testing use under the EULA [M]. Current download page and EULA not read: **check freedomscientific.com before relying on this**.
- Freedom Scientific's public ARIA/HTML support notes and issue tracker: https://github.com/FreedomScientific/standards-support (GPL-3.0 content, ~422 open issues; file a JAWS version, OS/browser, expected/actual, and a CodePen-style test case) [H].
- JAWS UIA scripting API: https://support.freedomscientific.com/support/jawsdocumentation/UIAScriptAPI [M, not read].

---

## 4. Narrator and WebView2/Chromium accessibility

- Narrator key: Caps Lock and Insert both, by default; changeable ("SR key") [H S10]. Standard vs Legacy layouts. Narrator+Space toggles **scan mode**; scan mode starts on in Edge, Chrome, Firefox, Mail, Outlook; **turns off automatically in edit fields**; Up/Down leaves an edit field and resumes scan mode [H S11]. Brief sounds signal changes [H S12]. Scan mode letters: B button, C combo, D landmark, E edit, F form field, G graphic, H/1-9 heading, I list item, J item, K link, L list, R radio, T table, X checkbox [H S11]. Narrator+3 passes keys to the app; Narrator+Z locks the Narrator key [H S10].
- Narrator keys without the Narrator key: Ctrl alone stops reading; **Ctrl+Alt+arrows/Home/End/PgUp/PgDn (table navigation)**; Ctrl+Shift+Alt+arrows (table reading). **No Alt+Shift or Ctrl+Shift commands are listed** [H S10]. Windows+Ctrl+Enter starts/stops Narrator [H S10].
- WebAIM: Narrator "works best with Edge"; fieldset+legend announced on entry; custom widgets may need scan mode toggled off [H S12].
- Chromium builds the accessibility tree lazily: "force renderer accessibility to be on, instead of enabling renderer accessibility on-demand when a screen reader is detected" is what `--force-renderer-accessibility` does; "Apps in production shouldn't use WebView2 browser flags" [H S17]. A 2023 beta thread said the bare flag needed `=complete` on Edge 117 beta [M].
- Chromium native UIA: rollout began Chrome 126 [H S16]; "enabled by default from Chrome 138" [M]. IA2/MSAA remain. NVDA still defaults to IA2 for Chromium unless "Use UIA with Microsoft Edge and other Chromium based browsers when available" is changed in Advanced settings [H S1, option list cut off]. JAWS uses its own browser-support layer [B]. Narrator is UIA-based [H S16/S10].
- Live regions in Chromium: legacy IA2/MSAA path fires `EVENT_OBJECT_LIVEREGIONCHANGED`; UIA path has `LiveRegionChanged` and a `UiaRaiseNotificationEvent` path for ARIA notifications [M, source snapshots from search].
- **ariaNotify**: `document.ariaNotify("text", {priority:"high"|"normal"})` and `element.ariaNotify(...)`; `high` queues before normal notifications; origin trial Edge 136; "Windows ... depends on UI Automation; won't apply to IA2" [H S15 and M deck]. Whether NVDA (IA2 by default) or JAWS receive it was not found. Treat as an optional enhancement behind feature detection with a live-region fallback.
- Microsoft Q&A (summary): UIA content only exposed when accessibility is enabled [M].

---

## 5. Our design, component by component

Key: what each reader does (documented or reported) / risk / recommendation.

### (a) Accessibility toolbar (role=toolbar, one tab stop, arrow keys)

- **NVDA**: any TOOLBAR ancestor causes focus mode on a focus event [H S4]; browse mode letters `B`, `F` still find the buttons. A programmatic `.focus()` from a shortcut also switches to focus mode. Position text "n of N" for buttons is governed by "Report object position information" and "Guess object position information when unavailable" [H S1].
- **JAWS**: toolbar announced in the virtual buffer with start/end messages [H S8]; forms mode via Auto Forms Mode behaviour on focus [M].
- **Narrator**: scan mode vs normal; Tab into a widget leaves scan mode only for edit-type controls [H S11]; buttons remain in scan mode, so arrow keys may move Narrator's cursor instead of the toolbar (risk; test).
- **"Accessibility commands toolbar, button 1 of 12"**: The name comes from `aria-label="Accessibility commands"` (APG: if no visible label use `aria-label`; use a toolbar for 3+ controls [H S20]). The "1 of 12" count is **not guaranteed**: Chromium computes implicit position for list-like roles, not toolbar children; ARIA allows `aria-posinset`/`aria-setsize` on toolbar children only in a draft PR (w3c/aria #2170) [M]; a 2017 WebAIM thread says NVDA did not give counts but JAWS did [M]. Plan: set `aria-posinset`/`aria-setsize` on each button anyway, **test**, and if absent, put the count in the toolbar's `aria-describedby` text ("12 commands. Left and Right arrows move, Home and End jump.").
- Roving tabindex: exactly one `tabindex=0`, others `-1`; Left/Right, Home/End; Tab leaves; remember last focused item; `aria-orientation="horizontal"` default [H S20]. Avoid controls inside the toolbar that need arrow keys (no text inputs, selects, sliders) [H S20].
- Stateful buttons: `aria-pressed` for toggles (JAWS may enter forms mode in some cases [H S8]); do not also change the label ("Mute" + pressed gives "Mute, mute pressed").
- Do not wrap each button in its own list or group; do not use `role=menubar` (NVDA always passes through, arrow semantics differ).
- How to ensure arrow keys reach the app in browse mode: (1) focus the active button with `.focus()` after the toolbar shortcut so NVDA's focus-change auto switch fires (needs "Automatic focus mode for focus changes" on, default on [M/B]); (2) JAWS: Auto Forms Mode on focus [M]; (3) Narrator: say in docs "Narrator+Space off". As a belt-and-braces measure, also handle Enter/Space on buttons natively, and make each button individually discoverable by Tab if arrows fail (second Tab stop is bad; instead document that arrows or Tab both work by letting the toolbar's `Tab` move onward, and `Shift+Tab` return).
- Avoid `role=application` on the toolbar wrapper.

### (b) Multi-step rule dialog

- **NVDA**: dialog/alertdialog are not focus-mode triggers; the focused control inside decides. Radio buttons -> focus mode on focus [H S4]; text fields and selects -> focus mode. Description read only if "Report object descriptions" is on [H S1].
- **JAWS**: dialog announced only when a child receives focus [H S8]. Fieldset/legend read on group entry (WebAIM, JAWS/NVDA/Narrator [H S12]). `aria-describedby` on a control read; Insert+Alt+R re-reads [H S8].
- **Narrator**: reads label then control type; fieldset/legend on entry [H S12]. Turns scan mode off for edit fields only.
- Recommendations:
  - `role="dialog" aria-modal="true" aria-labelledby=<title id> aria-describedby=<one short sentence id>`. Keep the description to a sentence; do not point it at the whole body (NVDA reads it, and every step re-triggers).
  - On open **move focus to the dialog title** (an `<h2 tabindex="-1">`) or first control, **never leave focus outside** (JAWS rule above). Put "Step 2 of 4: Choose what to say" in the heading text.
  - On step change, move focus to the new step heading (tabindex -1), not to the first field. Do not use `aria-live` for steps. Do not also update the dialog's `aria-labelledby` text on every step (not re-announced).
  - Templates: native `<fieldset><legend>Template</legend><input type=radio>...` rather than ARIA `radiogroup` (JAWS radiogroup doc status "unsure" [H S8]; fieldset/legend confirmed in WebAIM [H S12]). Native radios give arrows+Space for free.
  - Text fields: visible `<label for>`; helper text via `aria-describedby`; avoid placeholder-only labels; set `autocomplete=off` where needed.
  - Selects: native `<select>` (NVDA COMBOBOX is always focus mode [H S4]); avoid custom comboboxes.
  - Checkboxes: native; group in fieldset.
  - Disclosure: `<button aria-expanded aria-controls>` (aria-expanded supported in Chrome for JAWS [H S8]); keep focus on the button.
  - Live "would say" result: one element `role="status"` (implicit polite), rendered once and visible; update text with a 400-700 ms debounce; no second live ancestor; plus an explicit "Speak preview" button, because live updates in NVDA/JAWS/Narrator are all polite and may be swallowed [H S14]. Never put the result inside `aria-describedby` that changes (dynamic describedby did not announce in NVDA+Firefox or Narrator+Edge, and varied by Chrome version for JAWS [H S14]).
  - Confirm dialogs: `role="alertdialog"` with `aria-labelledby` and `aria-describedby` (message); focus the safest button; Enter/Space activate; Escape cancels; restore focus to the opener on close.
  - **Escape risk (NVDA)**: when focus mode was entered automatically, Escape returns NVDA to browse mode [H S1]. Whether that same Escape is consumed or also reaches the page was not confirmed (section 9). Offer a visible "Cancel" button and test Escape in both modes.
  - Focus trap: Tab cycles inside; the rest of the page `inert` (not just `aria-hidden`), so browse-mode arrows cannot read background content.

### (c) Review pane (plain list of recent lines)

- **NVDA**: a static `<ul>` stays in browse mode (not focus mode), so arrows read it line by line; `L`/`I` jump list/list item [H S1]. Making list items focusable switches to focus mode on focus (LISTITEM) [H S4] and then the user must use your key handling, not NVDA's. Reported: NVDA treats ARIA listitem differently from JAWS [M].
- **JAWS**: lists navigable by `L`/`I` [H S7, S8]. Forms mode not entered on static content.
- **Narrator**: scan mode `L`/`I` [H S11].
- Recommendation: default = static `<ul aria-label="Recent lines">` with one `<li>` per line (plain text, no nested interactive elements, no per-line buttons). A command (Alt+Shift+R) calls `.focus()` on the container (`tabindex=-1`) or the newest item (`tabindex=-1`), which puts NVDA in browse mode [derived from H S4 rule 3] so Up/Down just work. Cap to e.g. 200 items, newest last. Provide Home/End note in help. Also offer a second mode ("interactive list") with roving tabindex and your own arrows/PageUp/PageDown/Home/End, because focus-mode behaviour is more uniform across NVDA, JAWS and Narrator. Decide by testing (section 8). Never use `role=listbox` unless options are selectable.
- Do not re-render the whole list on each new line (focus and the SR's place are lost); append nodes.

### (d) Append-only streaming live region and announcements

- All three readers treated polite and assertive alike in the 2026 tests (first break), and `role=alert` is the only interrupting construct (NVDA); JAWS did not even prepend "alert" [H S14].
- Design: one `role="log"` (implicit polite, additions only) container, **present in the DOM and visible to AT before any content is added**, never `display:none`/`hidden`/`aria-hidden` [H S14]; append **complete lines** as separate child elements (no character streaming, no token-by-token updates); batch bursts into one node per 250-500 ms; limit rate (the SR will queue and fall behind; offer "announce latest only" mode); trim old nodes from the top (removals not announced because relevant=additions [M]). Keep an `aria-live` off switch in Accessibility settings and a separate "alerts" `role="alert"` element for rare urgent messages (pages, disconnect). Do not mirror the same line into both log and alert.
- Do not put the log inside the dialog or toolbar. Use a second `role="status"` for transient app status ("Connected").
- JAWS users may filter live regions with Win+Ctrl+Dash; NVDA's report-dynamic-content setting is for terminal-like content [H S1/S7]; always keep the review pane as the truth.
- Alternatives: (i) `document.ariaNotify()` feature-detected, fallback to the log [M]; (ii) NVDA controller client `nvdaController_speakText` from the Go host (Windows only; LGPL; skip when locked) [H S3]; (iii) Tolk for JAWS/NVDA (unmaintained) [H S22]. These bypass the DOM, ignore the user's live-region settings, and can double-speak; make them opt-in and mutually exclusive with the log.

### (e) Shortcuts Alt+Shift+A,R,I,O,L,P,N,B,T,S,Q,W

- **NVDA/JAWS/Narrator**: none of the three has a default Alt+Shift+letter command in what I read (NVDA: not in the partial guide; JAWS: only Alt+Shift+Insert+W; Narrator: no Alt+Shift/Ctrl+Shift commands listed) [H S7, S10, S21].
- Browser/OS conflicts (section 6): Chrome: Alt+Shift+T, I, A, N; Edge: B, I, T; Windows: Alt+Shift+P (File Explorer details pane); Alt+Shift alone may be configured as the input-language hotkey. These are browser-UI/OS keys; in WebView2 they may not exist or can be suppressed (S18).
- Because modifiers are involved, the "character key shortcut" WCAG 2.1.4 rule is satisfied [B].
- Add `aria-keyshortcuts="Alt+Shift+A"` on the control the shortcut activates (value form: modifiers first, then key). Support in NVDA/JAWS unconfirmed [M, H S8 "unsure"]; also list shortcuts in visible help and in the button's description.
- Implement on `keydown` (capture), match `event.code` (`KeyA`) not `event.key` (Alt+Shift changes `key` on non-Latin layouts and AltGr), require exactly Alt+Shift (not Ctrl, not Meta), `preventDefault`, ignore auto-repeat, and do not act while IME composition is active.
- NVDA browse mode traps unmapped **plain** keys ("Trap non-command gestures" default on) [H S1]; keys with Alt+Shift are not plain, so they should pass [B/unverified].
- Provide a way to remap and a master off-switch; add a single "Shortcuts help" key.

### (f) First-run "Accessibility mode" question dialog

- Cannot assume the user has accessibility mode on; the first dialog must work cold for SR users and sighted users.
- Windows: Chromium only builds the full accessibility tree on demand when a screen reader is detected [H S17]; at first launch the tree may be incomplete for a moment. Mitigations: show the dialog after the document has loaded and focus has settled (>= 300-500 ms), and make the window title meaningful.
- Pattern: `role="alertdialog"`, `aria-labelledby` = "Do you use a screen reader?", `aria-describedby` = one sentence ("Accessibility mode adds a toolbar, speech-friendly announcements and keyboard shortcuts. You can change this in Settings."). Focus the primary button ("Turn on Accessibility mode"), second button "No thanks". Native `<button>`s; Enter/Space; no auto-dismiss; no timers.
- Detection hint: Windows reports a screen reader via `SPI_GETSCREENREADER` (`SystemParametersInfo`) which NVDA/JAWS/Narrator set [B/unverified]; use only to pre-select the default, never to skip asking.
- Persist the choice; offer a reachable global shortcut to reopen it.

### (g) Form validation and errors

- `aria-invalid="true"` supported by JAWS [H S8]. `aria-errormessage` "unsure" for JAWS [H S8], not verified for NVDA/Narrator. Use `aria-describedby` pointing to the error text **in addition** (and also `aria-errormessage` if desired).
- Dynamic description changes are not reliably announced (JAWS Chrome 144, NVDA Firefox, Narrator Edge) [H S14]. So on submit: render an error summary at the top (`role="alert"` once, or focus the summary heading), move focus to the first invalid field, and let that field's description be static text. Do not validate on every keystroke; validate on blur/commit. Keep `aria-required`.
- JAWS: `role=alert` not in the virtual buffer [H S8], so also keep errors as real text.
- Colour: do not rely on colour alone; do not use `title` as the only error text.

---

## 6. Reserved-key and conflict review for Alt+Shift+{A,R,I,O,L,P,N,B,T,S,Q,W}

| Combo | NVDA | JAWS | Narrator | Windows | Chrome / Edge / WebView2 |
|---|---|---|---|---|---|
| Alt+Shift+A | none seen | none | none | none | **Chrome: switch focus to inactive dialogs** [H S19] |
| Alt+Shift+R | none | none | none | none | none listed |
| Alt+Shift+I | none | none | none | none | **Chrome/Edge: open feedback form** [H S19] |
| Alt+Shift+O | none | none | none | none | none listed |
| Alt+Shift+L | none | none | none | none | none listed |
| Alt+Shift+P | none | none | none | **File Explorer: show/hide details pane** [H S19] | none listed |
| Alt+Shift+N | none | none | none | none | **Chrome: open split view** [H S19] |
| Alt+Shift+B | none | none | none | none | **Edge: focus first item in favorites bar** [H S19] |
| Alt+Shift+T | none | none | none | none | **Chrome: focus first item in toolbar; Edge: focus app bar toolbar** [H S19] |
| Alt+Shift+S | none | none | none | none | none listed |
| Alt+Shift+Q | none | none | none | none | none listed |
| Alt+Shift+J | none | none | none | none | none listed |
| Alt+Shift+W | none | none | none | none | none listed |

Additional facts:

- **Alt+Shift (pressed and released with no letter) can switch the input language/keyboard layout** on Windows when configured ("Input language hot keys"), and Left Alt+Shift is a known option; the Windows shortcut page lists Ctrl+Shift and Win+Space, not Alt+Shift [M, H S19 negative]. Alt+Shift+<letter> doesn't complete that gesture, but users who type fast may fire it. Test with two keyboard layouts installed.
- Alt+Shift+Insert+W is the only Alt+Shift key in the JAWS keystroke PDF [H S7]. Alt+Ctrl+... keys are used heavily by JAWS and Narrator (table navigation, voice rate) [H S7, S10]: **do not choose Ctrl+Alt**, which is also AltGr on many layouts [B].
- Ctrl alone stops speech in NVDA, JAWS and Narrator [H S7, S10, S21]; Alt+Shift shortcuts don't touch Ctrl, so announcements are not cut by the shortcut itself.
- WebView2: browser accelerators can be disabled with `AreBrowserAcceleratorKeysEnabled=false`; the host can still see every key through `AcceleratorKeyPressed` [H S18]. Whether the Chrome/Edge toolbar-focus shortcuts above do anything in a WebView2 control with no browser chrome is **unverified**; treat them as possible conflicts, `preventDefault` in capture phase, and test on Windows.
- Firefox uses Alt+Shift+key for accesskeys [B]; irrelevant (we're not in Firefox).
- macOS VoiceOver uses Ctrl+Option; Alt+Shift on macOS produces Option+Shift characters (e.g. Option+Shift+A) [B]: use `event.code`.
- Linux Orca: Insert/CapsLock as Orca modifier; GNOME/KDE Alt+Shift may switch layouts [B/unverified].

Conclusion: the family itself does not collide with NVDA, JAWS or Narrator defaults. Highest-risk letters are T, B, I, A, N (browser UI) and P (Explorer; irrelevant to us). If the owner wants zero overlap with Chrome/Edge, prefer keys outside {A, B, I, N, T}.

---

## 7. Developer checklist: designing for NVDA and JAWS (and Narrator)

Each item names its source.

1. Treat the WebView2 UI as a webpage: NVDA reports `msedgewebview2.exe`, browse mode, find, elements list work normally [H S6, S2].
2. Use semantic HTML first (button, input type=radio, fieldset/legend, label, select, ul/li, h1-h6, main, nav, section with name); ARIA only to fill gaps [B; supported by S12, S13].
3. Never use `role="application"` (traps users, removes browse mode; NVDA excludes it from auto-switching) [H S13, S4].
4. Give every interactive control an accessible name; every dialog an accessible name (`aria-labelledby`) [B].
5. Move focus into a dialog on open; JAWS announces `dialog` only when a child gets focus [H S8].
6. Keep `aria-describedby` on dialogs to one short sentence; NVDA users can disable object descriptions; JAWS users can re-read with Insert+Alt+R [H S1, S8].
7. Use `role=toolbar` only for 3+ controls with an `aria-label`; roving tabindex; arrow keys [H S20].
8. In NVDA, buttons inside a toolbar get focus mode on focus; test that arrows reach your handlers [H S4].
9. Keep non-interactive reading content (review pane) unfocusable list/items so NVDA stays in browse mode; focusable listitems force focus mode [H S4].
10. Use native radios/checkboxes/selects; NVDA's own rules already enumerate them (RADIOBUTTON on focus, COMBOBOX always) [H S4].
11. Don't override arrow keys for non-widget content; avoid single-letter shortcuts because virtual/browse cursors use them (JAWS A..Z, NVDA a-z, Narrator letters) [H S7, S1, S11].
12. Choose modifier-only shortcuts (Alt+Shift+letter); avoid Ctrl+Alt (JAWS/Narrator table/voice keys) and Insert/CapsLock/NVDA key chords [H S7, S10, S21].
13. Match `event.code`, `preventDefault` in capture, require exact modifiers, ignore IME composition, keep a remap UI [B].
14. Add `aria-keyshortcuts` and also document keys in text; support is unconfirmed [M, H S8 "unsure"].
15. Mark toggle buttons with `aria-pressed`; don't also change the label; JAWS may enter forms mode on pressed buttons in some cases [H S8].
16. Use `aria-expanded` + `aria-controls` on disclosure buttons; Chrome reports state in JAWS [H S8].
17. `aria-current` for current step/page: supported in Chrome in JAWS [H S8].
18. Live regions must exist and be rendered before updating; hidden regions are never announced [H S14].
19. Do not rely on assertive to interrupt: polite and assertive were treated alike in 2026 tests on all three readers; only `role=alert` interrupts (NVDA) [H S14].
20. Append whole lines as discrete nodes; don't stream characters; rate-limit and batch [B; consistent with H S14].
21. Use `role=log` for append-only text (implicit polite, additions only) and `role=status` for state text [M MDN; H S8 log supported].
22. Don't depend on dynamic `aria-describedby` for announcements [H S14].
23. Give a non-DOM, always-available alternative to every announcement (review pane) because users can filter or disable live regions (JAWS Win+Ctrl+Dash; NVDA settings) [H S7, S1].
24. Validate on submit/blur; set `aria-invalid`, link text via `aria-describedby`; focus the first invalid field; error summary [H S8 for aria-invalid; B].
25. `role=alert` doesn't appear in JAWS virtual buffer; don't make it the only place text lives [H S8].
26. Use `inert` on the background of modal dialogs so browse mode can't read behind [B].
27. Restore focus to the invoking control when a dialog closes [B].
28. Don't hide focus outlines; use `:focus-visible` with 3:1 contrast; respect Windows High Contrast (`forced-colors`) [B].
29. If NVDA's controller client is used: unmodified LGPL DLL, check lock/secure screen, don't speak when locked, check version for newer functions, handle error 1717 [H S3].
30. Do not name any custom NVDA app module `msedgewebview2` [H S6].
31. Do not ship `--force-renderer-accessibility` in production; use it only to force the tree for test tools [H S17]. (If Accessibility mode must guarantee the tree, evaluate it separately; Microsoft says flags may be removed.)
32. Test with multiple browsers/engines because WebView2 evergreen updates change AT behaviour (e.g. JAWS dynamic-describedby differed between Chrome 143 and 144) [H S14, S6].
33. For `ariaNotify`, feature-detect and fall back; baseline "only means a feature is exposed not that it works" [H S14, S15].
34. Report JAWS defects with version/OS/browser/test case to Freedom Scientific's standards-support tracker [H].
35. Narrator: test in Edge-based WebView2 with scan mode on and off; scan mode turns off only in edit fields [H S11, S12].

---

## 8. How to test

### 8.1 NVDA (free)

1. Download from https://www.nvaccess.org/ (current release; NVDA 2025.1 or later removes the system-focus option, 2026.3 adds controller v3). Install, or use the portable copy (audio ducking is not supported in portable copies [H S1]).
2. Start: Ctrl+Alt+N (installed default) [H S21]. First-run dialog: choose "Use CapsLock as an NVDA modifier key" if on a laptop (Caps Lock pressed twice toggles the real Caps Lock) [H S12].
3. Tools > **Speech Viewer** (check "Show Speech Viewer on startup") to read output without audio; hover/focus it to pause and copy [H S1, S12].
4. NVDA menu (NVDA+N) > Preferences > Settings:
   - Browse Mode: leave "Automatic focus mode for focus changes" **on**; test once with it off. "Audio indication of focus and browse modes" **on** (hear the high/low beep) [H S1, S12].
   - Object Presentation: enable "Report object descriptions", "Report object position information", "Report object shortcut keys"; test again with descriptions off [H S1].
   - Document Formatting / Speech: leave verbosity at defaults for the first pass; then try a user-like config; do not change punctuation level mid-test [H S12].
   - Advanced: note "Report live regions" and "Use UIA with Microsoft Edge and other Chromium based browsers" (test both settings) [H S1].
5. NVDA+Ctrl+F1 on the app window to confirm `msedgewebview2.exe` and the app module [H S6].
6. NVDA+Space to toggle modes manually; NVDA+Shift+Space for the third "cursor keys browse, letters go to the app" mode [H S6]. Press Escape in an auto-switched focus mode to see the behaviour (section 5b).
7. NVDA+F7 element list; `H`, `B`, `F`, `L`, `I`, `D`, `R` in browse mode.
8. NVDA+F1 log viewer for errors; NVDA+Ctrl+F3 reload plugins.

### 8.2 JAWS (trial)

1. Download the demo from the Freedom Scientific website (https://www.freedomscientific.com/) [M; page not read]. Install, restart as asked.
2. Demo runs **40 minutes per session**; restart the computer (not just the app; disable Windows fast startup if the timer does not reset) for a new session [M]. Check the EULA for permitted testing use [M].
3. Choose Desktop (Insert) or Laptop (Caps Lock) keyboard layout at setup [H S7].
4. Settings Center (Insert+F2): Web/HTML/PDF > Reading; set Web Verbosity Low/Medium/High (affects landmark/region announcements) [M]; enable Auto Forms Mode (default); turn on the **Speech History** viewer (Insert+Space then H, shows recent speech) [B/unverified] for capture.
5. Keys while testing: Insert+Z toggle virtual cursor; Num Pad Plus exits forms mode; Insert+F6 headings list; Insert+F5 form fields; Insert+F7 links; Insert+Alt+R describedby; Win+Ctrl+Dash live-region filter; Insert+Shift+F1 element info; Q main region, R region, A radio, B button [H S7, S8, S9].
6. Test with Chrome-based WebView2 and Edge; record JAWS version and Chrome/Edge version [H S14].

### 8.3 Narrator

Win+Ctrl+Enter starts/stops [H S10]; Caps Lock or Insert is the Narrator key; Narrator+Space scan mode [H S11]; Narrator+3 pass-through keys [H S10].

### 8.4 What to listen for

**Toolbar**
- On entry: "Accessibility commands, toolbar" (or start message), then button name, role, state; ideally position.
- Arrow keys move between buttons (focus mode beep in NVDA). Tab leaves the toolbar in one press; Shift+Tab returns to the last-used button.
- Pressing a toggle announces new state once, not label+state twice.

**Rule dialog**
- On open: dialog name (and description if any), then the first focus target. Not silent (JAWS), not reading the whole dialog.
- Each step: step heading read once; fields in order; radios read legend, label, "1 of N", checked state.
- Selects: label, value, changes read; checkbox state; disclosure "collapsed/expanded".
- "Would say" text: read once, after typing pauses, not each keystroke, not repeated on focus.
- Confirm dialog: message read; default button named; Escape cancels; focus returns to opener.

**Review pane**
- Browse mode: Up/Down reads one line at a time; NVDA says "list with N items" on entry; no focus-mode beep unless items are focusable.
- In JAWS, `L`/`I` move by list/item; in Narrator scan mode same.
- No duplicate reading of live content when navigating into the pane.

**Live region/announcements**
- Each new line read once, in order, without cutting off the user's own typing feedback; burst of 20 lines not read as 20 interruptions; no repeated reading when the log is trimmed.
- Compare: NVDA vs JAWS vs Narrator timing, and with Speech Viewer / JAWS Speech History to catch drops.

**Shortcuts**
- Pressing each Alt+Shift+letter in browse mode and focus mode of each reader performs the action once; check no browser/OS UI appears (feedback form, toolbar focus), no layout switch with two keyboard layouts, and no speech cut off.

**First-run dialog**
- Dialog is spoken at first launch with no prior state; Enter on the default button turns the mode on; choice persists.

**Validation**
- Submitting an invalid form: summary or first-field error is spoken once; invalid field reads "invalid entry" plus error text on re-focus.

---

## 9. Unverified items and gaps

1. NVDA User Guide Commands Quick Reference and the Browse Mode/dialog prose were read only through a summariser; a complete key list and the exact dialog-reading sentence are not confirmed.
2. Whether NVDA's Escape in auto focus mode is also forwarded to the page (relevant to closing dialogs) was not confirmed.
3. Default of "Automatic focus mode for focus changes" was not confirmed from the guide (assumed on).
4. NVDA and JAWS behaviour with `aria-keyshortcuts`, `aria-errormessage`, `switch`, `aria-description` in Chromium: not confirmed.
5. Whether Chromium exposes position-in-set for toolbar buttons and what NVDA/JAWS announce: not confirmed.
6. JAWS: forms mode/application-mode docs, dialog reading, live-region off switch, Settings Center path, Speech History key: not read; items marked [M]/[B].
7. JAWS trial terms, current download URL and EULA wording: unconfirmed; the 40-minute figure is from third-party pages.
8. Whether NVDA (IA2 default) or JAWS receive `ariaNotify`; status in the current WebView2 runtime: unknown. Roselli (Jan 2026) says "Baseline only means a feature is exposed not that it works" [H S14].
9. NVDA controller client: the exact set/signatures of v1.0 functions (cancelSpeech, brailleMessage, testIfRunning) from the header not read; v3 "NVDA 2026.3" date comes from the readme and should be rechecked.
10. Chrome/Edge toolbar-focus shortcuts (Alt+Shift+T/B/A/I/N) may not exist in WebView2; not tested.
11. Windows Alt+Shift input-language hotkey default not confirmed by Microsoft docs (Windows shortcuts page lists Ctrl+Shift and Win+Space).
12. NVDA ignoring Alt+Shift: absence of evidence only; add-ons may bind these keys on a user's machine.
13. WebView2: no official accessibility concept page was found (404); native UIA default rollout version (126 vs 138) conflicts between sources.
14. WKWebView/VoiceOver and WebKitGTK/Orca not researched here.
15. All "reported" live-region behaviour is from Roselli's test page (Firefox for NVDA); NVDA + Chromium specifically was not found.
16. Testing in this session was desk research only; nothing was run in NVDA, JAWS or Narrator.
