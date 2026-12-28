import { describe, expect, it } from 'vitest';
import {
  canDo,
  coreSteps,
  firstAddress,
  isSettled,
  kindSteps,
  polishSteps,
  QUESTION_KINDS,
  shownKinds,
  withKind,
  validateFirstRun,
  type KindFacts,
} from '@/utils/setupSteps';
import {
  convertToBackendFormat,
  convertToLocalState,
} from '@/utils/api/brandHelpers';
import type {
  AdvancedConfigStatus,
  BrandConfig,
  FullContentMapItem,
} from '@/types/tractstack';

const brand = (more: Partial<BrandConfig> = {}) =>
  ({ TENANT_ID: 'default', HOME_SLUG: 'start', ...more }) as BrandConfig;
const item = (more: Partial<FullContentMapItem>) =>
  ({
    id: 'x',
    title: 'X',
    slug: 'x',
    type: 'Pane',
    ...more,
  }) as FullContentMapItem;
const page = (more: Partial<FullContentMapItem>) =>
  item({ type: 'StoryFragment', isPublished: true, ...more });

describe('the kinds shown', () => {
  it('are the ones chosen, in one order', () => {
    expect(
      shownKinds(brand({ STORYKEEPER_KINDS: ['store', 'video'] }))
    ).toEqual(['video', 'store']);
  });
  it('are none for a site that chose none, whatever is on', () => {
    expect(
      shownKinds(brand({ STORYKEEPER_KINDS: [], FEATURE_VIDEO: true }))
    ).toEqual([]);
  });
  it('are the features on for a site that was never asked', () => {
    expect(
      shownKinds(brand({ FEATURE_STORE: true, FEATURE_BOOKINGS: true }))
    ).toEqual(['bookings', 'store']);
    expect(shownKinds(brand())).toEqual([]);
  });
});

describe('the home page step', () => {
  const step = (more: Partial<FullContentMapItem>) =>
    coreSteps({
      brandConfig: brand(),
      contentMap: [
        page({ slug: 'start', title: 'Home', panes: ['p'], ...more }),
      ],
      homeSlug: 'start',
      homeHasMenu: false,
      domains: null,
    }).find((one) => one.key === 'page')!;
  it('is done only once the page is published', () => {
    expect(step({}).done).toBe(true);
    expect(step({ isPublished: false }).done).toBe(false);
    expect(step({ isPublished: false }).title).toContain('Publish it');
  });
  it('asks to write an empty page first', () => {
    expect(step({ isPublished: false, panes: [] }).title).toBe(
      'Write your home page'
    );
  });
});

describe('every step', () => {
  it('opens a form, or leads somewhere, never neither', () => {
    const steps = [
      ...coreSteps({
        brandConfig: brand(),
        contentMap: [],
        homeSlug: 'start',
        homeHasMenu: false,
        domains: null,
      }),
      ...polishSteps(brand()),
    ];
    for (const one of steps) expect(!!one.form || !!one.href).toBe(true);
  });
});

describe('a website and nothing more', () => {
  it('is the first of five answers, and needs only Tract Stack', () => {
    expect(QUESTION_KINDS.map((kind) => kind.label)).toEqual([
      'Website',
      'Video',
      'Booking',
      'YouTube',
      'Shop',
    ]);
    expect(QUESTION_KINDS[0].needs).toEqual(['Tract Stack']);
  });
  it('has no card, and is kept when a kind is added or taken off', () => {
    const chosen = brand({ STORYKEEPER_KINDS: ['website', 'video'] });
    expect(shownKinds(chosen)).toEqual(['video']);
    expect(withKind(chosen, 'store', true)).toEqual([
      'website',
      'video',
      'store',
    ]);
    expect(withKind(chosen, 'video', false)).toEqual(['website']);
  });
  it('is not put on a site that was never asked', () => {
    expect(withKind(brand({ FEATURE_STORE: true }), 'video', true)).toEqual([
      'store',
      'video',
    ]);
  });
});

describe('the setup answers and the forms that save the whole brand config', () => {
  it('are never sent by one, so it cannot change them', () => {
    for (const kinds of [undefined, [], ['video']]) {
      const sent = convertToBackendFormat(
        convertToLocalState(
          brand({ STORYKEEPER_KINDS: kinds, SETUP_SKIPPED: ['og'] })
        )
      );
      expect(sent).not.toHaveProperty('STORYKEEPER_KINDS');
      expect(sent).not.toHaveProperty('SETUP_SKIPPED');
    }
  });
});

describe('the core steps', () => {
  const steps = (more: Partial<Parameters<typeof coreSteps>[0]> = {}) =>
    coreSteps({
      brandConfig: brand(),
      contentMap: [],
      homeSlug: 'start',
      homeHasMenu: false,
      domains: null,
      ...more,
    });
  const get = (list: ReturnType<typeof steps>, key: string) =>
    list.find((step) => step.key === key)!;

  it('are all open on a new site, and lead to the real home page', () => {
    expect(steps().some((step) => step.done)).toBe(false);
    expect(steps().filter((step) => step.href.startsWith('/hello'))).toEqual(
      []
    );
    // Not to an empty page: that is one choice among others there.
    expect(get(steps(), 'page').href).toBe('/storykeep/start');
  });

  it('are done by what the site holds', () => {
    const done = steps({
      brandConfig: brand({
        LOGO: '/l.svg',
        SLOGAN: 's',
        FOOTER: 'f',
        SITE_URL: 'https://a.com',
        HAS_LLM: true,
      }),
      contentMap: [
        page({ slug: 'start', panes: ['p'], description: 'd' }),
        item({ type: 'Belief' }),
      ],
      homeHasMenu: true,
    });
    expect(done.filter((step) => !step.done)).toEqual([]);
    expect(
      get(steps({ brandConfig: brand({ SLOGAN: 's' }) }), 'words').done
    ).toBe(false);
  });

  it('ask for a menu first, then for it on the home page', () => {
    expect(get(steps(), 'menu').href).toContain('create-menu');
    expect(
      get(steps({ contentMap: [item({ type: 'Menu' })] }), 'menu').href
    ).toBe('/start/edit?menu');
  });

  it('are settled when set aside', () => {
    const step = get(steps(), 'drafting');
    expect(isSettled(step, [])).toBe(false);
    expect(isSettled(step, ['drafting'])).toBe(true);
  });

  it('say who can do them', () => {
    const key = get(steps(), 'drafting');
    expect([
      canDo(key, 'editor'),
      canDo(key, 'admin'),
      canDo(key, 'main'),
    ]).toEqual([false, false, true]);
    expect(canDo(get(steps(), 'page'), 'editor')).toBe(true);
  });

  it('have names of their own, that the server takes', () => {
    const all = [...steps(), ...polishSteps(brand())].map((step) => step.key);
    expect(new Set(all).size).toBe(all.length);
    for (const key of all) expect(key).toMatch(/^[a-z][a-zA-Z0-9.-]{0,40}$/);
  });
});

describe('the first screen', () => {
  it('starts with an address the server would take, or none', () => {
    expect(firstAddress('', 'https://a.com')).toBe('https://a.com');
    expect(firstAddress('', 'http://localhost:4321')).toBe(
      'http://localhost:4321'
    );
    expect(firstAddress('', 'http://192.168.1.5')).toBe('');
    expect(firstAddress('https://b.com', 'http://192.168.1.5')).toBe(
      'https://b.com'
    );
  });
  it('needs a name, and nothing else', () => {
    const state = {
      name: 'Mine',
      preset: 'Default',
      logo: '',
      address: '',
      staging: true,
    };
    expect(validateFirstRun(state)).toEqual({});
    expect(validateFirstRun({ ...state, name: ' ' })).toHaveProperty('name');
    expect(validateFirstRun({ ...state, name: 'a<b' })).toHaveProperty('name');
    expect(
      validateFirstRun({ ...state, address: 'http://a.com' })
    ).toHaveProperty('address');
  });
});

describe('the way to each kind', () => {
  const modules = {
    shopify: false,
    calendar: false,
    resend: false,
    bunny: false,
    aai: false,
    claude: false,
    openai: false,
    gemini: false,
    youtube: false,
  };
  const facts = (more: Partial<KindFacts> = {}): KindFacts => ({
    contentMap: [],
    features: { modules, features: [] },
    advanced: null,
    bunnyToFix: null,
    hasTranscript: false,
    hasMoment: false,
    videoPageIds: [],
    ...more,
  });
  const on = (id: 'video' | 'bookings' | 'youtube' | 'store', more = {}) => ({
    id,
    enabled: true,
    switchOn: true,
    prerequisites: [],
    missing: [],
    missingSettings: [],
    unusableWithout: [],
    ...more,
  });
  const allOn = {
    ...modules,
    shopify: true,
    calendar: true,
    resend: true,
    bunny: true,
    aai: true,
    youtube: true,
  };
  const advanced = {
    googleOauthClientIdSet: true,
    googleOauthClientSecretSet: true,
    shopifyStorefrontTokenSet: true,
    shopifyApiSecretSet: true,
    shopifyStoreDomainSet: true,
    shopifyAdminSlugSet: true,
    shopifyApiVersion: '2026-07',
    userSetupWebhooks: true,
  } as AdvancedConfigStatus;
  const kinds = ['video', 'bookings', 'youtube', 'store'] as const;

  it('starts with nothing done, and nothing done is claimed when nothing is known', () => {
    for (const kind of kinds)
      expect(
        kindSteps(kind, facts()).filter((step) => step.done),
        kind
      ).toEqual([]);
  });

  const full = (published: boolean) =>
    facts({
      features: { modules: allOn, features: kinds.map((id) => on(id)) },
      advanced,
      bunnyToFix: 0,
      hasTranscript: true,
      hasMoment: true,
      videoPageIds: ['talk'],
      contentMap: [
        ...['bunny-video', 'service', 'youtube-video', 'product'].map(
          (categorySlug) => item({ type: 'Resource', categorySlug })
        ),
        item({ id: 'a', codeHook: 'service-list' }),
        item({ id: 'b', codeHook: 'youtube-latest' }),
        item({ id: 'c', codeHook: 'shopify-product-grid' }),
        page({
          id: 'all',
          slug: 'all',
          panes: ['a', 'b', 'c'],
          isPublished: published,
        }),
        page({ id: 'talk', slug: 'talk', isPublished: published }),
      ],
    });

  it('ends with a published page', () => {
    for (const kind of kinds)
      expect(
        kindSteps(kind, full(true)).filter((step) => !step.done),
        kind
      ).toEqual([]);
  });

  it('is not finished by a draft, and leads to it', () => {
    for (const kind of kinds) {
      const open = kindSteps(kind, full(false)).filter((step) => !step.done);
      expect(open, kind).toHaveLength(1);
      expect(open[0].title).toContain('Publish it');
      expect(open[0].href).toBe(kind === 'video' ? '/talk/edit' : '/all/edit');
    }
  });

  it('opens again when a service is disconnected', () => {
    const lost = full(true);
    lost.features = {
      modules: { ...allOn, bunny: false },
      features: [on('video', { enabled: false })],
    };
    expect(
      kindSteps('video', lost)
        .filter((step) => !step.done)
        .map((step) => step.key)
    ).toEqual(['video.bunny', 'video.on']);
  });

  it('does not call Booking on while there is no time to book', () => {
    const closed = full(true);
    closed.features.features = [
      on('bookings', { unusableWithout: ['openingHours'] }),
    ];
    expect(
      kindSteps('bookings', closed).find((step) => step.key === 'bookings.on')!
        .done
    ).toBe(false);
  });

  it('shares the Google step between Booking and YouTube', () => {
    expect(kindSteps('bookings', facts())[0]).toEqual(
      kindSteps('youtube', facts())[0]
    );
  });
});
