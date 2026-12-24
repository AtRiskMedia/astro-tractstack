import { describe, expect, it } from 'vitest';
import {
  DESCRIPTION_LIMIT,
  fitDescription,
  fitTopics,
  PAGE_META_SCHEMA,
  readPageMeta,
} from '@/utils/compositor/pageMeta';

describe('page description', () => {
  it('leaves a description within the limit alone, tidying spaces', () => {
    expect(fitDescription('  Sourdough  in Toronto,\nbaked daily. ')).toBe(
      'Sourdough in Toronto, baked daily.'
    );
  });

  it('cuts a long one at the last whole word', () => {
    const long =
      'Sourdough bread in Toronto baked every morning from a twelve year old starter, with pickup at the Junction shop and delivery across the west end on weekdays and more';
    const fitted = fitDescription(long);
    expect(fitted.length).toBeLessThanOrEqual(DESCRIPTION_LIMIT);
    expect(long.startsWith(fitted)).toBe(true);
    // It ends on a whole word of the original.
    expect(long[fitted.length]).toBe(' ');
    expect(fitted).not.toMatch(/[\s,;:.]$/);
  });

  it('cuts a single unbroken run at the limit', () => {
    expect(fitDescription('x'.repeat(300)).length).toBe(DESCRIPTION_LIMIT);
  });
});

describe('page tags', () => {
  it('keeps at most five, lower case, each once', () => {
    expect(
      fitTopics(
        ['Sourdough', 'sourdough ', 'Bakery  Hours', 'a', 'b', 'c', 'd'],
        []
      )
    ).toEqual(['sourdough', 'bakery hours', 'a', 'b', 'c']);
  });

  it("uses the site's own spelling for a tag it already has", () => {
    expect(fitTopics(['toronto', 'new tag'], ['Toronto', 'Bread'])).toEqual([
      'Toronto',
      'new tag',
    ]);
  });

  it('ignores anything that is not a tag', () => {
    expect(fitTopics([3, null, '', '  ', 'ok'], [])).toEqual(['ok']);
    expect(fitTopics('not a list', [])).toEqual([]);
  });
});

describe('reading the reply', () => {
  it('reads a description and tags', () => {
    expect(
      readPageMeta(
        JSON.stringify({ description: 'Short and true.', topics: ['Bread'] }),
        ['bread']
      )
    ).toEqual({ description: 'Short and true.', topics: ['bread'] });
  });

  it('refuses a reply without a description', () => {
    for (const reply of [
      'not json',
      '{}',
      '{"description":"  ","topics":[]}',
    ]) {
      expect(() => readPageMeta(reply, [])).toThrow(
        'The description came back empty. Try again.'
      );
    }
  });

  it('holds the reply to a closed shape', () => {
    expect(PAGE_META_SCHEMA.required).toEqual(['description', 'topics']);
    expect(PAGE_META_SCHEMA.additionalProperties).toBe(false);
  });
});
