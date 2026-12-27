import { ulid } from 'ulid';
import { NodesContext } from '@/stores/nodes';
import { reservedSlugs } from '@/constants';
import { blockPane } from '@/utils/compositor/blockPage';
import { questionSlug } from '@/utils/compositor/visitorQuestion';
import { withAttributes, widgetPane } from '@/utils/press/make';
import { findUniqueSlug } from '@/utils/helpers';
import {
  articlePane,
  categoryFor,
  dayInWords,
  fieldsOf,
  hookOf,
  isListHook,
  settledOptions,
} from '@/utils/press/lists';
import { LIST_KINDS } from '@/utils/press/api';
import type { ListHook } from '@/constants/listBlocks';
import type { CategoryFields } from '@/utils/api/listCategories';
import type {
  PressItem,
  PressListKind,
  PressLook,
  PressVisitor,
} from '@/utils/press/api';
import type {
  CreativePanePayload,
  StoryFragmentNode,
  TemplatePane,
} from '@/types/compositorTypes';

// A suitcase is a finished first draft in one file. Unpacking gives everything in it new
// ids, so one can be unpacked twice, on any site. This is the one way a draft becomes
// pages, wherever it was made.

export interface SuitcasePane {
  key: string;
  title: string;
  kind: 'creative' | 'standard' | 'block' | 'question';
  pane: any;
  brief?: any;
  made?: any;
  for?: { question: string; answer: string }[];
  edited: boolean;
}

export interface SuitcasePage {
  key: string;
  home: boolean;
  title: string;
  slug: string;
  description: string;
  panes: SuitcasePane[];
  // The whole of a page in its author's own words, which has no panes.
  article?: { text: string; picture?: string };
  // The day it was first published, as YYYY-MM-DD.
  published?: string;
  topic?: string;
}

export type SuitcaseItem = PressItem & { weight: number };

export interface Suitcase {
  format: string;
  version: number;
  made: { at: string; in: string; release: string };
  source: { kind: string; address: string };
  site: {
    name: string;
    language: string;
    fonts: string;
    logo: string;
    slogan?: string;
    description?: string;
    footer?: string;
  };
  understanding?: {
    type: string;
    oneLine: string;
    visitors: PressVisitor[];
    facts: unknown[];
    links: unknown[];
    missing: string[];
  };
  look?: PressLook;
  menu: { label: string; to: string }[];
  questions?: { key: string; question: string; answers: string[] }[];
  pages: SuitcasePage[];
  // What the list blocks show. Each item becomes a resource.
  lists?: Partial<Record<PressListKind, SuitcaseItem[]>>;
  pictures: {
    id: string;
    type: string;
    width: number;
    height: number;
    alt: string;
    data: string;
  }[];
}

export interface Belief {
  id: string;
  title: string;
  slug: string;
  scale: string;
  customValues?: string[] | null;
}

export interface SiteFacts {
  takenSlugs: string[];
  beliefs: Belief[];
  // The site's home page, when it is a draft that nobody has written.
  emptyHome: {
    id: string;
    slug: string;
    tractStackId?: string;
    menuId?: string | null;
  } | null;
  // The blocks this site offers.
  blocks: string[];
  // The categories the site's resources are in.
  categories: Record<string, CategoryFields>;
  // The site has a menu already.
  hasMenu: boolean;
  menuId?: string;
}

export interface Unpacked {
  ctx: NodesContext;
  pages: { id: string; slug: string; title: string; home: boolean }[];
  descriptions: Record<string, string>;
  // A question to make, or one of the site's with answers it lacks.
  questions: { belief: Belief; isNew: boolean; changed: boolean }[];
  menu: {
    id: string;
    title: string;
    theme: string;
    menuLinks: {
      name: string;
      description: string;
      featured: boolean;
      actionLisp: string;
    }[];
  } | null;
  // The items of the lists, and the categories of these blocks that are to be made.
  resources: {
    title: string;
    slug: string;
    categorySlug: string;
    oneliner: string;
    optionsPayload: Record<string, unknown>;
  }[];
  categories: { hook: ListHook; name: string }[];
  // Topics of the pages, by id.
  topics: Record<string, string[]>;
  // The first picture of each page that has one, by page id, for a shared link and the
  // News block. The others are given a card with their title.
  shares: Record<string, string>;
  look: PressLook | undefined;
  // The site's logo, for the cards of pages with no picture.
  logo: string;
  // Blocks this site does not offer, left out.
  left: string[];
  // Which pane of the file each pane was, by its new id.
  from: Record<string, SuitcasePane>;
}

const ULID = /[0-7][0-9A-HJKMNP-TV-Z]{25}/g;

// The same content with every id in it made anew, wherever it stands.
export function withNewIds<T>(content: T): T {
  const fresh = new Map<string, string>();
  return JSON.parse(
    JSON.stringify(content).replace(ULID, (id) => {
      if (!fresh.has(id)) fresh.set(id, ulid());
      return fresh.get(id)!;
    })
  );
}

const slugOf = (title: string) =>
  title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

export function unpack(kit: Suitcase, site: SiteFacts): Unpacked {
  const taken = [...site.takenSlugs, ...reservedSlugs];
  const pictures = new Map(
    kit.pictures.map((picture) => [
      `picture:${picture.id}`,
      `data:${picture.type};base64,${picture.data}`,
    ])
  );

  const pages = kit.pages.map((page) => {
    const home = page.home && site.emptyHome !== null;
    const slug = home
      ? site.emptyHome!.slug
      : findUniqueSlug(
          // A first page that joins a site is named for what it is about.
          (page.home ? slugOf(page.title) : '') || page.slug || 'page',
          taken
        );
    taken.push(slug);
    return { page, id: home ? site.emptyHome!.id : ulid(), slug, home };
  });
  const address = (href: string): string => {
    if (!href.startsWith('page:')) return href;
    const to = pages.find(({ page }) => page.key === href.slice(5));
    return !to ? '#' : to.home ? '/' : `/${to.slug}`;
  };

  // Each question under the name it has on this site.
  const slugs = site.beliefs.map((belief) => belief.slug);
  const questions = (kit.questions || []).map((asked) => {
    const known = site.beliefs.find(
      (belief) =>
        belief.scale === 'custom' && same(belief.title, asked.question)
    );
    if (!known) {
      const slug = questionSlug(asked.question, slugs);
      slugs.push(slug);
      return {
        key: asked.key,
        belief: {
          id: ulid(),
          title: asked.question,
          slug,
          scale: 'custom',
          customValues: asked.answers,
        } as Belief,
        isNew: true,
        changed: false,
      };
    }
    const values = known.customValues || [];
    const added = asked.answers.filter(
      (answer) => !values.some((value) => same(value, answer))
    );
    return {
      key: asked.key,
      belief: { ...known, customValues: [...values, ...added] },
      isNew: false,
      changed: added.length > 0,
    };
  });
  const answerOf = (question: string, answer: string) => {
    const asked = questions.find((item) => item.key === question);
    const value = asked?.belief.customValues?.find((item) =>
      same(item, answer)
    );
    return asked && value ? { slug: asked.belief.slug, value } : null;
  };

  // Each list under the category it has on this site, its items with slugs of their own.
  const resources: Unpacked['resources'] = [];
  const categories: Unpacked['categories'] = [];
  const settledLists = new Map<
    string,
    { category: string; slugs: Map<string, string> }
  >();
  for (const kind of LIST_KINDS) {
    const hook = hookOf(kind);
    const items = kit.lists?.[kind];
    if (!items || !site.blocks.includes(hook)) continue;
    const category = categoryFor(hook, site.categories);
    if (!site.categories[category]) categories.push({ hook, name: category });
    const slugs = new Map<string, string>();
    for (const item of items) {
      const slug = findUniqueSlug(`${category}-${item.key}`, taken);
      taken.push(slug);
      slugs.set(item.key, slug);
      resources.push({
        title: item.title,
        slug,
        categorySlug: category,
        oneliner: '',
        optionsPayload: fieldsOf(
          kind,
          item,
          item.weight,
          pictures.get(item.picture || '') || ''
        ),
      });
    }
    settledLists.set(hook, { category, slugs });
  }

  const left: string[] = [];
  const from: Record<string, SuitcasePane> = {};
  const template = (pane: SuitcasePane): TemplatePane | null => {
    if (pane.kind === 'block') {
      if (!site.blocks.includes(pane.pane?.name)) {
        left.push(pane.pane?.name || '');
        return null;
      }
      const block = blockPane(pane.pane.name);
      const list = settledLists.get(pane.pane.name);
      if (isListHook(pane.pane.name)) {
        return {
          ...block,
          codeHookPayload: {
            options: settledOptions(
              pane.pane.name,
              pane.pane.options,
              list?.category || '',
              list?.slugs || new Map()
            ),
          },
        } as TemplatePane;
      }
      return typeof pane.pane.options === 'string'
        ? ({
            ...block,
            codeHookPayload: { options: pane.pane.options },
          } as TemplatePane)
        : block;
    }
    if (pane.kind === 'question') {
      const asked = questions.find((item) => item.key === pane.pane?.question);
      const wanted = kit.questions?.find(
        (item) => item.key === pane.pane?.question
      );
      if (!asked || !wanted) return null;
      const params = [
        asked.belief.slug,
        wanted.answers
          .map((answer) => answerOf(asked.key, answer)!.value)
          .join(','),
        asked.belief.title,
      ];
      const asks = widgetPane(
        '',
        { copy: `identifyAs(${params.join('|')})`, params },
        /^#[0-9a-f]{6}$/i.test(pane.pane.background)
          ? pane.pane.background
          : '#ffffff',
        false
      );
      // The question is short: it stands large, close to what is around it.
      const classes = asks.markdown as any;
      classes.defaultClasses.code.mobile.textSIZE = '2xl';
      classes.parentClasses[1].mobile.py = '12';
      classes.parentClasses[1].tablet.py = '16';
      return asks;
    }
    if (pane.kind === 'standard') {
      return pane.pane?.template?.markdown || pane.pane?.template?.gridLayout
        ? { ...withNewIds(pane.pane.template), id: ulid() }
        : null;
    }
    let htmlAst = withNewIds(pane.pane.htmlAst) as CreativePanePayload;
    htmlAst = withAttributes(htmlAst, 'a', (attrs) => {
      attrs.href = address(attrs.href || '');
    });
    htmlAst = withAttributes(htmlAst, 'img', (attrs) => {
      if (attrs.src?.startsWith('picture:')) {
        attrs.src = pictures.get(attrs.src) || '/static.jpg';
      }
    });
    return {
      id: ulid(),
      nodeType: 'Pane',
      parentId: '',
      title: '',
      slug: '',
      isDecorative: false,
      htmlAst,
    } as unknown as TemplatePane;
  };

  const menu =
    !site.hasMenu && new Set(kit.menu.map((link) => link.to)).size > 1
      ? {
          id: ulid(),
          title: 'Main menu',
          theme: 'default',
          menuLinks: kit.menu.map((link) => {
            const to = address(link.to);
            return {
              name: link.label,
              description: '',
              featured: true,
              actionLisp:
                to === '/'
                  ? '(goto (home))'
                  : `(goto (storyFragment ${to.slice(1)}))`,
            };
          }),
        }
      : null;

  const ctx = new NodesContext();
  const descriptions: Record<string, string> = {};
  const topics: Record<string, string[]> = {};
  const shares: Record<string, string> = {};
  for (const { page, id, slug, home } of pages) {
    descriptions[id] = page.description;
    if (page.topic) topics[id] = [page.topic];
    ctx.addNode({
      id,
      nodeType: 'StoryFragment',
      parentId: null,
      title: page.title,
      slug,
      paneIds: [],
      menuId: menu?.id || site.menuId || undefined,
      ...(home && { tractStackId: site.emptyHome!.tractStackId }),
      ...(kit.look && { meta: { look: kit.look }, metaChanged: ['look'] }),
      // An article keeps the day it was first published.
      created: page.published
        ? new Date(`${page.published}T12:00:00Z`)
        : new Date(),
      changed: new Date(),
    } as unknown as StoryFragmentNode);
    // What a shared link shows is the picture the page opens with.
    const first = /"(picture:p\d+)"/.exec(
      JSON.stringify(page.panes.map((part) => part.pane?.htmlAst?.tree || []))
    );
    const opening = first && pictures.get(first[1]);
    if (opening) shares[id] = opening;
    let last = id;
    if (page.article) {
      const picture = pictures.get(page.article.picture || '');
      if (picture) shares[id] = picture;
      ctx.addTemplatePane(
        id,
        articlePane(
          {
            title: page.title,
            when: dayInWords(page.published, kit.site.language),
            text: page.article.text,
          },
          picture || ''
        ),
        last,
        'after',
        { keepColour: true }
      );
    }
    for (const part of page.panes) {
      const pane = template(part);
      if (!pane) continue;
      const held: Record<string, string[]> = {};
      let reachable = true;
      for (const who of part.for || []) {
        const answer = answerOf(who.question, who.answer);
        if (answer) (held[answer.slug] ||= []).push(answer.value);
        else reachable = false;
      }
      // A section for somebody is never shown to everybody by mistake.
      if (!reachable) continue;
      const meta: Record<string, unknown> = {};
      if (Array.isArray(part.made)) meta.made = part.made;
      if (part.brief) meta.brief = part.brief;
      const added = {
        ...pane,
        title: '',
        slug: '',
        ...(Object.keys(held).length > 0 && { heldBeliefs: held }),
        ...(Object.keys(meta).length > 0 && {
          meta,
          metaChanged: Object.keys(meta),
        }),
      } as TemplatePane;
      const placed = ctx.addTemplatePane(id, added, last, 'after', {
        keepColour: true,
      });
      if (placed) from[placed] = part;
      last = placed ?? last;
    }
  }
  return {
    ctx,
    pages: pages.map(({ page, id, slug, home }) => ({
      id,
      slug,
      title: page.title,
      home,
    })),
    descriptions,
    questions: questions.map(({ belief, isNew, changed }) => ({
      belief,
      isNew,
      changed,
    })),
    menu,
    resources,
    categories,
    topics,
    shares,
    look: kit.look,
    logo: pictures.get(kit.site.logo || '') || '',
    left,
    from,
  };
}
