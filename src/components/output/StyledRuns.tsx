import { memo } from 'react';
import type { CSSProperties } from 'react';
import type { HlRun } from '../../lib/runs';
import { openExternal } from '../../api/wails';
import { activateLink } from '../../lib/mxplinks';
import { PictureRun } from './PictureRun';
import { useA11y } from '../../a11y/store';
import { boxPieces, isBorderRow, isFramedRow } from '../../lib/boxdraw';

function runText(text: string, framed: boolean, border: boolean) {
  const pieces = boxPieces(text, framed, border);
  if (!pieces) return text;
  return pieces.map((p, i) =>
    p.box ? (
      <span key={i} className="bx" data-b={p.box} data-n={p.text.length}>
        {p.text}
      </span>
    ) : (
      p.text
    ),
  );
}

function runStyle(r: HlRun): CSSProperties | undefined {
  const st: CSSProperties = {};
  if (r.fg) st.color = r.fg;
  if (r.bg) st.backgroundColor = r.bg;
  if (r.u && r.st) st.textDecorationLine = 'underline line-through';
  else if (r.u) st.textDecorationLine = 'underline';
  else if (r.st) st.textDecorationLine = 'line-through';
  return Object.keys(st).length ? st : undefined;
}

function runClass(r: HlRun): string | undefined {
  const c: string[] = [];
  if (r.b) c.push('b');
  if (r.dim) c.push('dim');
  if (r.i) c.push('it');
  if (r.blink) c.push('blink');
  if (r.hl) c.push(r.hl === 'current' ? 'hl-cur' : 'hl');
  return c.length ? c.join(' ') : undefined;
}

// Picture rows (text art: upper/lower half blocks, full blocks and coloured padding) must tile with no gaps, as in a
// terminal. In a DOM line taller than the font's glyph box, a span's background covers only the glyph box and the
// font's ▀ covers half of that, so the picture shows a stripe between rows. Such runs are drawn as boxes exactly one
// line tall (1lh), painted from the run's colours; the characters stay (transparent) so selection and copy still work.
const BLOCK_RUN = /^(?:▀+|▄+|█+| +)$/;

function blockStyle(r: HlRun): CSSProperties | undefined {
  if (r.link || r.action || r.hl || !BLOCK_RUN.test(r.text)) return undefined;
  const ch = r.text[0];
  const fg = r.fg ?? 'currentColor';
  const bg = r.bg ?? 'transparent';
  let background: string;
  if (ch === ' ') {
    if (!r.bg) return undefined; // plain spaces: nothing to fill
    background = r.bg;
  } else if (ch === '█') background = fg;
  else if (ch === '▀') background = `linear-gradient(to bottom, ${fg} 50%, ${bg} 50%)`;
  else background = `linear-gradient(to bottom, ${bg} 50%, ${fg} 50%)`;
  // the glyphs are hidden with text-fill, not color, so that currentColor (a run without its own fg) keeps the line's colour
  const st: CSSProperties = { display: 'inline-block', height: '1lh', verticalAlign: 'top', background, WebkitTextFillColor: 'transparent' };
  if (r.fg) st.color = r.fg;
  return st;
}

export const StyledRuns = memo(function StyledRuns({ runs, session }: { runs: readonly HlRun[]; session?: string }) {
  // Accessibility mode: links are not tab stops (a link-rich screen would sit between the input and the toolbar); `/accessibility link` opens the newest
  const a11y = useA11y((s) => s.enabled);
  if (runs.length === 0) return <br />;
  const line = runs.length === 1 ? runs[0].text : runs.map((r) => r.text).join('');
  const framed = isFramedRow(line);
  const border = isBorderRow(line);
  const body = (r: HlRun) => (r.img ? <PictureRun img={r.img} session={session} /> : runText(r.text, framed, border));
  return (
    <>
      {runs.map((r, i) =>
        r.rule ? (
          <span key={i} className="rule-run" role="separator" />
        ) : r.action ? (
          // eslint-disable-next-line jsx-a11y/anchor-is-valid -- an action link (MXP, Pueblo or widget command) with role=button activated through onClick; there is no URL to navigate to
          <a
            key={i}
            href="#"
            role="button"
            tabIndex={a11y ? -1 : undefined}
            className={`link mxp ${runClass(r) ?? ''}`.trim()}
            style={runStyle(r)}
            title={r.hint || (r.action.kind === 'send' ? `Send: ${r.action.text}` : r.action.kind === 'mudlet' ? undefined : r.action.text)}
            onClick={(e) => {
              e.preventDefault();
              if (r.action) activateLink(r.action.kind, r.action.text);
            }}
          >
            {body(r)}
          </a>
        ) : r.link ? (
          <a
            key={i}
            href={r.link}
            tabIndex={a11y ? -1 : undefined}
            className={`link ${runClass(r) ?? ''}`.trim()}
            style={runStyle(r)}
            rel="noopener noreferrer"
            onClick={(e) => {
              e.preventDefault();
              if (r.link) openExternal(r.link);
            }}
          >
            {body(r)}
          </a>
        ) : (
          <span key={i} className={runClass(r)} style={blockStyle(r) ?? runStyle(r)}>
            {body(r)}
          </span>
        ),
      )}
    </>
  );
});
