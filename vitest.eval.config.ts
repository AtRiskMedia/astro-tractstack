import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// The measurement run (pnpm eval). It is not part of pnpm test: it makes real,
// paid calls. It runs the product's own prompt assembly, parser and ingest in
// the same environment the tests use.
//
// EVAL_PROMPTS, when set, is a prompts.json to measure in place of the
// repository's: every import of '@/constants/prompts.json' resolves to it, so
// the product code runs unchanged on another set of prompts.
const promptsOverride = process.env.EVAL_PROMPTS
  ? [
      {
        find: /^@\/constants\/prompts\.json$/,
        replacement: resolve(process.env.EVAL_PROMPTS),
      },
    ]
  : [];

export default defineConfig({
  resolve: {
    alias: [
      ...promptsOverride,
      { find: /^@\/custom\//, replacement: here('./templates/custom/') },
      { find: /^@\//, replacement: here('./templates/src/') },
    ],
  },
  test: {
    environment: 'jsdom',
    include: ['eval/**/*.eval.ts'],
    testTimeout: 0,
    hookTimeout: 0,
    fileParallelism: false,
  },
});
