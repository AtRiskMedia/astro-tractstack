import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ListBlock from '@/components/codehooks/ListBlock';
import {
  buildListOptions,
  LIST_BLOCKS,
  LIST_HOOKS,
  parseListOptions,
  type ListHook,
} from '@/constants/listBlocks';
import { codeHookName, offeredCodeHooks } from '@/constants/codehooks';
import { defaultBlockOptions } from '@/utils/compositor/blockPage';
import { holdsListFields } from '@/utils/api/listCategories';
import {
  articleItems,
  dayStamp,
  isDayOnly,
  isOver,
  grouped,
  listItem,
  safePicture,
  shownItems,
  splitText,
  whenWords,
  type ListNode,
  type ListPage,
} from '@/utils/listBlocks';
import type { BrandConfig } from '@/types/tractstack';

const NOW = Date.parse('2026-12-26T15:00:00Z') / 1000;
const at = (when: string) => Date.parse(when) / 1000;
const node = (
  title: string,
  fields: Record<string, unknown> = {}
): ListNode => ({
  title,
  slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  optionsPayload: fields,
});
const draw = (
  hook: ListHook,
  items: ListNode[],
  options: Record<string, string> = {},
  articles: ListPage[] = [],
  lang = 'en'
) =>
  renderToStaticMarkup(
    createElement(ListBlock, { hook, items, articles, options, now: NOW, lang })
  ).replace(/<style>.*?<\/style>/gs, '');
const titles = (
  hook: ListHook,
  items: ListNode[],
  options: Record<string, string> = {},
  pages: ListPage[] = []
) =>
  shownItems(
    hook,
    parseListOptions(hook, options),
    items,
    pages,
    NOW
  ).items.map((item) => item.title);

describe('the options of a list block', () => {
  it('are strings, and survive being kept', () => {
    for (const hook of LIST_HOOKS) {
      const kept = JSON.parse(defaultBlockOptions(hook)!);
      expect(kept).toEqual({ category: LIST_BLOCKS[hook].category });
      expect(codeHookName(hook)).toBe(LIST_BLOCKS[hook].name);
    }
    const options = parseListOptions('events-list', {
      slugs: 'b, a,,',
      title: 'Come along',
      layout: 'list',
      band: 'deep',
      limit: '3',
      when: 'past',
      tz: 'America/Toronto',
    });
    const kept = buildListOptions('events-list', options);
    for (const value of Object.values(JSON.parse(kept))) {
      expect(typeof value).toBe('string');
    }
    expect(parseListOptions('events-list', kept)).toEqual(options);
  });

  it('fall back to a new block for anything else', () => {
    for (const junk of [
      '{',
      '[]',
      'null',
      null,
      { layout: 'x', band: 7, limit: '-2', tz: 'Mars/Base' },
    ]) {
      expect(parseListOptions('people-list', junk as string)).toMatchObject({
        category: 'people',
        slugs: [],
        layout: 'portraits',
        band: 'light',
        limit: 0,
        when: 'upcoming',
        tz: 'UTC',
      });
    }
  });

  it('are offered on every site', () => {
    expect(offeredCodeHooks(LIST_HOOKS, {} as BrandConfig)).toEqual(LIST_HOOKS);
  });
});

describe('a day and a time', () => {
  it('a day with no time is the same day everywhere', () => {
    const day = dayStamp('2026-11-25');
    expect(isDayOnly(day)).toBe(true);
    expect(isDayOnly(at('2026-11-25T12:00:00Z'))).toBe(false);
    for (const tz of ['Pacific/Auckland', 'America/Los_Angeles', 'UTC']) {
      expect(whenWords(listItem(node('x', { date: day })), tz, 'en')).toBe(
        'Wednesday, November 25, 2026'
      );
    }
    for (const bad of ['', '2026', '2026-02-30', '04 Jun']) {
      expect(dayStamp(bad)).toBe(0);
    }
  });

  it('says a time in the owner’s zone, and an end once', () => {
    const show = (fields: object) =>
      whenWords(listItem(node('x', { ...fields })), 'America/Toronto', 'en');
    expect(show({ date: at('2027-01-29T01:00:00Z') })).toMatch(
      /^Thursday, January 28, 2027, 8:00\sPM$/
    );
    expect(
      show({
        date: at('2027-01-29T01:00:00Z'),
        end: at('2027-01-29T03:30:00Z'),
      })
    ).toMatch(/2027, 8:00\sPM – 10:30\sPM$/);
    expect(
      show({ date: dayStamp('2027-01-28'), end: dayStamp('2027-01-31') })
    ).toBe('Thursday, January 28 – Sunday, January 31, 2027');
    expect(show({ when: 'Every Sunday' })).toBe('Every Sunday');
    // Midnight is a day picked with no time.
    expect(show({ date: at('2027-01-28T05:00:00Z') })).toBe(
      'Thursday, January 28, 2027'
    );
  });

  it('an event stays until it is over', () => {
    const over = (fields: object) =>
      isOver(listItem(node('x', { ...fields })), NOW);
    expect(over({ date: dayStamp('2026-12-26') })).toBe(false);
    expect(over({ date: dayStamp('2026-12-24') })).toBe(true);
    expect(over({ date: at('2026-12-26T12:00:00Z') })).toBe(false);
    expect(over({ date: at('2026-12-26T08:00:00Z') })).toBe(true);
    expect(
      over({
        date: at('2026-12-26T08:00:00Z'),
        end: at('2026-12-26T16:00:00Z'),
      })
    ).toBe(false);
    expect(
      over({ date: dayStamp('2026-12-20'), end: dayStamp('2026-12-28') })
    ).toBe(false);
    expect(over({ when: 'Every Sunday' })).toBe(false);
  });
});

describe('what is shown, and in what order', () => {
  it('people by weight, and one with none last', () => {
    const people = [
      node('Zoe', { weight: 10 }),
      node('Ann', { weight: 20 }),
      node('Bo'),
      node('Cy', { weight: 20, group: 'Board' }),
      node(''),
    ];
    expect(titles('people-list', people)).toEqual(['Zoe', 'Ann', 'Cy', 'Bo']);
    expect(titles('people-list', people, { limit: '2' })).toEqual([
      'Zoe',
      'Ann',
    ]);
    expect(titles('people-list', people, { group: 'board' })).toEqual(['Cy']);
    expect(titles('people-list', people, { slugs: 'bo,zoe,gone' })).toEqual([
      'Bo',
      'Zoe',
    ]);
  });

  it('events: dated first, then those that repeat; the past apart', () => {
    const events = [
      node('Every Sunday', { when: 'Every Sunday, 12 to 6' }),
      node('March', { date: dayStamp('2027-03-01') }),
      node('January', { date: dayStamp('2027-01-10') }),
      node('Last week', { date: dayStamp('2026-12-18') }),
      node('Spring', { date: dayStamp('2026-04-01') }),
    ];
    expect(titles('events-list', events)).toEqual([
      'January',
      'March',
      'Every Sunday',
    ]);
    expect(titles('events-list', events, { when: 'past' })).toEqual([
      'Last week',
      'Spring',
    ]);
    const both = shownItems(
      'events-list',
      parseListOptions('events-list', { when: 'all', limit: '4' }),
      events,
      [],
      NOW
    );
    expect(both.items).toHaveLength(3);
    expect(both.past.map((item) => item.title)).toEqual(['Last week']);
  });

  it('articles and notices in one list, by date', () => {
    const page = (
      title: string,
      created: string,
      more: Partial<ListPage> = {}
    ): ListPage => ({
      type: 'StoryFragment',
      title,
      slug: title.toLowerCase(),
      topics: ['News'],
      created,
      ...more,
    });
    const pages = [
      page('Older', '2026-10-14T00:00:00Z'),
      page('Newer', '2026-11-25 12:00:01+00:00'),
      page('About', '2026-12-01T00:00:00Z', { topics: ['us'] }),
      page('Pane', '2026-12-01T00:00:00Z', { type: 'Pane' }),
      page('Draft', '2026-12-02T00:00:00Z', { isPublished: false }),
    ];
    const notices = [
      node('Notice', { date: dayStamp('2026-11-01') }),
      node('Undated', { when: '04 Jun' }),
    ];
    expect(titles('news-list', notices, {}, pages)).toEqual([
      'Newer',
      'Notice',
      'Older',
      'Undated',
    ]);
    const html = draw('news-list', notices, {}, pages);
    expect(html).toContain('<a href="/newer">Newer</a>');
    expect(html).toContain('04 Jun');
    // No picture and no description is no reason to leave an article out.
    expect(html).not.toContain('<img');
  });

  it('reads a page’s date as either database gives it', () => {
    const day = (created: string) =>
      articleItems([{ slug: 'a', title: 'A', topics: ['news'], created }])[0]
        .date;
    for (const same of [
      '2026-11-25T12:00:01Z',
      '2026-11-25 12:00:01+00:00',
      '2026-11-25 12:00:01.600160823+00:00',
      '2026-11-25 12:00:01 +0000 UTC',
      '2026-11-25 12:00:01',
      '2026-11-25T07:00:01-05:00',
    ]) {
      expect(day(same)).toBe(dayStamp('2026-11-25'));
    }
    expect(day('soon')).toBe(0);
  });

  it('a question with no answer waits', () => {
    expect(
      titles('questions-list', [
        node('Why?', { answer: 'Because.' }),
        node('When?'),
      ])
    ).toEqual(['Why?']);
  });
});

describe('the four blocks as they are drawn', () => {
  it('draw nothing for an empty list', () => {
    for (const hook of LIST_HOOKS) expect(draw(hook, [])).toBe('');
    expect(
      draw('events-list', [node('Gone', { date: dayStamp('2026-01-01') })])
    ).toContain('Nothing is planned');
    expect(
      draw(
        'events-list',
        [node('Gone', { date: dayStamp('2026-01-01') })],
        {},
        [],
        'fr-CA'
      )
    ).toContain('Rien');
  });

  it('look finished with only a title, whatever the category holds', () => {
    const strange = node('Sneaky', {
      photo: 12,
      group: ['x'],
      weight: 'heavy',
      text: { a: 1 },
      link: true,
      class: 'thief',
      date: 'soon',
      place: null,
    });
    for (const hook of [
      'people-list',
      'news-list',
      'events-list',
    ] as ListHook[]) {
      const html = draw(hook, [strange]);
      expect(html).toContain('Sneaky');
      expect(html).not.toMatch(
        /undefined|\[object|NaN|Invalid|<img|<p[^>]*><\/p>/
      );
    }
  });

  it('people: names when nobody has a photograph, and no empty frame', () => {
    const seen = {
      src: '/media/a_600px.webp',
      srcSet: '/media/a_1080px.webp 1080w, /media/a_600px.webp 600w',
    };
    expect(draw('people-list', [node('Ann', { role: 'Chair' })])).toContain(
      't8k-people-names'
    );
    const html = draw('people-list', [
      node('Ann', { photo: seen }),
      node('Bo'),
    ]);
    expect(html).toContain('srcSet="/media/a_1080px.webp 1080w');
    expect(html.match(/t8k-people-photo/g)).toHaveLength(1);
  });

  it('keep the headings in order', () => {
    const people = [
      node('Ann', { group: 'Board' }),
      node('Bo', { group: 'Staff' }),
    ];
    const levels = (html: string) =>
      [...html.matchAll(/<h(\d)/g)].map((m) => m[1]).join('');
    expect(levels(draw('people-list', people, { title: 'Us' }))).toBe('23434');
    expect(levels(draw('people-list', people))).toBe('2323');
    expect(
      levels(draw('people-list', people, { group: 'Board', title: 'Us' }))
    ).toBe('23');
  });

  it('show long text whole, in two parts', () => {
    const long = 'One thing is said here. '.repeat(30).trim();
    const [lead, rest] = splitText(long);
    expect(lead.endsWith('.')).toBe(true);
    expect(`${lead} ${rest}`).toBe(long);
    expect(splitText('Short.')).toEqual(['Short.', '']);
    expect(splitText('x'.repeat(900)).join('')).toHaveLength(900);
    const html = draw('people-list', [node('Ann', { text: long })]);
    expect(html).not.toContain('…');
    expect(
      draw('people-list', [node('Ann', { text: 'word '.repeat(200) })])
    ).toContain('…');
    expect(html).toContain('<summary aria-label="More: Ann">More</summary>');
  });

  it('the next event is the first that is on', () => {
    const html = draw('events-list', [
      node('Off', { date: dayStamp('2027-01-02'), cancelled: true }),
      node('On', { date: dayStamp('2027-01-09') }),
    ]);
    expect(html.indexOf('On')).toBeLessThan(html.indexOf('Off'));
    expect(html).toContain('Cancelled');
    expect(
      draw('events-list', [node('Weekly', { when: 'Every Sunday' })])
    ).not.toContain('t8k-events-next');
  });

  it('have a rule for every class but a plain one', () => {
    const photo = { src: '/media/a.webp' };
    const html = [
      draw('events-list', [
        node('A', { date: dayStamp('2027-01-02'), photo, cancelled: false }),
      ]),
      draw('questions-list', [node('A?', { answer: 'B' })], { layout: 'open' }),
      draw('people-list', [node('A', { photo })]),
    ].join('');
    const used = [...html.matchAll(/class="([^"]*)"/g)].flatMap((m) =>
      m[1].split(' ')
    );
    expect(used).toContain('t8k-events-seen');
    expect(used).toContain('t8k-questions-open');
    // Two names run together would be one no style knows.
    expect(used.filter((name) => /.t8k/.test(name))).toEqual([]);
  });

  it('refuse a script in a value, a link or a picture', () => {
    const bad = {
      text: '<script>alert(1)</script>',
      role: '"><img onerror=x>',
      link: 'javascript:alert(1)',
      photo: { src: 'javascript:alert(1)', srcSet: 'javascript:x 600w' },
    };
    for (const hook of LIST_HOOKS) {
      const html = draw(hook, [node('A', { ...bad, answer: bad.text })]);
      expect(html).not.toMatch(/<script|<img|javascript:/);
    }
    for (const src of [
      'data:text/html;base64,AAAA',
      'data:image/svg+xml;base64,AAAA',
      '//evil.example/a.png',
      'a.png',
    ]) {
      expect(safePicture(src)).toBe('');
    }
    expect(safePicture('data:image/webp;base64,AAAA')).not.toBe('');
    expect(listItem(node('A', { link: 'mailto:a@b.example' })).link).toBe(
      'mailto:a@b.example'
    );
  });

  it('draw 40 as they draw one', () => {
    const many = Array.from({ length: 40 }, (_, n) =>
      node(`Person ${n}`, { weight: n })
    );
    expect(draw('people-list', many).match(/<li/g)).toHaveLength(40);
  });
});

it('a category is good enough only with every field a block needs', () => {
  const { fields } = LIST_BLOCKS['people-list'];
  expect(
    holdsListFields('people-list', {
      ...fields,
      class: { type: 'string', optional: true },
    })
  ).toBe(true);
  expect(
    holdsListFields('people-list', {
      class: { type: 'string', optional: true },
    })
  ).toBe(false);
  expect(holdsListFields('people-list', undefined)).toBe(false);
});

describe('a few chosen items', () => {
  it('stand together without group headings', () => {
    const items = ['A', 'B'].map((group) =>
      listItem({ slug: group, title: group, optionsPayload: { group } })
    );
    expect(grouped(items)).toHaveLength(2);
    expect(grouped(items, true)).toEqual([{ name: '', items }]);
  });
});
