import { ulid } from 'ulid';
import {
  LIST_BLOCKS,
  LIST_HOOKS,
  parseListOptions,
  type ListHook,
} from '@/constants/listBlocks';
import { dayStamp, type ListNode } from '@/utils/listBlocks';
import type { PressItem, PressListKind, PressLists } from '@/utils/press/api';
import type { CategoryFields } from '@/utils/api/listCategories';
import type {
  CreativePanePayload,
  HtmlAstNode,
  TemplatePane,
} from '@/types/compositorTypes';

// The lists of a draft: people, news, events and questions. In the draft an item is known
// by its key; saved, it is a resource of the site and its key becomes a slug.

export const hookOf = (kind: PressListKind): ListHook =>
  `${kind}-list` as ListHook;

// An item's fields, as its category keeps them.
export function fieldsOf(
  kind: PressListKind,
  item: PressItem,
  weight: number,
  photo: string
): Record<string, unknown> {
  const when = {
    ...(item.date && { date: dayStamp(item.date) }),
    // The words stay when the date could not be read out of them.
    ...(item.when && !item.date && { when: item.when }),
  };
  const words = {
    ...(item.text && { text: item.text }),
    ...(item.link && { link: item.link }),
    ...(photo && { photo }),
  };
  switch (kind) {
    case 'people':
      return {
        ...(item.role && { role: item.role }),
        ...(item.group && { group: item.group }),
        ...words,
        weight,
      };
    case 'news':
      return { ...when, ...words };
    case 'events':
      return {
        ...when,
        ...(item.end && { end: dayStamp(item.end) }),
        ...(item.place && { place: item.place }),
        ...words,
      };
    case 'questions':
      return {
        ...(item.text && { answer: item.text }),
        ...(item.group && { group: item.group }),
        weight,
      };
  }
}

// The items of a kind as a block takes them, for looking at the draft.
export const nodesOf = (
  kind: PressListKind,
  items: (PressItem & { weight?: number })[],
  pictures: Record<string, string>
): ListNode[] =>
  items.map((item, index) => ({
    slug: item.key,
    title: item.title,
    optionsPayload: fieldsOf(
      kind,
      item,
      item.weight ?? (index + 1) * 10,
      pictures[(item.picture || '').replace(/^picture:/, '')] || ''
    ),
  }));

// The pictures the lists on a draft's pages show.
export const listPictures = (
  lists: Partial<PressLists> | undefined,
  kinds: Set<string>
): string[] =>
  Object.entries(lists || {}).flatMap(([kind, items]) =>
    kinds.has(kind)
      ? items.flatMap((item) => (item.picture ? [item.picture] : []))
      : []
  );

// The category a list goes into. One the site has already is used when it can hold
// everything; it is never changed, so another gets a name of its own.
export function categoryFor(
  hook: ListHook,
  present: Record<string, CategoryFields>
): string {
  const { category, fields } = LIST_BLOCKS[hook];
  const holds = (name: string) =>
    Object.entries(fields).every(
      ([field, wanted]) => present[name]?.[field]?.type === wanted.type
    );
  let name = category;
  for (let n = 2; present[name] && !holds(name); n++) name = `${category}-${n}`;
  return name;
}

// A block's options with the slugs its items have on this site, in place of their keys.
export function settledOptions(
  hook: string,
  options: unknown,
  category: string,
  slugs: Map<string, string>
): string {
  const given = parseListOptions(hook as ListHook, options as string);
  const kept = JSON.parse(typeof options === 'string' ? options : '{}');
  const known = given.slugs.flatMap((key) =>
    slugs.has(key) ? [slugs.get(key)!] : []
  );
  delete kept.slugs;
  return JSON.stringify({
    ...kept,
    category,
    ...(known.length > 0 && { slugs: known.join(',') }),
  });
}

export const isListHook = (name: string): boolean =>
  LIST_HOOKS.includes(name as ListHook);

const ARTICLE_CSS =
  '.article{background:var(--brand-2);color:var(--brand-1);font-family:var(--font-main);padding:72px 24px}' +
  '.article-in{max-width:44rem;margin:0 auto}' +
  '.article-title{font-family:var(--font-action);font-size:2.5rem;line-height:1.1;font-weight:700;text-wrap:balance;margin:0}' +
  '.article-date{margin:16px 0 0;font-size:1rem;color:var(--brand-5)}' +
  '.article-picture{display:block;width:100%;height:auto;margin:32px 0 0}' +
  '.article-words{margin:24px 0 0;font-size:1.125rem;line-height:1.75}';

// A page in its author's own words: a title, a date, a picture and paragraphs. No model
// writes it. Everything in it can be edited like any drafted section.
export function articlePane(
  article: { title: string; when: string; text: string },
  picture: string
): TemplatePane {
  const editable: CreativePanePayload['editableElements'] = {};
  const node = (
    tag: string,
    name: string,
    children: HtmlAstNode[]
  ): HtmlAstNode => ({
    tag,
    id: `ast-${ulid().toLowerCase()}`,
    attrs: { class: name },
    children,
  });
  const words = (text: string): HtmlAstNode[] => [
    { tag: 'text', text } as HtmlAstNode,
  ];
  const inside = [node('h2', 'article-title', words(article.title))];
  if (article.when) inside.push(node('p', 'article-date', words(article.when)));
  if (picture) {
    const image = node('img', 'article-picture', []);
    image.attrs = { ...image.attrs, src: picture, alt: '' };
    editable[image.id!] = {
      astId: image.id!,
      tagName: 'img',
      src: picture,
      alt: '',
    };
    inside.push(image);
  }
  for (const paragraph of article.text.split(/\n{2,}/)) {
    if (paragraph.trim()) {
      inside.push(node('p', 'article-words', words(paragraph.trim())));
    }
  }
  return {
    id: ulid(),
    nodeType: 'Pane',
    parentId: '',
    title: '',
    slug: '',
    isDecorative: false,
    htmlAst: {
      css: ARTICLE_CSS,
      viewportCss: { xs: ARTICLE_CSS, md: ARTICLE_CSS, xl: ARTICLE_CSS },
      tree: [node('section', 'article', [node('div', 'article-in', inside)])],
      editableElements: editable,
    } as CreativePanePayload,
  } as unknown as TemplatePane;
}

// "2026-11-25" as a reader of the site says it.
export const dayInWords = (day: string | undefined, language: string) => {
  if (!day) return '';
  try {
    return new Date(`${day}T12:00:00Z`).toLocaleDateString(language || 'en', {
      dateStyle: 'long',
      timeZone: 'UTC',
    });
  } catch {
    return day;
  }
};
