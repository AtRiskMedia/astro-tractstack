import { escapeHtml } from '@/utils/press/show';
import {
  isListKind,
  LIST_KINDS,
  type PressLists,
  type PressPane,
  type PressView,
} from '@/utils/press/api';
import type { Suitcase, SuitcasePane } from '@/utils/press/unpack';

const SHOWN = new Set([
  'h2',
  'h3',
  'h4',
  'p',
  'ul',
  'ol',
  'li',
  'strong',
  'em',
]);

// A plain pane as HTML enough to look at: its words, in their order.
export function plainHtml(template: any): string {
  const nodes: any[] = template?.gridLayout
    ? (template.gridLayout.nodes || []).flatMap((column: any) => [
        ...(column.nodes || []).map((node: any) =>
          node.parentId === column.id ? { ...node, parentId: '' } : node
        ),
      ])
    : (template?.markdown?.nodes || []).map((node: any) =>
        node.parentId === template.markdown.id
          ? { ...node, parentId: '' }
          : node
      );
  const under = (parent: string): string =>
    nodes
      .filter((node) => (node.parentId || '') === parent)
      .map((node) => {
        if (node.tagName === 'text') return escapeHtml(node.copy || '');
        const inside = under(node.id);
        return SHOWN.has(node.tagName)
          ? `<${node.tagName}>${inside}</${node.tagName}>`
          : inside;
      })
      .join('');
  return under('');
}

const PALETTE = {
  ink: '#111111',
  paper: '#ffffff',
  accent: '#111111',
  second: '#111111',
  quiet: '#eeeeee',
};

// A draft that was brought, as the screens show one that was made here.
export function viewOfSuitcase(kit: Suitcase, view: PressView): PressView {
  const shown = (pane: SuitcasePane): PressPane => {
    const options = (() => {
      try {
        return JSON.parse(pane.pane?.options || '{}');
      } catch {
        return {};
      }
    })();
    const list = String(pane.pane?.name || '').replace(/-list$/, '');
    const kind: PressPane['kind'] =
      pane.kind === 'creative'
        ? 'creative'
        : pane.kind === 'block' && isListKind(list)
          ? list
          : pane.pane?.video
            ? 'video'
            : pane.kind === 'standard'
              ? 'plain'
              : pane.pane?.name === 'contact-form'
                ? 'contact-form'
                : 'mailing-list';
    return {
      key: pane.key,
      kind,
      heading: options.title || pane.title,
      visibleText: pane.pane?.words || (options.text ? [options.text] : []),
      actions: options.button ? [{ label: options.button, href: '' }] : [],
      pictures: [],
      background: '#ffffff',
      onDark: false,
      videoId: pane.pane?.video || '',
      brief: null,
      draft: '',
      made: { brief: '', kind: 'creative', pane: pane.pane, edited: false },
      has: true,
      edited: pane.edited,
      visitor: pane.for?.[0]?.answer,
      answer: pane.for?.[0]?.answer,
    };
  };
  const home = kit.pages.find((page) => page.home) || kit.pages[0];
  const pages = [home, ...kit.pages.filter((page) => page !== home)];
  const lists = Object.fromEntries(
    LIST_KINDS.map((kind) => [kind, [...(kit.lists?.[kind] || [])]])
  ) as unknown as PressLists;
  // An article is a page of the file, and one of the news to a reader of the list.
  for (const page of kit.pages) {
    if (page.article) {
      lists.news.push({
        key: page.key,
        title: page.title,
        date: page.published,
        text: page.article.text,
        picture: page.article.picture,
        article: true,
      });
    }
  }
  lists.services = [];
  return {
    ...view,
    lists,
    whole: true,
    look: kit.look || {
      idea: '',
      palette: PALETTE,
      bands: [],
      fonts: '',
      rules: [],
    },
    question: kit.questions?.[0]?.question || '',
    candidate: (kit.questions || []).length > 0,
    pages: pages
      .filter((page) => !page.article)
      .map((page) => ({
        slug: page === home ? '/' : `/${page.key}`,
        title: page.title,
        description: page.description,
        panes: page.panes
          .filter((pane) => pane.kind !== 'question' && !pane.for?.length)
          .map(shown),
      })),
    held: home.panes.filter((pane) => pane.for?.length).map(shown),
  };
}

// The pictures of a suitcase, as the draft is drawn with them.
export const picturesOf = (kit: Suitcase): Record<string, string> =>
  Object.fromEntries(
    kit.pictures.map((picture) => [
      picture.id,
      `data:${picture.type};base64,${picture.data}`,
    ])
  );
