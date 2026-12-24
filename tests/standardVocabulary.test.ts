import { describe, expect, it } from 'vitest';
import { tailwindClasses } from '@/utils/compositor/tailwindClasses';
import {
  ALLOWED_TAGS,
  buildButtonClassLookup,
  buildResponsiveClassLookup,
} from '@/utils/compositor/aiPaneParser';

// What a standard pane can hold, as the parser itself decides it. The counts are
// the ones the audit of 2026-12-19 recorded (plans/LLM/02-pane-contracts.md).
describe('standard pane vocabulary', () => {
  const responsive = buildResponsiveClassLookup();
  const button = buildButtonClassLookup();

  it('has the class table the audit counted', () => {
    expect(Object.keys(tailwindClasses).length).toBe(152);
    expect(responsive.size).toBe(20229);
  });

  it('accepts unprefixed, md: and xl: and nothing else', () => {
    for (const cls of ['mt-4', 'md:mt-4', 'xl:mt-4']) {
      expect(responsive.has(cls)).toBe(true);
    }
    for (const cls of ['sm:mt-4', 'lg:mt-4', '2xl:mt-4']) {
      expect(responsive.has(cls)).toBe(false);
    }
  });

  it('cannot express what the audit listed', () => {
    const notExpressible = [
      'font-semibold',
      'font-extrabold',
      'border',
      'bg-white/10',
      'ring-inset',
      'backdrop-blur',
      'divide-y',
      'transition',
      'text-[2.5rem]',
    ];
    for (const cls of notExpressible) {
      expect(responsive.has(cls), cls).toBe(false);
    }
  });

  it('knows button classes without a breakpoint', () => {
    expect(button.has('bg-indigo-600')).toBe(true);
    expect(button.has('md:bg-indigo-600')).toBe(false);
  });

  it('keeps exactly these tags', () => {
    expect([...ALLOWED_TAGS].sort()).toEqual(
      [
        'a',
        'button',
        'em',
        'h2',
        'h3',
        'h4',
        'li',
        'ol',
        'p',
        'span',
        'strong',
        'ul',
      ].sort()
    );
  });
});
