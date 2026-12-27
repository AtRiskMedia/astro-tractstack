import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  pressPath,
  type PressLook,
  type PressPane,
  type PressView,
} from '@/utils/press/api';
import { readColour, stockPhrases, treeFaults } from '@/utils/press/checks';
import { brandColours } from '@/utils/press/look';
import {
  draftMessages,
  makeDraft,
  makeFixed,
  pageKey,
} from '@/utils/press/make';
import { isFinished, merged } from '@/utils/press/run';
import { listOptions } from '@/utils/press/make';
import {
  countWords,
  deckWords,
  moved,
  pagesOn,
  withCard,
  withPage,
} from '@/utils/press/cards';
import { fitsATab, initialOf } from '@/utils/siteImages';
import { dayStamp } from '@/utils/listBlocks';
import { LIST_BLOCKS } from '@/constants/listBlocks';
import type { PressDealt } from '@/utils/press/api';
import { paneHtml } from '@/utils/press/show';
import { unpack, type SiteFacts, type Suitcase } from '@/utils/press/unpack';
import { viewOfSuitcase } from '@/utils/press/bring';
import { limitWords, pressWords, startsAgain } from '@/utils/press/words';
import { getContrastRatio } from '@/utils/compositor/contrast';
import { transformLivePaneForSave } from '@/utils/etl';
import { compileCreativePane } from './helpers/tailwind';

const brief = {
  key: 'b1',
  topic: 'About wheels',
  notes: 'Wide',
  facts: [],
  pictures: [],
};

const planned = (more: Partial<PressPane> = {}): PressPane => ({
  key: '00-hero',
  kind: 'creative',
  heading: 'Wheels trued while you wait',
  visibleText: [],
  actions: [{ label: 'Races', href: '/races' }],
  pictures: ['p4'],
  background: '#ffffff',
  onDark: false,
  videoId: '',
  brief,
  draft: 'done',
  tries: 1,
  has: false,
  edited: false,
  ...more,
});

// The two requests a pane is made with: the styles, and the check of what is served.
beforeEach(() => {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (String(url).endsWith('/api/css')) {
      return Response.json({
        success: true,
        ...(await compileCreativePane(body.html, body.css)),
      });
    }
    return Response.json({ html: '', report: { items: [] }, tree: body.tree });
  });
});

const drawnWell = async () => [];

describe('a drafted section', () => {
  const reply = {
    vendor: 'claude',
    model: 'claude-sonnet-5-5',
    reply:
      '<section class="w-full bg-white"><div class="mx-auto px-6"><h2 class="text-3xl">Wheels trued while you wait</h2><p>Sam has a stand by the door.</p><img src="/static.jpg" alt="Sam"><a href="/races">Races</a><a href="https://elsewhere.example">Out</a></div></section>',
  };

  it('holds its own pictures and pages by name, and no strange link', async () => {
    const draft = await makeDraft(
      planned(),
      reply,
      { fontCss: '', phrases: ['learn more'] },
      drawnWell
    );
    const html = paneHtml('x', draft.made.pane.htmlAst, { p4: 'data:x' });
    expect(html).toContain('src="data:x"');
    expect(html).toContain('href="page:races"');
    expect(html).not.toContain('elsewhere.example');
    const records = Object.values(draft.made.pane.htmlAst.editableElements);
    expect(records.map((r: any) => r.src || r.href)).toEqual([
      'picture:p4',
      'page:races',
      '#',
    ]);
    expect(draft.weight).toBe(1);
    expect(draft.faults[0]).toContain('https://elsewhere.example');
    expect((draft.made.made as any)[0].step).toBe('first-draft');
  });

  it('is told what was wrong on its second try', () => {
    const { user } = draftMessages(brief, ['Use no <img>.']);
    expect(user).toContain('About wheels');
    expect(user).toContain('- Use no <img>.');
  });

  it('is looked at for pictures, words and stock phrases', () => {
    const tree = [
      {
        tag: 'section',
        children: [
          {
            tag: 'h2',
            children: [{ tag: 'text', text: 'Welcome to our shop' }],
          },
          {
            tag: 'p',
            children: [
              { tag: 'text', text: 'Ann says “we love to learn more here”.' },
            ],
          },
        ],
      },
    ];
    const phrases = ['welcome to', 'learn more'];
    expect(stockPhrases(tree, phrases)).toEqual(['welcome to']);
    expect(treeFaults(tree, { pictures: 1, hrefs: [], phrases }).length).toBe(
      2
    );
    expect(
      treeFaults([{ tag: 'section' }], { pictures: 0, hrefs: [], phrases })
    ).toEqual(['The section has no words. Write its copy.']);
    expect(readColour('rgba(1, 2, 3, 0.5)')).toEqual({
      r: 1,
      g: 2,
      b: 3,
      a: 0.5,
    });
    expect(readColour('oklch(1 0 0)')).toBeNull();
  });
});

describe('a build as it is followed', () => {
  const view = (panes: PressPane[]): PressView =>
    ({ whole: true, pages: [{ slug: '/', panes }], held: [] }) as any;

  it('keeps the panes the backend left out', () => {
    const made = {
      brief: 'b1',
      kind: 'creative',
      pane: {},
      edited: false,
    } as const;
    const before = view([planned({ has: true, made })]);
    const next = merged(view([planned({ has: true })]), before);
    expect(next.pages[0].panes[0].made).toBe(made);
    expect(isFinished(next)).toBe(true);
    const again = merged(view([planned({ has: false })]), before);
    expect(again.pages[0].panes[0].made).toBeUndefined();
    expect(isFinished(again)).toBe(false);
  });

  it('is not finished while its paths are being written', () => {
    const at = (paths: string, held: Partial<PressPane>[], who = 'done') =>
      isFinished({
        ...view([planned({ has: true })]),
        candidate: true,
        steps: { who: { state: who }, paths: { state: paths } },
        held: held.map((pane) => planned(pane)),
      } as any);
    expect(at('', [])).toBe(false);
    expect(at('running', [])).toBe(false);
    expect(at('done', [{ has: true }, { has: false }])).toBe(false);
    expect(at('done', [{ has: true }, { has: true }])).toBe(true);
    // What failed is said, and holds nothing up.
    expect(at('done', [{ has: true }, { has: false, draft: 'failed' }])).toBe(
      true
    );
    expect(at('failed', [])).toBe(true);
    expect(at('done', [], 'running')).toBe(false);
  });
});

const LOOK: PressLook = {
  idea: 'wheels',
  palette: {
    ink: '#141414',
    paper: '#f4ead8',
    accent: '#ffb000',
    second: '#c7401b',
    quiet: '#e7dcc6',
  },
  bands: [],
  fonts: 'anton-epilogue',
  rules: [],
};

const creative = (href: string) => ({
  htmlAst: {
    css: '',
    viewportCss: { xs: '', md: '', xl: '' },
    tree: [
      {
        tag: 'section',
        id: '01JAAAAAAAAAAAAAAAAAAAAAA1',
        children: [
          {
            tag: 'img',
            id: '01JAAAAAAAAAAAAAAAAAAAAAA2',
            attrs: { src: 'picture:p4', alt: 'Sam' },
          },
          {
            tag: 'a',
            id: '01JAAAAAAAAAAAAAAAAAAAAAA3',
            attrs: { href },
            children: [{ tag: 'text', text: 'Go' }],
          },
        ],
      },
    ],
    editableElements: {
      '01JAAAAAAAAAAAAAAAAAAAAAA2': {
        astId: '01JAAAAAAAAAAAAAAAAAAAAAA2',
        tagName: 'img',
        src: 'picture:p4',
      },
      '01JAAAAAAAAAAAAAAAAAAAAAA3': {
        astId: '01JAAAAAAAAAAAAAAAAAAAAAA3',
        tagName: 'a',
        href,
      },
    },
  },
});

const suitcase = (): Suitcase => ({
  format: 'tractstack-suitcase',
  version: 1,
  made: { at: '', in: 'site', release: '' },
  source: { kind: 'website', address: '' },
  site: { name: 'Bikes', language: 'en', fonts: '', logo: '' },
  look: LOOK,
  menu: [
    { label: 'Home', to: 'page:home' },
    { label: 'Races', to: 'page:races' },
  ],
  questions: [
    {
      key: 'why',
      question: 'What brings you here?',
      answers: ['I ride', 'I race'],
    },
  ],
  pages: [
    {
      key: 'home',
      home: true,
      title: 'Bikes',
      slug: 'bikes',
      description: 'Repairs',
      panes: [
        {
          key: 'a',
          title: 'A',
          kind: 'creative',
          pane: creative('page:races'),
          brief,
          made: [{ step: 'first-draft' }],
          edited: false,
        },
        {
          key: 'q',
          title: 'Q',
          kind: 'question',
          pane: { question: 'why', background: '#f4ead8' },
          edited: false,
        },
        {
          key: 'b',
          title: 'B',
          kind: 'creative',
          pane: creative('page:home'),
          for: [{ question: 'why', answer: 'I race' }],
          edited: false,
        },
        {
          key: 'c',
          title: 'C',
          kind: 'block',
          pane: { name: 'mailing-list', options: '{"title":"Join"}' },
          edited: false,
        },
        {
          key: 'd',
          title: 'D',
          kind: 'block',
          pane: { name: 'contact-form', options: '{}' },
          edited: false,
        },
        {
          key: 'e',
          title: 'E',
          kind: 'standard',
          pane: makeFixed(
            planned({
              kind: 'video',
              videoId: 'abcdefghijk',
              heading: 'A | film',
            })
          ).pane,
          edited: false,
        },
      ],
    },
    {
      key: 'races',
      home: false,
      title: 'Races',
      slug: 'races',
      description: '',
      panes: [
        {
          key: 'a',
          title: 'A',
          kind: 'creative',
          pane: creative('page:gone'),
          edited: false,
        },
      ],
    },
  ],
  pictures: [
    {
      id: 'p4',
      type: 'image/webp',
      width: 1,
      height: 1,
      alt: '',
      data: 'QUJD',
    },
  ],
});

const site = (more: Partial<SiteFacts> = {}): SiteFacts => ({
  takenSlugs: ['hello', 'races'],
  beliefs: [],
  emptyHome: { id: 'home-id', slug: 'hello', tractStackId: 'ts' },
  blocks: ['mailing-list'],
  categories: {},
  hasMenu: false,
  ...more,
});

describe('unpacking a suitcase', () => {
  const panesOf = (unpacked: ReturnType<typeof unpack>, page: number) => {
    const nodes = unpacked.ctx.allNodes.get();
    return (nodes.get(unpacked.pages[page].id) as any).paneIds.map(
      (id: string) => nodes.get(id) as any
    );
  };

  it('makes the pages, with everything pointing where it should', () => {
    const made = unpack(suitcase(), site());
    expect(made.pages).toEqual([
      { id: 'home-id', slug: 'hello', title: 'Bikes', home: true },
      { id: made.pages[1].id, slug: 'races-1', title: 'Races', home: false },
    ]);
    const panes = panesOf(made, 0);
    expect(panes).toHaveLength(5);
    expect(made.left).toEqual(['contact-form']);
    const [first, , held, list, film] = panes;
    const text = JSON.stringify(first.htmlAst);
    expect(text).toContain('/races-1');
    expect(text).toContain('data:image/webp;base64,QUJD');
    expect(text).not.toContain('01JAAAAAAAAAAAAAAAAAAAAAA');
    expect(Object.keys(first.htmlAst.editableElements)).toEqual(
      first.htmlAst.tree[0].children.map((node: any) => node.id)
    );
    expect(first.metaChanged).toEqual(['made', 'brief']);
    expect(held.heldBeliefs).toEqual({ WhatBringsYouHere: ['I race'] });
    expect(JSON.stringify(held.htmlAst)).toContain('"href":"/"');
    expect(list.codeHookTarget).toBe('mailing-list');
    const saved = JSON.stringify(transformLivePaneForSave(made.ctx, film.id));
    expect(saved).toContain('youtube(abcdefghijk|A  film)');
    const question = JSON.stringify(
      transformLivePaneForSave(made.ctx, panes[1].id)
    );
    expect(question).toContain(
      'identifyAs(WhatBringsYouHere|I ride,I race|What brings you here?)'
    );
    expect(JSON.stringify(panesOf(made, 1)[0].htmlAst)).toContain('"href":"#"');
    expect(made.menu!.menuLinks.map((link) => link.actionLisp)).toEqual([
      '(goto (home))',
      '(goto (storyFragment races-1))',
    ]);
    const page = made.ctx.allNodes.get().get('home-id') as any;
    expect(page.meta.look).toEqual(LOOK);
    expect(page.metaChanged).toEqual(['look']);
    expect(page.tractStackId).toBe('ts');
    expect(made.descriptions['home-id']).toBe('Repairs');
  });

  it('gives a second set of pages new ids and addresses', () => {
    const one = unpack(suitcase(), site({ emptyHome: null }));
    const two = unpack(
      suitcase(),
      site({
        emptyHome: null,
        takenSlugs: ['hello', 'races', ...one.pages.map((page) => page.slug)],
      })
    );
    const ids = [one, two].flatMap((made) => [
      ...made.ctx.allNodes.get().keys(),
    ]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(two.pages.map((page) => page.slug)).toEqual(['bikes-1', 'races-2']);
    expect(two.pages.every((page) => !page.home)).toBe(true);
  });

  it("uses the site's own question when it asks the same", () => {
    const belief = {
      id: 'b',
      title: 'what brings you here? ',
      slug: 'Why',
      scale: 'custom',
      customValues: ['i race', 'I look'],
    };
    const made = unpack(
      suitcase(),
      site({ beliefs: [belief], hasMenu: true, menuId: 'm' })
    );
    expect(made.questions).toEqual([
      {
        belief: { ...belief, customValues: ['i race', 'I look', 'I ride'] },
        isNew: false,
        changed: true,
      },
    ]);
    expect(panesOf(made, 0)[2].heldBeliefs).toEqual({ Why: ['i race'] });
    expect(made.menu).toBeNull();
    expect((made.ctx.allNodes.get().get('home-id') as any).menuId).toBe('m');
  });

  it('stands a new question beside one that asks something else', () => {
    const made = unpack(
      suitcase(),
      site({
        beliefs: [
          {
            id: 'b',
            title: 'Another',
            slug: 'whatbringsyouhere',
            scale: 'custom',
            customValues: ['x'],
          },
        ],
      })
    );
    expect(made.questions[0].isNew).toBe(true);
    expect(made.questions[0].belief.slug).toBe('WhatBringsYouHereB');
  });

  it('is shown before it is saved', () => {
    const view = viewOfSuitcase(suitcase(), {
      source: { kind: 'suitcase' },
    } as any);
    expect(view.pages[0].panes.map((pane) => pane.kind)).toEqual([
      'creative',
      'mailing-list',
      'contact-form',
      'video',
    ]);
    expect(view.held.map((pane) => pane.answer)).toEqual(['I race']);
    expect(view.question).toBe('What brings you here?');
  });
});

describe('the look as brand colours', () => {
  it('fills the eight roles so that text can be read', () => {
    for (const palette of [
      LOOK.palette,
      {
        ink: '#ffffff',
        paper: '#000000',
        accent: '#ffff00',
        second: '#eeeeee',
        quiet: '#333333',
      },
      {
        ink: '#777777',
        paper: '#888888',
        accent: '#777777',
        second: '#777777',
        quiet: '#777777',
      },
    ]) {
      const colours = brandColours(palette)!;
      expect(colours).toHaveLength(8);
      expect(colours.every((colour) => /^[0-9a-f]{6}$/.test(colour))).toBe(
        true
      );
      const [dark, light, , , deep, , , off] = colours;
      expect(getContrastRatio(dark, light)).toBeGreaterThan(7);
      expect(getContrastRatio(dark, off)).toBeGreaterThan(7);
      expect(getContrastRatio(deep, light)).toBeGreaterThan(4.5);
    }
    expect(brandColours({ ...LOOK.palette, ink: 'black' })).toBeNull();
  });
});

describe('what is asked and said', () => {
  it('asks only for what it may', () => {
    expect(pressPath('draft', { id: 'b1', part: '00-hero' })).toEqual({
      method: 'POST',
      path: '/api/v1/builds/b1/panes/00-hero/draft',
    });
    expect(pressPath('view', { id: 'b1', since: 4 })!.path).toBe(
      '/api/v1/builds/b1?since=4'
    );
    for (const [call, parts] of [
      ['view', {}],
      ['view', { id: '../../config/brand' }],
      ['keep', { id: 'b1', part: 'a/b' }],
      ['bring', {}],
      ['toString', {}],
    ] as const) {
      expect(pressPath(call, parts as any)).toBeNull();
    }
  });

  it('has words for every refusal', () => {
    expect(pressWords('read:refused')).toContain('Paste your words');
    expect(pressWords('llm:credit:claude')).not.toContain('llm:');
    expect(pressWords('limit:changes')).toContain('edit everything by hand');
    expect(pressWords('Any other words')).toBe('Any other words');
  });

  it('gives the hour a limit ends in the time of who reads it', () => {
    const now = new Date(2026, 6, 1, 20, 0);
    expect(startsAgain(new Date(2026, 6, 2, 0, 0).toISOString(), now)).toBe(
      'at midnight'
    );
    expect(startsAgain(new Date(2026, 6, 1, 21, 0).toISOString(), now)).toMatch(
      /^at 9:00.* today, your time$/
    );
    expect(startsAgain(new Date(2026, 6, 2, 6, 0).toISOString(), now)).toMatch(
      /tomorrow, your time$/
    );
    expect(
      limitWords('day', new Date(2026, 6, 2, 0, 0).toISOString(), now)
    ).toContain('at midnight.');
  });

  it('names a page by its slug', () => {
    expect([pageKey('/'), pageKey('/races'), pageKey('')]).toEqual([
      'home',
      'races',
      'home',
    ]);
  });
});

describe('the lists of a suitcase', () => {
  const kit = (): Suitcase =>
    ({
      format: 'tractstack-suitcase',
      version: 1,
      site: { name: 'A', language: 'en', fonts: '', logo: '' },
      menu: [],
      pictures: [{ id: 'p1', type: 'image/webp', data: 'QUJD' }],
      lists: {
        people: [
          {
            key: 'sam-lee',
            title: 'Sam Lee',
            role: 'Mechanic',
            text: 'Trues wheels.',
            picture: 'picture:p1',
            weight: 10,
          },
          { key: 'ada', title: 'Ada', weight: 20 },
        ],
        news: [],
        events: [
          {
            key: 'race',
            title: 'Race',
            date: '2027-03-07',
            when: 'March 7, 2027',
            weight: 10,
          },
        ],
        questions: [
          { key: 'why', title: 'Why?', text: 'Because.', weight: 10 },
        ],
      },
      pages: [
        {
          key: 'home',
          home: true,
          title: 'Home',
          slug: 'a',
          description: '',
          panes: [
            {
              key: 'a',
              title: '',
              kind: 'block',
              edited: false,
              pane: {
                name: 'people-list',
                options:
                  '{"category":"people","slugs":"ada,gone","band":"dark"}',
              },
            },
            {
              key: 'b',
              title: '',
              kind: 'block',
              edited: false,
              pane: { name: 'events-list', options: '{}' },
            },
          ],
        },
        {
          key: 'first',
          home: false,
          title: 'We won',
          slug: 'first',
          description: 'D',
          panes: [],
          topic: 'news',
          published: '2026-11-25',
          article: { text: 'One.\n\nTwo.', picture: 'picture:p1' },
        },
      ],
    }) as any;
  const all = ['people-list', 'news-list', 'events-list', 'questions-list'];

  it('become resources with slugs of their own', () => {
    const made = unpack(
      kit(),
      site({ blocks: all, takenSlugs: ['people-ada'] })
    );
    expect(made.categories.map((c) => c.name)).toEqual([
      'people',
      'news',
      'events',
      'questions',
    ]);
    const [sam, ada, race, why] = made.resources;
    expect(sam).toMatchObject({
      slug: 'people-sam-lee',
      categorySlug: 'people',
      optionsPayload: {
        role: 'Mechanic',
        weight: 10,
        photo: 'data:image/webp;base64,QUJD',
      },
    });
    expect(ada.slug).not.toBe('people-ada');
    expect(race.optionsPayload).toEqual({ date: dayStamp('2027-03-07') });
    expect(why.optionsPayload).toEqual({ answer: 'Because.', weight: 10 });
    const nodes = made.ctx.allNodes.get();
    const home = nodes.get(made.pages[0].id) as any;
    const options = JSON.parse(
      (nodes.get(home.paneIds[0]) as any).codeHookPayload.options
    );
    expect(options).toEqual({
      category: 'people',
      slugs: ada.slug,
      band: 'dark',
    });
  });

  it('leave a category of the site as it is', () => {
    const own = { people: { attack: { type: 'string', optional: true } } };
    const made = unpack(kit(), site({ blocks: all, categories: own }));
    expect(made.categories[0]).toEqual({
      hook: 'people-list',
      name: 'people-2',
    });
    expect(made.resources[0].categorySlug).toBe('people-2');
    const same = unpack(
      kit(),
      site({
        blocks: all,
        categories: { people: LIST_BLOCKS['people-list'].fields },
      })
    );
    expect(same.categories.map((c) => c.name)).not.toContain('people');
  });

  it('are left out where the site has no such block', () => {
    const made = unpack(kit(), site({ blocks: ['events-list'] }));
    expect(made.left).toEqual(['people-list']);
    expect(made.resources.map((r) => r.categorySlug)).toEqual(['events']);
  });

  it('make a page of an article, on the day it was published', () => {
    const made = unpack(kit(), site({ blocks: all }));
    const id = made.pages[1].id;
    const nodes = made.ctx.allNodes.get();
    const page = nodes.get(id) as any;
    expect(new Date(page.created).toISOString().slice(0, 10)).toBe(
      '2026-11-25'
    );
    expect(made.topics[id]).toEqual(['news']);
    expect(made.shares[id]).toContain('data:image/webp');
    const text = JSON.stringify(
      (nodes.get(page.paneIds[0]) as any).htmlAst.tree
    );
    for (const words of ['We won', 'November 25, 2026', 'One.', 'Two.'])
      expect(text).toContain(words);
  });
});

describe('the cards', () => {
  const page = (key: string, on = true) => ({
    key,
    name: key,
    slug: key,
    what: '',
    on,
  });
  const deck = (): PressDealt[] => [
    { recipe: 'home', on: true, why: '', pages: [page('home')] },
    { recipe: 'paths', on: true, why: '', pages: [], count: 2 },
    {
      recipe: 'services',
      on: true,
      why: '',
      pages: ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => page(k)),
    },
    { recipe: 'work', on: false, why: '', pages: [page('work')] },
    { recipe: 'people', on: true, why: '', pages: [page('people')], count: 13 },
    { recipe: 'story', on: true, why: '', pages: [page('story')] },
  ];

  it('are counted in cards and pages', () => {
    expect(deckWords(deck())).toBe('5 cards, 9 pages.');
    expect(deckWords([deck()[0]])).toBe('One card, one page.');
    expect(countWords(deck()[4])).toBe('13 people');
  });

  it('hold ten pages and no more', () => {
    let cards = withCard(deck(), 'work', true);
    expect(pagesOn(cards)).toBe(10);
    cards = withCard(withCard(cards, 'services', false), 'services', true);
    expect(pagesOn(cards)).toBe(10);
    cards = withCard(cards, 'home', false);
    expect(cards[0].on).toBe(true);
    // Its last page takes the card with it.
    cards = withPage(cards, 'story', 'story', { on: false });
    expect(cards[5].on).toBe(false);
  });

  it('change places with the next one that is on, and Home stays first', () => {
    const order = (cards: PressDealt[]) => cards.map((c) => c.recipe).join(' ');
    expect(order(moved(deck(), 'people', -1))).toBe(
      'home paths people services work story'
    );
    expect(order(moved(deck(), 'paths', -1))).toBe(order(deck()));
    expect(order(moved(deck(), 'story', 1))).toBe(order(deck()));
  });
});

describe('a list in a draft', () => {
  const pane = {
    heading: 'Come along',
    block: { layout: 'next', band: 'dark', limit: 3, only: ['race'] },
  };
  it('is made without a model, and looks back when nothing is coming', () => {
    const lists = {
      events: [{ key: 'race', title: 'Race', date: '2026-01-01' }],
    } as any;
    const options = JSON.parse(
      listOptions(pane, 'events', { lists }, '2026-12-26')
    );
    expect(options).toMatchObject({
      title: 'Come along',
      layout: 'next',
      band: 'dark',
      limit: '3',
      slugs: 'race',
      when: 'past',
    });
    lists.events.push({ key: 'weekly', title: 'Weekly', when: 'Every Sunday' });
    expect(
      JSON.parse(listOptions(pane, 'events', { lists }, '2026-12-26')).when
    ).toBeUndefined();
  });
});

describe('the small pictures of a site', () => {
  it('use a logo that can be read on a tab, and a letter otherwise', () => {
    expect(fitsATab(200, 200)).toBe(true);
    expect(fitsATab(220, 480)).toBe(true);
    expect(fitsATab(600, 100)).toBe(false);
    expect(initialOf('“Élan” theatre')).toBe('É');
    expect(initialOf('…')).toBe('');
  });
});
