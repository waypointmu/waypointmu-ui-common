# Accessibility debug log

A log of what the app hands to the screen reader and why, written as text, so you can compare it with what the reader actually says.
Made for testing with VoiceOver now, NVDA and JAWS later. The reader's name is never recorded.

## Privacy

The log contains **text from the games you play**. It is kept in memory on this computer only, is never sent anywhere, is not part of bug
reports or diagnostics, and is gone when you quit. Recording is **off at every start**. Saving to a file is always your own action.

## Turning it on

* Accessibility manager (Alt+Shift+F) > section **Debug log** > **Record an accessibility log**, or type `/accessibility log on`.
* **Caption of the last announcement** shows the last announcement as text in a strip at the bottom of the window, for someone who can see.
  The strip is hidden from the accessibility tree and inert, so the reader never says it twice.
* **Entries kept** sets the size of the ring (default 2000, from 100 to 50000); the oldest entries go first.

## A test session with VoiceOver (or NVDA, JAWS)

1. Turn Accessibility mode on, then the log (above). Optionally turn the caption on for a helper.
2. Play the scenario: connect, look at a room, wait for a burst of text, switch worlds, open dialogs.
3. When the reader says something wrong, late, twice or not at all, press **Alt+Shift+J** (Mark). It works in every screen and says
   "Marked, number N". Or type `/accessibility log mark what you heard`. The marker is a timestamped line, so what you heard lines up with the log.
4. Open the manager > Debug log to look, or type `/accessibility log show`. Use **Save as text** (or `/accessibility log save`; `save json` for JSON)
   and choose where the file goes. **Copy all** puts it on the clipboard. **Clear** empties it.
5. Send the file. It contains game text: look at it first.

Commands: `/accessibility log on | off | show | save [json] | copy | clear | mark [note]`.
Turning the log off keeps what was recorded until you clear it or quit.

## What is recorded

* **Announcements handed over**: channel (live region polite, live region game text, live region alert, ariaNotify, native announcement), the exact
  text, priority, world, and the **source**: game line, status transition, activity in another world, TF /a11y say, `command: read last lines`
  and the other commands, accessibility log.
* **Pacer state** with each one: items still waiting, estimated seconds of speech waiting, estimated seconds handed over, items dropped and why
  (flood cap, batch cleared, quiet command, say rate limit; stale, epoch change and the others once the announcer's pacer reports them). Without
  a pacer the log models the reader's queue itself (3 words a second); it is an estimate, not what the reader does.
* **Drops**: lines not handed over, with the reason.
* **Filter decisions**: for a line a rule changed or silenced: raw, spoken, the rule ids and the filter's own explanation.
* **Focus**: role, accessible name, landmark path and the cause: `user key: Tab`, `user pointer`, `programmatic focus() from <caller>` (the app
  called `element.focus()`), or `unknown` (the screen reader or the system moved it).
* **Shortcuts handled** (Alt+Shift+letter), **dialogs** opened and closed, **world switches**, **connection changes**.
* **Page changes**: what was really added to a live region (a MutationObserver), which proves the DOM change happened. An announcement shows
  "seen in the page" once its node was seen. ariaNotify and native announcements have no node.

The viewer and the caption are never recorded, and the viewer does not announce its own entries.

## Reading a log

Each entry: `#number +seconds-since-start clock KIND channel world source`, then the text, then `would hear` (what a reader should say:
white space collapsed; a focus change as "name, role"), `state` (handed over, seen in the page, not handed over: reason) and `pacer`.

* Compare **would hear** with what you heard at the marker. Same text but you heard something else: the reader changed it (punctuation,
  abbreviations). Not in the log at all: the app never handed it over.
* `not seen in the page yet` on a live region entry: the DOM change did not happen, so a reader cannot have said it.
* `waiting=` rising over several entries is a pile-up; the viewer's **Timeline** view lists items and speech seconds waiting per second.
* A focus entry with `programmatic` and a caller names the code that moved the focus; `unknown` means the reader or the system did.

The viewer filters by channel and world, only dropped or silenced, only focus, and a search.

## Sample

Invented text, made by the scripted scenario in `tests/a11y.debuglog.sample.test.ts` (a test keeps this block in step with it; the clock
column is local time).

<!-- sample:start -->
```text
WaypointMU accessibility log
This file contains text from the games you played. It was made on this computer and was not sent anywhere.
It does not say which screen reader is in use.
Entries: 17. Times: +seconds since the log started, then the clock.

#1 +0.000s 12:30:00.000 LOG
  Accessibility log started.

#2 +1.200s 12:30:01.200 WORLD world=Starlight
  world switched: Home -> Starlight

#3 +1.200s 12:30:01.200 DIALOG
  dialog opened: worlds

#4 +1.200s 12:30:01.200 FOCUS source=user key: Enter
  focus: button "Connect" in dialog "Worlds"
  would hear: Connect, button
  cause: user key: Enter; path: dialog "Worlds"

#5 +2.000s 12:30:02.000 CONNECTION world=Starlight
  Starlight: connecting -> connected

#6 +2.000s 12:30:02.000 ANNOUNCE polite source=status transition
  Connected to Starlight.
  would hear: Connected to Starlight.
  state: handed over (live region), not seen in the page yet
  pacer: queue=0 waiting=0s handed=0s dropped=0

#7 +2.400s 12:30:02.400 FILTER world=Starlight source=speech filter
  HP [#####-----] MP [########--] => Health 50 percent. Magic 80 percent.
  would hear: Health 50 percent. Magic 80 percent.
  state: changed by the filter
  filter: One rule changed this line (confidence 80 percent).
  T1-3: A bar became a percentage.

#8 +2.420s 12:30:02.420 ANNOUNCE game source=game line
  Health 50 percent. Magic 80 percent.
  would hear: Health 50 percent. Magic 80 percent.
  state: handed over (live region), seen in the page
  pacer: queue=1 waiting=0.73s handed=1.15s dropped=0

#9 +2.420s 12:30:02.420 DOM
  live region (polite) "New game text": added "Health 50 percent. Magic 80 percent."

#10 +2.720s 12:30:02.720 FILTER world=Starlight source=speech filter
  silenced: =-=-=-=-=-=-=-=-=-=-=
  would hear: (silent)
  state: silenced: filter muted
  filter: One rule changed this line (confidence 100 percent).
  T0-2: A line of decoration is not spoken.

#11 +4.720s 12:30:04.720 ANNOUNCE game source=game line
  The crowd shouts number 1, a long line of cheering that goes on for some time.
  would hear: The crowd shouts number 1, a long line of cheering that goes on for some time.
  state: handed over (live region), not seen in the page yet
  pacer: queue=1 waiting=0.58s handed=3.3s dropped=0

#12 +4.780s 12:30:04.780 ANNOUNCE game source=game line
  The crowd shouts number 2, a long line of cheering that goes on for some time.
  would hear: The crowd shouts number 2, a long line of cheering that goes on for some time.
  state: handed over (live region), not seen in the page yet
  pacer: queue=2 waiting=6s handed=8.78s dropped=0

#13 +4.840s 12:30:04.840 ANNOUNCE game source=game line
  The crowd shouts number 3, a long line of cheering that goes on for some time.
  would hear: The crowd shouts number 3, a long line of cheering that goes on for some time.
  state: handed over (live region), not seen in the page yet
  pacer: queue=3 waiting=11.42s handed=14.26s dropped=0

#14 +4.900s 12:30:04.900 DROP
  12 of 15 lines over the cap of 3 were not spoken
  state: not handed over: flood cap
  pacer: queue=4 waiting=16.84s handed=19.74s dropped=12(flood cap:12)

#15 +4.900s 12:30:04.900 ANNOUNCE game source=game line
  12 more lines, review with Alt+Shift+R
  would hear: 12 more lines, review with Alt+Shift+R
  state: handed over (live region), not seen in the page yet
  pacer: queue=4 waiting=16.84s handed=19.74s dropped=12(flood cap:12)

#16 +6.400s 12:30:06.400 MARK
  MARK: VoiceOver read the cheering twice

#17 +7.300s 12:30:07.300 ANNOUNCE alert assertive source=status
  Connection lost.
  would hear: Connection lost.
  state: handed over (live region), not seen in the page yet
  pacer: queue=0 waiting=0s handed=21.89s dropped=12(flood cap:12)
```
<!-- sample:end -->

## For developers

`src/a11y/debuglog.ts` (the ring, pure), `DebugTaps.tsx` (focus, DOM, dialogs, worlds, caption), `debugfilter.ts`, `debuglogio.ts` (copy, save),
`packages/wp-screenreader/src/DebugLogSection.tsx` (the viewer). The announcer calls `logAnnounce`; a new channel or a pacer calls
`logAnnounce` / `logDrop` and `setPacerProvider` for its own fields. Every call costs one test while the log is off.
