import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: {
      entry: {
        index: 'index.ts',
      },
      name: 'astro-tractstack',
      formats: ['es'],
    },
    rollupOptions: {
      external: ['astro', 'kleur', 'prompts', 'path', /^node:.*/],
    },
  },
});
