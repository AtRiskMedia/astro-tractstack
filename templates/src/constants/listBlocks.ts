import type { FieldDefinition } from '@/types/tractstack';

// The four ready-made blocks that show a list the owner keeps: people, news, events and
// questions. Their items are resources, each kind in a category of its own. The blocks,
// their setup screen and the saving of a draft all read this file.

export const PEOPLE_LIST_HOOK = 'people-list';
export const NEWS_LIST_HOOK = 'news-list';
export const EVENTS_LIST_HOOK = 'events-list';
export const QUESTIONS_LIST_HOOK = 'questions-list';

export type ListHook =
  | typeof PEOPLE_LIST_HOOK
  | typeof NEWS_LIST_HOOK
  | typeof EVENTS_LIST_HOOK
  | typeof QUESTIONS_LIST_HOOK;

export const LIST_BANDS = ['light', 'soft', 'dark', 'deep'] as const;
export type ListBand = (typeof LIST_BANDS)[number];

// Background and text of a band, as numbers of the brand's colours. These are pairs whose
// contrast Branding checks.
export const BAND_COLOURS: Record<ListBand, [number, number]> = {
  light: [2, 1],
  soft: [8, 1],
  dark: [1, 2],
  deep: [5, 2],
};

export const LIST_WHENS = ['upcoming', 'past', 'all'] as const;
export type ListWhen = (typeof LIST_WHENS)[number];

export interface ListBlockDefinition {
  hook: ListHook;
  // What the picker and the setup screen call it.
  name: string;
  // The category its items are in: a key of KNOWN_RESOURCES.
  category: string;
  // One item, in a sentence.
  one: string;
  // The first layout is the one a new block has.
  layouts: { id: string; name: string }[];
  // The category's definition, as KNOWN_RESOURCES holds it.
  fields: Record<string, FieldDefinition>;
}

const text: FieldDefinition = { type: 'string', optional: true };
// Lowest first. The default is high, so someone added later goes to the end.
const weight: FieldDefinition = {
  type: 'number',
  optional: true,
  defaultValue: 1000,
};
// Sent as a data URL ("data:image/webp;base64,…"). The server keeps the picture and puts
// { fileId, src, srcSet } in its place, which is how it is read back.
const photo: FieldDefinition = { type: 'image', optional: true };
// Whole seconds since 1970, in UTC, as the form's date picker writes it; 0 is no date. A
// day with no time is written by dayStamp (utils/listBlocks.ts).
const date: FieldDefinition = { type: 'date', optional: true };

// Every item has a title, a slug and a one-liner besides these fields. A person's title is
// their name, and a question's is the question.
export const LIST_BLOCKS: Record<ListHook, ListBlockDefinition> = {
  [PEOPLE_LIST_HOOK]: {
    hook: PEOPLE_LIST_HOOK,
    name: 'People',
    category: 'people',
    one: 'person',
    layouts: [
      { id: 'portraits', name: 'Portraits' },
      { id: 'names', name: 'Names in a list' },
    ],
    fields: { role: text, group: text, photo, text, link: text, weight },
  },
  [NEWS_LIST_HOOK]: {
    hook: NEWS_LIST_HOOK,
    name: 'News',
    category: 'news',
    one: 'notice',
    layouts: [
      { id: 'cards', name: 'Cards' },
      { id: 'lines', name: 'Lines' },
    ],
    // "when" is the date as it was published, for one that has no year.
    fields: { date, when: text, photo, text, link: text },
  },
  [EVENTS_LIST_HOOK]: {
    hook: EVENTS_LIST_HOOK,
    name: 'Events',
    category: 'events',
    one: 'event',
    layouts: [
      { id: 'next', name: 'The next one large, then the list' },
      { id: 'list', name: 'A list' },
    ],
    // "when" is said in words by an event that repeats: "Every Sunday, 12 to 6".
    fields: {
      date,
      end: date,
      when: text,
      place: text,
      photo,
      text,
      link: text,
      cancelled: { type: 'boolean', optional: true, defaultValue: false },
    },
  },
  [QUESTIONS_LIST_HOOK]: {
    hook: QUESTIONS_LIST_HOOK,
    name: 'Questions',
    category: 'questions',
    one: 'question',
    layouts: [
      { id: 'folded', name: 'Open and close' },
      { id: 'open', name: 'All open' },
    ],
    fields: { answer: text, group: text, weight },
  },
};

export const LIST_HOOKS = Object.keys(LIST_BLOCKS) as ListHook[];

export const isListBlock = (hook: string): hook is ListHook =>
  Object.hasOwn(LIST_BLOCKS, hook);

// A page with this topic is an article, shown by the News block.
export const NEWS_TOPIC = 'news';

// The options of a list block, as they are kept with its pane: one JSON string of strings,
// each of them optional.
export interface ListOptions {
  category: string;
  // Only these items, by slug, in this order. Empty is all of them.
  slugs: string[];
  title: string;
  layout: string;
  band: ListBand;
  // 0 is no limit.
  limit: number;
  group: string;
  when: ListWhen;
  // The time zone the owner's times are said in. A setup screen writes its own.
  tz: string;
}

const LIMITS = { title: 120, group: 120, limit: 200 } as const;

const oneOf = <T extends string>(
  value: string,
  allowed: readonly T[],
  otherwise: T
): T => (allowed.includes(value as T) ? (value as T) : otherwise);

function timeZone(value: string): string {
  if (!value) return 'UTC';
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return value;
  } catch {
    return 'UTC';
  }
}

export function parseListOptions(
  hook: ListHook,
  options: string | Record<string, unknown> | null | undefined
): ListOptions {
  let given: Record<string, unknown> = {};
  if (typeof options === 'string') {
    try {
      const parsed = JSON.parse(options);
      if (parsed && typeof parsed === 'object') given = parsed;
    } catch {
      // Not options: the block is as new.
    }
  } else if (options) {
    given = options;
  }
  const word = (key: string) => {
    const value = given[key];
    return typeof value === 'string' || typeof value === 'number'
      ? String(value).trim()
      : '';
  };
  const block = LIST_BLOCKS[hook];
  const limit = Math.floor(Number(word('limit')));
  return {
    category: word('category') || block.category,
    slugs: word('slugs')
      .split(',')
      .map((slug) => slug.trim())
      .filter(Boolean),
    title: word('title').slice(0, LIMITS.title),
    layout: oneOf(
      word('layout'),
      block.layouts.map((layout) => layout.id),
      block.layouts[0].id
    ),
    band: oneOf(word('band'), LIST_BANDS, 'light'),
    limit: limit > 0 ? Math.min(limit, LIMITS.limit) : 0,
    group: word('group').slice(0, LIMITS.group),
    when: oneOf(word('when'), LIST_WHENS, 'upcoming'),
    tz: timeZone(word('tz')),
  };
}

// What is as a new block has it is left out.
export function buildListOptions(
  hook: ListHook,
  options: Partial<ListOptions>
): string {
  const block = LIST_BLOCKS[hook];
  const kept: Record<string, string> = {
    category: options.category || block.category,
  };
  if (options.slugs?.length) kept.slugs = options.slugs.join(',');
  if (options.title) kept.title = options.title;
  if (options.layout) kept.layout = options.layout;
  if (options.band) kept.band = options.band;
  if (options.limit) kept.limit = String(options.limit);
  if (options.group) kept.group = options.group;
  if (hook === EVENTS_LIST_HOOK && options.when) kept.when = options.when;
  if (options.tz && options.tz !== 'UTC') kept.tz = options.tz;
  return JSON.stringify(kept);
}
