import { createTailwindcss } from '@mhsdesign/jit-browser-tailwindcss';
import postcss, { type Rule, type AtRule } from 'postcss';
import selectorParser, {
  type Root,
  type ClassName,
} from 'postcss-selector-parser';

export interface CompiledCreativeCss {
  css: string;
  viewportCss: { xs: string; md: string; xl: string };
  classMap: Record<string, string>;
  ruleMap: Record<string, string>;
}

const isKeyframes = (node: unknown): boolean =>
  !!node &&
  (node as AtRule).type === 'atrule' &&
  /^(-[a-z]+-)?keyframes$/i.test((node as AtRule).name);

// A CSS length in pixels, or null when it is not one a width can be compared with.
function pixels(value: string): number | null {
  const match = /^(-?\d*\.?\d+)(px|rem|em)?$/i.exec(value.trim());
  if (!match) return null;
  const n = parseFloat(match[1]);
  const unit = (match[2] || 'px').toLowerCase();
  return unit === 'px' ? n : n * 16;
}

// What a plain screen answers to the two questions Tailwind's own variants ask
// that are not about width: it is light, and it has not asked for less motion.
const SCREEN_DEFAULTS: Record<string, string> = {
  'prefers-color-scheme': 'light',
  'prefers-reduced-motion': 'no-preference',
};

// One feature in parentheses, for a plain screen of the given width: true,
// false, or null when it asks something this cannot answer (orientation, hover).
function widthFeature(feature: string, width: number): boolean | null {
  const text = feature.trim().toLowerCase();
  const setting = /^([a-z-]+)\s*:\s*([a-z-]+)$/.exec(text);
  if (setting && setting[1] in SCREEN_DEFAULTS) {
    return SCREEN_DEFAULTS[setting[1]] === setting[2];
  }
  let match = /^(min-width|max-width|width)\s*:\s*(.+)$/.exec(text);
  if (match) {
    const px = pixels(match[2]);
    if (px === null) return null;
    if (match[1] === 'min-width') return width >= px;
    if (match[1] === 'max-width') return width <= px;
    return width === px;
  }
  const compare = (a: number, op: string, b: number) =>
    op === '>=' ? a >= b : op === '>' ? a > b : op === '<=' ? a <= b : a < b;
  match = /^width\s*(>=|<=|>|<)\s*(.+)$/.exec(text);
  if (match) {
    const px = pixels(match[2]);
    return px === null ? null : compare(width, match[1], px);
  }
  match = /^(.+?)\s*(>=|<=|>|<)\s*width$/.exec(text);
  if (match) {
    const px = pixels(match[1]);
    return px === null ? null : compare(px, match[2], width);
  }
  return null;
}

// Whether a media query list holds for a plain screen of the given width: not
// print, light, with motion allowed. A query that asks anything else does not
// hold: a preview shows the pane as a plain screen shows it.
export function mediaHolds(params: string, width: number): boolean {
  return params.split(',').some((query) => {
    let text = query.trim().toLowerCase();
    let negate = false;
    if (text.startsWith('not ')) {
      negate = true;
      text = text.slice(4).trim();
    } else if (text.startsWith('only ')) {
      text = text.slice(5).trim();
    }
    const features = text.match(/\([^()]*\)/g) || [];
    const type = text
      .replace(/\([^()]*\)/g, ' ')
      .replace(/\band\b/g, ' ')
      .trim();
    if (type !== '' && type !== 'all' && type !== 'screen') return false;
    let holds = true;
    for (const feature of features) {
      const result = widthFeature(feature.slice(1, -1), width);
      if (result === null) return false;
      holds = holds && result;
    }
    return negate ? !holds : holds;
  });
}

// The rules of a list of CSS nodes as one preview shows them.
function snapshotOf(nodes: postcss.ChildNode[], width: number): string[] {
  const out: string[] = [];
  for (const node of nodes) {
    if (node.type === 'rule') {
      out.push(node.toString());
    } else if (node.type === 'atrule') {
      const name = node.name.toLowerCase();
      if (name === 'media') {
        if (mediaHolds(node.params, width)) {
          out.push(...snapshotOf(node.nodes || [], width));
        }
      } else if (isKeyframes(node) || !node.nodes) {
        // An animation is kept whole; so is a statement such as @import.
        out.push(node.toString());
      } else if (node.nodes.some((child) => child.type === 'decl')) {
        // @font-face, @property, @page: declarations, not rules.
        out.push(node.toString());
      } else {
        // @supports, @layer, @container: the wrapper stays, around what is left.
        const inner = snapshotOf(node.nodes, width);
        if (inner.length > 0) {
          out.push(`@${node.name} ${node.params} {\n${inner.join('\n')}\n}`);
        }
      }
    }
  }
  return out;
}

/**
 * Compiles the styles of one creative pane: the Tailwind classes its HTML uses
 * (with the site's own Tailwind config) and the pane's own CSS, each rule under
 * a hashed class name. This is the whole of what POST /api/css does once a
 * request is allowed; it is a function of its own so it can be run and tested
 * without a server.
 */
export async function compileCreativeCss(
  html: string,
  userCss: string | undefined,
  // The site's tailwind.config.cjs, as loaded; its shape is Tailwind's own.
  tailwindConfig: any
): Promise<CompiledCreativeCss> {
  const tailwindCss = createTailwindcss({
    tailwindConfig: {
      ...tailwindConfig,
      content: [{ raw: html, extension: 'html' }],
      corePlugins: { preflight: false },
    },
  });

  const generatedCss = await tailwindCss.generateStylesFromContent(
    `@tailwind utilities;`,
    [html]
  );

  const combinedCss = `${generatedCss}\n${userCss || ''}`;

  const classMap: Record<string, string> = {};
  const ruleMap: Record<string, string> = {};

  const hashString = (str: string) => {
    let hash = 5381,
      i = str.length;
    while (i) hash = (hash * 33) ^ str.charCodeAt(--i);
    return (hash >>> 0).toString(16);
  };

  const hashPlugin = () => {
    return {
      postcssPlugin: 'hash-styles',
      Root(root: any) {
        root.walkRules((rule: Rule) => {
          // The steps of an animation (from, to, 50%) are not style rules.
          if (isKeyframes(rule.parent)) return;

          const ruleHash = `t8k-${hashString(rule.toString())}`;

          const transformSelector = selectorParser((selectors: Root) => {
            selectors.walkClasses((classNode: ClassName) => {
              const rawClass = classNode.value;

              if (!classMap[rawClass]) {
                classMap[rawClass] = ruleHash;
              } else if (!classMap[rawClass].includes(ruleHash)) {
                classMap[rawClass] += ' ' + ruleHash;
              }

              classNode.value = ruleHash;
            });
          });

          try {
            rule.selector = transformSelector.processSync(rule.selector);
          } catch (e) {
            // Skip invalid selectors from user input
            return;
          }

          ruleMap[ruleHash] = rule.toString();
        });
      },
    };
  };
  hashPlugin.postcss = true;

  const result = await postcss([hashPlugin()]).process(combinedCss, {
    from: undefined,
  });

  // The editor shows a pane at three widths inside one window, so a media query
  // cannot do its work there. Each preview is the pane's CSS as a screen of that
  // width reads it: a rule is in when every media query around it holds at that
  // width, and the query's wrapper is taken off. Rules stay in the order the CSS
  // has them, which is the order the live page reads them in.
  const snapshot = (width: number): string =>
    snapshotOf(result.root.nodes, width)
      .join('\n')
      .replace(/(\d*\.?\d+)(vw|vh)/gi, (_, n) => `${n}%`);

  const viewportCss = {
    xs: snapshot(0),
    md: snapshot(801),
    xl: snapshot(1367),
  };

  return { css: result.css, viewportCss, classMap, ruleMap };
}
