import { describe, expect, it } from 'vitest';
import { buildSteps } from '@/components/press/Progress';
import type { PressView } from '@/utils/press/api';

const view = (more: object) =>
  ({
    steps: {},
    pages: [],
    held: [],
    whole: false,
    ...more,
  }) as unknown as PressView;
const states = (more: object) =>
  buildSteps(view(more)).map((step) => step.state);

describe('the steps of a draft', () => {
  it('stand as they are, up to the cards', () => {
    const done = { state: 'done' };
    expect(states({ steps: { read: { state: 'running' } } })).toEqual([
      'running',
      'waiting',
      'waiting',
      'waiting',
      'waiting',
    ]);
    expect(
      states({
        steps: {
          read: done,
          understand: { state: 'running' },
          lists: done,
          // Nobody is known to come: the draft goes on without.
          who: { state: 'failed' },
        },
      })
    ).toEqual(['done', 'running', 'running', 'done', 'waiting']);
  });

  it('count the sections after them', () => {
    const pages = [{ panes: [{ has: true }, { has: false }] }];
    const steps = buildSteps(view({ built: true, pages, whole: true }));
    expect(steps[1]).toEqual({
      label: 'Writing your sections: 1 of 2',
      state: 'running',
    });
    expect(states({ built: true })).toEqual(['running', 'waiting']);
    expect(
      states({ built: true, pages, whole: true, candidate: true })
    ).toEqual(['done', 'running', 'waiting']);
  });
});
