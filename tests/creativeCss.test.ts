// @vitest-environment node
import { describe, expect, it } from 'vitest';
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
});
