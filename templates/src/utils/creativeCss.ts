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
  const cssBuffer: { hash: string; body: string }[] = [];
  const mediaBuckets: { minWidth: number; hash: string; body: string }[] = [];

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

          let bucketWidth: number | undefined;
          if (
            rule.parent &&
            rule.parent.type === 'atrule' &&
            (rule.parent as AtRule).name === 'media'
          ) {
            const params = (rule.parent as AtRule).params;
            const match = params.match(/min-width:\s*(\d+)px/);
            if (match) bucketWidth = parseInt(match[1], 10);
          }

          const ruleEntry = {
            hash: ruleHash,
            body: rule.toString(),
          };

          if (bucketWidth !== undefined) {
            mediaBuckets.push({ minWidth: bucketWidth, ...ruleEntry });
          } else {
            cssBuffer.push(ruleEntry);
          }
        });
      },
    };
  };
  hashPlugin.postcss = true;

  const result = await postcss([hashPlugin()]).process(combinedCss, {
    from: undefined,
  });

  const generateSnapshot = (targetBreakPoint: number) => {
    const applicableMedia = mediaBuckets
      .filter((b) => b.minWidth <= targetBreakPoint)
      .sort((a, b) => a.minWidth - b.minWidth);

    return [...cssBuffer, ...applicableMedia]
      .map((r) => r.body)
      .join('\n')
      .replace(/(\d*\.?\d+)(vw|vh)/gi, (_, n) => `${n}%`);
  };

  const viewportCss = {
    xs: generateSnapshot(0),
    md: generateSnapshot(801),
    xl: generateSnapshot(1367),
  };

  return { css: result.css, viewportCss, classMap, ruleMap };
}
