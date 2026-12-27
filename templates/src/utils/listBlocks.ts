import {
  EVENTS_LIST_HOOK,
  NEWS_LIST_HOOK,
  NEWS_TOPIC,
  QUESTIONS_LIST_HOOK,
  type ListHook,
  type ListOptions,
} from '@/constants/listBlocks';
import { safeHref } from '@/utils/safeUrl';

// What the list blocks show, worked out from the site's resources and pages. Nothing here
// reads the clock: "now" is given, in seconds since 1970.

// A resource, or anything with its shape.
export interface ListNode {
  slug: string;
  title: string;
  oneliner?: string;
  optionsPayload?: Record<string, any> | null;
}

// A page, as the content map lists it.
export interface ListPage {
  type?: string;
  slug: string;
  title: string;
  description?: string;
  topics?: string[];
  // false for a draft. StoryKeep's own list holds them; no visitor sees one.
  isPublished?: boolean;
  created?: string;
  thumbSrc?: string;
  thumbSrcSet?: string;
}

export interface ListPhoto {
  src: string;
  srcSet?: string;
}

export interface ListItem {
  slug: string;
  title: string;
  role: string;
  group: string;
  text: string;
  photo: ListPhoto | null;
  // '' when there is none, or it is not one a visitor may be sent to.
  link: string;
  // Seconds, or 0.
  date: number;
  end: number;
  when: string;
  place: string;
  weight: number;
  cancelled: boolean;
}

const HOUR = 3600;
const DAY = 24 * HOUR;

// A day with no time is kept as noon UTC and one second: the same day in nearly every time
// zone, and told from a real time, which the date picker gives in whole minutes.
const DAY_MARK = 12 * HOUR + 1;

// The date to keep for "2026-11-25", or 0 for anything else.
export function dayStamp(day: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return 0;
  const at = Date.parse(`${day}T00:00:00Z`);
  return Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== day
    ? 0
    : at / 1000 + DAY_MARK;
}

export const isDayOnly = (seconds: number): boolean =>
  ((seconds % DAY) + DAY) % DAY === DAY_MARK;

const str = (value: unknown): string =>
  typeof value === 'string'
    ? value.trim()
    : typeof value === 'number'
      ? String(value)
      : '';

function seconds(value: unknown): number {
  const n = typeof value === 'string' && value ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) && n !== 0
    ? Math.floor(n)
    : 0;
}

// A picture's address: this site's, a web address, or the picture itself.
export function safePicture(value: unknown): string {
  const src = str(value);
  if (
    /^data:image\/(png|jpe?g|webp|gif|avif);base64,[a-z0-9+/=\s]+$/i.test(src)
  )
    return src;
  if (/^https?:\/\//i.test(src)) return safeHref(src, '');
  return src.startsWith('/') ? safeHref(src, '') : '';
}

function photoOf(value: unknown): ListPhoto | null {
  const given = (
    value && typeof value === 'object' ? value : { src: value }
  ) as Record<string, unknown>;
  const src = safePicture(given.src);
  if (!src) return null;
  const set = str(given.srcSet)
    .split(',')
    .map((candidate) => candidate.trim())
    .filter(Boolean);
  const good =
    set.length > 0 &&
    set.every((candidate) => {
      const [address, size, ...rest] = candidate.split(/\s+/);
      return (
        rest.length === 0 &&
        /^\d+w$/.test(size || '') &&
        !address.startsWith('data:') &&
        safePicture(address) !== ''
      );
    });
  return { src, ...(good && { srcSet: set.join(', ') }) };
}

const linkOf = (value: unknown): string =>
  str(value) ? safeHref(value, '') : '';

// A resource of any category, with the fields these blocks know. A field that is missing,
// or is something else on this site, is blank.
export function listItem(node: ListNode): ListItem {
  const field = node.optionsPayload || {};
  const weight = field.weight === '' ? NaN : Number(field.weight ?? NaN);
  return {
    slug: node.slug,
    title: str(node.title),
    role: str(field.role),
    group: str(field.group),
    text: str(field.text) || str(field.answer) || str(node.oneliner),
    photo: photoOf(field.photo),
    link: linkOf(field.link),
    date: seconds(field.date),
    end: seconds(field.end),
    when: str(field.when),
    place: str(field.place),
    weight: Number.isFinite(weight) ? weight : Infinity,
    cancelled: field.cancelled === true || field.cancelled === 'true',
  };
}

// A date as the database gives it, in seconds: "2026-11-25 12:00:01.5+00:00", or with a T.
function stored(value: string | undefined): number {
  const found =
    /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d:\d\d)(?:\.\d+)?\s*([+-]\d\d):?(\d\d)?/.exec(
      value || ''
    );
  const at = Date.parse(
    found
      ? `${found[1]}T${found[2]}${found[3]}:${found[4] || '00'}`
      : (value || '').replace(/^(\d{4}-\d\d-\d\d) (\S+)$/, '$1T$2Z')
  );
  return Number.isNaN(at) ? 0 : Math.floor(at / 1000);
}

// An article is a page with the topic "news", dated by the day it was published.
export function articleItems(pages: ListPage[]): ListItem[] {
  return pages
    .filter(
      (page) =>
        (page.type === undefined || page.type === 'StoryFragment') &&
        page.isPublished !== false &&
        page.topics?.some((topic) => topic.trim().toLowerCase() === NEWS_TOPIC)
    )
    .map((page) =>
      listItem({
        slug: page.slug,
        title: page.title,
        optionsPayload: {
          text: page.description,
          link: `/${page.slug}`,
          date: stored(page.created),
          photo: { src: page.thumbSrc, srcSet: page.thumbSrcSet },
        },
      })
    );
}

const byTitle = (a: ListItem, b: ListItem) => a.title.localeCompare(b.title);
const newest = (a: ListItem, b: ListItem) => b.date - a.date || byTitle(a, b);
const soonest = (a: ListItem, b: ListItem) => a.date - b.date || byTitle(a, b);

// When an event is over: its end, else the end of its day, else six hours after it began.
export function isOver(item: ListItem, now: number): boolean {
  if (!item.date) return false;
  const last = Math.max(item.end, item.date);
  if (isDayOnly(last)) return now > last + DAY;
  return now > (item.end > item.date ? item.end : item.date + 6 * HOUR);
}

export interface ListShown {
  items: ListItem[];
  // Past events, when both are asked for.
  past: ListItem[];
}

// The items a block shows, in order. An untitled one is left out.
export function shownItems(
  hook: ListHook,
  options: ListOptions,
  nodes: ListNode[],
  pages: ListPage[],
  now: number
): ListShown {
  let items = nodes.map(listItem);
  if (hook === NEWS_LIST_HOOK) items = [...items, ...articleItems(pages)];
  items = items.filter(
    (item) =>
      item.title &&
      (!options.group ||
        item.group.toLowerCase() === options.group.toLowerCase())
  );
  // A question nobody has answered yet helps no visitor.
  if (hook === QUESTIONS_LIST_HOOK) items = items.filter((item) => item.text);
  const first = (list: ListItem[], room = options.limit) =>
    options.limit ? list.slice(0, Math.max(0, room)) : list;

  let past: ListItem[] = [];
  if (hook === EVENTS_LIST_HOOK) {
    past = items.filter((item) => isOver(item, now)).sort(newest);
    const coming = items.filter((item) => !isOver(item, now));
    // One that repeats has no date and follows the dated ones, as the site lists it.
    items = [
      ...coming.filter((item) => item.date).sort(soonest),
      ...coming.filter((item) => !item.date).sort(byTitle),
    ];
    if (options.when === 'past') [items, past] = [past, []];
    if (options.when === 'upcoming') past = [];
  } else if (hook === NEWS_LIST_HOOK) {
    items = [
      ...items.filter((item) => item.date).sort(newest),
      ...items.filter((item) => !item.date),
    ];
  } else {
    items.sort((a, b) =>
      a.weight === b.weight ? byTitle(a, b) : a.weight - b.weight
    );
  }
  if (options.slugs.length > 0) {
    const place = (item: ListItem) => options.slugs.indexOf(item.slug);
    const chosen = (list: ListItem[]) =>
      list
        .filter((item) => place(item) >= 0)
        .sort((a, b) => place(a) - place(b));
    [items, past] = [chosen(items), chosen(past)];
  }
  const kept = first(items);
  return { items: kept, past: first(past, options.limit - kept.length) };
}

// Items under their groups, in the order the groups first appear. One group, or none, needs
// no heading.
export function grouped(
  items: ListItem[],
  // A few chosen for this page stand together: headings over one or two say nothing.
  chosen = false
): { name: string; items: ListItem[] }[] {
  const groups: { name: string; items: ListItem[] }[] = [];
  for (const item of items) {
    const found = groups.find((group) => group.name === item.group);
    if (found) found.items.push(item);
    else groups.push({ name: item.group, items: [item] });
  }
  return groups.length > 1 && !chosen ? groups : [{ name: '', items }];
}

const LEAD = 240;

// Long text in two: what is shown, and what "More" opens. It is cut at the end of a
// sentence where there is one near enough, else between words.
export function splitText(text: string, lead = LEAD): [string, string] {
  // A few words more are not worth a press.
  if (text.length <= lead * 1.35) return [text, ''];
  const room = text.slice(0, lead);
  const paragraph = room.indexOf('\n') > lead / 4 ? room.lastIndexOf('\n') : -1;
  const sentence = Math.max(
    ...['. ', '! ', '? ', '.\n'].map((mark) => room.lastIndexOf(mark))
  );
  const at =
    paragraph > 0
      ? paragraph
      : sentence > lead / 3
        ? sentence + 1
        : room.lastIndexOf(' ') > 0
          ? room.lastIndexOf(' ')
          : lead;
  return [text.slice(0, at).trim(), text.slice(at).trim()];
}

function format(
  value: number,
  tz: string,
  lang: string,
  how: Intl.DateTimeFormatOptions
): string {
  const zone = isDayOnly(value) ? 'UTC' : tz;
  const at = new Date(value * 1000);
  try {
    return new Intl.DateTimeFormat(lang, { ...how, timeZone: zone }).format(at);
  } catch {
    return new Intl.DateTimeFormat('en', { ...how, timeZone: zone }).format(at);
  }
}

export const isoDate = (value: number): string =>
  isDayOnly(value)
    ? new Date(value * 1000).toISOString().slice(0, 10)
    : new Date(value * 1000).toISOString();

export const dayWords = (value: number, tz: string, lang: string): string =>
  format(value, tz, lang, { year: 'numeric', month: 'long', day: 'numeric' });

// When an event is, in words: its day, its time if it has one, and its end.
export function whenWords(item: ListItem, tz: string, lang: string): string {
  if (!item.date) return item.when;
  const day = (value: number, year = true) =>
    format(value, tz, lang, {
      weekday: 'long',
      ...(year && { year: 'numeric' }),
      month: 'long',
      day: 'numeric',
    });
  // Midnight is the date picker's day with no time chosen.
  const time = (value: number) => {
    if (isDayOnly(value)) return '';
    const clock = format(value, tz, 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return /^(00|24):00$/.test(clock)
      ? ''
      : format(value, tz, lang, { hour: 'numeric', minute: '2-digit' });
  };
  const start = [day(item.date), time(item.date)].filter(Boolean).join(', ');
  if (item.end <= item.date) return start;
  if (day(item.end) === day(item.date)) {
    return time(item.end) ? `${start} – ${time(item.end)}` : start;
  }
  // The year once, when both days are in it.
  const yearOf = (value: number) =>
    format(value, tz, 'en', { year: 'numeric' });
  const from =
    yearOf(item.date) === yearOf(item.end)
      ? [day(item.date, false), time(item.date)].filter(Boolean).join(', ')
      : start;
  return `${from} – ${[day(item.end), time(item.end)].filter(Boolean).join(', ')}`;
}

// The few words of their own the blocks have, in the site's language.
const WORDS = {
  en: {
    more: 'More',
    cancelled: 'Cancelled',
    past: 'Past events',
    none: 'Nothing is planned right now.',
  },
  fr: {
    more: 'Plus',
    cancelled: 'Annulé',
    past: 'Événements passés',
    none: 'Rien n’est prévu pour le moment.',
  },
  es: {
    more: 'Más',
    cancelled: 'Cancelado',
    past: 'Eventos pasados',
    none: 'No hay nada previsto por ahora.',
  },
  de: {
    more: 'Mehr',
    cancelled: 'Abgesagt',
    past: 'Vergangene Termine',
    none: 'Zurzeit ist nichts geplant.',
  },
  it: {
    more: 'Altro',
    cancelled: 'Annullato',
    past: 'Eventi passati',
    none: 'Al momento non c’è nulla in programma.',
  },
  pt: {
    more: 'Mais',
    cancelled: 'Cancelado',
    past: 'Eventos anteriores',
    none: 'Nada previsto de momento.',
  },
  nl: {
    more: 'Meer',
    cancelled: 'Geannuleerd',
    past: 'Voorbije evenementen',
    none: 'Er staat nu niets gepland.',
  },
};

export const listWords = (lang: string) =>
  WORDS[lang.slice(0, 2).toLowerCase() as keyof typeof WORDS] || WORDS.en;
