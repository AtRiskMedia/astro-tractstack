import { getContrastRatio } from '@/utils/compositor/contrast';
import type { HtmlAstNode } from '@/types/compositorTypes';

// What is looked at in a drafted section before anyone sees it. Each fault is written as
// the instruction the second try is given.

const plain = (text: string) =>
  text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .toLowerCase();

const TEXT_TAGS = new Set([
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'li',
  'a',
  'button',
]);

export function textOf(node: HtmlAstNode): string {
  return [node.text || '', ...(node.children || []).map(textOf)].join(' ');
}

function walk(tree: HtmlAstNode[], visit: (node: HtmlAstNode) => void) {
  for (const node of tree) {
    visit(node);
    walk(node.children || [], visit);
  }
}

// The stock phrases in a section. What stands in quotation marks is someone's own words.
export function stockPhrases(tree: HtmlAstNode[], phrases: string[]): string[] {
  const found = new Set<string>();
  const said = plain(tree.map(textOf).join(' \n ')).replace(/"[^"]*"/g, ' ');
  for (const phrase of phrases) if (said.includes(phrase)) found.add(phrase);
  return [...found];
}

// What is wrong with a section by its tree alone.
export function treeFaults(
  tree: HtmlAstNode[],
  expected: { pictures: number; hrefs: string[]; phrases: string[] }
): string[] {
  const faults: string[] = [];
  let pictures = 0;
  const strange = new Set<string>();
  let words = 0;
  walk(tree, (node) => {
    if (node.tag === 'img') pictures++;
    if (node.tag === 'a') {
      const href = (node.attrs?.href || '').trim();
      if (href && !expected.hrefs.includes(href)) strange.add(href);
    }
    if (TEXT_TAGS.has(node.tag)) words += textOf(node).trim().length;
  });
  if (words < 10) faults.push('The section has no words. Write its copy.');
  if (pictures !== expected.pictures) {
    faults.push(
      expected.pictures === 0
        ? 'Use no <img>: this section has no pictures.'
        : `Use exactly ${expected.pictures} <img>, each picture once. There ${pictures === 1 ? 'was' : 'were'} ${pictures}.`
    );
  }
  if (strange.size > 0) {
    faults.push(
      `These links were not given to you: ${[...strange].join(' ')}. Use only the links in the brief.`
    );
  }
  const stock = stockPhrases(tree, expected.phrases);
  if (stock.length > 0) {
    faults.push(
      `These are stock phrases: ${stock.map((phrase) => `"${phrase}"`).join(', ')}. Say something only these people could say.`
    );
  }
  return faults;
}

type Colour = { r: number; g: number; b: number; a: number };

export function readColour(value: string): Colour | null {
  const match = value.match(
    /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/
  );
  if (!match) return null;
  const alpha = match[4]?.endsWith('%')
    ? parseFloat(match[4]) / 100
    : parseFloat(match[4] ?? '1');
  return { r: +match[1], g: +match[2], b: +match[3], a: alpha };
}

const over = (top: Colour, below: Colour): Colour => ({
  r: top.r * top.a + below.r * (1 - top.a),
  g: top.g * top.a + below.g * (1 - top.a),
  b: top.b * top.a + below.b * (1 - top.a),
  a: 1,
});

const hex = ({ r, g, b }: Colour) =>
  '#' +
  [r, g, b]
    .map((part) => Math.round(part).toString(16).padStart(2, '0'))
    .join('');

const WHITE: Colour = { r: 255, g: 255, b: 255, a: 1 };

// What is behind an element, or null where that is a photograph or a gradient.
function behind(element: Element, root: Element, view: Window): Colour | null {
  const layers: Colour[] = [];
  for (let at: Element | null = element; at; at = at.parentElement) {
    const style = view.getComputedStyle(at);
    if (style.backgroundImage !== 'none') return null;
    const inside = [...at.children].some(
      (child) =>
        !child.contains(element) &&
        ['absolute', 'fixed'].includes(view.getComputedStyle(child).position) &&
        (child.matches('img') || child.querySelector('img') !== null)
    );
    if (inside) return null;
    const colour = readColour(style.backgroundColor);
    if (colour && colour.a > 0) layers.push(colour);
    if (colour?.a === 1 || at === root) break;
  }
  return layers.reduceRight((below, layer) => over(layer, below), WHITE);
}

// What is wrong with a section as a phone and a desktop draw it. page holds it alone.
export function drawnFaults(page: HTMLIFrameElement): string[] {
  const view = page.contentWindow;
  const root = page.contentDocument?.body;
  if (!view || !root) return [];
  const faults: string[] = [];
  page.style.width = '390px';
  if (root.scrollWidth > 392) {
    faults.push(
      `The section is ${root.scrollWidth}px wide on a phone of 390px. Make every row wrap or stack below md:, and set no fixed widths or long unbroken words.`
    );
  }
  const poor = new Map<string, string>();
  for (const width of ['390px', '1280px']) {
    page.style.width = width;
    for (const element of root.querySelectorAll([...TEXT_TAGS].join(','))) {
      const own = [...element.childNodes].some(
        (child) => child.nodeType === 3 && child.textContent?.trim()
      );
      if (!own || element.getClientRects().length === 0) continue;
      const below = behind(element, root, view);
      const style = view.getComputedStyle(element);
      const colour = readColour(style.color);
      if (!below || !colour) continue;
      const shown = hex(over(colour, below));
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && +style.fontWeight >= 700);
      if (getContrastRatio(shown, hex(below)) < (large ? 3 : 4.5)) {
        poor.set(
          `${shown} on ${hex(below)}`,
          (element.textContent || '').trim().slice(0, 40)
        );
      }
    }
  }
  if (poor.size > 0) {
    faults.push(
      `This text is hard to read against what is behind it: ${[...poor].map(([pair, text]) => `"${text}" (${pair})`).join('; ')}. Use a colour of the palette with a contrast of 4.5 to 1.`
    );
  }
  return faults;
}
