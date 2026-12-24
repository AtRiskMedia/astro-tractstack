import { describe, expect, it } from 'vitest';
import {
  getTailwindColorOptions,
  hexToTailwind,
  tailwindToHex,
} from '@/utils/compositor/tailwindColors';

// The hex values are Tailwind's own, so a colour picked by name here is the
// colour the class of that name draws.
describe('palette colours by name', () => {
  it('gives each shade its own hex', () => {
    expect(tailwindToHex('cyan-50', null)).toBe('#ecfeff');
    expect(tailwindToHex('cyan-100', null)).toBe('#cffafe');
    expect(tailwindToHex('cyan-600', null)).toBe('#0891b2');
    expect(tailwindToHex('bg-cyan-900', null)).toBe('#164e63');
    expect(tailwindToHex('cyan-950', null)).toBe('#083344');
  });

  it('names a hex by the shade it is', () => {
    expect(hexToTailwind('#ecfeff')).toBe('cyan-50');
    expect(hexToTailwind('#cffafe')).toBe('cyan-100');
    expect(hexToTailwind('#0891b2')).toBe('cyan-600');
    expect(hexToTailwind('#164e63')).toBe('cyan-900');
  });

  it('takes every listed colour to a hex and back to its own name', () => {
    const seen = new Map<string, string>();
    for (const name of getTailwindColorOptions()) {
      // Brand colours and the site's own named colours are not palette rows.
      if (!/^[a-z]+-\d+$/.test(name) || name.startsWith('brand-')) continue;
      const hex = tailwindToHex(name, null);
      expect(hex, name).toMatch(/^#[0-9a-f]{6}$/i);
      // Two names may share a hex; the first one listed is the one it is named.
      if (!seen.has(hex.toLowerCase())) seen.set(hex.toLowerCase(), name);
      expect(hexToTailwind(hex), name).toBe(seen.get(hex.toLowerCase()));
    }
  });
});
