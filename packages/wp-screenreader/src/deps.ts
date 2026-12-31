/** What the package's modules take from the host, under the names the app has for them. Loaded only after registerHost. */
import { host } from './host';

const h = host();

export const { Dialog, InputLine, SessionOutput, ConsoleView, StatusBar, WindowChrome } = h.components;
export const capabilities = h.capabilities;
export const menuExtra = () => h.menuExtra?.() ?? [];
export const quickAccessModifier = h.app.quickAccessModifier;
export const { useSessions, useUi, useSettings } = h.stores;
export const { showConnected, handleMenuAction, useControllerRef } = h.controller;
export const { announce } = h.a11y;
export const { useA11y, DEFAULT_A11Y, LIMITS, CATEGORIES, ROUTES, onResetA11y } = h.a11y.store;
export const { openManager, runAccessibilityCommand, markLog } = h.a11y.commands;
export const { useDebugLog, getEntries, setLogOn, setCapacity, setCaption, clearLog, filterEntries, worldsOf, heardColumn, handedColumn, pacerText, timeline, stamp, clock, CAPACITY_LIMITS } = h.a11y.debuglog;
export const { copyLog, saveLog } = h.a11y.debuglogio;
export const { focusInput, focusOutput } = h.a11y.forward;
export const { playCue } = h.a11y.cue;
export const { CUES, FREQS, FREQ_LABEL, WORLD_FREQS, WORLD_FREQ_LABEL, validateTemplate, renderTemplate } = h.a11y.activity;
export const ACTIVITY_TEMPLATE = h.a11y.activity.DEFAULT_TEMPLATE;
export const { PRESETS, PRESET_TEXT, PRESET_VALUES, presetOf, levelOf, pick, fill } = h.a11y.verbosity;
export const { exportRules, importRules, testRules, validateRule, ROOM_DETAILS, validateRoomTemplate } = h.a11y.speechfilter;
export const { BUILTIN_RULES, CATALOGUE_VERSION, GROUP_ORDER, GROUP_TITLES, onByDefault } = h.a11y.filter.catalog;
export const { KIND_LABEL, draftToRule, emptyDraft, pcreWarnings, ruleId, ruleToDraft, sourceOf } = h.a11y.filter.draft;
export const { filterOptions, ruleOn, useFilters, waitingRuleIds, DEFAULT_ROOM, DEFAULT_TABLE, TABLE_MODE_LABEL, TABLE_SPEAK_LABEL, TABLE_ROWS_LIMITS } = h.a11y.filter.settings;
export const { listSources } = h.a11y.filter.sources;
export const { useReviewView } = h.a11y.filter.view;
export const { useSuggestions, allSuggestions } = h.a11y.filter.suggestions;
export const { DEFAULT_SETTINGS } = h.app;
export const { DEFAULT_TEMPLATE, blank, validateWorld } = h.app.worlds;
export const { allThemes, contrastRatio } = h.app.themes;
export const { canType } = h.app;
export const { useReconnectState, reconnectWorld, reconnectFront, bindController, reasonShort } = h.a11y.reconnect;
