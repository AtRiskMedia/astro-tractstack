import type { PressDealt, PressView } from '@/utils/press/api';

// The words of the cards. A recipe is added here and in the backend's cards.go.
export interface CardWords {
  name: string;
  // What it makes, for a card with one page.
  makes: string;
  // What its count counts: "13 people".
  counts?: [string, string];
}

export const CARDS: Record<string, CardWords> = {
  home: { name: 'Home', makes: 'Your home page' },
  paths: {
    name: 'Magic paths',
    makes: 'One question on Home, and a section for each answer',
    counts: ['path', 'paths'],
  },
  services: {
    name: 'Services',
    makes: 'A page for each, and a way in from Home',
    counts: ['service', 'services'],
  },
  events: {
    name: 'Events',
    makes: 'A page that keeps itself up to date',
    counts: ['event', 'events'],
  },
  news: {
    name: 'News',
    makes: 'A page, and your articles in your own words',
    counts: ['item', 'items'],
  },
  people: {
    name: 'People',
    makes: 'A page you add people to',
    counts: ['person', 'people'],
  },
  questions: {
    name: 'Questions',
    makes: 'A page of answers',
    counts: ['question', 'questions'],
  },
  story: { name: 'Our story', makes: 'A page' },
  work: { name: 'Our work', makes: 'A page' },
  visit: { name: 'Visit', makes: 'A page' },
  join: { name: 'Take part', makes: 'A page' },
  watch: { name: 'Watch', makes: 'A page', counts: ['video', 'videos'] },
};

export const cardWords = (recipe: string): CardWords =>
  CARDS[recipe] || { name: recipe, makes: 'A page' };

export function countWords(card: PressDealt): string {
  const counts = cardWords(card.recipe).counts;
  return card.count && counts
    ? `${card.count} ${counts[card.count === 1 ? 0 : 1]}`
    : '';
}

export const MOST_PAGES = 10;

export const pagesOn = (cards: PressDealt[]): number =>
  cards
    .filter((card) => card.on)
    .reduce(
      (sum, card) => sum + card.pages.filter((page) => page.on).length,
      0
    );

const named = (n: number, one: string, many: string) =>
  `${n === 1 ? 'One' : n} ${n === 1 ? one : many}`;

// "Your site: 7 cards, 9 pages."
export const deckWords = (cards: PressDealt[]): string =>
  `${named(cards.filter((card) => card.on).length, 'card', 'cards')}, ${named(pagesOn(cards), 'page', 'pages').toLowerCase()}.`;

// A card turned on or off. One turned on with none of its pages on gets them all, as far as
// there is room.
export function withCard(
  cards: PressDealt[],
  recipe: string,
  on: boolean
): PressDealt[] {
  let room = MOST_PAGES - pagesOn(cards);
  return cards.map((card) => {
    if (card.recipe !== recipe || card.recipe === 'home') return card;
    if (!on || card.pages.length === 0) return { ...card, on };
    const none = !card.pages.some((page) => page.on);
    const pages = card.pages.map((page) => {
      const wanted = (none || page.on) && room > 0;
      if (wanted) room--;
      return { ...page, on: wanted };
    });
    return { ...card, on: pages.some((page) => page.on), pages };
  });
}

export function withPage(
  cards: PressDealt[],
  recipe: string,
  key: string,
  change: { on?: boolean; name?: string }
): PressDealt[] {
  return cards.map((card) => {
    if (card.recipe !== recipe) return card;
    const pages = card.pages.map((page) =>
      page.key === key ? { ...page, ...change } : page
    );
    return { ...card, pages, on: pages.some((page) => page.on) };
  });
}

// Moves a card past the next one that is on. Home stays first.
export function moved(
  cards: PressDealt[],
  recipe: string,
  by: -1 | 1
): PressDealt[] {
  const from = cards.findIndex((card) => card.recipe === recipe);
  let to = from + by;
  while (cards[to] && !cards[to].on) to += by;
  if (from < 0 || !cards[to] || cards[to].recipe === 'home') return cards;
  const next = [...cards];
  const [card] = next.splice(from, 1);
  next.splice(to, 0, card);
  return next;
}

// The author's own pictures that belong on a card.
export function cardPictures(
  card: PressDealt,
  view: Pick<PressView, 'lists' | 'pictures' | 'card'>
): string[] {
  const list = view.lists?.[card.recipe as 'people'];
  const known = new Set(view.pictures);
  const own = (list || []).flatMap((item) =>
    item.picture && known.has(item.picture) ? [item.picture] : []
  );
  if (own.length > 0) return own.slice(0, card.recipe === 'people' ? 4 : 1);
  if (card.recipe === 'home' && view.card?.logo) return [view.card.logo];
  return [];
}
