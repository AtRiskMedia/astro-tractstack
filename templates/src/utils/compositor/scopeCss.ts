// A creative pane's CSS is mounted in a style element of its own, and a browser
// reads every style element in a document as one sheet. Left as stored, one pane's
// rules reach every other pane and the page around them: a later pane's base rule
// beats an earlier pane's desktop rule for the same hashed class, a pasted
// "h2 {...}" recolours every h2, and two panes' @keyframes of one name overwrite
// each other.
//
// scopeCss rewrites a pane's CSS so that it applies inside that pane only. The
// backend does the same when it serves a pane (tractstack-go,
// internal/presentation/templates/css_scope.go). The two are one algorithm, run
// against one list of cases: tests/fixtures/scope_cases.json here is the same file
// as testdata/scope_cases.json there.
//
// It reads CSS with a scanner of its own that always moves forward, so no input
// can make it loop, and it changes nothing it does not understand.

const MAX_NESTING = 32;

// These hold rules of their own; the rewrite goes on inside them.
const GROUPING = new Set([
  'media',
  'supports',
  'layer',
  'container',
  'document',
  'scope',
  'starting-style',
]);

const AT_NAME = /^@(-[a-z]+-)?([a-zA-Z-]+)/;
const ROOT_START = /^(?:html|body|:root)(?=$|[^A-Za-z0-9_-])/i;
const BODY_AFTER = /^\s+body(?=$|[^A-Za-z0-9_-])/i;
const PLAIN_TOKEN = /^[A-Za-z0-9_-]+$/;
const ANIMATE_PROP = /^(-[a-z]+-)?animation(-name)?$/i;
const SPACE = /[ \t\n\r\f]/;

// The short name a pane's wrapper and its CSS share: always a plain CSS
// identifier, whatever the id is. The same hash as the backend's ScopeToken.
export function scopeToken(paneId: string): string {
  if (!paneId) return '';
  const bytes = new TextEncoder().encode(paneId);
  let hash = 0x811c9dc5;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

// The class the pane's wrapper carries.
export const scopeClass = (token: string): string => `t8ks-${token}`;

const isIdent = (c: string): boolean =>
  c === '-' || c === '_' || /[0-9a-zA-Z]/.test(c) || c.charCodeAt(0) >= 0x80;

// The index after the string, comment or escape that starts at i.
function skipInText(text: string, i: number): number {
  const c = text[i];
  if (c === '"' || c === "'") {
    for (let j = i + 1; j < text.length; j++) {
      if (text[j] === '\\') j++;
      else if (text[j] === c) return j + 1;
    }
    return text.length;
  }
  if (c === '/') {
    const end = text.indexOf('*/', i + 2);
    return end < 0 ? text.length : end + 2;
  }
  if (c === '\\' && i + 2 <= text.length) return i + 2;
  return i + 1;
}

const opensText = (text: string, i: number): boolean =>
  text[i] === '"' ||
  text[i] === "'" ||
  text[i] === '\\' ||
  (text[i] === '/' && text[i + 1] === '*');

// The index of the ';' or '}' that ends the declaration value starting at i.
function valueEnd(text: string, i: number): number {
  let depth = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '(') {
      depth++;
      i++;
    } else if (c === ')') {
      if (depth > 0) depth--;
      i++;
    } else if ((c === ';' || c === '}') && depth === 0) {
      return i;
    } else if (opensText(text, i)) {
      i = skipInText(text, i);
    } else {
      i++;
    }
  }
  return i;
}

class Scoper {
  private out: string[] = [];
  private names = new Set<string>(); // keyframes this CSS defines
  private collect = true; // first pass: only gather names
  broken = false;

  constructor(
    private src: string,
    private prefix: string,
    private suffix: string
  ) {}

  run(): string | null {
    this.ruleList(0, 0, true);
    if (this.broken) return null;
    this.collect = false;
    this.out = [];
    this.ruleList(0, 0, true);
    return this.broken ? null : this.out.join('');
  }

  private write(text: string) {
    if (!this.collect) this.out.push(text);
  }

  private skipString(i: number): number {
    const quote = this.src[i];
    for (let j = i + 1; j < this.src.length; j++) {
      const c = this.src[j];
      if (c === '\\') j++;
      else if (c === quote) return j + 1;
      // An unescaped newline ends a bad string, as in CSS.
      else if (c === '\n') return j;
    }
    this.broken = true;
    return this.src.length;
  }

  private skipComment(i: number): number {
    const end = this.src.indexOf('*/', i + 2);
    if (end < 0) {
      this.broken = true;
      return this.src.length;
    }
    return end + 2;
  }

  private skipToken(i: number): number {
    const c = this.src[i];
    if (c === '"' || c === "'") return this.skipString(i);
    if (c === '/' && this.src[i + 1] === '*') return this.skipComment(i);
    if (c === '\\' && i + 1 < this.src.length) return i + 2;
    return i + 1;
  }

  // From i to the first '{', ';' or '}' outside brackets, parentheses, strings
  // and comments.
  private preludeEnd(i: number): number {
    let depth = 0;
    while (i < this.src.length) {
      const c = this.src[i];
      if (c === '(' || c === '[') {
        depth++;
        i++;
      } else if (c === ')' || c === ']') {
        if (depth > 0) depth--;
        i++;
      } else if (c === '{' || c === ';' || c === '}') {
        if (depth === 0) return i;
        i++;
      } else {
        i = this.skipToken(i);
      }
    }
    return i;
  }

  // The index of the '}' that closes the block whose '{' is at open.
  private blockEnd(open: number): number {
    let depth = 0;
    let i = open;
    while (i < this.src.length) {
      const c = this.src[i];
      if (c === '{') {
        depth++;
        i++;
      } else if (c === '}') {
        depth--;
        if (depth === 0) return i;
        i++;
      } else {
        i = this.skipToken(i);
      }
    }
    this.broken = true;
    return this.src.length;
  }

  // Rewrites rules from i until the '}' that ends the enclosing block (not
  // consumed) or the end of the CSS. Every turn of the loop moves i forward.
  private ruleList(i: number, depth: number, top: boolean): number {
    while (i < this.src.length) {
      const c = this.src[i];
      if (SPACE.test(c) || c === ';') {
        this.write(c);
        i++;
        continue;
      }
      if (c === '/' && this.src[i + 1] === '*') {
        const end = this.skipComment(i);
        this.write(this.src.slice(i, end));
        i = end;
        continue;
      }
      if (c === '}') {
        if (!top) return i;
        // A stray close at the top level: keep it and go on.
        this.write('}');
        i++;
        continue;
      }

      const end = this.preludeEnd(i);
      const prelude = this.src.slice(i, end);
      if (end >= this.src.length || this.src[end] !== '{') {
        // A statement (@import ...;) or text that leads nowhere: copy it.
        this.write(prelude);
        i = end;
        continue;
      }
      const closeAt = this.blockEnd(end);
      const inner = this.src.slice(end + 1, closeAt);
      const after = closeAt >= this.src.length ? this.src.length : closeAt + 1;

      const match = AT_NAME.exec(prelude.trim());
      const name = match ? match[2].toLowerCase() : '';
      if (name && GROUPING.has(name) && depth < MAX_NESTING) {
        this.write(prelude);
        this.write('{');
        this.ruleList(end + 1, depth + 1, false);
        this.write('}');
      } else if (name === 'keyframes') {
        this.keyframes(prelude);
        this.write('{');
        this.write(inner);
        this.write('}');
      } else if (name || prelude.trim() === '') {
        // @font-face, @property, @page, an unknown at-rule, or a block with no
        // selector: copied as it is.
        this.write(this.src.slice(i, after));
      } else {
        this.write(this.selectors(prelude));
        this.write('{');
        this.write(this.animations(inner));
        this.write('}');
      }
      i = after;
    }
    return i;
  }

  private keyframes(prelude: string) {
    const trimmed = prelude.replace(/[ \t\n\r\f]+$/, '');
    const tail = prelude.slice(trimmed.length);
    const cut = Math.max(
      ...[' ', '\t', '\n', '\r', '\f'].map((s) => trimmed.lastIndexOf(s))
    );
    if (cut < 0) {
      this.write(prelude);
      return;
    }
    const name = trimmed.slice(cut + 1);
    if (!PLAIN_TOKEN.test(name)) {
      // A quoted or escaped name: left as it is, and so still shared.
      this.write(prelude);
      return;
    }
    if (this.collect) {
      this.names.add(name);
      return;
    }
    this.write(trimmed.slice(0, cut + 1) + name + this.suffix + tail);
  }

  // Prefixes each selector of a list. The list is cut only at commas that are
  // not inside brackets, parentheses or a string.
  private selectors(prelude: string): string {
    if (this.collect) return '';
    const out: string[] = [];
    let depth = 0;
    let start = 0;
    const flush = (end: number) => {
      const part = prelude.slice(start, end);
      const lead = part.length - part.replace(/^[ \t\n\r\f]+/, '').length;
      const body = part.slice(lead).replace(/[ \t\n\r\f]+$/, '');
      out.push(part.slice(0, lead), this.scopeSelector(body));
      out.push(part.slice(lead + body.length));
    };
    let i = 0;
    while (i < prelude.length) {
      const c = prelude[i];
      if (c === '(' || c === '[') {
        depth++;
        i++;
      } else if (c === ')' || c === ']') {
        if (depth > 0) depth--;
        i++;
      } else if (c === ',' && depth === 0) {
        flush(i);
        out.push(',');
        i++;
        start = i;
      } else if (opensText(prelude, i)) {
        i = skipInText(prelude, i);
      } else {
        i++;
      }
    }
    flush(prelude.length);
    return out.join('');
  }

  private scopeSelector(selector: string): string {
    if (selector === '') return selector;
    const root = ROOT_START.exec(selector);
    if (root) {
      // html, body or :root is the wrapper itself; "html body" is one wrapper.
      let rest = selector.slice(root[0].length);
      const body = BODY_AFTER.exec(rest);
      if (body) rest = rest.slice(body[0].length);
      return this.prefix + rest;
    }
    return `${this.prefix} ${selector}`;
  }

  // Renames, inside a style rule's block (nested rules included), the keyframes
  // this CSS defines where animation or animation-name uses them.
  private animations(block: string): string {
    if (this.collect || this.names.size === 0) return block;
    const out: string[] = [];
    let atStart = true; // at the start of a declaration
    let i = 0;
    while (i < block.length) {
      const c = block[i];
      if (c === '{' || c === '}' || c === ';') {
        atStart = true;
        out.push(c);
        i++;
      } else if (SPACE.test(c)) {
        out.push(c);
        i++;
      } else if (opensText(block, i)) {
        const end = skipInText(block, i);
        out.push(block.slice(i, end));
        i = end;
        atStart = false;
      } else if (atStart && isIdent(c)) {
        let j = i;
        while (j < block.length && isIdent(block[j])) j++;
        const word = block.slice(i, j);
        out.push(word);
        i = j;
        atStart = false;
        let k = i;
        while (k < block.length && /[ \t\n]/.test(block[k])) k++;
        if (block[k] === ':' && ANIMATE_PROP.test(word)) {
          const end = valueEnd(block, k + 1);
          out.push(
            block.slice(i, k + 1),
            this.renameIn(block.slice(k + 1, end))
          );
          i = end;
        }
      } else {
        out.push(c);
        i++;
        atStart = false;
      }
    }
    return out.join('');
  }

  // Renames defined keyframes among the words of one animation value. Words
  // inside parentheses or strings are left alone.
  private renameIn(value: string): string {
    const out: string[] = [];
    let depth = 0;
    let i = 0;
    while (i < value.length) {
      const c = value[i];
      if (c === '(') {
        depth++;
        out.push(c);
        i++;
      } else if (c === ')') {
        if (depth > 0) depth--;
        out.push(c);
        i++;
      } else if (opensText(value, i)) {
        const end = skipInText(value, i);
        out.push(value.slice(i, end));
        i = end;
      } else if (isIdent(c)) {
        let j = i;
        while (j < value.length && isIdent(value[j])) j++;
        const word = value.slice(i, j);
        out.push(
          depth === 0 && this.names.has(word) ? word + this.suffix : word
        );
        i = j;
      } else {
        out.push(c);
        i++;
      }
    }
    return out.join('');
  }
}

/**
 * Rewrites css to apply only inside the element with scopeClass(token):
 * - every selector of every style rule is prefixed, inside grouping rules at any
 *   depth;
 * - a selector that names html, body or :root is pointed at the wrapper;
 * - every @keyframes the CSS defines gets the token as a suffix, with its uses in
 *   animation and animation-name; a name it does not define is left alone;
 * - @font-face, @property and anything else is copied as it is.
 * ok is false, and the css is returned unchanged, when it cannot be read to its
 * end (an unclosed block, string or comment).
 */
export function scopeCss(
  css: string,
  token: string
): { css: string; ok: boolean } {
  if (!token || !PLAIN_TOKEN.test(token)) return { css, ok: false };
  const scoped = new Scoper(css, `.${scopeClass(token)}`, `-${token}`).run();
  return scoped === null ? { css, ok: false } : { css: scoped, ok: true };
}

// What a mount needs for one pane: the class for its wrapper and the CSS to put
// in its style element. A pane whose CSS cannot be read is mounted as stored,
// with no class, as the backend serves it.
export function scopedPaneCss(
  css: string,
  paneId: string
): { css: string; className: string } {
  const token = scopeToken(paneId);
  const scoped = scopeCss(css || '', token);
  return scoped.ok
    ? { css: scoped.css, className: scopeClass(token) }
    : { css: css || '', className: '' };
}
