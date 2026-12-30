import { can } from '../../lib/caps';
import { uiOverrides } from '../../lib/ui';
import { blockOpts, useInputDriver } from './useInputDriver';
import type { InputField } from './useInputDriver';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { spansToRuns } from '../../lib/runs';
import { useRenderOptions, useRenderTheme } from '../../state/hooks';
import { StyledRuns } from '../output/StyledRuns';
import type { ClipboardEvent, KeyboardEvent } from 'react';
import { scriptChord, setScriptKeys } from '../../lib/scriptkeys';
import { byteOffset, hasTfBindings, indexOfByte, isTfBound, tfKeySeq } from '../../lib/tfkeys';
import { handleKey, initialEdit, keyName, NO_NAV, pasteToLines } from '../../lib/keymap';
import { checkBalance } from '../../lib/mushcode';
import type { BalanceIssue } from '../../lib/mushcode';
import type { CodeEditorHandle, CursorInfo } from '../codeeditor/types';
import { Dialog } from '../dialogs/Dialog';
import type { Keymap } from '../../lib/keymap';
import { useKeyboard, useResolvedStyle, useStyleKeymap } from '../../lib/keyboardStyle';
import { browserOwnedKey } from '../../lib/browserKeys';
import { currentChunk, lineCol, prepareBlock } from '../../lib/softcode';
import {
  MAX_LINES,
  MIN_LINES,
  clampInputHeight,
  heightBounds,
  lineHeightPx,
  storedHeight,
  withHeight,
} from '../../lib/inputsize';
import { loadEditorPrefs, saveEditorPrefs } from '../../lib/drafts';
import type { EditorPrefs } from '../../lib/drafts';
import { worldOf } from '../../lib/worldof';
import { getHistory, recordHistory } from '../../state/history';
import { useSessions, useSettings, useUi } from '../../state/stores';
import { modLabel } from '../../lib/modLabel';
import { parts } from '../../parts';
import { useA11y } from '../../a11y/store';
import { announce } from '../../a11y/announce';
import { PasswordInput } from './PasswordInput';
import { ResizeHandle } from './ResizeHandle';
import { isMudletBound, mudletTakes, qtKeyAny, qtKeyOf, setMudletBindings } from '../../mudlet/keys';
import {
  closingShortcode,
  emojiFlags,
  emojiTableNow,
  emoticonAt,
  loadEmojiTable,
  shortcodeWord,
  withSkinTone,
  typedEmoticonKey,
} from '../../lib/emoji';
import type { EmojiEntry, EmojiMatch, EmojiTable } from '../../lib/emoji';
import {
  listeningFor,
  speechAction,
  useSpeech,
} from '../../state/speech';
import { EmojiPicker, loadRecent, loadTone } from './EmojiPicker';
import { MicIcon, SmileyIcon, WidgetsIcon } from './icons';
import './emoji-speech.css';
import { DockHome } from '../../gplus/dockSlot';
import { useGplus } from '../../gplus/store';
import { InputModeChip, InputModePreview } from './inputModes';
import { typingAt, typingHelp, useAutocorrect, type TypingPlace } from '../../../packages/model-view/src/typing';

const NATIVE_DELETE = new Set(['Backspace', 'Delete', 'C-h', 'C-d']);
const DEFAULT_EDITOR_H = 240;
/** Holding the mic button or the talk key longer than this is push to talk; shorter is a tap (toggle). */
const HOLD_MS = 300;
const POPUP_MAX = 8;
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock']);

/** One conversion the next keystroke can take back (Ctrl/Cmd+Z; Backspace for an emoticon). */
interface UndoRecord {
  kind: 'colon' | 'emoticon';
  after: string;
  afterCursor: number;
  before: string;
  beforeCursor: number;
}

interface Press {
  timer: ReturnType<typeof setTimeout> | null;
  ptt: boolean;
  wasOn: boolean;
}

/** An emoji with the remembered skin tone when it takes one. */
const tonedEmoji = (e: EmojiEntry): string => {
  const t = e.skin ? loadTone() : 0;
  return t > 0 ? withSkinTone(e.emoji, t) : e.emoji;
};

export interface InputLineProps {
  sessionId: string;
  remoteEcho: boolean;
  disabled?: boolean;
  /** Shown in the empty input while it is disabled (e.g. TinyFugue holds the keyboard). */
  disabledReason?: string;
  keymap?: Keymap;
}

interface UnbalancedConfirm {
  issues: BalanceIssue[];
  /** Offset in the editor text of the checked code (0 for the whole buffer). */
  at: number;
  go(): void;
}

/** "N bracket problems on lines ...": Send anyway / Fix first. */
function UnbalancedDialog({
  confirm,
  text,
  onSend,
  onFix,
}: {
  confirm: UnbalancedConfirm;
  text: string;
  onSend(): void;
  onFix(): void;
}) {
  const base = lineCol(text, confirm.at).line - 1;
  const lines = [...new Set(confirm.issues.map((i) => i.line + base))];
  const n = confirm.issues.length;
  return (
    <Dialog
      title="Unbalanced brackets"
      onClose={onFix}
      footer={
        <>
          <button type="button" onClick={onSend}>
            Send anyway
          </button>
          <button type="button" className="primary" onClick={onFix} data-autofocus>
            Fix first
          </button>
        </>
      }
    >
      <div className="cw-confirm" role="alert">
        <p>
          {n} bracket {n === 1 ? 'problem' : 'problems'} on {lines.length === 1 ? 'line' : 'lines'}{' '}
          {lines.slice(0, 12).join(', ')}
          {lines.length > 12 ? ', ...' : ''}.
        </p>
        <ul className="cw-list">
          {confirm.issues.slice(0, 5).map((i, k) => (
            <li key={k}>
              Line {i.line + base}: {i.message}
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}

/** The input line: the shell's own bar where it supplies one, else the text field of this page. */
export function InputLine(props: InputLineProps) {
  const Bar = uiOverrides().inputBar;
  return Bar ? <Bar {...props} /> : <WebInputLine {...props} />;
}

function WebInputLine({
  sessionId,
  remoteEcho,
  disabled,
  disabledReason,
  keymap: givenKeymap,
}: InputLineProps) {
  // the keyboard style (lib/keyboardStyle.ts) decides what Ctrl-A and its neighbours do; a caller's own keymap is used as it is
  const styleKeymap = useStyleKeymap();
  const baseKeymap = givenKeymap ?? styleKeymap;
  const style = useResolvedStyle();
  const profileLoaded = useKeyboard((s) => s.profile);
  // Accessibility mode: Tab leaves the line (no tab character) and Escape does not wipe it (the audit's P1.5)
  const a11y = useA11y((s) => s.enabled);
  const keymap = useMemo<Keymap>(() => {
    if (!a11y) return baseKeymap;
    const { Tab: _t, Escape: _e, ...rest } = baseKeymap as Record<string, string>;
    return rest as Keymap;
  }, [a11y, baseKeymap]);
  const engine = useUi((s) => s.engine);
  const settings = useSettings((s) => s.settings);
  const session = useSessions((s) => s.sessions[sessionId]);
  // the game's prompt (an unterminated line), shown before what you type as TinyFugue does
  const promptWanted = useSettings((s) => s.settings.promptInInput !== false);
  const gamePrompt = useSessions((s) => (promptWanted ? (s.prompts[sessionId] ?? '') : ''));
  const promptSpans = useSessions((s) => s.promptSpans[sessionId]);
  const promptTheme = useRenderTheme();
  const promptOpts = useRenderOptions();
  const promptRuns = useMemo(
    () => (promptSpans?.length ? spansToRuns(promptSpans, promptTheme, promptOpts) : null),
    [promptSpans, promptTheme, promptOpts],
  );
  const worlds = useUi((s) => s.worlds);
  const world = worldOf(session) ? worlds.find((w) => w.id === worldOf(session)) : undefined;
  const flags = emojiFlags(settings, world, session);
  const view = useUi((s) => s.view);
  const dialogOpen = useUi((s) => s.dialog !== null);
  const speechOn = useSpeech((s) => !!s.info?.available);
  const listening = useSpeech((s) => listeningFor(s, sessionId));
  const partial = useSpeech((s) => s.partial[sessionId] ?? '');

  const ref = useRef<HTMLTextAreaElement>(null);
  const edRef = useRef<CodeEditorHandle>(null);
  const selRef = useRef<[number, number] | null>(null);
  const field = useRef<InputField>({
    // where the caret and selection of the plain input are (a CodeMirror editor keeps its own)
    selection: (text) => {
      const el = ref.current;
      return el && el.value === text && el.selectionStart !== null
        ? [el.selectionStart, el.selectionEnd ?? el.selectionStart]
        : undefined;
    },
    select: (sel) => {
      selRef.current = sel;
    },
    caret: (focusedOnly) => {
      const el = ref.current;
      return el && (!focusedOnly || document.activeElement === el) ? el.selectionStart : null;
    },
    focus: () => ref.current?.focus(),
    editor: () => edRef.current,
  });
  const driver = useInputDriver({ sessionId, remoteEcho, disabled, field });
  const { key, st, setSt, own, compact, wantsEditor, setEditor, editor, progress, blockRef, inFront, modes } = driver;
  const { record, run, send, sendOne, sendInMode } = driver;
  const { EditorPane, LoginCard, PhoneKeys, ExtrasButton } = parts();
  // the game's widgets, where their show/hide button belongs beside the input
  const gp = useGplus((s) => s.by[sessionId]?.model);
  const hasWidgets = compact && !!gp && gp.presentation !== 'text' && !!gp.widgets?.some((w) => !w.window);
  const widgetsHidden = useGplus((s) => !!s.hidden[sessionId]);
  const [prefs, setPrefs] = useState<EditorPrefs>(() => loadEditorPrefs());
  const [winH, setWinH] = useState(() => window.innerHeight);
  const [problems, setProblems] = useState(0);
  const [confirm, setConfirm] = useState<UnbalancedConfirm | null>(null);
  const popId = `emoji-pop-${useId().replace(/:/g, '')}`;
  const bodyRef = useRef<HTMLDivElement>(null);
  const [table, setTable] = useState<EmojiTable | null>(emojiTableNow);
  const [pop, setPop] = useState<{ start: number; index: number } | null>(null);
  const [picker, setPicker] = useState(false);
  const pickerBtn = useRef<HTMLSpanElement>(null);
  const undoRef = useRef<UndoRecord | null>(null);
  const pressRef = useRef<Press | null>(null);
  // Not by itself on a touch screen: focus opens the keyboard over the page, before anybody asked to type.
  useEffect(() => {
    if (!remoteEcho && !window.matchMedia?.('(pointer: coarse)').matches) (editor ? edRef.current : ref.current)?.focus();
  }, [sessionId, editor, remoteEcho]);

  // What scripts bound before this window showed the session (the events are not replayed).
  useEffect(() => {
    if (!engine) return;
    let live = true;
    void engine
      .scriptKeys(sessionId)
      .then((chords) => {
        if (live) setScriptKeys(sessionId, chords);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [sessionId, engine]);

  // A world in Mudlet mode: the keys its key bindings take (the "mudletkeys" event keeps them current).
  const mudlet = !!session?.mudlet;
  useEffect(() => {
    if (!mudlet || !engine) return;
    let live = true;
    void engine
      .mudletKeyBindings(sessionId)
      .then((keys) => {
        if (live) setMudletBindings(sessionId, keys);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [sessionId, mudlet, engine]);

  useEffect(() => {
    const onResize = (): void => setWinH(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (selRef.current) {
      el.setSelectionRange(selRef.current[0], selRef.current[1]);
      selRef.current = null;
      return;
    }
    // follow programmatic cursor moves, but never collapse a selection the user is making
    const selecting = el.selectionStart !== el.selectionEnd && el.selectionStart === st.cursor;
    if (!selecting && el.selectionStart !== st.cursor && document.activeElement === el) {
      el.setSelectionRange(st.cursor, st.cursor);
    }
  }, [st.text, st.cursor]);

  // ---- emoji (docs/design/18 A3-A5)

  // the engine's table, fetched once per window when emoji are on here
  useEffect(() => {
    if (!flags.emoji || table || !engine) return;
    let live = true;
    void loadEmojiTable(() => engine.emojiTable())
      .then((t) => {
        if (live) setTable(t);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [flags.emoji, table, engine]);

  // the popup closes when the shortcode word at the cursor is gone (or emoji are off here)
  useEffect(() => {
    if (!pop) return;
    const w = flags.emoji ? shortcodeWord(st.text, st.cursor) : null;
    if (!w || w.start !== pop.start) setPop(null);
  }, [pop, st.text, st.cursor, flags.emoji]);
  useEffect(() => {
    if (!flags.emoji || remoteEcho || editor) setPicker(false);
  }, [flags.emoji, remoteEcho, editor]);
  // ^X e (the panel keys' built-in default, devtools/winnav.ts): open the picker
  useEffect(() => {
    const open = (): void => {
      if (flags.emoji && !remoteEcho && !editor && !compact) setPicker(true);
    };
    window.addEventListener('wpmu-emoji-pick', open);
    return () => window.removeEventListener('wpmu-emoji-pick', open);
  }, [flags.emoji, remoteEcho, editor, compact]);
  // another tab: nothing of the last one's popup, picker or undo carries over
  useEffect(() => {
    setPop(null);
    setPicker(false);
    undoRef.current = null;
  }, [sessionId]);

  const word = pop && flags.emoji ? shortcodeWord(st.text, st.cursor) : null;
  // the popup's list is ranked by the engine (emoji.Suggest: an exact shortcode, then recent emoji,
  // then common ones), so wpmu and the client rank alike; the local table answers until it arrives
  const wordCode = word && table && word.start === pop?.start ? word.code : '';
  const [ranked, setRanked] = useState<{ code: string; list: EmojiMatch[] } | null>(null);
  useEffect(() => {
    if (!wordCode || !engine || !table) return;
    let live = true;
    void engine
      .emojiSuggest(wordCode, loadRecent(), POPUP_MAX)
      .then((r) => {
        if (!live) return;
        const list = r
          .map((x) => ({ entry: table.entryOf(x.char), code: x.code }))
          .filter((m): m is EmojiMatch => !!m.entry);
        setRanked({ code: wordCode, list });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [wordCode, engine, table]);
  const matches =
    !wordCode || !table ? [] : ranked?.code === wordCode ? ranked.list : table.complete(wordCode, POPUP_MAX);
  const popIndex = pop ? Math.min(pop.index, Math.max(0, matches.length - 1)) : 0;

  /** Put the popup's choice in place of ':abc'. */
  const acceptPopup = (i: number): void => {
    const m = matches[i];
    if (!m || !word) return;
    const em = tonedEmoji(m.entry);
    const cur = st.cursor;
    own.current.taint();
    setSt((s) => ({
      ...s,
      text: s.text.slice(0, word.start) + em + s.text.slice(cur),
      cursor: word.start + em.length,
      nav: NO_NAV,
    }));
    setPop(null);
    undoRef.current = null;
  };

  /** Insert text at the textarea's cursor (replacing a selection); never sent. */
  const insertAtCursor = (ins: string, focus: boolean): void => {
    own.current.taint();
    const el = ref.current;
    const a = Math.min(el?.selectionStart ?? st.cursor, st.text.length);
    const b = Math.min(Math.max(el?.selectionEnd ?? a, a), st.text.length);
    setSt((s) => ({
      ...s,
      text: s.text.slice(0, a) + ins + s.text.slice(b),
      cursor: a + ins.length,
      nav: NO_NAV,
    }));
    selRef.current = [a + ins.length, a + ins.length];
    if (focus) setTimeout(() => ref.current?.focus(), 0);
  };

  // ---- speech to text (docs/design/18 B7): the mic button and the talk key share press and release

  const pressStart = useCallback((): void => {
    if (pressRef.current) return;
    const p: Press = { timer: null, ptt: false, wasOn: listeningFor(useSpeech.getState(), sessionId) };
    if (!p.wasOn)
      p.timer = setTimeout(() => {
        p.timer = null;
        p.ptt = true;
        speechAction(engine, sessionId, 'ptt');
      }, HOLD_MS);
    pressRef.current = p;
  }, [engine, sessionId]);

  const pressEnd = useCallback((): void => {
    const p = pressRef.current;
    pressRef.current = null;
    if (!p) return;
    if (p.timer) clearTimeout(p.timer);
    if (p.wasOn || p.ptt) speechAction(engine, sessionId, 'off');
    else speechAction(engine, sessionId, 'on'); // a tap: continuous capture
  }, [engine, sessionId]);

  // the talk key: only for the input bar in front, and never over a TF or Mudlet binding of that key
  const talkKey = settings.speechKey || 'F8';
  const mudletMode = !!session?.mudlet;
  const hotkeyOn = speechOn && inFront && !remoteEcho && !disabled && view === 'terminal' && !dialogOpen;
  useEffect(() => {
    if (!hotkeyOn) return;
    let held = '';
    const claimed = (ev: globalThis.KeyboardEvent): boolean => {
      const seq = hasTfBindings() ? tfKeySeq(ev) : null;
      if (seq && isTfBound(seq)) return true;
      if (scriptChord(sessionId, ev)) return true;
      const k = mudletMode ? qtKeyAny(ev) : null;
      return !!k && isMudletBound(sessionId, k);
    };
    const onDown = (ev: globalThis.KeyboardEvent): void => {
      if (ev.isComposing || keyName(ev) !== talkKey || claimed(ev)) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.repeat || held) return;
      held = ev.key;
      pressStart();
    };
    const onUp = (ev: globalThis.KeyboardEvent): void => {
      if (!held || ev.key !== held) return;
      ev.preventDefault();
      ev.stopPropagation();
      held = '';
      pressEnd();
    };
    const onBlur = (): void => {
      if (!held) return;
      held = '';
      pressEnd();
    };
    window.addEventListener('keydown', onDown, true);
    window.addEventListener('keyup', onUp, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown, true);
      window.removeEventListener('keyup', onUp, true);
      window.removeEventListener('blur', onBlur);
      if (held) pressEnd();
    };
  }, [hotkeyOn, talkKey, mudletMode, sessionId, pressStart, pressEnd]);

  // ---- sending

  /** Check the code for bracket problems first (setting warnUnbalanced); `go` runs when it is fine or confirmed. */
  const guarded = (code: string, at: number, go: () => void): void => {
    if (!useSettings.getState().settings.warnUnbalanced) return go();
    const issues = checkBalance(code, { mode: 'code' });
    if (issues.length === 0) return go();
    setConfirm({ issues, at, go });
  };

  const sendBuffer = (): void => {
    if (blockRef.current) return;
    const text = edRef.current?.getValue() ?? st.text;
    const lines = prepareBlock(text, blockOpts());
    if (lines.length === 0) return;
    guarded(text, 0, () => {
      record(text);
      setSt((s) => ({ ...initialEdit(), kill: s.kill }));
      run(lines);
    });
  };

  const sendChunk = (): void => {
    const h = edRef.current;
    if (!h || blockRef.current) return;
    const text = h.getValue();
    const cur = h.getCursor().offset;
    const sel = h.getSelection();
    const chunk = sel !== '' ? sel : currentChunk(text, cur, cur, blockOpts().join);
    const lines = prepareBlock(chunk, blockOpts());
    if (lines.length === 0) return;
    const at = Math.max(0, text.indexOf(chunk)); // where the chunk starts, to number problems by editor line
    guarded(chunk, at, () => {
      record(chunk);
      run(lines);
    });
  };

  // ---- size

  const fontSize = settings.fontSize;
  const lh = lineHeightPx(fontSize);
  const { min, max } = heightBounds(winH, fontSize);
  // each world keeps the size the player gave its input
  const stored = storedHeight(settings, key, editor);
  const fixed = editor
    ? clampInputHeight(stored || DEFAULT_EDITOR_H, winH, fontSize)
    : stored > 0
      ? clampInputHeight(stored, winH, fontSize)
      : 0;
  const rows = Math.max(MIN_LINES, Math.min(MAX_LINES, st.text.split('\n').length));
  const shown = fixed || min + (rows - 1) * lh;

  // compact: there is no editor to open, so the automatic input also grows with wrapped text
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.minHeight = '';
    if (!compact || fixed || el.scrollHeight <= el.clientHeight) return;
    const full = el.scrollHeight + el.offsetHeight - el.clientHeight;
    el.style.minHeight = `${Math.min(full, max, min + (MAX_LINES - 1) * lh)}px`;
  }, [compact, fixed, st.text, winH, fontSize, min, max, lh, remoteEcho]);

  const setHeight = (px: number, commit: boolean): void => {
    const next = withHeight(useSettings.getState().settings, key, editor, px);
    useSettings.getState().set(next);
    if (commit)
      void engine?.saveSettings(next).catch((e: unknown) => useUi.getState().toast('error', String(e)));
  };

  // ---- keys

  /**
   * Conversions of keys typed in the input bar: the closing colon of a shortcode, the space or Tab
   * after an emoticon, and taking either back. True when the key was used.
   */
  const emojiKey = (
    e: KeyboardEvent<HTMLTextAreaElement>,
    name: string,
    el: HTMLTextAreaElement,
  ): boolean => {
    const cur = el.selectionStart ?? st.cursor;
    const collapsed = el.selectionStart === el.selectionEnd;
    const u = undoRef.current;
    if (u && !MODIFIER_KEYS.has(e.key)) {
      undoRef.current = null;
      const undo = name === 'C-z' || name === 'D-z' || (u.kind === 'emoticon' && name === 'Backspace');
      if (undo && collapsed && st.text === u.after && cur === u.afterCursor) {
        e.preventDefault();
        own.current.taint();
        setSt((s) => ({ ...s, text: u.before, cursor: u.beforeCursor, nav: NO_NAV }));
        return true;
      }
    }
    if (!collapsed || e.ctrlKey || e.metaKey || e.altKey) return false;
    const text = st.text;
    if (e.key === ':' && flags.emoji && table) {
      const r = closingShortcode(text, cur);
      const entry = r ? table.lookup(r.code) : undefined;
      if (!r || !entry) return false;
      e.preventDefault();
      own.current.taint();
      const em = tonedEmoji(entry);
      const after = text.slice(0, r.start) + em + text.slice(cur);
      const afterCursor = r.start + em.length;
      undoRef.current = {
        kind: 'colon',
        after,
        afterCursor,
        before: text.slice(0, cur) + ':' + text.slice(cur),
        beforeCursor: cur + 1,
      };
      setPop(null);
      setSt((s) => ({ ...s, text: after, cursor: afterCursor, nav: NO_NAV }));
      return true;
    }
    if (typedEmoticonKey(e.key, e.shiftKey) && flags.emojiType) {
      const m = emoticonAt(text, cur);
      if (!m) return false;
      e.preventDefault();
      own.current.taint();
      const ws = e.key === 'Tab' ? '\t' : ' ';
      const after = text.slice(0, m.start) + m.emoji + ws + text.slice(cur);
      const afterCursor = m.start + m.emoji.length + 1;
      undoRef.current = {
        kind: 'emoticon',
        after,
        afterCursor,
        before: text.slice(0, cur) + ws + text.slice(cur),
        beforeCursor: cur + 1,
      };
      setSt((s) => ({ ...s, text: after, cursor: afterCursor, nav: NO_NAV }));
      return true;
    }
    return false;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    // Esc on an empty line leaves a package's input mode
    if (e.key === 'Escape' && modes.active && st.text === '') {
      e.preventDefault();
      modes.choose(undefined);
      return;
    }
    if (e.nativeEvent.isComposing || disabled) return;
    const name = keyName(e);
    const el = e.currentTarget;
    // the shortcode popup has the keys it uses before anything else
    if (matches.length > 0 && pop) {
      if (name === 'Down' || name === 'Up') {
        e.preventDefault();
        const n = matches.length;
        setPop({ ...pop, index: (popIndex + (name === 'Down' ? 1 : n - 1)) % n });
        return;
      }
      if (name === 'Tab' || name === 'Enter') {
        e.preventDefault();
        acceptPopup(popIndex);
        return;
      }
      if (name === 'Escape') {
        e.preventDefault();
        setPop(null);
        return;
      }
    }
    // a world in Mudlet mode: function keys, the keypad and Alt+letter go to its key bindings first
    const qk = session?.mudlet && engine ? qtKeyOf(e.nativeEvent) : null;
    if (qk && engine && mudletTakes(qk, e.nativeEvent)) {
      e.preventDefault();
      e.stopPropagation();
      const at = el.selectionStart ?? st.cursor;
      void engine
        .mudletKey(sessionId, qk.code, qk.mods)
        .then((took) => {
          // no binding took it: a keypad digit is typed as usual
          if (!took && qk.text)
            setSt((s) => {
              const c = Math.min(at, s.text.length);
              own.current.edit(s.text, s.text.slice(0, c) + qk.text + s.text.slice(c));
              return {
                ...s,
                text: s.text.slice(0, c) + qk.text + s.text.slice(c),
                cursor: c + qk.text.length,
                nav: NO_NAV,
              };
            });
        })
        .catch(() => undefined);
      return;
    }
    // any other key a Mudlet binding of the world takes goes to it before the input line's handling
    const bk = !qk && session?.mudlet && engine ? qtKeyAny(e.nativeEvent) : null;
    if (bk && engine && isMudletBound(sessionId, bk)) {
      e.preventDefault();
      e.stopPropagation();
      void engine.mudletKey(sessionId, bk.code, bk.mods).catch(() => undefined);
      return;
    }
    // a chord a script bound (wpmu.keys): the engine withholds those TinyFugue has a binding for
    const chord = engine ? scriptChord(sessionId, e.nativeEvent) : null;
    if (chord && engine) {
      e.preventDefault();
      e.stopPropagation();
      void engine.scriptKey(sessionId, chord).catch((err: unknown) => useUi.getState().toast('error', String(err)));
      return;
    }
    // keys a TinyFugue script bound (/bind, /def -b) run its macro, which may edit this very line
    const seq = hasTfBindings() ? tfKeySeq(e.nativeEvent) : null;
    // select all: the style's key is the widget's own. TinyFugue's stock ^A (start of line) does not take it; a binding of the player's does
    // once the cairn-gtf keyboard profile has cleared the stock ones. In a browser the browser's shortcuts are never taken
    const selectAll = keymap[name] === 'select-all';
    const tfMayTake = !(selectAll && !profileLoaded) && !(style === 'web' && browserOwnedKey(e));
    if (seq && isTfBound(seq) && engine && tfMayTake) {
      e.preventDefault();
      const text = st.text;
      const at = byteOffset(text, el.selectionStart ?? st.cursor);
      const wasMine = own.current.isMine(text);
      void engine
        .tfKey(sessionId, seq, text, at)
        .then((r) => {
          if (r.handled) own.current.bound(seq, wasMine, text, r.text);
          if (r.handled)
            setSt((s) => ({ ...s, text: r.text, cursor: indexOfByte(r.text, r.cursor), nav: NO_NAV }));
        })
        .catch((err: unknown) => useUi.getState().toast('error', String(err)));
      return;
    }
    if (selectAll) {
      e.preventDefault();
      el.setSelectionRange(0, el.value.length);
      return;
    }
    // Accessibility mode: clearing the line is its own key now that Escape does not (Control+U also kills it, and can be yanked back)
    if (a11y && name === 'M-S-Backspace') {
      e.preventDefault();
      if (st.text !== '') {
        setSt((s) => ({ ...initialEdit(), kill: s.kill }));
        announce('Input cleared.');
      }
      return;
    }
    // Alt+Shift+Up and Down raise and lower the input line a line at a time
    if (name === 'M-S-Up' || name === 'M-S-Down') {
      e.preventDefault();
      const from = fixed || el.offsetHeight || shown;
      setHeight(clampInputHeight(from + (name === 'M-S-Up' ? lh : -lh), winH, fontSize), true);
      return;
    }
    if (emojiKey(e, name, el)) return;
    if (NATIVE_DELETE.has(name) && el.selectionStart !== el.selectionEnd) return;
    const res = handleKey(
      { ...st, cursor: el.selectionStart ?? st.cursor },
      name,
      getHistory(sessionId),
      keymap,
    );
    if (!res) return;
    e.preventDefault();
    const cmd = keymap[name];
    if (res.submit !== undefined) {
      // an editor draft shown in the small window's plain input is still sent as the editor sends it
      if (compact && wantsEditor && res.submit.includes('\n')) {
        sendBuffer();
        return;
      }
      setSt(res.state);
      send(res.submit);
      return;
    }
    if (res.state.text !== st.text) {
      if (cmd === 'up' || cmd === 'down' || cmd === 'history-prev' || cmd === 'history-next')
        own.current.recall(st.text, res.state.text);
      else if (cmd === 'yank') own.current.taint(); // the kill ring may hold what a script wrote
      else own.current.edit(st.text, res.state.text);
    }
    setSt(res.state);
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>): void => {
    const text = e.clipboardData.getData('text');
    if (!/[\r\n]/.test(text)) return;
    e.preventDefault();
    const { lines, state } = pasteToLines(
      { ...st, cursor: e.currentTarget.selectionStart ?? st.cursor },
      text,
    );
    setSt(state);
    const byPlayer = own.current.isMine(st.text);
    for (const l of lines) recordHistory(engine, sessionId, l);
    for (const l of lines) {
      own.current.submitted(l, byPlayer);
      if (sendInMode(l, byPlayer)) continue;
      sendOne(sessionId, l, byPlayer);
    }
  };

  useAutocorrect();
  // a phone has its own Cmd/Say/Pose chip: Cmd is the mode that sends a line as typed
  const sends = document.documentElement.dataset.wpmuForm === 'phone' ? parts().outgoing : undefined;
  const cmd = sends ? sends('a', sessionId, session?.name ?? '') === 'a' : modes.shown && !modes.active;
  const place: TypingPlace = cmd ? 'cmd' : 'talk';
  // the chip is drawn and kept by the phone parts: look again after a press in the dock
  const [, pressed] = useState(0);
  // a mode picked in the box is where the player now is, typed in or not
  useEffect(() => typingAt(place), [place]);
  const common = {
    ref,
    onFocus: () => typingAt(place),
    value: st.text,
    disabled,
    autoComplete: 'off',
    ...typingHelp(st.text, place),
  } as const;

  const openHistory = (): void => useUi.getState().openDialog('history');
  // Escape gives the focus back to this input; a click elsewhere leaves it where it went
  const closePicker = useCallback((refocus: boolean): void => {
    setPicker(false);
    if (refocus) setTimeout(() => ref.current?.focus(), 0);
  }, []);
  const setPref = (p: Partial<EditorPrefs>): void => {
    const next = { ...prefs, ...p };
    setPrefs(next);
    saveEditorPrefs(next);
  };

  const handle = (
    <ResizeHandle
      value={shown}
      measure={() => bodyRef.current?.offsetHeight || ref.current?.offsetHeight || shown}
      min={min}
      max={max}
      lineHeight={lh}
      onChange={setHeight}
      onReset={() => setHeight(editor ? DEFAULT_EDITOR_H : 0, true)}
      touch={compact}
    />
  );

  if (remoteEcho) {
    return (
      <DockHome>
      <div className="inputdock">
        {compact && LoginCard && <LoginCard session={sessionId} />}
        <PasswordInput
          disabled={disabled}
          keymap={keymap}
          onSubmit={driver.sendPassword}
        />
      </div>
      </DockHome>
    );
  }

  const unbalanced = confirm && (
    <UnbalancedDialog
      confirm={confirm}
      text={st.text}
      onSend={() => {
        const go = confirm.go;
        setConfirm(null);
        go();
      }}
      onFix={() => {
        const i = confirm.issues[0];
        setConfirm(null);
        setTimeout(() => edRef.current?.goTo(confirm.at + i.index), 0);
      }}
    />
  );

  if (editor && EditorPane) {
    return (
      <DockHome>
      <div className="inputdock">
        {handle}
        <div className="inputline editor">
          <EditorPane
            editorRef={edRef}
            bodyRef={bodyRef}
            text={st.text}
            cursor={st.cursor}
            height={fixed}
            wrap={prefs.wrap}
            lineNumbers={prefs.lineNumbers}
            disabled={disabled}
            progress={progress}
            problems={problems}
            onText={(text: string) => setSt((s) => (s.text === text ? s : { ...s, text, nav: NO_NAV }))}
            onCursor={(c: CursorInfo) =>
              setSt((s) => (s.cursor === c.offset ? s : { ...s, cursor: c.offset }))
            }
            onIssues={(i: BalanceIssue[]) => setProblems(i.length)}
            onSend={sendBuffer}
            onSendChunk={sendChunk}
            onClear={() => {
              setSt((s) => ({ ...initialEdit(), kill: s.kill }));
              edRef.current?.focus();
            }}
            onCancel={() => blockRef.current?.cancel()}
            onWrap={(wrap: boolean) => setPref({ wrap })}
            onLineNumbers={(lineNumbers: boolean) => setPref({ lineNumbers })}
            onExit={() => setEditor(false)}
            onHistory={openHistory}
          />
          {unbalanced}
        </div>
      </div>
      </DockHome>
    );
  }

  return (
    <DockHome>
    <div className={compact ? 'inputdock compact' : 'inputdock'} onClick={() => pressed((n) => n + 1)}>
      {handle}
      {compact && LoginCard && <LoginCard session={sessionId} />}
      <div className="inputline">
        {gamePrompt ? (
          <span className="game-prompt" data-testid="game-prompt" title={gamePrompt}>
            {promptRuns ? <StyledRuns runs={promptRuns} /> : gamePrompt}
          </span>
        ) : (
          <span className="prompt-mark" aria-hidden="true">
            {'›'}
          </span>
        )}
        <InputModeChip api={modes} onDone={() => ref.current?.focus()} />
        <textarea
          {...common}
          aria-label="Command input"
          aria-autocomplete={flags.emoji ? 'list' : undefined}
          aria-controls={matches.length > 0 ? popId : undefined}
          aria-activedescendant={matches.length > 0 ? `${popId}-${popIndex}` : undefined}
          placeholder={disabled ? disabledReason : partial && !st.text ? partial : modes.placeholder}
          rows={rows}
          style={fixed ? { height: fixed } : undefined}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onSelect={(e) => {
            const c = e.currentTarget.selectionStart;
            setSt((s) => (s.cursor === c ? s : { ...s, cursor: c }));
          }}
          onChange={(e) => {
            const v = e.target.value;
            const c = e.target.selectionStart;
            if (v !== st.text) own.current.edit(st.text, v);
            setSt(v === st.text ? { ...st, cursor: c } : { ...st, text: v, cursor: c, nav: NO_NAV });
            // one character typed (not a paste): the shortcode popup may open
            const w = flags.emoji && v.length === st.text.length + 1 ? shortcodeWord(v, c) : null;
            setPop(w ? { start: w.start, index: 0 } : null);
          }}
        />
        <InputModePreview api={modes} text={st.text} />
        {partial && st.text && (
          <span className="speech-ghost" aria-live="polite" title="What you are saying">
            {partial}
          </span>
        )}
        <span className="ibtns">
          {(speechOn || (flags.setting && !compact) || hasWidgets || (compact && !!ExtrasButton)) && (
            <span className="ibtns-row">
              {speechOn && (
                <>
                  <button
                    type="button"
                    className={`micbtn${listening ? ' on' : ''}`}
                    aria-pressed={listening}
                    aria-label={listening ? 'Stop listening' : 'Speak a command'}
                    title={`Click to talk, click again to stop; hold to talk only while held (${talkKey})`}
                    onPointerDown={(e) => {
                      if (e.button > 0) return; // the main button (or a touch)
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                      pressStart();
                    }}
                    onPointerUp={() => pressEnd()}
                    onPointerCancel={() => pressEnd()}
                    onClick={(e) => {
                      if (e.detail === 0) speechAction(engine, sessionId, 'toggle'); // Enter or Space on the button
                    }}
                  >
                    <MicIcon />
                  </button>
                  {listening && (
                    <span className="listening" role="status">
                      Listening
                    </span>
                  )}
                </>
              )}
              {compact && ExtrasButton && <ExtrasButton session={sessionId} />}
              {hasWidgets && !ExtrasButton && (
                <button
                  type="button"
                  className="widgetsbtn"
                  aria-label={widgetsHidden ? 'Show widgets' : 'Hide widgets'}
                  aria-pressed={!widgetsHidden}
                  title={widgetsHidden ? 'Show widgets' : 'Hide widgets'}
                  onClick={() => useGplus.getState().toggleHidden(sessionId)}
                >
                  <WidgetsIcon />
                </button>
              )}
              {flags.setting && !compact && (
                <span ref={pickerBtn} className="emoji-anchor">
                  <button
                    type="button"
                    className="emojibtn"
                    aria-label="Emoji"
                    aria-haspopup="dialog"
                    aria-expanded={picker}
                    disabled={!flags.utf8}
                    title={
                      flags.utf8
                        ? 'Emoji'
                        : `This world's text is not UTF-8 (${flags.charset}): emoji would arrive as ?`
                    }
                    onClick={() => setPicker((p) => !p)}
                  >
                    {a11y ? 'Emoji' : <SmileyIcon />}
                  </button>
                </span>
              )}
            </span>
          )}
          {progress && (
            <button type="button" onClick={() => blockRef.current?.cancel()} aria-label="Cancel block">
              Cancel {progress.sent}/{progress.total}
            </button>
          )}
          <button
            type="button"
            onClick={openHistory}
            title="Command history (Ctrl+R)"
            aria-label="Open history"
          >
            History
          </button>
          {!compact && !a11y && EditorPane && can('codeEditor') && (
            <button
              type="button"
              onClick={() => setEditor(true)}
              aria-pressed={false}
              title={`Multi-line mode for big pieces of code (${modLabel()}+Shift+E)`}
              aria-label="Multi-line mode"
            >
              Multi-line
            </button>
          )}
        </span>
        {compact && PhoneKeys && <PhoneKeys input={ref as React.RefObject<HTMLTextAreaElement>} text={st.text} disabled={!!disabled} session={sessionId} world={session?.name ?? ''} onHistory={openHistory} />}
      </div>
      {matches.length > 0 && (
        <ul className="emoji-pop" id={popId} role="listbox" aria-label="Emoji shortcodes">
          {matches.map((m, i) => (
            <li
              key={m.entry.index}
              id={`${popId}-${i}`}
              role="option"
              aria-selected={i === popIndex}
              className={i === popIndex ? 'on' : undefined}
              onMouseDown={(e) => {
                e.preventDefault(); // the focus stays in the input
                acceptPopup(i);
              }}
            >
              <span className="ep-emoji">{tonedEmoji(m.entry)}</span>
              <code>:{m.code}:</code>
            </li>
          ))}
        </ul>
      )}
      {unbalanced}
      {picker && flags.emoji && !compact && (
        <EmojiPicker
          table={table}
          exclude={pickerBtn}
          emojiType={flags.emojiType}
          onClose={closePicker}
          onPick={(em, keep) => {
            insertAtCursor(em, !keep);
            if (!keep) setPicker(false);
          }}
        />
      )}
    </div>
    </DockHome>
  );
}
