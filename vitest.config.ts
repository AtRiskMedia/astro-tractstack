import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Tests live in tests/, outside templates/, so none is injected into a site or
// packed for npm. They import the templates through the alias a site uses.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/custom\//, replacement: here('./templates/custom/') },
      { find: /^@\//, replacement: here('./templates/src/') },
    ],
  },
  // A component a test draws. The site's own tsconfig leaves JSX to Astro.
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
  },
});
