/**
 * The formatting shortcuts of the text editor: **bold**, *italic*,
 * [text](url) and [[text]]. They are read from plain text, one text node at
 * a time, so a pattern never crosses a tag or touches an attribute.
 * No imports and erasable TypeScript only, so Node can run it directly.
 */

export type ShortcutKind = 'strong' | 'em' | 'link' | 'wiki';

export type ShortcutMatch = {
  kind: ShortcutKind;
  // The pattern with its delimiters, and where it sits in the text.
  raw: string;
  start: number;
  end: number;
  // What the delimiters enclose, and where it starts.
  inner: string;
  innerStart: number;
  // The typed destination of a [text](url) link.
  href?: string;
  // Patterns inside a bold or italic one.
  children: ShortcutMatch[];
};

// A pattern the user closed while typing: its text and its place among the
// patterns of the block with the same text, counted from the block's start.
export type TypedShortcut = { raw: string; ordinal: number };

export type TypedShortcuts = {
  typed: TypedShortcut[];
  // How many patterns with each text the block held at the last record.
  totals: Record<string, number>;
};

export type ShortcutSegment =
  | { type: 'text'; copy: string }
  | { type: 'strong' | 'em'; children: ShortcutSegment[] }
  | { type: 'link'; href: string; copy: string };

export const noTypedShortcuts = (): TypedShortcuts => ({
  typed: [],
  totals: {},
});

const WIKI = /\[\[([^[\]]+)\]\]/y;
const LINK = /\[([^[\]]+)\]\(([^()\s]+)\)/y;
const isSpace = (char: string | undefined) =>
  char === undefined || /\s/.test(char);

// The length of the run of asterisks that starts at the index.
function starRun(text: string, index: number): number {
  let length = 0;
  while (text[index + length] === '*') length++;
  return length;
}

/**
 * Every pattern in the text, in order. An asterisk pattern opens with one or
 * two asterisks followed by a non-space and closes with the same number
 * preceded by a non-space, so `5 * 3 * 2` holds none.
 */
export function scanShortcuts(text: string, offset = 0): ShortcutMatch[] {
  const matches: ShortcutMatch[] = [];
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    if (char === '[') {
      WIKI.lastIndex = i;
      LINK.lastIndex = i;
      const wiki = WIKI.exec(text);
      const link = wiki ? null : LINK.exec(text);
      const found = wiki || link;
      if (found) {
        matches.push({
          kind: wiki ? 'wiki' : 'link',
          raw: found[0],
          start: offset + i,
          end: offset + i + found[0].length,
          inner: found[1],
          innerStart: offset + i + (wiki ? 2 : 1),
          href: wiki ? undefined : found[2],
          children: [],
        });
        i += found[0].length;
        continue;
      }
      i++;
      continue;
    }
    if (char === '*') {
      const run = starRun(text, i);
      const close =
        run <= 2 && !isSpace(text[i + run])
          ? findClosingRun(text, i + run + 1, run)
          : -1;
      if (close !== -1) {
        const inner = text.slice(i + run, close);
        matches.push({
          kind: run === 2 ? 'strong' : 'em',
          raw: text.slice(i, close + run),
          start: offset + i,
          end: offset + close + run,
          inner,
          innerStart: offset + i + run,
          children: scanShortcuts(inner, offset + i + run),
        });
        i = close + run;
        continue;
      }
      i += run;
      continue;
    }
    i++;
  }
  return matches;
}

// The start of the next run of exactly `run` asterisks that follows a non-space.
function findClosingRun(text: string, from: number, run: number): number {
  let i = from;
  while (i < text.length) {
    if (text[i] !== '*') {
      i++;
      continue;
    }
    const length = starRun(text, i);
    if (length === run && !isSpace(text[i - 1])) return i;
    i += length;
  }
  return -1;
}

// A pattern, then the patterns inside it, in reading order.
function flatten(matches: ShortcutMatch[]): ShortcutMatch[] {
  return matches.flatMap((match) => [match, ...flatten(match.children)]);
}

/**
 * Called when the user has typed a character. `runs` are the block's text
 * nodes in order; the caret sits at `caretOffset` in run `caretRun`. When a
 * pattern ends exactly at the caret, the user has just closed it: it is
 * recorded with its place among the patterns that have the same text.
 */
export function recordTypedShortcut(
  state: TypedShortcuts,
  runs: readonly string[],
  caretRun: number,
  caretOffset: number
): TypedShortcuts {
  const perRun = runs.map((run) => flatten(scanShortcuts(run)));
  const closed = (perRun[caretRun] || []).find(
    (match) => match.end === caretOffset
  );
  if (!closed) return state;

  const sameText = (match: ShortcutMatch) => match.raw === closed.raw;
  const ordinal =
    perRun.slice(0, caretRun).flat().filter(sameText).length +
    perRun[caretRun].filter(
      (match) => sameText(match) && match.start < closed.start
    ).length;
  const total = perRun.flat().filter(sameText).length;
  const known = state.typed.some(
    (entry) => entry.raw === closed.raw && entry.ordinal === ordinal
  );
  const totals = { ...state.totals, [closed.raw]: total };
  // The same pattern closed again (its closing delimiter retyped).
  if (known && state.totals[closed.raw] === total)
    return { typed: state.typed, totals };
  // A new pattern: the recorded ones with the same text that follow it move up.
  const grew = (state.totals[closed.raw] ?? 0) < total;
  const typed = state.typed.map((entry) =>
    grew && entry.raw === closed.raw && entry.ordinal >= ordinal
      ? { raw: entry.raw, ordinal: entry.ordinal + 1 }
      : entry
  );
  return { typed: [...typed, { raw: closed.raw, ordinal }], totals };
}

// The segments of one text: a pattern for which `convert` answers true becomes
// bold, italic or a link; the others keep their delimiters as text. `convert`
// is asked in reading order: a pattern, then the patterns inside it.
function buildSegments(
  text: string,
  base: number,
  matches: ShortcutMatch[],
  convert: (match: ShortcutMatch) => boolean
): ShortcutSegment[] {
  const segments: ShortcutSegment[] = [];
  const addText = (copy: string) => {
    if (!copy) return;
    const previous = segments[segments.length - 1];
    if (previous && previous.type === 'text') previous.copy += copy;
    else segments.push({ type: 'text', copy });
  };
  let at = base;
  for (const match of matches) {
    addText(text.slice(at - base, match.start - base));
    const converted = convert(match);
    if (match.kind === 'link' || match.kind === 'wiki') {
      if (converted) {
        segments.push({
          type: 'link',
          href: match.href ?? '#',
          copy: match.inner,
        });
      } else {
        addText(match.raw);
      }
    } else {
      const inside = buildSegments(
        match.inner,
        match.innerStart,
        match.children,
        convert
      );
      if (converted) {
        segments.push({ type: match.kind, children: inside });
      } else {
        const delimiter = match.raw.slice(0, match.innerStart - match.start);
        addText(delimiter);
        for (const segment of inside) {
          if (segment.type === 'text') addText(segment.copy);
          else segments.push(segment);
        }
        addText(delimiter);
      }
    }
    at = match.end;
  }
  addText(text.slice(at - base));
  return segments;
}

/**
 * Turns the block's text nodes into segments: a typed pattern that is still
 * there becomes bold, italic or a link; everything else stays text, literal
 * asterisks and brackets included.
 */
export function applyShortcuts(
  runs: readonly string[],
  typed: readonly TypedShortcut[]
): ShortcutSegment[][] {
  const seen: Record<string, number> = {};
  const isTyped = (match: ShortcutMatch): boolean => {
    const ordinal = seen[match.raw] ?? 0;
    seen[match.raw] = ordinal + 1;
    return typed.some(
      (entry) => entry.raw === match.raw && entry.ordinal === ordinal
    );
  };

  return runs.map((run) => buildSegments(run, 0, scanShortcuts(run), isTyped));
}

/**
 * The segments of copy that arrives whole (pasted Markdown): every pattern in
 * it becomes bold, italic or a link, by the rules typing follows.
 */
export function convertShortcuts(text: string): ShortcutSegment[] {
  return buildSegments(text, 0, scanShortcuts(text), () => true);
}
