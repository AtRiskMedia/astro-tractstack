// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { mediaHolds } from '@/utils/creativeCss';
import { compileCreativePane } from './helpers/tailwind';

// The compile behind POST /api/css, run directly.
describe('creative pane compile', () => {
  it('gives each rule a hashed class and maps each class to its rules', async () => {
    const compiled = await compileCreativePane(
      '<div class="p-4 md:p-8 xl:p-12 not-a-class"><p class="text-[2.5rem]">a</p></div>',
      '.mine { color: red; }'
    );
    expect(Object.keys(compiled.classMap).sort()).toEqual([
      'md:p-8',
      'mine',
      'p-4',
      'text-[2.5rem]',
      'xl:p-12',
    ]);
    for (const hash of Object.values(compiled.classMap)) {
      expect(hash).toMatch(/^t8k-[0-9a-f]+$/);
      expect(compiled.ruleMap[hash]).toContain(`.${hash}`);
    }
    // The pane's own CSS is kept, under a hashed name.
    expect(compiled.css).toContain('color: red');
    expect(compiled.css).not.toContain('.mine');
  });

  it('compiles the classes that carry the outline of an icon', async () => {
    const { classMap, ruleMap } = await compileCreativePane(
      '<svg class="[stroke:currentColor] [stroke-width:1.5]"><path class="[stroke-linecap:round]"></path></svg>'
    );
    expect(ruleMap[classMap['[stroke:currentColor]']]).toContain(
      'stroke: currentColor'
    );
    expect(ruleMap[classMap['[stroke-width:1.5]']]).toContain(
      'stroke-width: 1.5'
    );
    expect(ruleMap[classMap['[stroke-linecap:round]']]).toContain(
      'stroke-linecap: round'
    );
  });

  it('builds the three editor snapshots by min-width', async () => {
    const { classMap, viewportCss } = await compileCreativePane(
      '<div class="p-4 md:p-8 xl:p-12"></div>'
    );
    const has = (css: string, cls: string) => css.includes(`.${classMap[cls]}`);
    expect(has(viewportCss.xs, 'p-4')).toBe(true);
    expect(has(viewportCss.xs, 'md:p-8')).toBe(false);
    expect(has(viewportCss.md, 'md:p-8')).toBe(true);
    expect(has(viewportCss.md, 'xl:p-12')).toBe(false);
    expect(has(viewportCss.xl, 'xl:p-12')).toBe(true);
  });
  // What the editor's three previews hold is what a plain screen of that width
  // would apply. Before 2.17.0 only min-width was read.
  it('reads every media query at each preview width', async () => {
    const { classMap, viewportCss } = await compileCreativePane(
      '<div class="max-md:hidden dark:bg-black print:hidden motion-safe:animate-pulse motion-reduce:hidden"></div>'
    );
    const has = (css: string, cls: string) =>
      classMap[cls].split(' ').some((hash) => css.includes(`.${hash}`));
    // max-md: is for screens narrower than tablet only.
    expect(has(viewportCss.xs, 'max-md:hidden')).toBe(true);
    expect(has(viewportCss.md, 'max-md:hidden')).toBe(false);
    expect(has(viewportCss.xl, 'max-md:hidden')).toBe(false);
    for (const css of [viewportCss.xs, viewportCss.md, viewportCss.xl]) {
      // A plain screen is light, is not a printer, and allows motion.
      expect(has(css, 'dark:bg-black')).toBe(false);
      expect(has(css, 'print:hidden')).toBe(false);
      expect(has(css, 'motion-reduce:hidden')).toBe(false);
      expect(has(css, 'motion-safe:animate-pulse')).toBe(true);
      // No media query is left for the editor's window to misread.
      expect(css).not.toContain('@media');
    }
  });

  it('keeps an animation whole in every preview', async () => {
    const { viewportCss, ruleMap } = await compileCreativePane(
      '<p class="title animate-spin">a</p>',
      '@keyframes glow { from { opacity: 0 } to { opacity: 1 } } .title { animation: glow 1s }'
    );
    for (const css of [viewportCss.xs, viewportCss.md, viewportCss.xl]) {
      expect(css).toMatch(/@keyframes glow\s*\{\s*from\s*\{/);
      expect(css).toMatch(/@keyframes spin\s*\{/);
      // The steps are inside their animation, not loose rules of their own.
      expect(
        css.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
      ).not.toMatch(/(^|\n)\s*(from|to)\s*\{/);
    }
    // A step is not given a hashed rule of its own.
    expect(
      Object.values(ruleMap).some((rule) => /^\s*(from|to)\s*\{/.test(rule))
    ).toBe(false);
  });

  it('keeps the order the live page reads the rules in', async () => {
    // The pane's own CSS comes after Tailwind's, tablet rules included, and so
    // wins on the live page. The preview has to agree.
    const { classMap, viewportCss } = await compileCreativePane(
      '<div class="box md:p-8"></div>',
      '.box { padding: 0 }'
    );
    const md = viewportCss.md;
    expect(md.indexOf(`.${classMap['md:p-8']}`)).toBeGreaterThan(-1);
    expect(md.indexOf(`.${classMap['box']}`)).toBeGreaterThan(
      md.indexOf(`.${classMap['md:p-8']}`)
    );
  });

  it('answers a media query as a plain screen of that width', () => {
    expect(mediaHolds('(min-width: 801px)', 801)).toBe(true);
    expect(mediaHolds('(min-width: 801px)', 0)).toBe(false);
    expect(mediaHolds('not all and (min-width: 801px)', 0)).toBe(true);
    expect(mediaHolds('not all and (min-width: 801px)', 1367)).toBe(false);
    expect(mediaHolds('(max-width: 50rem)', 801)).toBe(false);
    expect(mediaHolds('(width >= 801px) and (width < 1367px)', 801)).toBe(true);
    expect(mediaHolds('(801px <= width)', 0)).toBe(false);
    expect(mediaHolds('screen and (min-width: 801px)', 1367)).toBe(true);
    expect(mediaHolds('print', 1367)).toBe(false);
    expect(mediaHolds('print, (min-width: 801px)', 1367)).toBe(true);
    expect(mediaHolds('(prefers-color-scheme: dark)', 1367)).toBe(false);
    expect(mediaHolds('(prefers-reduced-motion: no-preference)', 0)).toBe(true);
    expect(mediaHolds('(orientation: landscape)', 1367)).toBe(false);
  });
});
