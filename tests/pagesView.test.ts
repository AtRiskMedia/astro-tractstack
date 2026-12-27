import { describe, expect, it } from 'vitest';
import {
  matchingPages,
  whyNotDelete,
  type PageInsight,
} from '@/utils/pagesView';
import type { FullContentMapItem } from '@/types/tractstack';

const item = (id: string, title: string, more = {}) =>
  ({
    id,
    title,
    slug: id,
    type: 'StoryFragment',
    ...more,
  }) as FullContentMapItem;
const map = [
  item('side', 'A side page', { type: 'Pane', isContext: true }),
  item('pane', 'Just a section', { type: 'Pane' }),
  item('zoo', 'Zoo'),
  item('hello', 'Home'),
  item('draft', 'Draft', { isPublished: false }),
  item('busy', 'Busy'),
];
const insights = new Map([['busy', { visitors: 9 } as PageInsight]]);
const list = (options = {}) =>
  matchingPages(map, {
    query: '',
    draftsOnly: false,
    byName: false,
    homeSlug: 'hello',
    insights,
    ...options,
  }).map((page) => page.id);

describe('the pages shown', () => {
  it('are the busiest first, then home, and side pages last', () => {
    expect(list()).toEqual(['busy', 'hello', 'draft', 'zoo', 'side']);
    expect(list({ insights: null })[0]).toBe('hello');
  });
  it('go by name, are found by name or address, and can be drafts alone', () => {
    expect(list({ byName: true })).toEqual([
      'busy',
      'draft',
      'hello',
      'zoo',
      'side',
    ]);
    expect(list({ query: ' hEl ' })).toEqual(['hello']);
    expect(list({ query: 'home' })).toEqual(['hello']);
    expect(list({ draftsOnly: true })).toEqual(['draft']);
  });
});

describe('a page can be deleted', () => {
  const usage = (storyFragments: Record<string, string[]>) => ({
    isLoading: false,
    data: { status: 'complete', storyFragments },
  });
  it('only once it is known that nothing uses it, and never when it is home', () => {
    expect(whyNotDelete(map[2], 'hello', usage({}))).toBe('');
    expect(whyNotDelete(map[3], 'hello', usage({}))).toContain('home page');
    expect(whyNotDelete(map[2], 'hello', usage({ zoo: ['m'] }))).toContain(
      '1 place,'
    );
    expect(
      whyNotDelete(map[2], 'hello', { isLoading: true, data: null })
    ).toContain('Checking');
  });
});
