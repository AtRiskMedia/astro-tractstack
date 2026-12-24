import { describe, expect, it } from 'vitest';
import { cssFeatures, cssNotCarried } from '@/utils/compositor/cssCarry';

// A pane's CSS as it is stored: Tailwind's rules and the pane's own, hashed.
const BEFORE = `
.t8k-1 { padding: 1rem }
.t8k-2:hover { color: red }
.t8k-3 > :not([hidden]) ~ :not([hidden]) { margin-top: 1rem }
.group:hover .t8k-4 { opacity: 1 }
@media (min-width: 801px) { .t8k-5 { padding: 2rem } }
@keyframes pulse-glow { from { opacity: .4 } to { opacity: 1 } }
.t8k-6 { animation: pulse-glow 2s infinite }
.t8k-7::before { content: ""; height: 4px }
.t8k-8:hover > .t8k-9 { color: red }
@media (prefers-reduced-motion: reduce) { .t8k-6 { animation: none } }
`;

describe('what a pane’s CSS holds beyond plain classes', () => {
  it('reads keyframes, pseudo-elements, conditions and reaching rules', () => {
    expect(cssFeatures(BEFORE)).toEqual({
      keyframes: ['pulse-glow'],
      pseudoElements: ['::before'],
      conditions: ['@media (prefers-reduced-motion: reduce)'],
      reaching: ['.X:hover>.X'],
    });
  });

  it('counts none of Tailwind’s own spacing, group or screen-size rules', () => {
    expect(
      cssFeatures(`
        .t8k-3 > :not([hidden]) ~ :not([hidden]) { margin-top: 1rem }
        .group:hover .t8k-4 { opacity: 1 }
        .peer:checked ~ .t8k-4 { opacity: 1 }
        @media (min-width: 1367px) { .t8k-5 { padding: 2rem } }
        .t8k-2:hover { color: red }
      `)
    ).toEqual({
      keyframes: [],
      pseudoElements: [],
      conditions: [],
      reaching: [],
    });
  });

  it('finds nothing missing when the new CSS keeps each, however it is written', () => {
    const after = `
      .t8k-a { animation: pulse-glow 1s }
      @keyframes pulse-glow { 0% { opacity: 0 } 100% { opacity: 1 } }
      .t8k-b::before { content: var(--tw-content) }
      .t8k-c:hover > .t8k-d { color: blue }
      @media (prefers-reduced-motion: reduce) { .t8k-a { animation: none } }
    `;
    expect(cssNotCarried(BEFORE, after)).toEqual([]);
  });

  it('names each thing the new CSS does not have', () => {
    expect(cssNotCarried(BEFORE, '.t8k-a { padding: 1rem }')).toEqual([
      'the animation pulse-glow (@keyframes pulse-glow)',
      'a ::before rule',
      'the rules under @media (prefers-reduced-motion: reduce)',
      'a rule that styles one element from another (.class:hover>.class)',
    ]);
  });

  it('reads a condition the same however it is spaced', () => {
    expect(
      cssNotCarried(
        '@supports (display: grid) { .t8k-1 { display: grid } }',
        '@supports (display:grid){.t8k-2{display:grid}}'
      )
    ).toEqual([]);
  });

  it('has nothing to say about a pane that was plain classes', () => {
    expect(cssNotCarried('.t8k-1 { padding: 1rem }', '')).toEqual([]);
  });
});
