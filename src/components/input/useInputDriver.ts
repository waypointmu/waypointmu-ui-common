// The input line without its looks: the draft, its history, the input modes, the client's own slash
// commands and the one way a typed line is sent. InputLine is its web view; a shell with a native
// input bar supplies its own (UIOverrides.inputBar) and drives the same functions.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { MutableRefObject, SetStateAction } from 'react';
import { applyCommand, initialEdit, NO_NAV } from '../../lib/keymap';
import type { EditCommand, EditState } from '../../lib/keymap';
import { byteOffset, indexOfByte, isTfBound } from '../../lib/tfkeys';
import { can } from '../../lib/caps';
import { loadDraft, saveDraft } from '../../lib/drafts';
import type { InputDraft } from '../../lib/drafts';
import { stashHandoff, takeHandoff } from '../../lib/inputHandoff';
import { HISTORY_USE_EVENT, TOGGLE_EDITOR_EVENT } from '../../lib/inputevents';
import type { HistoryUseDetail } from '../../lib/inputevents';
import { worldKey } from '../../lib/worldkey';
import { LineProvenance, wasEntered } from '../../lib/provenance';
import { prepareBlock } from '../../lib/softcode';
import { sendBlock } from '../../lib/blocksender';
import type { BlockProgress, BlockSend } from '../../lib/blocksender';
import { parseUploadCommand } from '../../lib/upload/command';
import { beginUpload } from '../../lib/upload/store';
import { getHistory, recordHistory, seedHistory } from '../../state/history';
import { CONSOLE_ID, useSessions, useSettings, useUi } from '../../state/stores';
import { INSERT_EVENT, openHelp, parseHelpCommand } from '../../help/command';
import type { InsertDetail } from '../../help/command';
import { parseAccessibilityCommand, runAccessibilityCommand } from '../../a11y/commands';
import { useA11y } from '../../a11y/store';
import { SPEECH_INSERT_EVENT, parseSpeechCommand, speechAction, speechStatusText, takePending } from '../../state/speech';
import type { SpeechInsertDetail } from '../../state/speech';
import { useShape } from '../../gplus/shape';
import { parts } from '../../parts';
import { inputModeCommand, useInputModes } from './inputModes';
import type { CodeEditorHandle } from '../codeeditor/types';

/** What the driver asks of the field that shows the line. A native bar has none of it. */
export interface InputField {
  /** The selection, when the field shows `text`. */
  selection(text: string): [number, number] | undefined;
  /** Select this once the loaded text is in the field. */
  select(sel: [number, number]): void;
  /** Where the caret is; with `focusedOnly`, only while the field has the focus. */
  caret(focusedOnly: boolean): number | null;
  focus(): void;
  /** The multi-line editor, while it is open. */
  editor(): CodeEditorHandle | null;
}

export const blockOpts = (): { join: boolean; stripBlank: boolean } => {
  const s = useSettings.getState().settings;
  return { join: s.softcodeJoin, stripBlank: s.stripBlankLines };
};

/** What survives a tab switch, a /dc and a restart: the text (one line or many), the editor flag, the caret and the selection. */
const draftOf = (editor: boolean, text: string, sel?: [number, number]): InputDraft => {
  if (!editor && text === '') return { editor: false, text: '' };
  const d: InputDraft = { editor, text };
  if (sel) {
    const a = Math.min(sel[0], text.length);
    const b = Math.min(sel[1], text.length);
    d.cursor = Math.min(a, b);
    if (a !== b) d.selEnd = Math.max(a, b);
  }
  return d;
};

/** Text inserted at a position, with a space before it when it would run into a word. */
const spaced = (text: string, at: number, ins: string): string =>
  at > 0 && !/\s/.test(text[at - 1] ?? '') ? ` ${ins}` : ins;

export interface InputDriverOptions {
  sessionId: string;
  remoteEcho: boolean;
  disabled?: boolean;
  /** The web view's field. Left out by a native bar, which has no multi-line editor. */
  field?: MutableRefObject<InputField>;
}

export function useInputDriver({ sessionId, remoteEcho, disabled, field }: InputDriverOptions) {
  const engine = useUi((s) => s.engine);
  const session = useSessions((s) => s.sessions[sessionId]);
  const key = session ? worldKey(session) : sessionId;
  const a11y = useA11y((s) => s.enabled);
  // this input bar is the one in front (the talk key belongs to it)
  const fg = useSessions((s) => s.fg);
  const anyTabs = useSessions((s) => s.order.length > 0);
  const consoleOpen = useUi((s) => s.consoleOpen);
  const showingConsole = consoleOpen || !anyTabs || !fg;
  const inFront = sessionId === CONSOLE_ID ? showingConsole : !showingConsole && fg === sessionId;

  const [st, setState] = useState<EditState>(() => initialEdit());
  // the newest state, also between a change and the render that shows it: a native bar's messages
  // can follow one another faster than that
  const now = useRef(st);
  now.current = st;
  const setSt = useCallback((next: SetStateAction<EditState>): void => {
    if (typeof next !== 'function') now.current = next;
    setState((s) => (now.current = typeof next === 'function' ? next(s) : next));
  }, []);
  // a phone or a tablet held upright (web only): the plain input alone, which grows with what is
  // typed. The multi-line editor the player had is kept for a window with room.
  const compact = useShape(can('adaptiveLayout')) !== 'wide';
  const [wantsEditor, setEditor] = useState(false);
  // no code editor in Accessibility mode, nor where the app leaves it out
  const editor = !!field && wantsEditor && !compact && !!parts().EditorPane && can('codeEditor') && !a11y;
  const [progress, setProgress] = useState<BlockProgress | null>(null);
  const blockRef = useRef<BlockSend | null>(null);
  const loadedKey = useRef('');
  const latest = useRef<{ editor: boolean; wantsEditor: boolean; compact: boolean; text: string; sel?: [number, number] }>({
    editor,
    wantsEditor,
    compact,
    text: st.text,
  });
  const selOf = (): [number, number] | undefined => field?.current.selection(latest.current.text);
  // is what the line holds the player's own (lib/provenance.ts)?
  const own = useRef(new LineProvenance());

  useEffect(() => {
    latest.current = { editor, wantsEditor, compact, text: st.text };
  });

  // Switching sessions: park the outgoing draft, load the world's draft, seed recall from the persistent history.
  useEffect(() => {
    const d = loadDraft(key);
    loadedKey.current = key;
    own.current.taint(); // a kept draft may hold what a script wrote
    setEditor(d.editor);
    const text = d.text || takeHandoff(key); // text half typed in the other shell comes across
    setSt({ ...initialEdit(text), cursor: d.text && d.cursor !== undefined ? d.cursor : text.length });
    if (d.text && d.selEnd !== undefined && d.cursor !== undefined) field?.current.select([d.cursor, d.selEnd]);
    if (engine) void seedHistory(engine, sessionId);
    return () => {
      const l = latest.current;
      saveDraft(key, draftOf(l.wantsEditor, l.text, selOf() ?? l.sel));
      if (!l.wantsEditor) stashHandoff(key, l.text);
    };
    // selOf only reads refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, key, engine]);

  // Scripts read the input box (wpmu.input.get, Mudlet's getCmdLine): the engine keeps what it
  // holds. Nothing typed at a password prompt is reported.
  useEffect(() => {
    if (!engine || sessionId === CONSOLE_ID || editor) return;
    void engine.inputText(sessionId, remoteEcho ? '' : st.text).catch(() => undefined);
  }, [engine, sessionId, editor, remoteEcho, st.text]);

  // A script set the text (wpmu.input.set, Mudlet's printCmdLine and friends); select: all of it.
  useEffect(() => {
    if (!engine) return;
    return engine.on('input-set', (p) => {
      if (p.session !== sessionId || editor) return;
      own.current.taint();
      setSt(initialEdit(p.text));
      if (p.select) field?.current.select([0, p.text.length]);
    });
  }, [engine, sessionId, editor, field, setSt]);

  // Keep the draft on disk (debounced) while editing.
  useEffect(() => {
    const t = setTimeout(() => {
      if (loadedKey.current === key) saveDraft(key, draftOf(wantsEditor, st.text, selOf()));
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, wantsEditor, st.text, st.cursor]);
  // a reload or the window closing inside the debounce: write the draft now
  useEffect(() => {
    const flush = (): void => {
      const l = latest.current;
      if (loadedKey.current === key) saveDraft(key, draftOf(l.wantsEditor, l.text, selOf()));
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => () => blockRef.current?.cancel(), []);

  // ---- sending

  const sendOne = useCallback(
    (sid: string, l: string, byPlayer = false): void => {
      // /help is a UI feature: open the help browser instead of sending it.
      const help = parseHelpCommand(l);
      // `/help copyright` is tf-lib's own notice: the engine prints it with the library's attribution
      if (help !== null && help.toLowerCase() !== 'copyright') {
        openHelp(help);
        return;
      }
      // /upload is a UI feature too: the picker / upload dialog, never sent to the game itself.
      const up = parseUploadCommand(l);
      if (up !== null) {
        void beginUpload(engine, sid, up);
        return;
      }
      // /accessibility is a UI feature too: never sent
      const ac = parseAccessibilityCommand(l);
      if (ac !== null) {
        runAccessibilityCommand(ac);
        return;
      }
      // /speech is the microphone of this input bar (docs/design/18 B7): never sent.
      const sp = parseSpeechCommand(l);
      if (sp !== null) {
        if (sp === '') useUi.getState().toast('info', speechStatusText());
        else if (sp === 'bad') useUi.getState().toast('info', 'Usage: /speech [on | off | toggle | cancel]');
        else speechAction(engine, sid, sp);
        return;
      }
      // /inputmode: the player's own switch for package input modes, never sent
      const im = inputModeCommand(l, sid, useSessions.getState().sessions[sid]?.name ?? '');
      if (im !== null) {
        useUi.getState().toast('info', im);
        return;
      }
      if (!engine) return;
      useSessions.getState().setPrompt(sid, ''); // answered: the prompt goes (the engine says so for its own sessions, a relay's world does not)
      void (byPlayer ? engine.inputTyped(sid, l) : engine.input(sid, l)).catch((e: unknown) =>
        useUi.getState().toast('error', String(e)),
      );
    },
    [engine],
  );

  const run = useCallback(
    (lines: string[], byPlayer = false): void => {
      if (lines.length === 0) return;
      const sid = sessionId;
      const delay = useSettings.getState().settings.sendLineDelayMs;
      if (delay > 0 && lines.length > 1) {
        setProgress({ sent: 0, total: lines.length });
        const b = sendBlock(lines, delay, (l) => sendOne(sid, l, byPlayer), setProgress);
        blockRef.current = b;
        void b.done.then((r) => {
          setProgress(null);
          if (blockRef.current === b) blockRef.current = null;
          if (r.cancelled && r.sent < r.total)
            useUi
              .getState()
              .toast('info', `Block cancelled: ${r.total - r.sent} of ${r.total} lines not sent`);
        });
      } else {
        sendBlock(lines, 0, (l) => sendOne(sid, l, byPlayer));
      }
    },
    [sessionId, sendOne],
  );

  const record = (text: string): void => recordHistory(engine, sessionId, text.replace(/\s+$/, ''));

  const modes = useInputModes(sessionId, session?.name ?? '', session?.state === 'connected');
  /** Sends with the chosen mode's prefix (the engine adds it). False: no mode, or a command line. */
  const sendInMode = (text: string, byPlayer: boolean): boolean => {
    if (remoteEcho || !modes.line || !engine?.inputModeSend || text.startsWith('/')) return false;
    useSessions.getState().setPrompt(sessionId, '');
    void engine.inputModeSend(sessionId, text, modes.line, byPlayer).catch((e: unknown) => {
      // nothing went: give the line back
      setSt((s) => (s.text === '' ? { ...s, text, cursor: text.length, nav: NO_NAV } : s));
      useUi.getState().toast('error', String(e));
    });
    return true;
  };

  /** The one way a line goes: history, the input mode, the Cmd / Say / Pose choice, the client's slash commands. */
  const send = (text: string): void => {
    const byPlayer = own.current.isMine(text);
    own.current.submitted(text, byPlayer);
    if (parseUploadCommand(text) === null) record(text); // an upload is recorded by its dialog, as `/upload <file name>`
    const phone = document.documentElement.dataset.wpmuForm === 'phone';
    const outgoing = parts().outgoing;
    if (sendInMode(text, byPlayer)) return;
    const sent = phone && outgoing ? outgoing(text, sessionId, session?.name ?? '') : text;
    for (const l of sent.split('\n')) sendOne(sessionId, l, byPlayer);
  };

  /** What is typed at a password prompt: sent, never recorded, never kept. */
  const sendPassword = (text: string): void => {
    if (engine)
      void engine
        .inputTyped(sessionId, text)
        .catch((e: unknown) => useUi.getState().toast('error', String(e)));
  };

  // Hooks for events registered once: always call the newest closures.
  const api = useRef({ run, record, toggle: (): void => undefined, load: (_t: string): void => undefined });
  useEffect(() => {
    api.current = {
      run,
      record,
      toggle: () => {
        if (field && can('codeEditor') && !remoteEcho && !disabled && !latest.current.compact) setEditor((e) => !e);
      },
      load: (text) => {
        if (!wasEntered(text)) own.current.taint();
        else own.current.edit('', text);
        if (field && can('codeEditor') && text.includes('\n') && !latest.current.compact) setEditor(true);
        setSt((s) => ({ ...initialEdit(text), kill: s.kill }));
        setTimeout(() => (latest.current.editor ? field?.current.editor()?.focus() : field?.current.focus()), 0);
      },
    };
  });

  useEffect(() => {
    const onToggle = (): void => api.current.toggle();
    const onUse = (ev: Event): void => {
      const d = (ev as CustomEvent<HistoryUseDetail>).detail;
      if (!d || d.handled || d.sessionId !== sessionId || remoteEcho || disabled) return;
      d.handled = true;
      if (d.send) {
        api.current.record(d.text);
        api.current.run(
          d.text.includes('\n') ? prepareBlock(d.text, blockOpts()) : [d.text],
          wasEntered(d.text),
        );
      } else api.current.load(d.text);
    };
    // "Insert into input" from the help browser: put text at the cursor, never send it.
    const onInsert = (ev: Event): void => {
      const d = (ev as CustomEvent<InsertDetail>).detail;
      if (remoteEcho || disabled || !d || d.handled) return;
      d.handled = true;
      own.current.taint();
      const ed = latest.current.editor ? field?.current.editor() : null;
      if (ed) {
        ed.insertAtCursor(d.text);
        return;
      }
      const at = field?.current.caret(false) ?? null;
      setSt((s) => {
        const c = Math.min(at ?? s.cursor, s.text.length);
        return {
          ...s,
          text: s.text.slice(0, c) + d.text + s.text.slice(c),
          cursor: c + d.text.length,
          nav: NO_NAV,
        };
      });
    };
    // a phrase spoken into this input bar (speech to text, route "input"): at the cursor, never sent
    const speak = (text: string): void => {
      own.current.taint();
      const ed = latest.current.editor ? field?.current.editor() : null;
      if (ed) {
        ed.insertAtCursor(text);
        return;
      }
      const at = field?.current.caret(true) ?? null;
      setSt((s) => {
        const c = Math.min(at ?? s.cursor, s.text.length);
        const ins = spaced(s.text, c, text);
        return {
          ...s,
          text: s.text.slice(0, c) + ins + s.text.slice(c),
          cursor: c + ins.length,
          nav: NO_NAV,
        };
      });
    };
    const onSpeech = (ev: Event): void => {
      const d = (ev as CustomEvent<SpeechInsertDetail>).detail;
      if (!d || d.handled || d.sessionId !== sessionId || remoteEcho || disabled) return;
      d.handled = true;
      speak(d.text);
    };
    if (!remoteEcho && !disabled) {
      const waiting = takePending(sessionId);
      if (waiting) speak(waiting);
    }
    window.addEventListener(TOGGLE_EDITOR_EVENT, onToggle);
    window.addEventListener(HISTORY_USE_EVENT, onUse);
    window.addEventListener(INSERT_EVENT, onInsert);
    window.addEventListener(SPEECH_INSERT_EVENT, onSpeech);
    return () => {
      window.removeEventListener(TOGGLE_EDITOR_EVENT, onToggle);
      window.removeEventListener(HISTORY_USE_EVENT, onUse);
      window.removeEventListener(INSERT_EVENT, onInsert);
      window.removeEventListener(SPEECH_INSERT_EVENT, onSpeech);
    };
    // field is a ref
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, remoteEcho, disabled]);

  // ---- for a bar that is not a text field of this page

  /** The player's own typing turned the line into `text`. */
  const setDraft = (text: string): void => {
    const s = now.current;
    if (remoteEcho || disabled || text === s.text) return;
    own.current.edit(s.text, text);
    setSt({ ...s, text, cursor: text.length, nav: NO_NAV });
  };

  /** Sends `text` as the line, and empties it. */
  const submit = (text: string): void => {
    if (disabled) return;
    if (remoteEcho) return sendPassword(text);
    setDraft(text);
    setSt({ ...initialEdit(), kill: now.current.kill });
    send(text);
  };

  const recall = (cmd: EditCommand): void => {
    if (remoteEcho || disabled) return;
    const s = now.current;
    const next = applyCommand(s, cmd, getHistory(sessionId)).state;
    if (next.text !== s.text) own.current.recall(s.text, next.text);
    setSt(next);
  };
  const historyUp = (draft?: string): void => {
    if (draft !== undefined) setDraft(draft);
    recall('history-prev');
  };
  const historyDown = (): void => recall('history-next');

  /** What Tab does here: TinyFugue's binding (completion, unless the player changed it). */
  const complete = (text: string, cursor: number): void => {
    setDraft(text);
    if (remoteEcho || disabled || !engine || !isTfBound('^I')) return;
    const wasMine = own.current.isMine(text);
    void engine
      .tfKey(sessionId, '^I', text, byteOffset(text, cursor))
      .then((r) => {
        if (!r.handled || now.current.text !== text) return; // typed on: the answer is for an old line
        own.current.bound('^I', wasMine, text, r.text);
        setSt((s) => ({ ...s, text: r.text, cursor: indexOfByte(r.text, r.cursor), nav: NO_NAV }));
      })
      .catch((e: unknown) => useUi.getState().toast('error', String(e)));
  };

  return {
    // the seam
    key,
    draft: st.text,
    setDraft,
    submit,
    historyUp,
    historyDown,
    complete,
    mode: modes.active ? `${modes.active.package}:${modes.active.mode.id}` : '',
    setMode: (id: string): void => {
      const pkg = modes.sets.find((p) => p.modes.some((m) => `${p.package}:${m.id}` === id));
      const mode = pkg?.modes.find((m) => `${pkg.package}:${m.id}` === id);
      modes.choose(pkg && mode ? { package: pkg.package, mode } : undefined);
    },
    password: remoteEcho,
    canSend: !disabled,
    inFront,
    modes,
    // what the web view draws and edits
    st,
    setSt,
    own,
    wantsEditor,
    setEditor,
    editor,
    compact,
    progress,
    blockRef,
    record,
    run,
    send,
    sendOne,
    sendInMode,
    sendPassword,
  };
}

export type InputDriver = ReturnType<typeof useInputDriver>;
