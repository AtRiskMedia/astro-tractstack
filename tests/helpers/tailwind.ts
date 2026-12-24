import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileCreativeCss } from '@/utils/creativeCss';

// Tests run from the repository root (vitest.config.ts is there).
const configPath = resolve(process.cwd(), 'templates/tailwind.config.cjs');

// The site's own tailwind.config.cjs, loaded the way pages/api/css.ts loads it.
export function siteTailwindConfig(): any {
  const configContent = readFileSync(configPath, 'utf-8');
  return new Function(
    'module',
    'exports',
    configContent + '; return module.exports;'
  )({ exports: {} }, {});
}

// What POST /api/css answers for a creative pane: the real compile, with the
// site's config.
export function compileCreativePane(html: string, userCss = '') {
  return compileCreativeCss(html, userCss, siteTailwindConfig());
}

// Which of the classes produce a CSS rule: a class that compiles is given a
// hashed name in the compile's class map, and one that does not is absent.
export async function classesWithCss(classes: string[]): Promise<Set<string>> {
  const { classMap } = await compileCreativePane(
    `<div class="${classes.join(' ')}"></div>`
  );
  return new Set(classes.filter((cls) => cls in classMap));
}
