// The engine a shell without Wails builds on: the browser client now, the phone apps later.
//
// It holds what belongs to the window itself (tabs, their lines, scrollback, search, command history,
// themes, events) and nothing else. Everything that needs a real engine is for the shell to override.
// What no shell has overridden answers honestly: a list is empty, a fire-and-forget call does nothing,
// and an action fails with "not available in this app". There is no demo data here (that is mock.ts).
//
// Every member of EngineAPI is either implemented in this class or named in `rest` at the bottom. The
// compiler checks it: a new API method does not build until someone decides what it does here.
import { standardThemes } from './mock-themes';
import { MOCK_EMOJI_TSV as EMOJI_TSV } from './mock-emoji';
import { parseThemeJson } from '../themes/schema';
import { ansiSpans } from './ansi';
import { GAME_TYPES } from '../lib/modules';
import { mergeLimits, validateLimits } from '../lib/scriptLimits';
import { DEFAULT_SETTINGS } from './types';
import type {
  ConnectTarget,
  Picture,
  EngineAPI,
  EngineEventName,
  EngineEvents,
  HintSettings,
  HistoryEntry,
  HistoryPage,
  HistoryQueryOpts,
  Line,
  LineKind,
  MenuModel,
  SearchHit,
  SessionInfo,
  Settings,
  Span,
  ThemeSet,
  WorldConfig,
  WorldTypes,
} from './types';

export class Unsupported extends Error {
  constructor(readonly member: string) {
    super('This is not available in this app.');
    this.name = 'Unsupported';
  }
}

const plain = (spans: Span[]): string => spans.map((s) => s.s).join('');

/** Same rule as engine.MaskSecret: connect/create <name> <password> and @password lines. */
const SECRET_RES = [
  /^\s*(?:co|con|conn|conne|connec|connect|cr|cre|crea|creat|create)\s+(?:"[^"]*"|\S+)\s+\S/i,
  /^\s*@(?:pass|password|newpass|newpassword)\s+\S/i,
];
const hasSecret = (text: string): boolean =>
  text.split('\n').some((l) => SECRET_RES.some((re) => re.test(l.replace(/\r$/, ''))));

function matcher(query: string, opts: { regex?: boolean; caseSensitive?: boolean }): (s: string) => boolean {
  if (!query) return () => true;
  if (opts.regex) {
    let re: RegExp;
    try {
      re = new RegExp(query, opts.caseSensitive ? '' : 'i');
    } catch (e) {
      throw new Error(`invalid regular expression: ${e instanceof Error ? e.message : String(e)}`);
    }
    return (s) => re.test(s);
  }
  const q = opts.caseSensitive ? query : query.toLowerCase();
  return (s) => (opts.caseSensitive ? s : s.toLowerCase()).includes(q);
}

interface SessionData {
  info: SessionInfo;
  lines: Line[];
  acked: number;
}

type Listener = (p: never) => void;

class LocalBase {
  private listeners = new Map<string, Set<Listener>>();
  private counter = 0;
  protected worlds: WorldConfig[] = [];
  protected settings: Settings = { ...DEFAULT_SETTINGS };
  protected sessions = new Map<string, SessionData>();
  protected fg = '';
  private histories = new Map<string, { list: HistoryEntry[]; next: number }>();
  private themeFiles = new Map<string, string>();
  private hints: HintSettings = { mode: 'auto', categories: {} };
  private muted: Record<string, boolean> = {};
  protected consoleLog: Line[] = [];
  protected consoleInputs: string[] = [];

  // ---- events
  on<E extends EngineEventName>(event: E, cb: (payload: EngineEvents[E]) => void): () => void {
    let set = this.listeners.get(event);
    if (!set) this.listeners.set(event, (set = new Set()));
    set.add(cb as unknown as Listener);
    return () => set.delete(cb as unknown as Listener);
  }
  protected emit<E extends EngineEventName>(event: E, payload: EngineEvents[E]): void {
    const set = this.listeners.get(event);
    if (set) for (const cb of [...set]) (cb as (p: EngineEvents[E]) => void)(payload);
  }

  // ---- what a shell uses to put its real engine's output into tabs
  protected must(id: string): SessionData {
    const sd = this.sessions.get(id);
    if (!sd) throw new Error(`no such session: ${id}`);
    return sd;
  }
  protected snapshot(sd: SessionData): SessionInfo {
    return { ...sd.info };
  }
  private append(sd: SessionData, spans: Span[], kind: LineKind): Line {
    const seq = sd.info.lastSeq + 1;
    const line: Line = { session: sd.info.id, seq, ts: Date.now(), kind, spans };
    sd.lines.push(line);
    sd.info.lastSeq = seq;
    if (sd.info.firstSeq === 0) sd.info.firstSeq = seq;
    if (kind === 'game') {
      const txt = plain(spans).trim();
      if (txt) sd.info.lastText = txt;
    }
    sd.info.unread = Math.max(0, sd.info.lastSeq - sd.acked);
    this.emit('line', line);
    this.emit('session', this.snapshot(sd));
    return line;
  }

  pushLine(sessionId: string, spans: Span[], kind: LineKind = 'game'): Line {
    return this.append(this.must(sessionId), spans, kind);
  }

  /** A new tab for a connection the shell's engine is making. */
  wasmOpenSession(
    host: string,
    port: number,
    tls: boolean,
    name?: string,
    worldId?: string,
    via = 'direct',
    viaName?: string,
    gameType?: string,
    gameFamily?: string,
  ): SessionInfo {
    const id = `s-${(++this.counter).toString(16).padStart(6, '0')}`;
    const info: SessionInfo = {
      id,
      name: name || `${host}:${port}`,
      host,
      port,
      tls,
      state: 'connecting',
      startedAt: Date.now(),
      firstSeq: 0,
      lastSeq: 0,
      unread: 0,
      attached: 1,
      remoteEcho: false,
      via,
      ...(worldId ? { worldId } : {}),
      ...(viaName ? { viaName } : {}),
      ...(gameType ? { gameType } : {}),
      ...(gameFamily ? { gameFamily } : {}),
    };
    const sd: SessionData = { info, lines: [], acked: 0 };
    this.sessions.set(id, sd);
    this.fg = id;
    const first = this.snapshot(sd);
    // the window hears about the new tab a tick after the call has answered
    setTimeout(() => {
      this.emit('session', first);
      this.emit('foreground', { session: id });
    }, 0);
    return first;
  }

  /** A line of text for a tab, colours as ANSI escapes. */
  wasmLine(sessionId: string, text: string, kind: LineKind = 'game'): void {
    if (!this.sessions.has(sessionId)) return;
    const clean = text.replace(/\r/g, '');
    let wall = false;
    for (const ln of clean.split('\n')) {
      const m = /^\s*\*\*\* RELAY: (.*) \*\*\*\s*$/.exec(ln);
      if (!m) continue;
      wall = true;
      window.dispatchEvent(new CustomEvent('wpmu-wall-received', { detail: m[1] }));
    }
    const spans = clean.includes('\x1b[') ? ansiSpans(clean) : [{ s: clean }];
    this.append(this.must(sessionId), spans, wall ? 'system' : kind);
  }

  wasmState(sessionId: string, state: SessionInfo['state'], reason = ''): void {
    if (!this.sessions.has(sessionId)) return;
    const sd = this.must(sessionId);
    sd.info.state = state;
    if (reason) sd.info.endReason = reason;
    this.emit('session', this.snapshot(sd));
  }

  endSession(sessionId: string, reason: string, detail?: string): void {
    const sd = this.must(sessionId);
    sd.info.state = 'ended';
    sd.info.endedAt = Date.now();
    sd.info.endReason = reason;
    if (detail) sd.info.endDetail = detail;
    sd.info.remoteEcho = false;
    sd.info.attached = 0;
    this.emit('session', this.snapshot(sd));
  }

  // ---- worlds and settings, in memory until the shell keeps them somewhere
  async listWorlds(): Promise<WorldConfig[]> {
    return this.worlds.map((w) => ({ ...w }));
  }
  async saveWorld(w: WorldConfig): Promise<WorldConfig> {
    if (w.scriptLimits) {
      const bad = validateLimits(mergeLimits(this.settings.scriptLimits ?? {}, w.scriptLimits));
      if (bad) throw new Error(bad);
    }
    const saved: WorldConfig = { ...w, id: w.id || `w-${++this.counter}` };
    const i = this.worlds.findIndex((x) => x.id === saved.id);
    if (i >= 0) this.worlds[i] = saved;
    else this.worlds.push(saved);
    return { ...saved };
  }
  async deleteWorld(id: string): Promise<void> {
    this.worlds = this.worlds.filter((w) => w.id !== id);
  }
  async setWorldPassword(_id: string, _password: string): Promise<void> {
    throw new Unsupported('setWorldPassword');
  }
  async getSettings(): Promise<Settings> {
    return { ...this.settings };
  }
  async saveSettings(s: Settings): Promise<void> {
    const bad = validateLimits(s.scriptLimits ?? {});
    if (bad) throw new Error(bad);
    this.settings = { ...s };
  }
  async worldTypes(): Promise<WorldTypes> {
    const t = (type: string, summary: string) => ({ type, label: type || '(none)', summary });
    return {
      types: [
        t('', 'No type: TinyMUD-style login (connect <name> <password>); flags unchanged.'),
        t('tiny', 'TinyMUD family: logs in with connect <name> <password>; lp off.'),
        t('tiny.mush', "MUSH: tiny's login and flags; tf-lib's MUSH commands use MUSH syntax."),
        t('tiny.muck', "MUCK: tiny's login and flags."),
        t('lp', 'LPMud: name and password on separate lines; lp on.'),
        t('lpp', 'LPMud with end-of-prompt markers: name and password on separate lines; lp off.'),
        t('diku', 'DikuMUD: name and password on separate lines; lp on.'),
        t('aber', 'AberMUD: name and password on separate lines; lp on.'),
        t('prompt', 'Unterminated prompts, no known login: lp on; no automatic login.'),
        t('telnet', 'A telnet login: answers login: and password:; lp on; local echo.'),
      ],
      byGameType: {
        pennmush: 'tiny.mush',
        mush: 'tiny.mush',
        muck: 'tiny.muck',
        lambdamoo: 'tiny',
        moo: 'tiny',
        lpmud: 'lp',
        lp: 'lp',
        circlemud: 'diku',
        diku: 'diku',
      },
    };
  }

  // ---- tabs
  async connect(_target: ConnectTarget, _resume?: boolean): Promise<SessionInfo> {
    throw new Unsupported('connect');
  }
  async reconnect(sessionId: string): Promise<SessionInfo> {
    const i = this.must(sessionId).info;
    return this.connect(i.worldId ? { worldId: i.worldId } : { host: i.host, port: i.port, tls: i.tls });
  }
  async disconnect(sessionId: string): Promise<void> {
    const sd = this.must(sessionId);
    if (sd.info.state === 'ended') return;
    this.append(sd, [{ s: 'Disconnected.', fg: 3 }], 'system');
    this.endSession(sessionId, 'client_quit');
  }
  async dismiss(sessionId: string): Promise<void> {
    if (this.must(sessionId).info.state !== 'ended') throw new Error('session_not_ended');
    this.sessions.delete(sessionId);
    if (this.fg === sessionId) this.fg = '';
    this.emit('session-removed', { id: sessionId });
  }
  async listSessions(): Promise<SessionInfo[]> {
    return [...this.sessions.values()].map((s) => this.snapshot(s));
  }
  async foreground(sessionId: string): Promise<void> {
    this.must(sessionId);
    const changed = this.fg !== sessionId;
    this.fg = sessionId;
    if (!changed) return;
    setTimeout(() => this.emit('foreground', { session: sessionId }), 0);
    this.emit('menus', await this.menuModel());
  }
  async renameSession(sessionId: string, newName: string): Promise<void> {
    const name = newName.trim();
    if (!name) throw new Error('a name is needed');
    const sd = this.must(sessionId);
    sd.info.name = name;
    this.emit('session', this.snapshot(sd));
  }
  async setGameType(id: string, t: string): Promise<void> {
    const sd = this.must(id);
    const auto = t === '' || t === 'auto';
    const known = GAME_TYPES.find((g) => g.type === t);
    if (!auto && t !== 'other' && !known) throw new Error(`unknown game type "${t}"`);
    const found = GAME_TYPES.find((g) => g.type === sd.info.gameTypeDetected);
    sd.info = {
      ...sd.info,
      gameType: auto ? sd.info.gameTypeDetected : t,
      gameFamily: auto ? found?.family : known?.family,
      gameTypeName: auto ? undefined : (known?.name ?? 'Something else'),
      gameTypeSource: auto ? (sd.info.gameTypeDetected ? 'probe' : undefined) : 'user',
      gameTypeConfidence: auto ? undefined : 1,
      gameTypeDetected:
        sd.info.gameTypeDetected ?? (sd.info.gameTypeSource === 'user' ? undefined : sd.info.gameType),
    };
    this.emit('session', this.snapshot(sd));
  }

  // ---- text in and out
  async input(sessionId: string, text: string): Promise<void> {
    if (sessionId === 'console') return this.consoleInput(text);
    const sd = this.must(sessionId);
    if (sd.info.state === 'ended') throw new Error('session_ended');
    this.append(sd, [{ s: '% Not connected. Nothing was sent.' }], 'system');
  }
  async inputTyped(sessionId: string, text: string): Promise<void> {
    return this.input(sessionId, text);
  }
  async sendLink(sessionId: string, text: string): Promise<void> {
    return this.input(sessionId, text);
  }
  async consoleLines(afterSeq: number): Promise<Line[]> {
    return this.consoleLog.filter((l) => l.seq > afterSeq);
  }
  async consoleInput(text: string): Promise<void> {
    this.consoleInputs.push(text);
  }
  async fetchImage(): Promise<Picture> {
    throw new Error('pictures are not available here');
  }
  async scrollback(sessionId: string, opts: { beforeSeq?: number; limit: number }): Promise<Line[]> {
    const before = opts.beforeSeq ?? Infinity;
    const eligible = this.must(sessionId).lines.filter((l) => l.seq < before);
    return eligible.slice(Math.max(0, eligible.length - opts.limit));
  }
  async search(
    sessionId: string,
    query: string,
    opts: { regex?: boolean; caseSensitive?: boolean },
  ): Promise<SearchHit[]> {
    if (!query) return [];
    const test = matcher(query, opts);
    return this.must(sessionId)
      .lines.filter((l) => test(plain(l.spans)))
      .map((l) => ({ seq: l.seq, preview: plain(l.spans).slice(0, 200) }));
  }
  async ack(sessionId: string, seq: number): Promise<void> {
    const sd = this.must(sessionId);
    sd.acked = Math.max(sd.acked, seq);
    sd.info.unread = Math.max(0, sd.info.lastSeq - sd.acked);
    this.emit('session', this.snapshot(sd));
  }

  // ---- command history, kept per world
  private hist(sessionId: string): { list: HistoryEntry[]; next: number } {
    const i = this.must(sessionId).info;
    const key = i.worldId ? `w-${i.worldId}` : `h-${i.host.toLowerCase()}:${i.port}`;
    let h = this.histories.get(key);
    if (!h) this.histories.set(key, (h = { list: [], next: 1 }));
    return h;
  }
  async recordHistory(sessionId: string, text: string): Promise<void> {
    const h = this.hist(sessionId);
    if (this.must(sessionId).info.remoteEcho || hasSecret(text) || !text.trim()) return;
    if (h.list.at(-1)?.text === text) return;
    h.list.push({ id: h.next++, ts: Date.now(), text });
    const max = Math.min(1_000_000, Math.max(100, this.settings.historyMax || 100));
    if (h.list.length > max) h.list.splice(0, h.list.length - max);
  }
  async history(sessionId: string, query: string, opts: HistoryQueryOpts): Promise<HistoryPage> {
    const test = matcher(query, opts);
    const all = this.hist(sessionId)
      .list.filter((e) => test(e.text))
      .reverse();
    const off = Math.max(0, opts.offset ?? 0);
    const lim = opts.limit && opts.limit > 0 ? opts.limit : 50000;
    return { entries: all.slice(off, off + lim).map((e) => ({ ...e })), total: all.length };
  }
  async deleteHistory(sessionId: string, id: number): Promise<void> {
    const h = this.hist(sessionId);
    h.list = h.list.filter((e) => e.id !== id);
  }
  async clearHistory(sessionId: string): Promise<void> {
    this.hist(sessionId).list = [];
  }

  // ---- the window's own odds and ends
  async emojiTable(): Promise<string> {
    return EMOJI_TSV; // a short table; a shell whose engine has the full one overrides this
  }
  async emojiSuggest(prefix: string, recent: string[], max: number): Promise<{ char: string; code: string }[]> {
    const p = prefix.replace(/^:|:$/g, '');
    const hits = EMOJI_TSV.split('\n')
      .filter(Boolean)
      .map((l) => l.split('\t'))
      .flatMap((f) => {
        const codes = (f[2] ?? '').split(' ').filter(Boolean);
        const code = codes.find((c) => c === p) ?? codes.find((c) => c.startsWith(p));
        return code ? [{ char: f[0], code }] : [];
      });
    const rank = (h: { char: string; code: string }): number =>
      h.code === p ? -1 : recent.includes(h.char) ? recent.indexOf(h.char) : recent.length + 1;
    return hits.sort((a, b) => rank(a) - rank(b)).slice(0, max);
  }
  async tfKey(_sessionId: string, _seq: string, text: string, cursor: number) {
    return { handled: false, text, cursor };
  }
  async getSessionData(session: string) {
    return { session, asOf: 0, gmcp: {}, msdp: {} };
  }
  async gplusState(session: string) {
    return { session };
  }
  async userWidgets(world: string) {
    return { world, widgets: [], packages: [] };
  }
  async menuModel(): Promise<MenuModel> {
    return { focus: this.fg, toolbar: [], app: [], top: [] };
  }
  async listThemes(): Promise<ThemeSet> {
    const themes: ThemeSet['themes'] = [...standardThemes()];
    const problems: ThemeSet['problems'] = [];
    for (const [name, json] of this.themeFiles) {
      const file = `${name}.json`;
      try {
        const t = { ...parseThemeJson(json), file };
        const i = themes.findIndex((x) => x.id === t.id);
        if (i < 0) themes.push(t);
        else themes[i] = t;
      } catch (e) {
        problems.push({ file, error: e instanceof Error ? e.message : String(e) });
      }
    }
    return { themes, problems };
  }
  async saveTheme(id: string, json: string): Promise<void> {
    parseThemeJson(json);
    this.themeFiles.set(id, json);
  }
  async deleteTheme(id: string): Promise<void> {
    this.themeFiles.delete(id);
  }
  async hintSettings(): Promise<HintSettings> {
    return { ...this.hints };
  }
  async setHintSettings(hs: HintSettings): Promise<void> {
    this.hints = { ...hs };
  }
  async setWorldSoundMuted(session: string, muted: boolean): Promise<void> {
    this.muted[session] = muted;
  }
  async soundMuteState(session: string): Promise<'' | 'global' | 'world'> {
    return this.muted[session] ? 'world' : '';
  }
  async copyText(text: string): Promise<void> {
    await navigator.clipboard.writeText(text);
  }
  async saveTextFile(defaultName: string, text: string): Promise<string> {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = defaultName;
    a.click();
    URL.revokeObjectURL(a.href);
    return defaultName;
  }
}

/** What a member nobody implemented does: fail, do nothing, or answer with a fixed value. */
type Answer = { no: true } | { nothing: true } | { value: unknown };
const no: Answer = { no: true };
const nothing: Answer = { nothing: true };
const empty: Answer = { value: [] };
const value = (v: unknown): Answer => ({ value: v });

// sendSecret stays absent: the login card is offered only by an engine that has it
type Rest = { [K in Exclude<keyof EngineAPI, keyof LocalBase | 'sendSecret'>]-?: Answer };

const rest: Rest = {
  // the app and its window
  appVersion: value(''),
  buildInfo: value({ commit: '', time: '' }),
  clientLog: nothing,
  quit: nothing,
  bootMode: value('normal'),
  restartSafe: no,
  claimAutoConnect: value(false),
  openFolder: no,
  // the program updating itself is the desktop app's (caps.ts: appUpdate)
  updateInfo: no,
  checkForUpdate: no,
  installUpdate: no,
  restartPlan: no,
  restartApp: no,
  setUpdateChannel: no,
  setUpdateAuto: no,
  notify: nothing,
  requestAttention: nothing,
  setBadge: nothing,
  screenReaderActive: value(false),
  setAccessibleShell: nothing,
  linkWorld: no,
  unlinkWorld: no,
  connectAnother: no,
  relayLinks: empty,
  controlStates: empty,
  controlState: no,
  controlAssume: no,
  controlRelease: no,
  controlTake: no,
  controlObservers: no,
  controlAnswer: no,
  relayHistorySettings: no,
  setRelayHistorySettings: no,
  clearRelayHistory: no,
  cloudHistory: value(false),
  myHistory: empty,
  keepHistory: no,
  forgetHistory: no,
  signOutHistory: value(0),
  announceNativeAvailable: value(false),
  announceNative: value(false),
  setClientThemes: nothing,
  exportTheme: no,
  themesDir: value(''),
  suspend: value(0),
  resume: nothing,
  windowList: value([{ id: 'main', kind: 'main', title: 'WaypointMU', pid: 0 }]),
  raiseWindow: nothing,
  cycleWindow: nothing,

  // diagnostics and bug reports
  diagInfo: no,
  diagStatus: no,
  diagSetEnabled: no,
  diagSetLevel: no,
  diagClear: no,
  diagView: empty,
  diagLog: nothing,
  diagSnapshot: no,
  diagSummary: empty,
  diagBuildZip: no,
  diagReveal: no,
  diagDeleteZip: no,
  diagOpenUrl: no,
  diagnostics: no,
  bugReportInfo: no,
  bugReportExtras: no,
  captureWindow: no,
  saveBugReport: no,

  // files on the device
  pickFile: no,
  pickFolder: no,
  readTextFile: no,
  scriptFolders: no,

  // speech
  speechInfo: value({
    available: false,
    compiled: false,
    backend: '',
    onDevice: false,
    why: 'speech to text is not available in this app',
    state: 'uninitialized',
    owner: '',
    consent: false,
  }),
  speechStart: no,
  speechStop: nothing,
  speechCancel: nothing,
  speechConsent: no,

  // worlds beyond the list
  worldFile: value({ path: '', name: '', shared: false }),
  saveWorldToWorldFile: no,
  worldFields: empty,
  worldPin: value(null),
  forgetWorldPin: no,
  trustSettings: no,
  refreshTrust: no,
  acceptName: no,
  forgetRoot: no,
  removeConfiguredRoot: no,
  forgetRepository: no,
  forgetGame: no,
  forgetTrustedFile: no,
  forgetCertificate: no,
  trustCertificate: no,
  setSessionWorld: nothing,

  // relays and TinyFugue squatters paired from the desktop
  connectSettings: value({ via: '' }),
  setConnectVia: no,
  listSquatters: empty,
  pairSquatter: no,
  confirmSquatter: no,
  removeSquatter: no,
  reconnectSquatter: no,
  nudgeSquatters: value(0),
  setSquatterAutomation: no,
  setControl: no,
  controlPreset: no,
  relayWorlds: no,
  putRelayWorld: no,
  renameRelayWorld: no,
  deleteRelayWorld: no,
  openRelayWorld: no,
  listTFWorlds: empty,
  putTFWorld: no,
  deleteTFWorld: no,
  renameTFWorld: no,
  renameTFSession: no,
  connectTFWorld: no,
  tfExec: no,
  putTFScript: no,
  listTFScripts: empty,
  deleteTFScript: no,

  // the running game
  resize: nothing,
  inputText: nothing,
  inputModes: empty,
  inputModeSend: nothing,
  sendGmcp: no,
  sendMsdp: no,
  tfKeyBindings: empty,
  scriptKeys: empty,
  scriptKey: value(false),
  tfVars: value({}),
  gfxSnapshot: empty,
  gfxEvent: nothing,
  luaVars: value({}),
  setLuaVar: no,

  // menus, commands and questions from scripts
  slots: empty,
  menuSections: empty,
  runMenuSection: no,
  chromeCommands: empty,
  runChromeCommand: no,
  setChromeInfo: nothing,
  launcherHidden: empty,
  setLauncherHidden: nothing,
  runMenuItem: no,
  removeMenuItem: value(false),
  removePackageMenuItems: value(0),
  addonCommands: empty,
  runAddonCommand: no,
  removeAddonCommand: value(false),
  pendingPermissions: empty,
  answerPermission: no,
  grants: empty,
  revokeGrant: no,
  pendingPrompts: empty,
  answerPrompt: no,
  pendingQuestions: empty,
  answerQuestion: no,

  // screens, script windows and widgets
  screens: empty,
  screenPage: no,
  openScreen: value(false),
  screenMessage: no,
  model: value({ snapshot: { trees: [] }, layouts: [] }),
  activate: no,
  panelPlace: no,
  panelDrag: no,
  panelClose: nothing,
  panelHide: nothing,
  panelPopOut: no,
  panelsPopped: empty,
  acceptPanels: nothing,
  widgetLayout: value(''),
  setWidgetLayout: nothing,
  userWidgetSave: no,
  userWidgetDelete: no,
  userWidgetApplyDefaults: no,
  userWidgetKeepMine: no,
  userWidgetSetDefault: no,
  userWidgetSwitch: no,
  userWidgetImmersive: no,
  userWidgetNewScript: no,
  userWidgetScriptRead: no,
  userWidgetScriptSave: no,
  pickWidgetScript: value(''),

  // GMCP+
  gplusActivate: no,
  gplusShown: no,
  gplusKey: value(false),
  gplusCatalogue: empty,
  gplusArrange: no,
  gplusWindow: nothing,
  gplusCompact: nothing,
  developerMode: value({ on: false, warning: '' }),
  setDeveloperMode: no,

  // libraries, extensions, the script log
  libraryStatus: value({ missing: [], absent: [], declined: false }),
  fetchLibraries: no,
  declineLibraries: nothing,
  libraries: empty,
  setLibDecision: no,
  setLibAutoUpdate: no,
  checkLibraryUpdates: empty,
  updateLibraries: empty,
  libFolder: value(''),
  scriptLog: empty,
  clearScriptLog: nothing,
  extensions: empty,
  setExtension: no,
  reloadExtension: no,
  setExtensionDev: no,

  // packages and Mudlet
  library: empty,
  libraryOp: no,
  packages: empty,
  packageLeft: value({}),
  packageAction: no,
  packageInstall: no,
  packageInstallData: no,
  packageLink: no,
  pendingPackageConsents: empty,
  packageTransfers: empty,
  packageTransferOp: no,
  answerPackageConsent: no,
  pickPackageFile: no,
  packageWhere: no,
  packageWorlds: empty,
  updateAllPackages: no,
  worldPackages: value({ world: '', packages: [], every: [], extensions: [] }),
  packageData: no,
  openPackageData: no,
  resetPackageData: no,
  packageSettings: no,
  setPackageSetting: no,
  resetPackageSettings: no,
  setsSecretSetting: value(false),
  adoptionNotice: value(''),
  relayPackages: empty,
  installRelayPackageHere: no,
  oldAttachedPackages: empty,
  installOldPackageHere: no,
  mudletLink: no,
  mudletKey: value(false),
  mudletKeyBindings: empty,
  mudletMetrics: nothing,
  mudletFile: no,
  mudletRepo: no,
  mudletRepoIcon: value(''),
  registryPackages: no,
  registryItemDetail: no,
};

// a fresh copy each time: callers may change what they are given
const copy = (v: unknown): unknown => (v === null || typeof v !== 'object' ? v : (JSON.parse(JSON.stringify(v)) as unknown));

for (const [member, answer] of Object.entries(rest) as [string, Answer][]) {
  const fn =
    'no' in answer
      ? () => Promise.reject(new Unsupported(member))
      : 'nothing' in answer
        ? () => Promise.resolve()
        : () => Promise.resolve(copy(answer.value));
  Object.defineProperty(LocalBase.prototype, member, { value: fn, writable: true, configurable: true });
}

/** An EngineAPI for a shell to extend. */
export const LocalEngine = LocalBase as unknown as {
  new (...args: unknown[]): EngineAPI & LocalBase;
};
export type LocalEngine = EngineAPI & LocalBase;
