// Highlighting for the stream modes: the stock ones come from @codemirror/legacy-modes, TF and MOO are
// our own, LPC is the C-like mode with its own words. Loaded with the first file that needs one.
import { StreamLanguage, syntaxHighlighting, type StreamParser } from '@codemirror/language';
import { clike } from '@codemirror/legacy-modes/mode/clike';
import type { Extension } from '@codemirror/state';
import { classHighlighter, tags } from '@lezer/highlight';

export const highlight = <S>(mode: StreamParser<S>): Extension => [
  // "property" is the JSON and JavaScript modes' own word for it
  StreamLanguage.define({ ...mode, tokenTable: { property: tags.propertyName, ...mode.tokenTable } }),
  syntaxHighlighting(classHighlighter),
];

const words = (s: string): Record<string, boolean> => Object.fromEntries(s.split(' ').map((w) => [w, true]));

export const lpc = clike({
  name: 'lpc',
  keywords: words(
    'break case catch continue default do else efun for foreach if in inherit new nomask private protected public ' +
      'return sizeof sscanf static switch time_expression varargs virtual while nosave deprecated',
  ),
  types: words('array buffer class closure float function int mapping mixed object status string struct symbol void'),
  blockKeywords: words('case do else for foreach if switch while class struct'),
  atoms: words('this_object previous_object this_player'),
  hooks: {
    '#': (stream: { skipToEnd(): void }) => {
      stream.skipToEnd();
      return 'meta';
    },
  },
});

/** TinyFugue: highlighting only. A `;` comments out a line; `%;` separates commands. */
export const tf: StreamParser<{ command: boolean; continued: boolean }> = {
  name: 'tf',
  startState: () => ({ command: true, continued: false }),
  token(stream, state) {
    if (stream.sol()) {
      if (!state.continued) state.command = true;
      state.continued = /(^|[^%\\])\\$/.test(stream.string);
      if (state.command && stream.match(/^\s*;.*/)) return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('%;') || stream.match('%|')) {
      state.command = true;
      return 'punctuation';
    }
    // a command also follows the "=" that begins a body
    if (stream.match(/^=(?=\s*\/)/)) {
      state.command = true;
      return 'operator';
    }
    if (state.command) {
      state.command = false;
      if (stream.match(/^\/@?[\w.:~-]*/)) return 'keyword';
    }
    if (stream.match(/^%(\{[^}]*\}?|[PL]\d|[*#?]|-?\d+|R|[A-Za-z_]\w*)/) || stream.match(/^\$\{[^}]*\}?/))
      return 'variableName';
    if (stream.match(/^\$[[(]/)) return 'meta';
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/) || stream.match(/^'(?:[^'\\]|\\.)*'/)) return 'string';
    if (stream.match(/^\\./)) return 'string2';
    if (stream.match(/^@\{[^}]*\}?/)) return 'atom';
    if (stream.match(/^-[a-zA-Z](?=[^ \t]|$| )/)) return 'propertyName';
    if (stream.match(/^\d+(\.\d+)?\b/)) return 'number';
    if (stream.match(/^[A-Za-z_]\w*/)) return null;
    stream.next();
    return null;
  },
  languageData: { commentTokens: { line: ';' } },
};

const MOO_WORDS = /^(if|elseif|else|endif|for|in|endfor|while|endwhile|fork|endfork|try|except|finally|endtry|return|break|continue|ANY|pass)\b/;
const MOO_ATOMS = /^(E_[A-Z]+|INT|NUM|FLOAT|STR|LIST|OBJ|ERR|MAP|player|this|caller|verb|args|argstr|dobj|dobjstr|iobj|iobjstr|prepstr)\b/;

export const moo: StreamParser<{ comment: boolean }> = {
  name: 'moo',
  startState: () => ({ comment: false }),
  token(stream, state) {
    if (state.comment || stream.match('/*')) {
      state.comment = !stream.skipTo('*/');
      if (state.comment) stream.skipToEnd();
      else stream.match('*/');
      return 'comment';
    }
    if (stream.sol() && stream.match(/^\s*(@\w+.*|\.$)/)) return 'meta';
    if (stream.eatSpace()) return null;
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/)) return 'string';
    if (stream.match(/^#-?\d+/) || stream.match(/^\$\w+/)) return 'atom';
    if (stream.match(/^\d+(\.\d+)?/)) return 'number';
    if (stream.match(MOO_WORDS)) return 'keyword';
    if (stream.match(MOO_ATOMS)) return 'atom';
    if (stream.match(/^[A-Za-z_]\w*/)) return 'variableName';
    stream.next();
    return null;
  },
};
