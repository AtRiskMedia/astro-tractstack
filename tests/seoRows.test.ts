// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  draftUpdate,
  imageSource,
  isMissingSomething,
  readTopics,
  rowsToWrite,
  seoRows,
  siteTopics,
  type SeoDraft,
} from '@/utils/seoRows';
import { storedPageText } from '@/utils/compositor/pageMeta';
import type { FullContentMapItem } from '@/types/tractstack';

const map: FullContentMapItem[] = [
  {
    id: 'p1',
    title: 'Services',
    slug: 'services',
    type: 'StoryFragment',
    description: 'What we do',
    topics: ['hair', 'scalp'],
    socialImagePath: '/media/images/og/p1.png',
    thumbSrc: '/t/p1.webp',
  },
  { id: 'p2', title: 'About', slug: 'about', type: 'StoryFragment' },
  {
    id: 'p3',
    title: 'Contact',
    slug: 'contact',
    type: 'StoryFragment',
    description: '  ',
    topics: ['hair'],
  },
  {
    id: 'c1',
    title: 'Wigs',
    slug: 'wigs',
    type: 'Pane',
    isContext: true,
    description: 'About wigs',
  },
  { id: 'c2', title: 'Care', slug: 'care', type: 'Pane', isContext: true },
  {
    id: 'x1',
    title: 'An ordinary pane',
    slug: 'x1',
    type: 'Pane',
    isContext: false,
  },
  { id: 'm1', title: 'Menu', slug: 'menu', type: 'Menu' },
];

const draft = (extra: Partial<SeoDraft> = {}): SeoDraft => ({
  description: 'A written description',
  suggestedTopics: ['wigs'],
  addedTopics: [],
  accepted: false,
  inputTokens: 10,
  outputTokens: 5,
  model: 'm',
  ...extra,
});

describe('the Search & Share rows', () => {
  const rows = seoRows(map);

  it('lists every page and every context page, and nothing else', () => {
    expect(rows.map((r) => `${r.kind}:${r.slug}`)).toEqual([
      'page:about',
      'page:contact',
      'page:services',
      'context:care',
      'context:wigs',
    ]);
  });

  it('says what each is missing', () => {
    const missing = Object.fromEntries(rows.map((r) => [r.slug, r.missing]));
    expect(missing.services).toEqual({
      description: false,
      image: false,
      topics: false,
    });
    expect(missing.about).toEqual({
      description: true,
      image: true,
      topics: true,
    });
    // A description of spaces is no description.
    expect(missing.contact).toEqual({
      description: true,
      image: true,
      topics: false,
    });
    // A context page has no topics, so it cannot lack them.
    expect(missing.wigs).toEqual({
      description: false,
      image: true,
      topics: false,
    });
    expect(missing.care).toEqual({
      description: true,
      image: true,
      topics: false,
    });
    expect(rows.filter(isMissingSomething).map((r) => r.slug)).toEqual([
      'about',
      'contact',
      'care',
      'wigs',
    ]);
  });

  it('writes only for rows with no description', () => {
    expect(rowsToWrite(rows).map((r) => r.slug)).toEqual([
      'about',
      'contact',
      'care',
    ]);
  });

  it('says where a shared image comes from', () => {
    const services = rows.find((r) => r.slug === 'services')!;
    const about = rows.find((r) => r.slug === 'about')!;
    expect(imageSource(services, '')).toBe('own');
    expect(imageSource(about, '/brand/site.png')).toBe('site');
    expect(imageSource(about, '')).toBe('stock');
    expect(imageSource(about, undefined)).toBe('stock');
  });

  it('gathers the site’s topics, each once', () => {
    expect(siteTopics(rows)).toEqual(['hair', 'scalp']);
  });
});

describe('a draft description', () => {
  const rows = seoRows(map);
  const about = rows.find((r) => r.slug === 'about')!;
  const contact = rows.find((r) => r.slug === 'contact')!;
  const care = rows.find((r) => r.slug === 'care')!;

  it('is not saved until it is accepted', () => {
    expect(draftUpdate(about, undefined)).toBeNull();
    expect(draftUpdate(about, draft())).toBeNull();
    expect(draftUpdate(about, draft({ accepted: true }))).toEqual({
      description: 'A written description',
    });
  });

  it('is not saved when it is empty or failed', () => {
    expect(
      draftUpdate(about, draft({ accepted: true, description: '   ' }))
    ).toBeNull();
    expect(
      draftUpdate(
        about,
        draft({ accepted: true, error: 'No reply came back in time.' })
      )
    ).toBeNull();
  });

  it('adds only the topics the user chose, to the ones the page has', () => {
    // Suggested and not chosen: no topics are sent, so the page's stay.
    expect(draftUpdate(contact, draft({ accepted: true }))).toEqual({
      description: 'A written description',
    });
    expect(
      draftUpdate(
        contact,
        draft({ accepted: true, addedTopics: ['wigs', 'hair'] })
      )
    ).toEqual({
      description: 'A written description',
      topics: ['hair', 'wigs'],
    });
    // A context page has no topics.
    expect(
      draftUpdate(care, draft({ accepted: true, addedTopics: ['wigs'] }))
    ).toEqual({
      description: 'A written description',
    });
  });

  it('reads typed topics', () => {
    expect(readTopics(' hair, scalp care ,, hair,wigs ')).toEqual([
      'hair',
      'scalp care',
      'wigs',
    ]);
    expect(readTopics('')).toEqual([]);
  });
});

// The writer was measured on the text the open editor builds. For a stored
// page the same text is put together from the payload the backend serves.
describe('the text of a stored page', () => {
  it('takes the panes in the page’s own order, whatever order they come in', () => {
    const text = storedPageText({
      storyfragmentNodes: [{ paneIds: ['first', 'second', 'third', 'gone'] }],
      paneNodes: [
        { id: 'third', markdownBody: '## Third\n\nLast words.' },
        { id: 'first', markdownBody: '## First\n\nOpening words.\n' },
        {
          id: 'second',
          htmlAst: {
            tree: [
              {
                tag: 'section',
                children: [
                  {
                    tag: 'h2',
                    children: [{ tag: 'text', text: 'Creative heading' }],
                  },
                  {
                    tag: 'p',
                    children: [{ tag: 'text', text: 'Creative words.' }],
                  },
                ],
              },
            ],
          },
        },
        { id: 'not-on-the-page', markdownBody: 'Not on this page.' },
      ],
    });
    expect(text.indexOf('Opening words.')).toBeLessThan(
      text.indexOf('Creative words.')
    );
    expect(text.indexOf('Creative words.')).toBeLessThan(
      text.indexOf('Last words.')
    );
    expect(text).toContain('Creative heading');
    expect(text).not.toContain('Not on this page.');
    // Blocks are apart: the backend's search text, which is not used, runs them together.
    expect(text).toContain('Opening words.\n\nCreative heading');
  });

  it('gives a context page’s panes as they come, and nothing for an empty pane', () => {
    expect(
      storedPageText({
        paneNodes: [{ id: 'c', markdownBody: 'Only pane.' }, { id: 'd' }],
      })
    ).toBe('Only pane.');
    expect(storedPageText({})).toBe('');
  });
});

// The site's social card: one design for every card of a site.
describe('the social card', () => {
  it('takes its design from the brand settings, and the old look without them', async () => {
    const { cardDesignOf, DEFAULT_CARD } = await import('@/utils/socialCard');
    expect(cardDesignOf(null)).toEqual(DEFAULT_CARD);
    expect(cardDesignOf({})).toEqual({
      background: '#1f2937',
      text: '#ffffff',
      logo: false,
    });
    expect(
      cardDesignOf({
        OGCARD_BG: '#5C2A3A',
        OGCARD_TEXT: '#fffcfa',
        OGCARD_LOGO: 'true',
      })
    ).toEqual({ background: '#5C2A3A', text: '#fffcfa', logo: true });
    // What is not a colour is not used.
    expect(
      cardDesignOf({ OGCARD_BG: 'red', OGCARD_TEXT: '', OGCARD_LOGO: 'yes' })
    ).toEqual(DEFAULT_CARD);
  });

  it('sets a long title smaller and breaks it by whole words', async () => {
    const { cardFontSize, wrapTitle } = await import('@/utils/socialCard');
    expect(cardFontSize('Contact')).toBe(48);
    expect(cardFontSize('Hair Restoration Systems')).toBe(44);
    expect(cardFontSize('x'.repeat(31))).toBe(40);
    expect(cardFontSize('x'.repeat(51))).toBe(32);
    // Ten units a character.
    const widthOf = (text: string) => text.length * 10;
    expect(
      wrapTitle('Hair loss solutions for kids and teens', 150, widthOf)
    ).toEqual(['Hair loss', 'solutions for', 'kids and teens']);
    expect(wrapTitle('Supercalifragilistic word', 100, widthOf)).toEqual([
      'Supercalifragilistic',
      'word',
    ]);
    expect(wrapTitle('  ', 100, widthOf)).toEqual([]);
  });
});
