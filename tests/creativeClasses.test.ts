// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { classesWithCss } from './helpers/tailwind';

// What compiles for a creative pane, with the site's own Tailwind config.
describe('creative pane classes', () => {
  it('compiles md: and xl: and not sm:, lg: or 2xl:', async () => {
    const live = await classesWithCss([
      'md:text-xl',
      'xl:grid-cols-3',
      'sm:text-lg',
      'lg:grid-cols-3',
      '2xl:px-8',
    ]);
    expect([...live].sort()).toEqual(['md:text-xl', 'xl:grid-cols-3']);
  });

  it('compiles what a standard pane cannot hold', async () => {
    const classes = [
      'text-[2.5rem]',
      'bg-[#0d1117]',
      'md:grid-cols-[1fr_2fr]',
      'font-semibold',
      'border',
      'bg-white/10',
      'hover:bg-indigo-500',
      'group-hover:opacity-100',
      'focus-visible:outline',
      'animate-spin',
    ];
    const live = await classesWithCss(classes);
    expect([...live].sort()).toEqual([...classes].sort());
  });
});
