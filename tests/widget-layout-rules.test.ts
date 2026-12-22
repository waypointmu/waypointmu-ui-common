// Layout rules of the declared widgets (chat, room, vitals, mapper), asserted on the CSS: no centred band above a
// widget, the log takes the spare height, the channel strip is one row, long lists scroll inside the panel.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string): string => readFileSync(resolve(__dirname, '..', p), 'utf8');
const widgets = read('src/widgets/widgets.css');
const parts = read('packages/model-view/src/parts.css');
const block = (css: string, selector: string): string => {
  const i = css.indexOf(selector);
  expect(i, selector).toBeGreaterThan(-1);
  return css.slice(css.indexOf('{', i), css.indexOf('}', i));
};

describe('a declared widget in its panel', () => {
  it('is top aligned and fills the box, never centred', () => {
    const b = block(widgets, '.ws-body .mw-root:has(.mw-r-widget) {');
    expect(b).toContain('justify-content: flex-start');
    expect(b).toContain('flex: 1 1 auto');
    expect(b).toContain('overflow-y: auto');
  });
  it('chat and mapper keep their own scrolling (the log and the map) so the panel does not', () => {
    const b = block(widgets, '.ws-body .mw-root:has(.mw-r-widget.mw-r-chat),');
    expect(b).toContain('flex-direction: column');
    expect(b).toContain('overflow-y: auto');
  });
  it('the chat log takes the spare height and the strip is one scrolling row', () => {
    expect(block(parts, '.mw-root .mw-part-messages {')).toContain('flex: 1 1 0 !important');
    const strip = block(parts, '.mw-root .mw-r-widget.mw-r-chat .mw-r-tabs {');
    expect(strip).toContain('flex-wrap: nowrap');
    expect(strip).toContain('overflow-x: auto');
  });
  it('the channel picker list scrolls inside the panel', () => {
    expect(block(parts, ".mw-root .mw-r-widget.mw-r-chat [data-node$=':plist'] {")).toContain('overflow-y: auto');
  });
  it('room lists are full width rows and exits wrap (the actions row)', () => {
    expect(block(parts, ".mw-root .mw-r-widget [data-node$=':things'] > button.mw-r-quiet,")).toContain('width: 100%');
    expect(block(parts, '.mw-root .mw-r-widget .mw-r-tabs,')).toContain('flex-wrap: wrap');
  });
  it('has focus rings, high contrast and reduced motion rules', () => {
    expect(parts).toContain('button.mw-r-quiet:focus-visible');
    expect(parts).toContain('@media (prefers-contrast: more)');
    expect(parts).toContain('@media (forced-colors: active)');
    expect(parts).toContain('@media (prefers-reduced-motion: reduce)');
  });
  it('every box between the root and the chat hands its height down, and the log has a minimum of a few lines', () => {
    const b = block(parts, '.mw-root .mw-box:has(.mw-r-widget.mw-r-chat),');
    expect(b).toContain('flex: 1 1 0 !important');
    expect(b).toContain('min-height: 0 !important');
    expect(b).toContain('flex-direction: column !important');
    expect(block(widgets, '.ws-body .mw-root:has(.mw-r-widget.mw-r-chat),')).toContain('height: 100%');
    expect(block(parts, '.mw-root .mw-part-messages {')).toContain('min-height: 4.8em');
  });
  it('More stays visible at the end of the strip', () => {
    expect(block(parts, ".mw-root .mw-r-widget.mw-r-chat [data-node='morepill'],")).toContain('position: sticky');
  });
  it('the wrappers between the body and the root are full-height columns for chat', () => {
    const b = block(widgets, '.ws-body:has(.mw-r-widget.mw-r-chat) :is(.ws-content, .ov-frame, .ov-content),');
    expect(b).toContain('flex-direction: column');
    expect(b).toContain('height: 100%');
    expect(b).toContain('justify-content: flex-start');
  });
  it('the recipient row is one row that does not wrap', () => {
    expect(block(parts, ".mw-root .mw-r-widget.mw-r-chat [data-node$=':torow'] {")).toContain('flex-wrap: nowrap');
  });
  it('the log keeps its scrollbar clear of the text and the time column is narrow', () => {
    expect(block(parts, '.mw-root .mw-part-messages {')).toContain('scrollbar-gutter: stable');
    expect(block(parts, '.mw-part-time {')).toContain('width: 30px');
  });
});
