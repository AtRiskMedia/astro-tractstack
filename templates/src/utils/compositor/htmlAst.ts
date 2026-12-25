import { ulid } from 'ulid';
import type {
  CreativePanePayload,
  HtmlAstNode,
  EditableElementMetadata,
} from '@/types/compositorTypes';
import { sandboxTokenStore } from '@/stores/storykeep';
import paneContract from '@/constants/paneContract.json';
import {
  emptyReport,
  note,
  type IngestReport,
} from '@/utils/compositor/ingestReport';

const VERBOSE = false;

const logger = {
  log: (...args: any[]) => VERBOSE && console.log('[htmlAst]', ...args),
  error: (...args: any[]) => console.error('[htmlAst]', ...args),
  group: (label: string) => VERBOSE && console.group(`[htmlAst] ${label}`),
  groupEnd: () => VERBOSE && console.groupEnd(),
};

// What a creative pane can hold is written once, in paneContract.json, which
// is the backend's own file (see its "about"). The lists below are read from it.
const CONTRACT = paneContract.creative;

class StyleRegistry {
  private classMap: Record<string, string>;
  private ruleMap: Record<string, string>;

  constructor(
    classMap: Record<string, string>,
    ruleMap: Record<string, string>
  ) {
    this.classMap = classMap;
    this.ruleMap = ruleMap;
  }

  lookupClass(className: string): string {
    return this.classMap[className] || className;
  }

  getRuleBody(className: string): string | undefined {
    const hashString = this.classMap[className];
    if (!hashString) return undefined;

    const hashes = hashString.split(/\s+/);

    for (const hash of hashes) {
      if (this.ruleMap[hash]) {
        return this.ruleMap[hash];
      }
    }

    return undefined;
  }
}

export async function htmlToHtmlAst(
  html: string,
  userCss: string
): Promise<CreativePanePayload> {
  logger.group(`htmlToHtmlAst Trace:`);
  logger.log('Input HTML:', html);
  // Only the /sandbox editor sets a sandbox token; it has no session, so the
  // compile is allowed by the token, as callAaiAPI's relay is.
  const sandboxToken = sandboxTokenStore.get();
  let res: Response;
  try {
    res = await fetch('/api/css', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(sandboxToken && { 'X-Sandbox-Token': sandboxToken }),
      },
      body: JSON.stringify({ html, css: userCss }),
    });
  } catch (e) {
    throw new Error(
      `Could not compile the styles: ${e instanceof Error ? e.message : String(e)}`
    );
  }

  // A failed compile is an error for the caller: a pane stored without its
  // CSS would lose all styling. Only a compiled answer says success; the body
  // of a refusal may not be JSON (a proxy).
  const data = await res.json().catch(() => null);
  if (!data?.success) {
    throw new Error(
      `Could not compile the styles: ${data?.error || `HTTP ${res.status}`}`
    );
  }
  const apiResult = {
    css: data.css as string,
    viewportCss: data.viewportCss as { xs: string; md: string; xl: string },
    classMap: data.classMap as Record<string, string>,
    ruleMap: data.ruleMap as Record<string, string>,
  };

  // Initialize the registry with the maps provided by the server
  const styleRegistry = new StyleRegistry(
    apiResult.classMap,
    apiResult.ruleMap
  );
  const editableRegistry: Record<string, EditableElementMetadata> = {};

  // Parse HTML
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Walk the DOM to build the tree, applying hashes via the registry
  const tree = Array.from(doc.body.children).map((child) =>
    processNode(child as HTMLElement, styleRegistry, editableRegistry)
  );

  return {
    css: apiResult.css,
    viewportCss: apiResult.viewportCss,
    tree,
    editableElements: editableRegistry,
  };
}

// The editor's click guard on a link (see the contract's editorLinkGuard). It
// belongs to the editor's preview and is never stored.
const LINK_GUARD = CONTRACT.editorLinkGuard;

/**
 * A style value without the editor's click guard. The preview writes the guard
 * as the last declaration of a link's style; until 2.17.0 a text edit could
 * store it, and the live page then served a link no visitor could click.
 */
export function withoutLinkGuard(style: string): string {
  if (!style.includes(LINK_GUARD.style)) return style;
  const rest = style.split(LINK_GUARD.style).join('').trim();
  // "color: red; " is left by "color: red; pointer-events: none;".
  return rest.replace(/;\s*$/, ';');
}

/**
 * A tree with the editor's click guard taken out of every link's style. A pane
 * that stored the guard before 2.17.0 is put right by this whenever it is next
 * edited or saved. A tree that holds no guard is returned as it came.
 */
export function withoutStoredLinkGuards(tree: HtmlAstNode[]): HtmlAstNode[] {
  let changed = false;
  const walk = (nodes: HtmlAstNode[]): HtmlAstNode[] =>
    nodes.map((node) => {
      let next = node;
      const style = node.attrs?.style;
      if (node.tag === 'a' && style && style.includes(LINK_GUARD.style)) {
        const attrs = { ...node.attrs };
        const cleaned = withoutLinkGuard(style);
        if (cleaned) attrs.style = cleaned;
        else delete attrs.style;
        next = { ...node, attrs };
        changed = true;
      }
      if (node.children?.length) {
        const children = walk(node.children);
        if (children.some((child, at) => child !== node.children![at])) {
          next = { ...next, children };
        }
      }
      return next;
    });
  const result = walk(tree);
  return changed ? result : tree;
}

/**
 * The HTML of a text element as it is saved after an edit: a copy of the
 * element with everything the editor put on it for its own use taken off.
 * - the handles (the round ✎ buttons) and the outline, cursor and position
 *   styles the handle pass sets;
 * - the click guard on every link;
 * - contenteditable, and the disabled the preview puts on a button.
 * The element on the page is not touched.
 */
export function editedHtmlOf(el: HTMLElement): string {
  const copy = el.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[data-proxy-for]').forEach((icon) => icon.remove());
  copy.querySelectorAll<HTMLElement>('[data-proxy-positioned]').forEach((e) => {
    e.style.position = e.getAttribute('data-proxy-prev-position') ?? '';
    e.removeAttribute('data-proxy-positioned');
    e.removeAttribute('data-proxy-prev-position');
  });
  copy.querySelectorAll<HTMLElement>('*').forEach((e) => {
    if (e.hasAttribute('data-ast-id')) {
      e.style.outline = '';
      e.style.outlineOffset = '';
      e.style.cursor = '';
    }
    e.removeAttribute('contenteditable');
    if (e.tagName === 'A') {
      if (e.getAttribute('onclick') === LINK_GUARD.onclick) {
        e.removeAttribute('onclick');
      }
      const style = e.getAttribute('style');
      if (style) e.setAttribute('style', withoutLinkGuard(style));
    }
    if (e.tagName === 'BUTTON') e.removeAttribute('disabled');
    if (e.getAttribute('style')?.trim() === '') e.removeAttribute('style');
  });
  return copy.innerHTML;
}

/**
 * The children of a text element after an edit, as tree nodes, with the
 * editor's records of the links, buttons and images among them.
 *
 * previous is the element as the pane holds it. An element that was in it and
 * is still there (same data-ast-id) keeps the attributes the pane holds for
 * it, exactly: typing cannot change an attribute, and the browser rewrites a
 * style it has touched (a colour becomes rgb()). An id that was not in the
 * element (pasted from elsewhere) or that comes a second time is not taken
 * over. A new link, button or image is given an id, so the editor can reach it.
 */
export function rehydrateEditedChildren(
  html: string,
  previous?: HtmlAstNode
): {
  children: HtmlAstNode[];
  editableElements: Record<string, EditableElementMetadata>;
  // The tags of the links, buttons and images that were in the element and are
  // not any more: the user deleted them while typing.
  removed: string[];
} {
  const before = new Map<string, HtmlAstNode>();
  const collect = (nodes: HtmlAstNode[]) => {
    for (const node of nodes) {
      if (node.id && node.tag !== 'text') before.set(node.id, node);
      if (node.children) collect(node.children);
    }
  };
  collect(previous?.children || []);

  const div = document.createElement('div');
  div.innerHTML = html;
  const seen = new Set<string>();
  for (const el of Array.from(div.querySelectorAll('[data-ast-id]'))) {
    const id = el.getAttribute('data-ast-id') || '';
    if (!before.has(id) || seen.has(id)) el.removeAttribute('data-ast-id');
    else seen.add(id);
  }
  for (const el of Array.from(div.querySelectorAll(HANDLE_SELECTOR))) {
    if (!el.hasAttribute('data-ast-id')) {
      el.setAttribute('data-ast-id', `ast-${ulid().toLowerCase()}`);
    }
  }

  const editableElements: Record<string, EditableElementMetadata> = {};
  const children = Array.from(div.childNodes)
    .map((child) => {
      if (child.nodeType === Node.ELEMENT_NODE)
        return processRehydratedNode(child as HTMLElement, editableElements);
      if (child.nodeType === Node.TEXT_NODE && child.textContent)
        return { tag: 'text', text: child.textContent } as HtmlAstNode;
      return null;
    })
    .filter((n): n is HtmlAstNode => n !== null);

  const restore = (nodes: HtmlAstNode[]) => {
    for (const node of nodes) {
      const was = node.id ? before.get(node.id) : undefined;
      if (was && was.tag === node.tag) node.attrs = { ...(was.attrs || {}) };
      if (node.children) restore(node.children);
    }
  };
  restore(children);

  // A link or button whose words were all deleted is left by the browser as an
  // empty element: nothing to see and nothing to click. It goes with its words.
  const holdsSomething = (node: HtmlAstNode): boolean =>
    (node.children || []).some((child) =>
      child.tag === 'text' ? (child.text || '').trim() !== '' : true
    );
  const prune = (nodes: HtmlAstNode[]): HtmlAstNode[] =>
    nodes
      .filter(
        (node) =>
          !(
            (node.tag === 'a' || node.tag === 'button') &&
            !holdsSomething(node)
          )
      )
      .map((node) =>
        node.children?.length
          ? { ...node, children: prune(node.children) }
          : node
      );
  const kept = prune(children);

  const still = new Set<string>();
  const collectKept = (nodes: HtmlAstNode[]) => {
    for (const node of nodes) {
      if (node.id) still.add(node.id);
      if (node.children) collectKept(node.children);
    }
  };
  collectKept(kept);
  const removed: string[] = [];
  for (const [id, node] of before) {
    if (!still.has(id) && CONTRACT.handleTags.includes(node.tag)) {
      removed.push(node.tag);
    }
  }
  for (const id of Object.keys(editableElements)) {
    if (!still.has(id)) delete editableElements[id];
  }
  return {
    children: withoutStoredLinkGuards(kept),
    editableElements,
    removed,
  };
}

// The sentence the editor shows when a text edit took links, buttons or images
// out of a text element. '' when it took none.
export function removedNotice(removed: string[]): string {
  if (removed.length === 0) return '';
  const names: Record<string, [string, string]> = {
    a: ['link', 'links'],
    button: ['button', 'buttons'],
    img: ['image', 'images'],
  };
  const parts = Object.entries(names)
    .map(([tag, [one, many]]) => {
      const n = removed.filter((t) => t === tag).length;
      return n === 0 ? '' : `${n} ${n === 1 ? one : many}`;
    })
    .filter(Boolean);
  const subject =
    parts.length > 1
      ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
      : parts[0];
  return `${subject} ${removed.length === 1 ? 'was' : 'were'} removed from this text. Undo brings ${removed.length === 1 ? 'it' : 'them'} back.`;
}

const findById = (nodes: HtmlAstNode[], id: string): HtmlAstNode | null => {
  for (const node of nodes) {
    if (node.id === id) return node;
    const inner = node.children ? findById(node.children, id) : null;
    if (inner) return inner;
  }
  return null;
};

/**
 * The words of a link or button, when they are one piece of text: that is the
 * label the link panel can change. null when the words are in several pieces
 * or inside another element, or when there are none (an image link): the panel
 * then shows no label field.
 */
export function labelOf(tree: HtmlAstNode[], astId: string): string | null {
  const node = findById(tree, astId);
  if (!node || node.children?.length !== 1) return null;
  const only = node.children[0];
  if (only.tag !== 'text' || typeof only.text !== 'string') return null;
  return only.text.trim() === '' ? null : only.text;
}

/**
 * A copy of a tree with the label of one link or button replaced. null when
 * the element has no single-piece label (see labelOf) or the new label is
 * empty: nothing is to be stored then.
 */
export function withLabel(
  tree: HtmlAstNode[],
  astId: string,
  label: string
): HtmlAstNode[] | null {
  if (labelOf(tree, astId) === null || label.trim() === '') return null;
  const next = JSON.parse(JSON.stringify(tree)) as HtmlAstNode[];
  findById(next, astId)!.children![0].text = label;
  return next;
}

/**
 * The editor's records for a pane's tree after an edit: every record whose
 * element is still in the tree, and the records of elements that are new. A
 * record whose element is gone (a link deleted while typing) is dropped.
 */
export function registerForTree(
  tree: HtmlAstNode[],
  previous: Record<string, EditableElementMetadata> | undefined,
  found: Record<string, EditableElementMetadata> = {}
): Record<string, EditableElementMetadata> {
  const ids = new Set<string>();
  const collect = (nodes: HtmlAstNode[]) => {
    for (const node of nodes) {
      if (node.id) ids.add(node.id);
      if (node.children) collect(node.children);
    }
  };
  collect(tree);
  const register: Record<string, EditableElementMetadata> = {};
  for (const [id, meta] of Object.entries(previous || {})) {
    if (ids.has(id)) register[id] = meta;
  }
  for (const [id, meta] of Object.entries(found)) {
    if (ids.has(id) && !register[id]) register[id] = meta;
  }
  return register;
}

export function extractTextFromAst(tree: HtmlAstNode[]): string {
  const blockTags = new Set([
    'p',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'div',
    'section',
    'article',
    'li',
    'blockquote',
    'ul',
    'ol',
    'main',
    'header',
    'footer',
    'tr',
    'table',
    'form',
    'nav',
    'dt',
    'dd',
  ]);
  function traverse(nodes: HtmlAstNode[]): string {
    return nodes
      .map((node) => {
        if (node.tag === 'text') return node.text?.replace(/\s+/g, ' ') || '';
        if (node.tag === 'br') return '\n';
        const childText = node.children ? traverse(node.children) : '';
        return blockTags.has(node.tag) ? `\n${childText}\n` : childText;
      })
      .join('');
  }
  return traverse(tree)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .replace(/\s+\n/g, '\n')
    .replace(/\n+/g, '\n')
    .trim();
}

// The tree holds decoded values (they come from the DOM), so they are escaped
// here and nowhere else; attributes are written in double quotes.
const escapeText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttribute = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/**
 * Serializes the AST back to a raw HTML string to feed the pipeline.
 * Preserves data-ast-id to maintain node identity during regeneration.
 */
export function serializeAstToHtml(nodes: HtmlAstNode[]): string {
  return nodes
    .map((node) => {
      if (node.tag === 'text') return escapeText(node.text || '');

      const attrs = Object.entries(node.attrs || {})
        .map(([key, value]) => `${key}="${escapeAttribute(value)}"`)
        .join(' ');

      // Crucial: Inject the ID back so the pipeline re-claims it
      const idAttr = node.id ? `data-ast-id="${escapeAttribute(node.id)}"` : '';
      const space = attrs || idAttr ? ' ' : '';
      const combinedAttrs = [idAttr, attrs].filter(Boolean).join(' ');

      const openTag = `<${node.tag}${space}${combinedAttrs}>`;

      if (VOID_TAGS.has(node.tag)) return openTag;

      const children = node.children ? serializeAstToHtml(node.children) : '';
      return `${openTag}${children}</${node.tag}>`;
    })
    .join('');
}

// A video button's settings, or undefined when the attribute is missing or is
// not JSON. prepareCreativeHtml removes a payload that is not JSON before a tree
// is built; this guard covers trees built from stored HTML.
function readBunnyPayload(el: HTMLElement): any {
  const raw = el.getAttribute('data-bunny-payload');
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

const VOID_TAGS = new Set<string>(CONTRACT.voidTags);

// Layout wrappers the page's sanitizer removes with their classes. As a div
// each keeps its classes and its place.
const WRAPPER_TAGS: string[] = CONTRACT.wrapperTags;

const DEAD_BREAKPOINT = /^(sm|lg|2xl):/;

// What the page's sanitizer keeps on an inline icon: these attributes, on svg
// and path, and no other. The tree stores the same and nothing more.
const ICON_TAGS: string[] = CONTRACT.iconTags;
const ICON_ATTRIBUTES: string[] = CONTRACT.iconAttributes;

const STORED_ATTRIBUTES = new Set<string>([
  ...CONTRACT.storedAttributes,
  ...CONTRACT.editorAttributes,
  ...CONTRACT.ariaAttributes,
]);
const STORED_ATTRIBUTES_BY_TAG: Record<string, string[]> =
  CONTRACT.storedAttributesByTag;

// Whether the tree stores an attribute of an element. The one list for both
// tree builders. The backend's check then takes out what the sanitizer would
// not serve on this element with this value (see ingestCreativeHtml).
const storesAttribute = (tagName: string, name: string): boolean =>
  STORED_ATTRIBUTES.has(name) ||
  (STORED_ATTRIBUTES_BY_TAG[tagName] || []).includes(name) ||
  (ICON_TAGS.includes(tagName) && ICON_ATTRIBUTES.includes(name));

// How an icon is drawn, when written as attributes the sanitizer does not keep.
// Each is also a CSS property, so it can be carried by a class instead.
const SVG_STYLE_ATTRIBUTES = [
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'fill-rule',
  'clip-rule',
];

// The elements whose text the editor can reach. The tree builder gives each an
// id, and the backend's renderer makes the same ones editable.
const TEXT_EDITABLE_TAGS: string[] = CONTRACT.editableTags;

// Elements that only mark up words within a line of text.
const PHRASING_TAGS = [
  'span',
  'strong',
  'em',
  'b',
  'i',
  'u',
  's',
  'small',
  'sub',
  'sup',
  'mark',
  'code',
  'abbr',
  'del',
  'ins',
  'br',
];

// An unprefixed class that sets how an element is laid out.
const DISPLAY_CLASS =
  /^(block|inline|inline-block|flex|inline-flex|grid|inline-grid|contents|hidden|flow-root|table|inline-table|list-item)$/;

const tagOf = (node: Node): string =>
  node.nodeType === 1 ? (node as Element).tagName.toLowerCase() : '';

// Text, or an element that holds nothing but text and other such elements.
function isPhrasing(node: Node): boolean {
  if (node.nodeType === 3) return true;
  if (node.nodeType !== 1) return false;
  if (!PHRASING_TAGS.includes(tagOf(node))) return false;
  return Array.from(node.childNodes).every(
    (child) => child.nodeType === 8 || isPhrasing(child)
  );
}

// The children of an element, cut into runs of phrasing content and the
// elements between them.
function phrasingRuns(el: Element): Node[][] {
  const runs: Node[][] = [];
  let run: Node[] = [];
  for (const child of Array.from(el.childNodes)) {
    if (isPhrasing(child)) {
      run.push(child);
    } else {
      if (run.length) runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  return runs;
}

const hasWords = (run: Node[]): boolean =>
  run.some((node) => (node.textContent || '').trim() !== '');

// A paragraph that sits in a line the way a span does.
function withInline(el: Element): Element {
  const classes = (el.getAttribute('class') || '').split(/\s+/).filter(Boolean);
  if (!classes.some((cls) => DISPLAY_CLASS.test(cls))) {
    el.setAttribute('class', [...classes, 'inline'].join(' '));
  }
  return el;
}

/**
 * Puts text the editor could not reach into paragraphs, changing nothing a
 * visitor sees. The page resets a paragraph's margins, so a paragraph with the
 * same classes is drawn as the div or span it replaces was.
 * - A div or span that holds only words becomes a p itself (a span keeps its
 *   place in the line through the class `inline`).
 * - Where words share a parent with other elements: a span becomes a p itself;
 *   any other element that only marks up words (strong, em, small, code) keeps
 *   its place and gets a p inside it, around its words; and each unbroken
 *   stretch of bare text is wrapped in a p of its own.
 * No element is moved, and two sibling elements are never gathered into one new
 * parent. A parent that lays its children out in a column or a grid keeps each
 * child a child, so lines that were apart stay apart (before 2.17.0 they were
 * joined). The p goes inside a strong and not around it because a p around it
 * becomes the grid or flex item in its place, with a line of its own height:
 * measured, that moves the text by a few pixels. The cost of all this is that a
 * loose sentence with a marked-up word in it becomes more than one editable
 * piece.
 * Text inside a heading, paragraph or list item is already reachable, and the
 * label of a link or button is final by the editor's own rule: neither is
 * touched.
 */
function makeTextEditable(el: Element, report: IngestReport): void {
  const tag = tagOf(el);
  if (TEXT_EDITABLE_TAGS.includes(tag)) return;
  if (['a', 'button', 'script', 'style', 'svg'].includes(tag)) return;

  const runs = phrasingRuns(el).filter(hasWords);
  const elementChildren = Array.from(el.children);
  const onlyWords =
    runs.length === 1 && elementChildren.every((child) => isPhrasing(child));

  if (onlyWords && (tag === 'div' || tag === 'span')) {
    const paragraph = renameElement(el, 'p');
    if (tag === 'span') withInline(paragraph);
    note(report, 'text-made-editable');
    return;
  }

  const wrapInParagraph = (nodes: Node[]) => {
    const paragraph = el.ownerDocument.createElement('p');
    paragraph.setAttribute('class', 'inline');
    nodes[0].parentNode!.insertBefore(paragraph, nodes[0]);
    for (const node of nodes) paragraph.appendChild(node);
    note(report, 'text-made-editable');
  };

  for (const run of runs) {
    // Bare text is gathered only with the bare text right beside it.
    let text: Node[] = [];
    const flushText = () => {
      if (hasWords(text)) wrapInParagraph(text);
      text = [];
    };
    for (const node of run) {
      if (node.nodeType === 3) {
        text.push(node);
        continue;
      }
      flushText();
      if (node.nodeType !== 1 || !(node.textContent || '').trim()) continue;
      if (tagOf(node) === 'span') {
        withInline(renameElement(node as Element, 'p'));
        note(report, 'text-made-editable');
      } else {
        wrapInParagraph(Array.from(node.childNodes));
      }
    }
    flushText();
  }

  for (const child of Array.from(el.children)) makeTextEditable(child, report);
}

const HANDLE_SELECTOR = CONTRACT.handleTags.join(', ');

function renameElement(el: Element, tagName: string): Element {
  const replacement = el.ownerDocument.createElement(tagName);
  for (const attr of Array.from(el.attributes)) {
    replacement.setAttribute(attr.name, attr.value);
  }
  while (el.firstChild) replacement.appendChild(el.firstChild);
  el.replaceWith(replacement);
  return replacement;
}

/**
 * Repairs HTML on its way into a creative pane, before the tree is built, and
 * reports what it did. Every repair here loses nothing:
 * - header, nav, main and footer become div, so their classes survive the page's
 *   sanitizer;
 * - h1 becomes h2, because the page title is the page's one h1;
 * - text outside a heading, paragraph or list item is put into a paragraph, so
 *   the editor can reach it.
 * - an icon's stroke attributes become classes, so its outline survives the
 *   page's sanitizer.
 * Two things are reported as lost: a video button whose settings are not JSON
 * (the settings are removed) and classes for a screen size the site does not
 * have (they are kept, and do nothing).
 */
export function prepareCreativeHtml(html: string): {
  html: string;
  report: IngestReport;
} {
  const report = emptyReport();
  const doc = new DOMParser().parseFromString(html, 'text/html');

  for (const tag of WRAPPER_TAGS) {
    for (const el of Array.from(doc.body.querySelectorAll(tag))) {
      renameElement(el, 'div');
      note(report, 'wrapper-renamed', tag);
    }
  }
  for (const el of Array.from(doc.body.querySelectorAll('h1'))) {
    renameElement(el, 'h2');
    note(report, 'h1-renamed');
  }

  // An icon's outline is usually drawn with stroke attributes, which the page's
  // sanitizer removes. Each becomes a class that says the same thing in CSS
  // (stroke-width="1.5" becomes [stroke-width:1.5]), so the icon is drawn as
  // it was written. A value a class cannot carry is left for the sanitizer.
  for (const el of Array.from(doc.body.querySelectorAll('svg, svg path'))) {
    for (const name of SVG_STYLE_ATTRIBUTES) {
      const value = (el.getAttribute(name) || '').trim();
      if (!/^[#\w.%-]+$/.test(value)) continue;
      el.classList.add(`[${name}:${value}]`);
      el.removeAttribute(name);
      note(report, 'svg-restyled', name);
    }
  }

  for (const el of Array.from(doc.body.children)) makeTextEditable(el, report);

  // A phone number is often written with spaces and brackets:
  // "tel:+1 (416) 555-0100". The page's sanitizer serves no address with a
  // space in it, and a bracket ends an action in the link panel. Both only
  // separate the digits for a reader, so the address loses nothing without
  // them: "tel:+1416555-0100".
  for (const el of Array.from(doc.body.querySelectorAll('a[href]'))) {
    const href = (el.getAttribute('href') || '').trim();
    if (/^tel:/i.test(href) && /[\s()]/.test(href)) {
      el.setAttribute('href', href.replace(/[\s()]+/g, ''));
    }
  }

  for (const el of Array.from(
    doc.body.querySelectorAll('[data-bunny-payload]')
  )) {
    try {
      JSON.parse(el.getAttribute('data-bunny-payload') || '');
    } catch {
      el.removeAttribute('data-bunny-payload');
      note(report, 'payload-dropped');
    }
  }

  for (const el of Array.from(doc.body.querySelectorAll('[class]'))) {
    for (const cls of (el.getAttribute('class') || '').split(/\s+/)) {
      if (DEAD_BREAKPOINT.test(cls)) note(report, 'dead-breakpoint', cls);
    }
  }

  return { html: doc.body.innerHTML, report };
}

/**
 * Scanner: Detects Assets based on Tags or Background Image URLs.
 */
function extractMetadataFromNode(
  el: HTMLElement,
  astId: string,
  registry?: StyleRegistry
): EditableElementMetadata | null {
  logger.group(`extractMetadataFromNode Trace: ${astId}`);
  const tagName = el.tagName.toLowerCase();
  const classList = Array.from(el.classList);
  logger.log(`Target: <${tagName}> | Classes:`, classList);

  // Helper to extract common identity attributes
  const getIdentity = () => ({
    fileId: el.getAttribute('data-file-id') || undefined,
    collection: el.getAttribute('data-collection') || undefined,
    image: el.getAttribute('data-image') || undefined,
  });

  // 1. Tag-based Assets
  if (tagName === 'img') {
    const imgEl = el as HTMLImageElement;
    const meta: EditableElementMetadata = {
      astId,
      tagName,
      src: imgEl.getAttribute('src') || '',
      srcSet: imgEl.getAttribute('srcset') || undefined,
      alt: imgEl.getAttribute('alt') || '',
      ...getIdentity(),
    };
    logger.log(`[Discovery] MATCH: <img> tag`, meta);
    logger.groupEnd();
    return meta;
  }

  if (tagName === 'a') {
    const anchorEl = el as HTMLAnchorElement;
    const meta: EditableElementMetadata = {
      astId,
      tagName,
      href: anchorEl.getAttribute('href') || '',
      // Links can now carry button-like payloads (e.g. video triggers)
      buttonPayload: {
        callbackPayload: el.getAttribute('data-callback') || '',
        isExternalUrl: el.getAttribute('data-external') === 'true',
        bunnyPayload: readBunnyPayload(el),
      },
    };
    logger.log(`[Discovery] MATCH: <a> tag`, meta);
    logger.groupEnd();
    return meta;
  }

  if (tagName === 'button') {
    const meta: EditableElementMetadata = {
      astId,
      tagName,
      buttonPayload: {
        callbackPayload: el.getAttribute('data-callback') || '',
        isExternalUrl: el.getAttribute('data-external') === 'true',
        bunnyPayload: readBunnyPayload(el),
      },
    };
    logger.log(`[Discovery] MATCH: <button> tag`, meta);
    logger.groupEnd();
    return meta;
  }

  // 2. Background Image Detection (URL only)
  let bgImageUrl = '';

  // Check Inline Style
  const inlineBg = el.style.backgroundImage;
  if (inlineBg && inlineBg !== 'none') {
    const match = inlineBg.match(/url\(["']?(.*?)["']?\)/);
    if (match) {
      bgImageUrl = match[1];
      logger.log(`[Discovery] Found inline background-image: ${bgImageUrl}`);
    }
  }

  // Check Registry for class-based background image URLs
  if (!bgImageUrl && registry) {
    for (const cls of classList) {
      const ruleBody = registry.getRuleBody(cls);
      if (ruleBody) {
        const urlMatch = ruleBody.match(
          /background-image:\s*url\(["']?(.*?)["']?\)/
        );
        if (urlMatch) {
          bgImageUrl = urlMatch[1];
          logger.log(
            `[Discovery] SUCCESS: Found background image in class "${cls}": ${bgImageUrl}`
          );
          break;
        }
      }
    }
  }

  if (bgImageUrl) {
    const meta: EditableElementMetadata = {
      astId,
      tagName,
      src: bgImageUrl,
      isCssBackground: true,
      ...getIdentity(),
    };
    logger.groupEnd();
    return meta;
  }

  logger.log(`[Discovery] REJECTED: No managed capabilities found.`);
  logger.groupEnd();
  return null;
}

/**
 * processNode: The primary entry point for converting a live DOM element into an AST node.
 * Strictly whitelists allowed attributes and sanitizes text content to prevent
 * "sloppy" storage and ephemeral attribute leakage.
 */
function processNode(
  el: HTMLElement,
  registry: StyleRegistry,
  editableRegistry: Record<string, EditableElementMetadata>
): HtmlAstNode {
  const tagName = el.tagName.toLowerCase();

  const isTextEditable = TEXT_EDITABLE_TAGS.includes(tagName);

  const metadataCheck = extractMetadataFromNode(el, 'temp', registry);
  const isIdentifiableAsset = !!metadataCheck;

  const existingId = el.getAttribute('data-ast-id');
  let id: string | undefined = existingId || undefined;

  if (!id && (isTextEditable || isIdentifiableAsset)) {
    id = `ast-${ulid().toLowerCase()}`;
  }

  if (id && isIdentifiableAsset) {
    const finalMetadata = extractMetadataFromNode(el, id, registry);
    if (finalMetadata) {
      editableRegistry[id] = finalMetadata;
    }
  }

  const attrs: Record<string, string> = {};

  if (el.hasAttributes()) {
    for (const attr of Array.from(el.attributes)) {
      if (attr.name === 'class') {
        const tokens = attr.value
          .split(/\s+/)
          .flatMap((c) => registry.lookupClass(c).split(/\s+/));
        attrs['class'] = Array.from(new Set(tokens.filter(Boolean))).join(' ');
      } else if (storesAttribute(tagName, attr.name)) {
        logger.log(
          `Keeping attribute on <${tagName}>:`,
          attr.name,
          '=',
          attr.value
        );
        attrs[attr.name] = attr.value;
      }
    }
  }

  const children: HtmlAstNode[] = Array.from(el.childNodes)
    .map((child) => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        return processNode(child as HTMLElement, registry, editableRegistry);
      }
      if (child.nodeType === Node.TEXT_NODE) {
        const cleanedText = child.textContent?.replace(/\s+/g, ' ');
        if (cleanedText) {
          return {
            tag: 'text',
            text: cleanedText,
            id: isTextEditable ? `ast-${ulid().toLowerCase()}` : undefined,
          };
        }
      }
      return null;
    })
    .filter((n): n is HtmlAstNode => n !== null);

  return { tag: tagName, attrs, children, id };
}

/**
 * processRehydratedNode: Rebuilds an AST node from a static HTML snippet.
 * Shares the same strict attribute whitelist and text sanitization as processNode.
 */
function processRehydratedNode(
  el: HTMLElement,
  editableRegistry: Record<string, EditableElementMetadata>
): HtmlAstNode {
  const tagName = el.tagName.toLowerCase();
  const id = el.getAttribute('data-ast-id') || undefined;

  if (id) {
    const metadata = extractMetadataFromNode(el, id);
    if (metadata) {
      editableRegistry[id] = metadata;
    }
  } else {
    const capabilityMeta = extractMetadataFromNode(
      el,
      `rehydrated-${ulid().toLowerCase()}`
    );
    if (capabilityMeta) {
      editableRegistry[capabilityMeta.astId] = capabilityMeta;
    }
  }

  const attrs: Record<string, string> = {};

  if (el.hasAttributes()) {
    for (const attr of Array.from(el.attributes)) {
      if (storesAttribute(tagName, attr.name)) {
        attrs[attr.name] = attr.value;
      }
    }
  }

  const children: HtmlAstNode[] = Array.from(el.childNodes)
    .map((child) => {
      if (child.nodeType === Node.ELEMENT_NODE)
        return processRehydratedNode(child as HTMLElement, editableRegistry);
      if (child.nodeType === Node.TEXT_NODE) {
        const cleanedText = child.textContent?.replace(/\s+/g, ' ');
        if (cleanedText) {
          return { tag: 'text', text: cleanedText };
        }
      }
      return null;
    })
    .filter((n): n is HtmlAstNode => n !== null);

  return { tag: tagName, attrs, children, id };
}

/**
 * atomic update logic for Creative Panes.
 * 1. Patches the AST (for src/href/callback).
 * 2. Patches the CSS (for background images).
 * 3. Re-runs the pipeline to generate fresh viewport CSS and registry.
 */
export async function regenerateCreativePane(
  originalPayload: CreativePanePayload,
  astId: string,
  updates: Partial<EditableElementMetadata>
): Promise<CreativePanePayload> {
  const deepClone = <T>(obj: T): T => JSON.parse(JSON.stringify(obj));
  const tree = withoutStoredLinkGuards(deepClone(originalPayload.tree));
  let css = originalPayload.css;

  const findAndPatchNode = (nodes: HtmlAstNode[]): HtmlAstNode | null => {
    for (const node of nodes) {
      if (node.id === astId) return node;
      if (node.children) {
        const found = findAndPatchNode(node.children);
        if (found) return found;
      }
    }
    return null;
  };

  const targetNode = findAndPatchNode(tree);

  if (targetNode) {
    if (!targetNode.attrs) targetNode.attrs = {};

    // 1. Identity Persistence (Uploaded Files)
    if (updates.fileId) {
      targetNode.attrs['data-file-id'] = updates.fileId;
    } else if (updates.src !== undefined) {
      delete targetNode.attrs['data-file-id'];
    }

    // 2. Identity Persistence (Artpack)
    if (updates.collection) {
      targetNode.attrs['data-collection'] = updates.collection;
    } else if (updates.collection === null) {
      delete targetNode.attrs['data-collection'];
    }
    if (updates.image) {
      targetNode.attrs['data-image'] = updates.image;
    } else if (updates.image === null) {
      delete targetNode.attrs['data-image'];
    }
    if (updates.src && updates.tagName === 'img') {
      targetNode.attrs.src = updates.src;
      if (updates.srcSet) {
        targetNode.attrs.srcset = updates.srcSet;
      } else {
        delete targetNode.attrs.srcset;
      }
    }
    if (updates.alt !== undefined) {
      targetNode.attrs.alt = updates.alt;
    }
    if (updates.href && updates.tagName === 'a') {
      targetNode.attrs.href = updates.href;
    }

    // 3. Button Payload Persistence (Buttons & Links)
    if (updates.buttonPayload) {
      const { callbackPayload, isExternalUrl, bunnyPayload } =
        updates.buttonPayload;

      if (callbackPayload) targetNode.attrs['data-callback'] = callbackPayload;
      if (isExternalUrl !== undefined)
        targetNode.attrs['data-external'] = String(isExternalUrl);
      if (bunnyPayload)
        targetNode.attrs['data-bunny-payload'] = JSON.stringify(bunnyPayload);
    }

    // 4. Background Image Persistence (The Fix)
    if (updates.isCssBackground && updates.src) {
      // Always use inline style for user-edited background images.
      // This is robust, handles override specificity automatically,
      // and avoids the complexity of patching hashed CSS rules.
      let currentStyle = targetNode.attrs['style'] || '';

      // Remove existing background-image property if present to avoid duplicates
      currentStyle = currentStyle
        .replace(/background-image:\s*url\([^)]+\);?/gi, '')
        .trim();

      // Append the new background image
      const newBgRule = `background-image: url('${updates.src}');`;
      targetNode.attrs['style'] = currentStyle
        ? `${currentStyle} ${newBgRule}`
        : newBgRule;
    }
  }

  const html = serializeAstToHtml(tree);
  const newPayload = await htmlToHtmlAst(html, css);

  if (originalPayload.editableElements) {
    for (const [id, originalMeta] of Object.entries(
      originalPayload.editableElements
    )) {
      if (newPayload.editableElements[id]) {
        if (originalMeta.base64Data) {
          newPayload.editableElements[id].base64Data = originalMeta.base64Data;
        }
        if (originalMeta.fileId && !newPayload.editableElements[id].fileId) {
          newPayload.editableElements[id].fileId = originalMeta.fileId;
        }
      }
    }
  }

  if (newPayload.editableElements[astId]) {
    newPayload.editableElements[astId] = {
      ...newPayload.editableElements[astId],
      ...updates,
    };
  }

  return newPayload;
}

// The parts of an element's identity that are not in the HTML a model is shown:
// cleanHtml takes out data-file-id and replaces unsaved image data with
// /static.jpg, so a refined pane comes back without them.
const PLACEHOLDER_SRC = '/static.jpg';

/**
 * After a refine: gives every image that kept its data-ast-id the identity it
 * had before (uploaded file, artpack image, unsaved image data, source), unless
 * the reply gave it a different source of its own.
 */
export function restoreAssetIdentity(
  refined: CreativePanePayload,
  previous: CreativePanePayload | undefined
): CreativePanePayload {
  const before = previous?.editableElements;
  if (!before) return refined;

  const result = JSON.parse(JSON.stringify(refined)) as CreativePanePayload;
  const previousAttrs: Record<string, Record<string, string>> = {};
  const collect = (nodes: HtmlAstNode[]) => {
    for (const node of nodes) {
      if (node.id) previousAttrs[node.id] = node.attrs || {};
      if (node.children) collect(node.children);
    }
  };
  collect(previous.tree || []);

  const restore = (nodes: HtmlAstNode[]) => {
    for (const node of nodes) {
      const was = node.id ? before[node.id] : undefined;
      const now = node.id ? result.editableElements?.[node.id] : undefined;
      if (
        node.id &&
        was &&
        now &&
        node.tag === 'img' &&
        was.tagName === 'img'
      ) {
        const src = node.attrs?.src || '';
        if (src === PLACEHOLDER_SRC || src === was.src) {
          const attrs = (node.attrs = node.attrs || {});
          const old = previousAttrs[node.id] || {};
          for (const name of [
            'src',
            'srcset',
            'data-file-id',
            'data-collection',
            'data-image',
          ]) {
            if (old[name] !== undefined) attrs[name] = old[name];
            else if (name !== 'src') delete attrs[name];
          }
          result.editableElements[node.id] = {
            ...now,
            src: was.src,
            srcSet: was.srcSet,
            fileId: was.fileId,
            collection: was.collection,
            image: was.image,
            base64Data: was.base64Data,
          };
        }
      } else if (
        node.id &&
        was &&
        now &&
        was.isCssBackground &&
        now.isCssBackground
      ) {
        if (now.src === was.src) {
          result.editableElements[node.id] = {
            ...now,
            fileId: was.fileId,
            collection: was.collection,
            image: was.image,
            base64Data: was.base64Data,
          };
        }
      }
      if (node.children) restore(node.children);
    }
  };
  restore(result.tree || []);
  return result;
}

// What a link or button does, beyond where a link points: its action, whether
// it opens a new tab, and a video button's settings.
const ACTION_ATTRIBUTES = [
  'data-callback',
  'data-external',
  'data-bunny-payload',
];

/**
 * After a refine: a link or button that kept its data-ast-id gets back each
 * action attribute the pane had and the reply left out. A model returns the
 * whole pane, and can drop an attribute it was not asked about; the link still
 * has its address, so nothing else would notice.
 * - Nothing is put back on a link whose address the reply changed: a different
 *   destination was asked for.
 * - lost counts the links and buttons that had an action in the pane and are
 *   not in the reply under their id at all.
 */
export function restoreLinkActions(
  refined: CreativePanePayload,
  previous: CreativePanePayload | undefined
): { payload: CreativePanePayload; lost: number } {
  if (!previous?.tree) return { payload: refined, lost: 0 };

  const before = new Map<string, HtmlAstNode>();
  const collect = (nodes: HtmlAstNode[]) => {
    for (const node of nodes) {
      if (node.id && (node.tag === 'a' || node.tag === 'button')) {
        before.set(node.id, node);
      }
      if (node.children) collect(node.children);
    }
  };
  collect(previous.tree);
  if (before.size === 0) return { payload: refined, lost: 0 };

  const result = JSON.parse(JSON.stringify(refined)) as CreativePanePayload;
  const seen = new Set<string>();
  const restore = (nodes: HtmlAstNode[]) => {
    for (const node of nodes) {
      const was = node.id ? before.get(node.id) : undefined;
      if (node.id && was && node.tag === was.tag) {
        seen.add(node.id);
        const old = was.attrs || {};
        const attrs = (node.attrs = node.attrs || {});
        const href = (attrs.href || '').trim();
        const sameDestination =
          node.tag === 'button' ||
          href === '' ||
          href === '#' ||
          href === (old.href || '').trim();
        if (sameDestination) {
          let restored = false;
          for (const name of ACTION_ATTRIBUTES) {
            if (old[name] !== undefined && attrs[name] === undefined) {
              attrs[name] = old[name];
              restored = true;
            }
          }
          const wasMeta = previous.editableElements?.[node.id];
          const nowMeta = result.editableElements?.[node.id];
          if (restored && wasMeta && nowMeta) {
            result.editableElements[node.id] = {
              ...nowMeta,
              buttonPayload: wasMeta.buttonPayload,
            };
          }
        }
      }
      if (node.children) restore(node.children);
    }
  };
  restore(result.tree || []);

  let lost = 0;
  for (const [id, node] of before) {
    if (!seen.has(id) && (node.attrs?.['data-callback'] || '').trim() !== '') {
      lost++;
    }
  }
  return { payload: result, lost };
}

/**
 * Uploads every pending base64 image of a creative pane and puts the uploaded file
 * in its place. A failed image does not stop the others: the result holds the pane
 * with every image that did upload, plus the elements that failed, so the caller can
 * keep the uploads and fail the save (a retry then uploads only the rest).
 */
export async function scanAndReplaceBase64(
  payload: CreativePanePayload,
  uploadFn: (
    base64: string
  ) => Promise<{ fileId: string; src: string; srcSet?: string }>
): Promise<{
  payload: CreativePanePayload;
  failed: { elementId: string; message: string }[];
}> {
  logger.group('scanAndReplaceBase64');
  let currentPayload = JSON.parse(
    JSON.stringify(payload)
  ) as CreativePanePayload;
  // A click guard stored by a text edit before 2.17.0 goes at this save.
  currentPayload.tree = withoutStoredLinkGuards(currentPayload.tree);
  const elements = currentPayload.editableElements || {};
  const failed: { elementId: string; message: string }[] = [];
  let modifiedCount = 0;

  for (const [astId, meta] of Object.entries(elements)) {
    let dataToUpload = meta.base64Data;
    if (!dataToUpload && meta.src && meta.src.startsWith('data:')) {
      logger.log(
        `[Base64] Recovering metadata-less base64 from src for ${astId}`
      );
      dataToUpload = meta.src;
    }

    if (dataToUpload) {
      logger.log(`[Base64] Found pending upload for element ${astId}`);
      try {
        const result = await uploadFn(dataToUpload);
        logger.log(
          `[Base64] Upload successful for ${astId}. FileID: ${result.fileId}`
        );

        currentPayload = await regenerateCreativePane(currentPayload, astId, {
          src: result.src,
          srcSet: result.srcSet,
          fileId: result.fileId,
          base64Data: undefined,
          tagName: meta.tagName,
          isCssBackground: meta.isCssBackground,
        });
        modifiedCount++;
      } catch (err) {
        logger.error(`[Base64] Failed to upload asset for ${astId}`, err);
        failed.push({
          elementId: astId,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  logger.log(
    `Scan complete. Modified ${modifiedCount} elements, ${failed.length} failed.`
  );
  logger.groupEnd();
  return { payload: currentPayload, failed };
}

export function extractFileIdsFromAst(payload: CreativePanePayload): string[] {
  if (VERBOSE) logger.group('extractFileIdsFromAst');
  const fileIds = new Set<string>();
  const elements = payload.editableElements || {};

  Object.values(elements).forEach((meta) => {
    if (meta.fileId) {
      fileIds.add(meta.fileId);
    }
  });

  const results = Array.from(fileIds);
  if (VERBOSE) {
    logger.log(`Found ${results.length} unique file IDs:`, results);
    logger.groupEnd();
  }
  return results;
}

/**
 * Sanitizes HTML for AI processing or other non-editor contexts.
 * Strips editor-specific guards, metadata, and heavy base64 data.
 */
export function cleanHtml(html: string): string {
  if (!html) return '';

  return (
    html
      // 1. Revert Base64 images to static placeholder to save tokens and avoid confusion
      .replace(/src="data:[^"]*"/g, 'src="/static.jpg"')
      // 2. Remove Content Editable attribute
      .replace(/contenteditable="true"/g, '')
      .replace(/contenteditable="false"/g, '')
      // 3. Remove Editor Interaction Guards (the contract's editorLinkGuard). The
      // guard is the whole style of a link, or the last declaration of it.
      .split(`onclick="${LINK_GUARD.onclick}"`)
      .join('')
      .split(`style="${LINK_GUARD.style}"`)
      .join('')
      .split(`; ${LINK_GUARD.style}"`)
      .join(';"')
      // 4. Remove Internal Upload Metadata
      .replace(/data-file-id="[^"]*"/g, '')
      // 5. Clean up resulting double spaces
      .replace(/\s{2,}/g, ' ')
  );
}
