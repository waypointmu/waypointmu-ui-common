// Chrome's accessibility tree (CDP Accessibility.getFullAXTree) turned into a plain-text reading transcript, in document order,
// like the browse-mode read of a screen reader: landmarks, headings, controls with role, name, state and description.
const LANDMARKS = new Set(['banner', 'navigation', 'main', 'contentinfo', 'complementary', 'form', 'search']);
// roles whose text is their name: the text inside is not read twice
const CONTENT_NAMED = new Set(['button', 'link', 'heading', 'menuitem', 'tab', 'option', 'menuitemcheckbox', 'menuitemradio', 'checkbox', 'radio', 'switch', 'cell', 'columnheader', 'rowheader', 'caption', 'legend', 'label']);
const SKIP = new Set(['none', 'presentation', 'generic', 'InlineTextBox', 'LineBreak', 'RootWebArea', 'WebArea', 'Section', 'paragraph', 'DescriptionListDetail', 'listitem', 'LabelText']);

const val = (n, k) => (n[k] && n[k].value !== undefined ? n[k].value : '');
const prop = (n, name) => {
  const p = (n.properties ?? []).find((x) => x.name === name);
  return p ? p.value.value : undefined;
};
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** nodes: the array of Accessibility.getFullAXTree. Returns the transcript as an array of lines. */
export function transcript(nodes, opts = {}) {
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const root = nodes.find((n) => !n.parentId) ?? nodes[0];
  const out = [];
  const cap = opts.textCap ?? 8; // plain text lines listed per run; the rest are counted
  let run = null; // { depth, n, dropped }
  const endRun = () => {
    if (run && run.dropped > 0) out.splice(run.at, 0, `${'  '.repeat(run.depth)}... ${run.dropped} more text lines not listed`);
    run = null;
  };
  const text = (depth, t) => {
    if (!run) run = { depth, n: 0, dropped: 0, at: 0 };
    if (run.n < cap) {
      out.push(`${'  '.repeat(depth)}text: ${t}`);
      run.n++;
      run.at = out.length;
    } else run.dropped++;
  };
  const walk = (n, depth, inNamed) => {
    if (!n) return;
    const role = val(n, 'role');
    const name = norm(val(n, 'name'));
    const kids = (n.childIds ?? []).map((i) => byId.get(i));
    if (n.ignored) return void kids.forEach((k) => walk(k, depth, inNamed));
    if (prop(n, 'hidden')) return;
    if (role === 'StaticText') {
      if (!inNamed && name) text(Math.min(depth, 8), name);
      return;
    }
    if (SKIP.has(role)) return void kids.forEach((k) => walk(k, depth, inNamed));
    if (!inNamed) endRun();
    const states = [];
    for (const k of ['checked', 'pressed', 'expanded', 'selected', 'disabled', 'invalid', 'required', 'modal', 'current']) {
      const v = prop(n, k);
      if (v === undefined || v === false || v === 'false') continue;
      states.push(v === true || v === 'true' ? k : `${k}=${v}`);
    }
    if (prop(n, 'expanded') === false && prop(n, 'expandable') !== false) states.push('collapsed');
    const hp = prop(n, 'hasPopup');
    if (hp && hp !== 'false') states.push(`popup=${hp}`);
    const level = prop(n, 'level');
    const desc = norm(val(n, 'description'));
    const value = norm(val(n, 'value'));
    let head;
    if (LANDMARKS.has(role)) head = `[landmark ${role}${name ? ` "${name}"` : ''}]`;
    else if (role === 'region') head = name ? `[landmark region "${name}"]` : null;
    else if (role === 'heading') head = `heading ${level ?? ''}: ${name}`;
    else if (role === 'list') head = 'list';
    else head = `${role}${name ? ` "${name}"` : ''}${value ? ` value="${value}"` : ''}`;
    const d = Math.min(depth, 8);
    if (head !== null && !inNamed) {
      let line = `${'  '.repeat(d)}${head}`;
      if (states.length && role !== 'heading') line += ` (${states.join(', ')})`;
      if (desc && desc !== name) line += `  -- description: ${desc}`;
      out.push(line);
    }
    const named = inNamed || CONTENT_NAMED.has(role);
    kids.forEach((k) => walk(k, head === null ? depth : depth + 1, named));
    if (!inNamed) endRun();
  };
  walk(root, 0, false);
  endRun();
  return out;
}
