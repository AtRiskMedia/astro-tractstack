// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  scopeClass,
  scopeCss,
  scopedPaneCss,
  scopeToken,
} from '@/utils/compositor/scopeCss';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

type Case = { name: string; css: string; want: string; ok?: boolean };
const cases: Case[] = JSON.parse(
  readFileSync(here('./fixtures/scope_cases.json'), 'utf-8')
);

// The backend scopes a pane's CSS when it serves it; the editor scopes it when
// it mounts it. The cases are one file, kept in both repos.
describe('pane CSS scoped to its own pane', () => {
  const token = '1a2b3c4d';

  for (const c of cases) {
    it(c.name, () => {
      const got = scopeCss(c.css, token);
      expect(got.css).toBe(c.want.replaceAll('TOKEN', token));
      expect(got.ok).toBe(c.ok ?? true);
    });
  }

  it('is the same case file as the backend’s, when both repos are on disk', () => {
    const theirs = here(
      '../../tractstack-go/internal/presentation/templates/testdata/scope_cases.json'
    );
    if (!existsSync(theirs)) return;
    expect(readFileSync(here('./fixtures/scope_cases.json'), 'utf-8')).toBe(
      readFileSync(theirs, 'utf-8')
    );
  });

  it('always ends, whatever it is given', () => {
    const hard = [
      '.a { color: red };',
      '{'.repeat(5000),
      '}'.repeat(5000),
      '@media x {'.repeat(200) + '.a{top:0}' + '}'.repeat(200),
      '.a,'.repeat(20000) + '.b{top:0}',
      ';'.repeat(20000),
      '@keyframes',
      '@keyframes {',
      '\\',
      '.a{animation:',
      ".a{content:'",
      '/*',
      '.a{top:0}'.repeat(20000),
    ];
    for (const css of hard) {
      const started = Date.now();
      scopeCss(css, token);
      expect(Date.now() - started).toBeLessThan(2000);
    }
  });

  it('makes the token the backend makes', () => {
    // From the backend's ScopeToken, run on 2026-12-25.
    expect(scopeToken('01KWJR57YTPCTDR03HYBB73A5K')).toBe('24e526c5');
    expect(scopeToken('preview-temp')).toBe('c9ad3e6c');
    expect(scopeToken('pane1')).toBe('9ffe056e');
    expect(scopeToken('é ü')).toBe('c6124f04');
    expect(scopeToken('')).toBe('');
  });

  it('gives a mount its wrapper class and its CSS', () => {
    const mounted = scopedPaneCss('.t8k-a{top:0}', 'pane1');
    expect(mounted.className).toBe(scopeClass(scopeToken('pane1')));
    expect(mounted.css).toBe(`.${mounted.className} .t8k-a{top:0}`);
    // CSS that cannot be read is mounted as stored, with no class.
    expect(scopedPaneCss('.t8k-a{top:0', 'pane1')).toEqual({
      css: '.t8k-a{top:0',
      className: '',
    });
    expect(scopedPaneCss('', 'pane1').css).toBe('');
  });
});
