// @vitest-environment node
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';
import { describe, expect, it } from 'vitest';
import { ALLOWED_TAGS } from '@/utils/compositor/aiPaneParser';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const FILE = here('../templates/src/constants/paneContract.json');
const text = readFileSync(FILE, 'utf-8');

// The digest of paneContract.json. tractstack-go holds the same line in
// internal/presentation/templates/pane_contract_test.go, beside its copy of the
// file. Change the file in both repos, then this line in both.
const paneContractDigest =
  '0cc84db1b05fb3c3cca8124d255629b5e6f5dc609d4883300ce8dca77dd0b7bb';

// What a pane can hold is one file, kept in both repos.
describe('the pane contract file', () => {
  it('is the file whose digest both repos hold', () => {
    expect(createHash('sha256').update(text).digest('hex')).toBe(
      paneContractDigest
    );
  });

  it('is the same file as the backend’s, when both repos are on disk', () => {
    const theirs = here(
      '../../tractstack-go/internal/presentation/templates/pane_contract.json'
    );
    if (!existsSync(theirs)) return;
    expect(text).toBe(readFileSync(theirs, 'utf-8'));
  });

  // prepublishOnly formats every JSON file. A file that is not already in the
  // formatter's layout would be rewritten on publish and no longer match the
  // backend's copy.
  it('is in the formatter’s layout', async () => {
    const options = await prettier.resolveConfig(FILE);
    expect(await prettier.format(text, { ...options, filepath: FILE })).toBe(
      text
    );
  });

  it('is on the list of files a site receives', () => {
    expect(readFileSync(here('../utils/inject-files.ts'), 'utf-8')).toContain(
      "dest: 'src/constants/paneContract.json'"
    );
  });

  it('holds every list the tree builder reads', () => {
    const creative = JSON.parse(text).creative;
    for (const list of [
      'editableTags',
      'wrapperTags',
      'voidTags',
      'handleTags',
      'storedAttributes',
      'editorAttributes',
      'iconTags',
      'iconAttributes',
      'ariaAttributes',
      'linkSchemes',
    ]) {
      expect(creative[list].length, list).toBeGreaterThan(0);
    }
    expect(creative.storedAttributesByTag).toEqual({
      ol: ['type'],
      ul: ['type'],
      li: ['type', 'value'],
    });
    for (const name of ['type', 'value', 'placeholder']) {
      expect(creative.storedAttributes).not.toContain(name);
    }
    expect(creative.linkSchemes).toContain('tel');
  });

  it('names the tags the standard parser keeps', () => {
    expect([...ALLOWED_TAGS].sort()).toEqual(
      [...JSON.parse(text).standard.tags].sort()
    );
    expect(ALLOWED_TAGS.size).toBe(12);
  });
});
