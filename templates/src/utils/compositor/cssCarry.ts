// What a pane's CSS holds that a Tailwind class alone may not carry, read from
// the CSS itself so that a refine can be checked for having kept it.
//
// A creative pane's CSS is one absorbed whole: Tailwind's rules and the pane's
// own, all under hashed class names. A refine hands that whole to the model and
// gets a new pane back. Four kinds of thing can go missing on the way, and each
// can be seen in the compiled CSS before and after, however the model chose to
// keep it (in its <style> block, or as a class where a class can say it):
// - an animation's keyframes, by name;
// - a pseudo-element (::before, ::after, ::marker ...);
// - a condition other than the site's screen sizes (@media print, a
//   prefers-reduced-motion query, @supports, @font-face ...);
// - a rule that styles one element from another (.card:hover > .badge), by
//   its shape with the class names left out.
// Tailwind's own spacing, divider, group and peer rules also reach from one
// element to another. They come and go with their classes and are not the
// pane's own CSS, so they are not counted.

export interface CssFeatures {
  keyframes: string[];
  pseudoElements: string[];
  conditions: string[];
  reaching: string[];
}

const STYLE_RULE = 1;
const MEDIA_RULE = 4;
const KEYFRAMES_RULE = 7;

// The site's own screen sizes: every pane has these, whatever it holds.
const SCREEN_SIZE = /^\(\s*min-width:\s*\d+px\s*\)$/;

// Selectors Tailwind writes for space-*, divide-*, group-* and peer-*.
const TAILWIND_REACH =
  /:not\(\[hidden\]\)\s*~\s*:not\(\[hidden\]\)|\.group\b|\.peer\b/;

function topLevelSplit(selectorText: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of selectorText) {
    if (ch === '(' || ch === '[') depth += 1;
    if (ch === ')' || ch === ']') depth -= 1;
    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

// A selector with its class names left out and its spacing made regular.
function shapeOf(selector: string): string {
  return selector
    .replace(/\.(?:\\.|[\w-])+/g, '.X')
    .replace(/\s*([>+~])\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

// True when a selector names more than one element: it has a combinator outside
// any bracket.
function reaches(shape: string): boolean {
  const bare = shape.replace(/\([^()]*\)|\[[^\]]*\]/g, '');
  return /[ >+~]/.test(bare);
}

function add(list: string[], value: string) {
  if (value && !list.includes(value)) list.push(value);
}

function readRules(rules: CSSRuleList, features: CssFeatures) {
  for (const rule of Array.from(rules) as any[]) {
    if (rule.type === KEYFRAMES_RULE) {
      add(features.keyframes, String(rule.name || '').trim());
    } else if (rule.type === STYLE_RULE) {
      for (const selector of topLevelSplit(String(rule.selectorText || ''))) {
        for (const pseudo of selector.match(/::?(before|after)\b|::[a-z-]+/g) ||
          []) {
          add(features.pseudoElements, `::${pseudo.replace(/^:+/, '')}`);
        }
        if (TAILWIND_REACH.test(selector)) continue;
        const shape = shapeOf(selector);
        if (reaches(shape)) add(features.reaching, shape);
      }
    } else {
      // Every other rule is a condition or a declaration of its own: its
      // prelude, up to the opening brace, names it.
      const text = String(rule.cssText || '');
      // Browsers write a media query back in one regular form but leave other
      // conditions as typed, so the spacing is made regular here.
      const prelude = text
        .slice(0, text.indexOf('{'))
        .replace(/\s*([:,])\s*/g, '$1 ')
        .replace(/\s+/g, ' ')
        .trim();
      const condition =
        rule.type === MEDIA_RULE
          ? String(rule.media?.mediaText || rule.conditionText || '').trim()
          : '';
      if (!(rule.type === MEDIA_RULE && SCREEN_SIZE.test(condition))) {
        add(features.conditions, prelude);
      }
      if (rule.cssRules) readRules(rule.cssRules, features);
    }
  }
}

// Reads the four kinds out of a piece of CSS, with the browser's own parser.
export function cssFeatures(css: string): CssFeatures {
  const features: CssFeatures = {
    keyframes: [],
    pseudoElements: [],
    conditions: [],
    reaching: [],
  };
  if (!css.trim()) return features;
  // A style element that applies to nothing (media "not all") is parsed like
  // any other, so the browser's own parser reads the CSS and the page is not
  // touched. It is in the document only for the length of this call.
  const style = document.createElement('style');
  style.media = 'not all';
  style.textContent = css;
  document.head.appendChild(style);
  try {
    const sheet = style.sheet as CSSStyleSheet | null;
    if (sheet) readRules(sheet.cssRules, features);
  } finally {
    style.remove();
  }
  return features;
}

// What the CSS before a refine holds that the CSS after it does not, each as
// words for the person and for the model.
export function cssNotCarried(before: string, after: string): string[] {
  const had = cssFeatures(before);
  const has = cssFeatures(after);
  return [
    ...had.keyframes
      .filter((name) => !has.keyframes.includes(name))
      .map((name) => `the animation ${name} (@keyframes ${name})`),
    ...had.pseudoElements
      .filter((pseudo) => !has.pseudoElements.includes(pseudo))
      .map((pseudo) => `a ${pseudo} rule`),
    ...had.conditions
      .filter((condition) => !has.conditions.includes(condition))
      .map((condition) => `the rules under ${condition}`),
    ...had.reaching
      .filter((shape) => !has.reaching.includes(shape))
      .map(
        (shape) =>
          `a rule that styles one element from another (${shape.replace(/\.X/g, '.class')})`
      ),
  ];
}
