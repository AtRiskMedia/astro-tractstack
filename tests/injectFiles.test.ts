// @vitest-environment node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

// A site receives only the template files that utils/inject-files.ts lists. A
// new file under templates/src/utils/compositor or templates/src/components/edit
// that is not listed is missing from every site, and the build fails there, not
// here. This is the guard for the two folders the LLM work adds files to.
describe('template files reach a site', () => {
  const listed = readFileSync(join(root, 'utils/inject-files.ts'), 'utf-8');

  for (const folder of [
    'templates/src/utils/compositor',
    'templates/src/components/edit/pane',
    'templates/src/components/form/advanced',
    'templates/src/components/storykeep/widgets',
    'templates/src/utils/press',
    'templates/src/components/press',
    'templates/src/components/sandbox',
  ]) {
    it(`lists every file of ${folder}`, () => {
      const missing = walk(join(root, folder))
        .map((path) => relative(join(root, 'templates'), path))
        .filter((path) => !listed.includes(`'${path}'`));
      expect(missing).toEqual([]);
    });
  }
});
