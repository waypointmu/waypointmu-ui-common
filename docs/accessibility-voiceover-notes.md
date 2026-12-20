# Known VoiceOver behaviour and what we did

Written after a real VoiceOver (macOS) test of the desktop client in Accessibility mode, from the owner's caption panel. Not every
statement here has been re-tested on a Mac after the fixes: see "Unverified" at the end.

## What was heard

1. Typing `l` in a MUSH room: VoiceOver spoke the last exit line of the previous room, then the new room's divider id, the room name, the
   area banner, "Room Contents:", and then nothing. The contents (about 10 lines) and the exits were never spoken. Whether it was cut off or
   the screenshot was taken mid-speech was not known.
2. Typing `look` again and again in another room: the screen showed the new output each time, VoiceOver was still speaking the contents of an
   earlier room several looks back.

## Diagnosis

- Number 2 is a speech backlog. Every batch was appended to a polite live region. VoiceOver queues polite live region text and speaks it
  at its own pace; nothing the page does (removing nodes, clearing the region) removes what VoiceOver has already queued. Our "quiet"
  command emptied only our own nodes. A look is about 120 words, which is more than half a minute at a typical rate; ten looks a second apart
  is minutes. Hence "latest wins" had to be built in the client, which is the only side where text can still be dropped (the pacer).
- Number 1, the cut-off, has the same cause plus our batching: a fixed window from the FIRST line (150 ms) split a burst that arrives over
  100 to 300 ms in chunks into 2 or 3 live region updates, and the 25 line cap kept the first lines of each. VoiceOver is known to drop or
  truncate polite text when updates arrive while it is speaking (accessibility-research.md, "VoiceOver can lose polite text"). So the last
  part of a burst, the longest, was the one that was lost. This is a diagnosis from the code and the report, not from a recording:
  the part about what VoiceOver did internally is inference.
- The stale first line is not a line our code replays. We checked: `WorldFilter.lastSeq` only moves forward, the batcher emptied itself on
  every flush, and with the default filter choices the last exit line of an output is not held (checked by feeding exit lines through the
  default filter: nothing is held, each line comes out at once). The spoken form of that first line (`<TL>, KickAss Turbolift, - ...`) is
  exactly how our filter speaks an exit line, so it was spoken from our region earlier: it was still in VoiceOver's queue, behind the
  backlog, when the caption panel was read. So "the batch started with stale text" is the same backlog seen at its edge, not a second bug.
  One real way a stale line can join a batch exists and is fixed too: with the advanced table rule (T1-1) on, exit lines look like a
  table and the last one is held until a non-table line, the 150 ms hold or a key press arrives; the key press flushes it into the same
  batching window as the next output. A room look is now taken whole by T2-3 and ends at the first line that is not an exit, and a new
  epoch (Enter) drops what has not been handed over.

## What we did

- `src/a11y/pacer.ts`: coalescing, line cap with a count and where to hear the rest, a budget of estimated speech, epochs on send,
  staleness, important lines kept, high priority for the first announcement of an epoch.
- T2-3 room summary and T1-11 "same as before" (speech-filter.md): a room look is about 25 words instead of 120; the same room again is two
  words.
- Alt+Shift+G reads the newest room in full; Alt+Shift+B reads the newest block whole.
- The macOS announcement path, below.
- Not fixable from the page: interrupting a live region that VoiceOver is already speaking. With the live region the best the client can do
  is not to pile up. Only the native announcements can interrupt.

## The macOS announcement API (verified against Apple's documentation)

- `NSAccessibilityPostNotificationWithUserInfo(element, NSAccessibilityAnnouncementRequestedNotification, userInfo)` (Swift:
  `NSAccessibility.post(element:notification:userInfo:)` with `.announcementRequested`), AppKit, macOS 10.7 and later. "This notification
  posts when an app needs to make an announcement to the user. If VoiceOver is enabled, it's presented via speech and/or braille.
  Otherwise, it does nothing." https://developer.apple.com/documentation/appkit/nsaccessibility-swift.struct/notification/announcementrequested
- The `userInfo` needs `NSAccessibilityAnnouncementKey` (a localized string; an attributed string is allowed for language and pronunciation)
  https://developer.apple.com/documentation/appkit/nsaccessibility-swift.struct/notificationuserinfokey/announcement
  and takes `NSAccessibilityPriorityKey` with an `NSAccessibilityPriorityLevel` (`high`, `medium`, `low`), macOS 10.9 and later:
  https://developer.apple.com/documentation/appkit/nsaccessibility-swift.struct/notificationuserinfokey/priority and
  https://developer.apple.com/documentation/appkit/nsaccessibilityprioritylevel
- What the priority does, per Apple: it "can help an assistive app determine how to handle the corresponding notification. An example ... is
  VoiceOver which decides whether to speak an announcement immediately or after the current speech has finished." Apple does not say which
  level does which. That high interrupts and medium or low queue is the common reading and what we assume; it has not been confirmed by a
  recording here.
- Element: Apple's own sample posts on `NSApp.mainWindow`. We post on the main window, else the key window, else `NSApp`. We do not post on
  the web view: the notification is about the application, and the web view's element is the web content's accessibility tree.
- Known problems found: a 2013 accessibility-dev thread reports an announcement with high priority never delivered on early 10.9 builds
  (https://lists.apple.com/archives/accessibility-dev/2013/Jul/msg00020.html, only the existence of the report was confirmed: the page did not
  load for a summary). Nothing specific about WKWebView apps was found in Apple's pages; Wails apps are WKWebView apps, so this is an area to
  test, not a known problem.
- Threading: the call is made on the main queue (`dispatch_async`).

Implementation: `internal/platform/announce_darwin.go/.m/.h` (`Announce(text, priority)`), `announce_other.go` (always false),
`App.AnnounceNative(text, priority)` and `App.AnnounceNativeAvailable()`. In the UI: `src/a11y/nativeAnnounce.ts`. The setting "Speak through
VoiceOver announcements (macOS)" (Accessibility manager, Verbosity and speech) is off by default and shown only when the app reports it. When it is
on, every channel (status, alerts, game text) goes to the system call INSTEAD of the live region, never both. Priorities: alerts and the
first announcement of an epoch and important lines are high, the rest medium. If a call returns false or throws, that text is spoken through
the live region and the path stays off until the setting is switched off and on. The text never leaves the machine and is not logged
(accessibility-privacy.md).

## Unverified

- No real VoiceOver run after these changes: whether high priority interrupts on current macOS, whether VoiceOver coalesces our
  announcements, how it treats an announcement posted while the web view has focus, and the right default rate (210 words per minute is an
  assumption; set it to what the reader speaks).
- Whether the original cut-off is VoiceOver truncating or the screenshot being mid-speech.
- The estimate of speaking time is words over a rate, with a small pause per line; VoiceOver's own voice, rate and punctuation settings change it.
