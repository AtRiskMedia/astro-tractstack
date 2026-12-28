import type {
  FeaturesState,
  FeatureId,
  ModuleId,
} from '@/utils/api/featuresConfig';
import type {
  AdvancedConfigStatus,
  BrandConfig,
  DomainsState,
  FullContentMapItem,
} from '@/types/tractstack';
import type { FieldErrors } from '@/hooks/useFormState';
import { wantedStep, withWantedStep } from '@/utils/domainNames';
import { STARTER_PRICE } from '@/utils/hosted';

// What Your StoryKeep lists, worked out from the site as plain functions. A step is
// done when the site says so; nobody ticks it. "Not for me" is the one thing kept.

// The forms a step can open where it stands: a section of Branding, or of Advanced.
export type BrandingForm = 'site' | 'assets' | 'seo' | 'socials';
export type AdvancedForm = ModuleId | 'google' | 'capabilities';
export type SetupForm = BrandingForm | AdvancedForm;

const BRANDING_FORMS: string[] = ['site', 'assets', 'seo', 'socials'];

export const isAdvancedForm = (form: SetupForm): form is AdvancedForm =>
  !BRANDING_FORMS.includes(form);

// The least role that can do a step.
export type StepRole = 'main' | 'admin' | 'editor';

export interface SetupStep {
  // The name kept in SETUP_SKIPPED when the step is set aside.
  key: string;
  title: string;
  detail: string;
  button: string;
  // Where the step is done: a form opened over the page, or else an address.
  form?: SetupForm;
  href: string;
  who: StepRole;
  done: boolean;
  // The button makes this kind's first page, and href is not used.
  make?: FeatureId;
  // Why the button cannot be used yet.
  blocked?: string;
}

// The two warnings about the site-wide description and social image, said the
// same way wherever they are shown (here and on the Search & Share screen).
export const SITE_SEO_WARNINGS = {
  description: 'Write a description for social media previews.',
  image: 'Upload an image for social media sharing previews.',
};

// The kinds of story a site can keep. Each is a feature of the site; the server's
// registry says what it needs and whether it is on.
export interface StoryKind<Id extends string = FeatureId> {
  id: Id;
  label: string;
  line: string;
  // The outside services its way to the finish line goes through, and what adds to it.
  needs: string[];
  optional: string[];
  // What is true once every step of its path is done.
  finish: string;
}

export const STORY_KINDS: StoryKind[] = [
  {
    id: 'video',
    label: 'Video',
    line: 'A video funnel: from your talk to a page built around its best moments.',
    needs: ['Bunny Stream', 'AssemblyAI'],
    optional: [],
    finish: 'Your first talk is a page',
  },
  {
    id: 'bookings',
    label: 'Booking',
    line: 'A booking funnel: from first visit to a time in your calendar.',
    needs: ['Google Calendar', 'Resend'],
    optional: ['Google Meet', 'Shopify'],
    finish: 'Someone can book you',
  },
  {
    id: 'youtube',
    label: 'YouTube',
    line: 'A channel funnel: from your YouTube videos to your own site.',
    needs: ['YouTube channel'],
    optional: [],
    finish: 'Your channel is on your site',
  },
  {
    id: 'store',
    label: 'Shop',
    line: 'A sales funnel: from first visit to checkout.',
    needs: ['Shopify'],
    optional: [],
    finish: 'Your first product is for sale',
  },
];

// A website and nothing more. It is no feature: nothing is connected or switched on, and
// its way is the list every site has, so it has no card of its own.
export const WEBSITE_KIND: StoryKind<'website'> = {
  id: 'website',
  label: 'Website',
  line: 'A website funnel: build-your-own.',
  needs: ['Tract Stack'],
  optional: [],
  finish: 'Your site is open',
};

// What a new site is asked to choose from.
export const QUESTION_KINDS: StoryKind<FeatureId | 'website'>[] = [
  WEBSITE_KIND,
  ...STORY_KINDS,
];

// The answer to "What kind of story are you keeping?", kept in this browser between the
// two first screens.
const KINDS_ANSWER = 'storykeep-story-kinds';

export function keepStoryKinds(kinds: string[]): void {
  sessionStorage.setItem(KINDS_ANSWER, JSON.stringify(kinds));
}

export function storyKindsAnswer(): string[] | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KINDS_ANSWER) || 'null');
    return Array.isArray(kept) && kept.length > 0 ? kept.map(String) : null;
  } catch {
    return null;
  }
}

const FEATURE_FLAGS: Record<FeatureId, keyof BrandConfig> = {
  video: 'FEATURE_VIDEO',
  bookings: 'FEATURE_BOOKINGS',
  youtube: 'FEATURE_YOUTUBE',
  store: 'FEATURE_STORE',
};

// The kinds to show cards for. A site that was never asked (it was set up before the
// question existed) shows the features it has on.
export function shownKinds(brandConfig: BrandConfig): FeatureId[] {
  const chosen = brandConfig.STORYKEEPER_KINDS;
  return STORY_KINDS.map((kind) => kind.id).filter((id) =>
    chosen ? chosen.includes(id) : brandConfig[FEATURE_FLAGS[id]] === true
  );
}

// The stored answer with a kind added or taken off. It starts from the kinds shown on a
// site that was never asked, and keeps what has no card (a website).
export function withKind(
  brandConfig: BrandConfig,
  kind: FeatureId,
  keep: boolean
): string[] {
  const chosen = brandConfig.STORYKEEPER_KINDS ?? shownKinds(brandConfig);
  const others = chosen.filter((id) => id !== kind);
  return keep ? [...others, kind] : others;
}

const ROLE_RANK: Record<StepRole, number> = { editor: 0, admin: 1, main: 2 };

export function canDo(step: SetupStep, role: StepRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[step.who];
}

// Who to ask, for a person who cannot do the step.
export function whoDoes(step: SetupStep): string {
  return step.who === 'main'
    ? 'Your main admin does this.'
    : 'An admin does this.';
}

export function isSettled(step: SetupStep, skipped: string[]): boolean {
  return step.done || skipped.includes(step.key);
}

// The address the first screen starts with: the stored one, else the one the browser is
// at when the server would take it (https, or http on this computer), else none.
export function firstAddress(
  stored: string | undefined,
  origin: string
): string {
  if (stored?.trim()) return stored.trim();
  try {
    const { protocol, hostname } = new URL(origin);
    const local = hostname === 'localhost' || hostname === '127.0.0.1';
    return protocol === 'https:' || (protocol === 'http:' && local)
      ? origin
      : '';
  } catch {
    return '';
  }
}

// The first screen of a new site.
export interface FirstRunState {
  name: string;
  preset: string;
  // A picture just chosen, as a data address.
  logo: string;
  address: string;
  // The rest is asked only when a draft suggests it.
  slogan?: string;
  footer?: string;
  description?: string;
  // Kept out of search engines while it is being built.
  staging: boolean;
}

export function validateFirstRun(state: FirstRunState): FieldErrors {
  const errors: FieldErrors = {};
  if (!state.name.trim()) {
    errors.name = 'Give your site a name';
  } else if (/[<>\r\n]/.test(state.name)) {
    // The name is also who the site's emails are from.
    errors.name = 'The name cannot hold < or >';
  }
  const address = state.address.trim();
  if (address && firstAddress('', address) === '') {
    errors.address = 'It must start with https://, like https://example.com';
  }
  return errors;
}

export interface CoreFacts {
  brandConfig: BrandConfig;
  contentMap: FullContentMapItem[];
  homeSlug: string;
  homeHasMenu: boolean;
  domains: DomainsState | null;
}

// What every site needs, in order.
export function coreSteps({
  brandConfig,
  contentMap,
  homeSlug,
  homeHasMenu,
  domains,
}: CoreFacts): SetupStep[] {
  const home = contentMap.find(
    (item) => item.type === 'StoryFragment' && item.slug === homeSlug
  );
  const homeWritten = !!home?.title?.trim() && !!home.panes?.length;
  const editHome = `/${homeSlug}/edit`;
  const anyMenu = contentMap.some((item) => item.type === 'Menu');
  const steps: SetupStep[] = [
    {
      key: 'logo',
      title: 'Add your logo',
      detail: 'It is shown at the top of every page.',
      button: 'Upload Logo',
      form: 'assets',
      href: '',
      who: 'editor',
      done: !!brandConfig.LOGO,
    },
    {
      key: 'words',
      title: 'Write your slogan and footer',
      detail: 'A line about your site, and the line at the foot of every page.',
      button: 'Write Them',
      form: 'site',
      href: '',
      who: 'editor',
      done: !!brandConfig.SLOGAN?.trim() && !!brandConfig.FOOTER?.trim(),
    },
    {
      key: 'address',
      title: "Set your site's address",
      detail: 'Search engines and shared links use it.',
      button: 'Set Address',
      form: 'site',
      href: '',
      who: 'main',
      done: !!brandConfig.SITE_URL?.trim(),
    },
    {
      key: 'drafting',
      title: 'Turn on drafting help',
      detail:
        'Describe a section and get a draft to edit. It needs an account with Claude, ChatGPT, Gemini or AssemblyAI.',
      button: 'Add a Key',
      form: 'claude',
      href: '',
      who: 'main',
      done: brandConfig.HAS_LLM === true,
    },
    {
      key: 'page',
      title: homeWritten
        ? 'Your home page is ready. Publish it'
        : 'Write your home page',
      detail:
        'Until it is published, visitors see that the site is being set up.',
      button: homeWritten ? 'Open Home Page' : 'Start From What I Have',
      // Nobody has to begin with an empty page: that is one choice there.
      href: homeWritten ? editHome : '/storykeep/start',
      who: 'editor',
      done: homeWritten && home?.isPublished !== false,
    },
    {
      key: 'menu',
      title: anyMenu ? 'Put your menu on the home page' : 'Make a menu',
      detail: 'A menu helps visitors find their way.',
      button: anyMenu ? 'Add Menu to Home Page' : 'Create a Menu',
      href: anyMenu ? `${editHome}?menu` : '/storykeep/pages?create-menu',
      who: 'editor',
      done: homeHasMenu,
    },
    {
      key: 'description',
      title: 'Describe your home page',
      detail: 'Search results show the description.',
      button: 'Describe Home Page',
      href: `${editHome}?seo`,
      who: 'editor',
      done: !!home?.description?.trim(),
    },
    {
      key: 'visitors',
      title: 'Speak to different visitors',
      detail:
        'Ask your visitors a question, and show each of them the section meant for them.',
      button: 'Ask a Question',
      href: '/storykeep?ask',
      who: 'editor',
      done: contentMap.some((item) => item.type === 'Belief'),
    },
  ];
  const wanted = wantedStep(domains);
  return withWantedStep<SetupStep>(
    steps,
    wanted
      ? {
          key: 'wantedDomain',
          title: wanted.message,
          detail: 'It is the domain named in your order.',
          button: wanted.buttonText,
          href: wanted.href,
          who: 'main',
          done: false,
          ...(domains?.needsStarter && {
            blocked: `Your own domain comes with Starter, ${STARTER_PRICE}.`,
          }),
        }
      : null
  );
}

// What can wait: how the site looks when it is shared, and its small pictures.
export function polishSteps(brandConfig: BrandConfig): SetupStep[] {
  const step = (
    key: string,
    title: string,
    detail: string,
    button: string,
    section: 'assets' | 'seo' | 'socials',
    value: string | undefined
  ): SetupStep => ({
    key,
    title,
    detail,
    button,
    form: section,
    href: '',
    who: 'editor',
    done: !!value?.trim(),
  });
  return [
    step(
      'wordmark',
      'Add a wordmark',
      'Your name as a picture, beside the logo.',
      'Upload Wordmark',
      'assets',
      brandConfig.WORDMARK
    ),
    step(
      'favicon',
      'Add a favicon',
      'The small picture on a browser tab.',
      'Upload Favicon',
      'assets',
      brandConfig.FAVICON
    ),
    step(
      'ogtitle',
      'Set the title of shared links',
      'Shown when someone shares your site.',
      'Add Title',
      'seo',
      brandConfig.OGTITLE
    ),
    step(
      'ogauthor',
      'Name the author of shared links',
      'Shown when someone shares your site.',
      'Add Author',
      'seo',
      brandConfig.OGAUTHOR
    ),
    step(
      'ogdesc',
      'Describe your site',
      SITE_SEO_WARNINGS.description,
      'Add Description',
      'seo',
      brandConfig.OGDESC
    ),
    step(
      'og',
      'Add a picture for shared links',
      SITE_SEO_WARNINGS.image,
      'Upload Image',
      'seo',
      brandConfig.OG
    ),
    step(
      'oglogo',
      'Add a logo for shared links',
      'A logo for social media previews.',
      'Upload Logo',
      'assets',
      brandConfig.OGLOGO
    ),
    step(
      'socials',
      'Link your social accounts',
      'Shown at the foot of every page.',
      'Add Social Links',
      'socials',
      brandConfig.SOCIALS
    ),
  ];
}

// What the kinds' paths read besides the content map.
export interface KindFacts {
  contentMap: FullContentMapItem[];
  features: FeaturesState;
  advanced: AdvancedConfigStatus | null;
  // How many settings of the Bunny library still need changing; null when it was
  // not read (Bunny is not connected, or the person may not see it).
  bunnyToFix: number | null;
  // A video has a transcript; one of them has a marked moment.
  hasTranscript: boolean;
  hasMoment: boolean;
  // The pages made from videos.
  videoPageIds: string[];
}

// Whether a page of the site holds one of these ready-made blocks: published, only
// made, or not at all.
export function pageWithBlock(
  contentMap: FullContentMapItem[],
  blocks: string[]
): { state: 'none' | 'draft' | 'published'; slug: string } {
  const holding = new Set(
    contentMap
      .filter(
        (item) => item.type === 'Pane' && blocks.includes(item.codeHook ?? '')
      )
      .map((item) => item.id)
  );
  return bestPage(
    contentMap.filter((item) => item.panes?.some((id) => holding.has(id)))
  );
}

function bestPage(pages: FullContentMapItem[]): {
  state: 'none' | 'draft' | 'published';
  slug: string;
} {
  const live = pages.find((page) => page.isPublished !== false);
  if (live) return { state: 'published', slug: live.slug };
  return pages[0]
    ? { state: 'draft', slug: pages[0].slug }
    : { state: 'none', slug: '' };
}

// The last step of a path: a page, then published. A draft does not finish it.
function pageStep(
  kind: FeatureId,
  page: ReturnType<typeof bestPage>,
  make: {
    title: string;
    detail: string;
    button: string;
    // A screen that makes the page; without one the button makes it.
    href?: string;
    enabled: boolean;
  }
): SetupStep {
  const drafted = page.state === 'draft';
  return {
    key: `${kind}.page`,
    title: drafted ? 'Your page is ready. Publish it' : make.title,
    detail: drafted
      ? 'It is a draft: only you can see it until you publish it.'
      : make.detail,
    button: drafted ? 'Open the Page' : make.button,
    href: drafted ? `/${page.slug}/edit` : make.href || '',
    who: 'editor',
    done: page.state === 'published',
    ...(page.state === 'none' && !make.href && { make: kind }),
    ...(page.state === 'none' &&
      !make.enabled && { blocked: 'Turn it on first.' }),
  };
}

// The way from nothing to a kind's finish line.
export function kindSteps(kind: FeatureId, facts: KindFacts): SetupStep[] {
  const { contentMap, features, advanced } = facts;
  const connected = (module: ModuleId) => features.modules[module] === true;
  const status = features.features.find((feature) => feature.id === kind);
  const enabled = status?.enabled === true;
  const has = (category: string) =>
    contentMap.some(
      (item) => item.type === 'Resource' && item.categorySlug === category
    );
  const googleClient: SetupStep = {
    // One Google client serves Booking and YouTube, so the step is one step.
    key: 'google',
    title: 'Save a Google client',
    detail:
      'An id and a secret from Google Cloud. Booking and YouTube share it.',
    button: 'Set Up Google',
    form: 'google',
    href: '',
    who: 'main',
    done:
      advanced?.googleOauthClientIdSet === true &&
      advanced.googleOauthClientSecretSet === true,
  };

  switch (kind) {
    case 'video':
      return [
        {
          key: 'video.bunny',
          title: 'Connect Bunny',
          detail:
            'Bunny keeps and plays your video files. You will upload the file itself: a YouTube link cannot be used here.',
          button: 'Connect Bunny',
          form: 'bunny',
          href: '',
          who: 'main',
          done: connected('bunny'),
        },
        {
          key: 'video.aai',
          title: 'Connect AssemblyAI',
          detail: 'It writes the transcript, and turns on drafting help too.',
          button: 'Connect AssemblyAI',
          form: 'aai',
          href: '',
          who: 'main',
          done: connected('aai'),
        },
        {
          key: 'video.library',
          title: "Check your Bunny library's settings",
          detail:
            facts.bunnyToFix === null
              ? 'A transcript needs a few settings in Bunny.'
              : `${facts.bunnyToFix} to fix before a video can get its transcript.`,
          button: 'Check Settings',
          form: 'bunny',
          href: '',
          who: 'admin',
          // A video that has its transcript proves the settings.
          done: facts.bunnyToFix === 0 || facts.hasTranscript,
        },
        {
          key: 'video.on',
          title: 'Turn Video on',
          detail: 'It adds the Transcripts tab.',
          button: 'Turn On',
          form: 'capabilities',
          href: '',
          who: 'admin',
          done: enabled,
        },
        {
          key: 'video.upload',
          title: 'Upload a talk',
          detail: 'The video file, from your computer.',
          button: 'Upload',
          href: '/storykeep/transcripts?tab=upload',
          who: 'editor',
          done: has('bunny-video'),
        },
        {
          key: 'video.transcript',
          title: 'Get its transcript',
          detail: 'Choose Transcribe beside the video.',
          button: 'Open Videos',
          href: '/storykeep/transcripts?tab=imported',
          who: 'editor',
          done: facts.hasTranscript,
        },
        {
          key: 'video.moments',
          title: 'Mark the moments that matter',
          detail: 'Select words in the transcript to keep them as a moment.',
          button: 'Open Transcript',
          href: '/storykeep/transcripts?tab=imported',
          who: 'editor',
          done: facts.hasMoment,
        },
        pageStep(
          'video',
          bestPage(
            contentMap.filter((item) => facts.videoPageIds.includes(item.id))
          ),
          {
            title: 'Make the page and publish it',
            detail: 'Choose the moments, write from them, and publish.',
            button: 'Make the Page',
            href: '/storykeep/transcripts?tab=imported',
            enabled,
          }
        ),
      ];
    case 'bookings':
      return [
        googleClient,
        {
          key: 'bookings.calendar',
          title: 'Connect your calendar',
          detail:
            'Each booking is added to it, and busy times are not offered.',
          button: 'Connect Calendar',
          form: 'calendar',
          href: '',
          who: 'admin',
          done: connected('calendar'),
          ...(!googleClient.done && { blocked: 'Save a Google client first.' }),
        },
        {
          key: 'bookings.resend',
          title: 'Connect Resend',
          detail:
            'It sends the confirmations. It needs your sender email and name.',
          button: 'Connect Resend',
          form: 'resend',
          href: '',
          who: 'main',
          done: connected('resend'),
        },
        {
          key: 'bookings.on',
          title: 'Say when you are open, and turn Booking on',
          detail: 'Your time zone and opening hours.',
          button: 'Turn On',
          form: 'capabilities',
          href: '',
          who: 'admin',
          done: enabled && !status?.unusableWithout?.includes('openingHours'),
        },
        {
          key: 'bookings.service',
          title: 'Add a service',
          detail:
            'What people book. A free one is confirmed at once; to take payment you also need Shop.',
          button: 'Add a Service',
          href: '/storykeep/bookings?tab=services',
          who: 'editor',
          done: has('service'),
        },
        pageStep('bookings', pageWithBlock(contentMap, ['service-list']), {
          title: 'Make a booking page and publish it',
          detail: 'A new page with your services on it, for you to finish.',
          button: 'Make the Page',
          enabled,
        }),
      ];
    case 'youtube':
      return [
        googleClient,
        {
          key: 'youtube.channel',
          title: 'Connect your channel',
          detail:
            'Accept the policy, then sign in with the account that owns it.',
          button: 'Connect YouTube',
          form: 'youtube',
          href: '',
          who: 'admin',
          done: connected('youtube'),
          ...(!googleClient.done && { blocked: 'Save a Google client first.' }),
        },
        {
          key: 'youtube.on',
          title: 'Turn YouTube on',
          detail: 'It adds the YouTube tab.',
          button: 'Turn On',
          form: 'capabilities',
          href: '',
          who: 'admin',
          done: enabled,
        },
        {
          key: 'youtube.import',
          title: 'Bring in your videos',
          detail:
            'Choose the ones you want on your site. New uploads can come in by themselves: see Settings there.',
          button: 'Choose Videos',
          href: '/storykeep/youtube?tab=videos',
          who: 'editor',
          done: has('youtube-video'),
        },
        pageStep(
          'youtube',
          pageWithBlock(contentMap, [
            'youtube-latest',
            'youtube-video-grid',
            'youtube-single',
            'youtube-live',
            'youtube-playlist',
          ]),
          {
            title: 'Make a channel page and publish it',
            detail: 'A new page with your latest video and all the others.',
            button: 'Make the Page',
            enabled,
          }
        ),
      ];
    case 'store':
      return [
        {
          key: 'store.shopify',
          title: 'Connect Shopify',
          detail: 'Your store and its keys.',
          button: 'Connect Shopify',
          form: 'shopify',
          href: '',
          who: 'main',
          done:
            advanced?.shopifyStorefrontTokenSet === true &&
            advanced.shopifyApiSecretSet &&
            advanced.shopifyStoreDomainSet &&
            advanced.shopifyAdminSlugSet &&
            !!advanced.shopifyApiVersion,
        },
        {
          key: 'store.webhooks',
          title: 'Create the webhooks in Shopify',
          detail:
            'Follow the written steps, then say there that you have created them. A test order proves that they work.',
          button: 'See the Steps',
          form: 'shopify',
          href: '',
          who: 'admin',
          done: advanced?.userSetupWebhooks === true,
        },
        {
          key: 'store.on',
          title: 'Turn Shop on',
          detail: 'It adds the Shopify tab.',
          button: 'Turn On',
          form: 'capabilities',
          href: '',
          who: 'admin',
          done: enabled,
        },
        {
          key: 'store.product',
          title: 'Bring in a product',
          detail: 'Choose it from your Shopify store.',
          button: 'Choose Products',
          href: '/storykeep/shopify?tab=search',
          who: 'editor',
          done: has('product'),
        },
        pageStep('store', pageWithBlock(contentMap, ['shopify-product-grid']), {
          title: 'Make a shop page and publish it',
          detail: 'A new page with your products on it, for you to finish.',
          button: 'Make the Page',
          enabled,
        }),
      ];
  }
}
