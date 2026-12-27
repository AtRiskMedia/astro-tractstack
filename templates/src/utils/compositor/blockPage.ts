import { ulid } from 'ulid';
import { NodesContext } from '@/stores/nodes';
import { plainPane } from '@/utils/compositor/visitorQuestion';
import { youtubeCodeHookDefaultOptions } from '@/utils/youtubeViews';
import { findUniqueSlug } from '@/utils/helpers';
import {
  buildFormBlockOptions,
  isFormBlock,
  parseFormBlockOptions,
} from '@/utils/formBlocks';
import { buildListOptions, isListBlock } from '@/constants/listBlocks';
import type { FeatureId } from '@/utils/api/featuresConfig';
import type { StoryFragmentNode, TemplatePane } from '@/types/compositorTypes';

// The options a ready-made block starts with, or null for one that needs none.
export function defaultBlockOptions(block: string): string | null {
  if (block === 'shopify-product-grid' || block === 'service-list') {
    return JSON.stringify({
      category: 'product|service',
      group: '',
      title: '',
      bgColor: '#f9f9f9',
    });
  }
  if (isFormBlock(block)) {
    return buildFormBlockOptions(parseFormBlockOptions(block, null));
  }
  if (isListBlock(block)) return buildListOptions(block, {});
  return youtubeCodeHookDefaultOptions(block);
}

// A pane that shows a ready-made block.
export function blockPane(block: string): TemplatePane {
  const options = defaultBlockOptions(block);
  return {
    id: ulid(),
    nodeType: 'Pane',
    title: block,
    slug: '',
    isDecorative: false,
    parentId: '',
    codeHookTarget: block,
    ...(options !== null && { codeHookPayload: { options } }),
  } as TemplatePane;
}

interface PageOfBlocks {
  title: string;
  slug: string;
  words: string;
  blocks: string[];
}

// The first page of each kind of story that is made of blocks. (A video's page is made
// from its moments: see videoPageAssembler.)
const FIRST_PAGES: Partial<Record<FeatureId, PageOfBlocks>> = {
  bookings: {
    title: 'Book a time',
    slug: 'book-a-time',
    words:
      '<h2>Book a time</h2><p>Choose a service, then a time that suits you.</p>',
    blocks: ['service-list'],
  },
  youtube: {
    title: 'Watch our videos',
    slug: 'watch-our-videos',
    words:
      '<h2>Watch our videos</h2><p>The latest one first, then all the others.</p>',
    blocks: ['youtube-latest', 'youtube-video-grid'],
  },
  store: {
    title: 'Visit our shop',
    slug: 'visit-our-shop',
    words: '<h2>Visit our shop</h2><p>Everything we have for sale.</p>',
    blocks: ['shopify-product-grid'],
  },
};

export interface BuiltBlockPage {
  ctx: NodesContext;
  id: string;
  slug: string;
}

// Builds a new page for a kind of story, ready for the save pipeline: a line of plain
// words to rewrite, then the kind's blocks. It never changes a page that exists.
export function buildBlockPage(
  kind: FeatureId,
  options: {
    // Every page and pane slug of the site.
    takenSlugs: string[];
    // The home page's menu, so the new page is part of the site.
    menuId?: string;
    // The channel's live broadcasts are followed.
    live?: boolean;
  }
): BuiltBlockPage {
  const first = FIRST_PAGES[kind];
  if (!first) throw new Error(`There is no page of blocks for ${kind}`);
  const id = ulid();
  const slug = findUniqueSlug(first.slug, options.takenSlugs);
  const ctx = new NodesContext();
  ctx.addNode({
    id,
    nodeType: 'StoryFragment',
    parentId: null,
    title: first.title,
    slug,
    paneIds: [],
    ...(options.menuId && { menuId: options.menuId }),
    created: new Date(),
    changed: new Date(),
    // The save resolves the tractstack, as for a page made in the editor.
  } as unknown as StoryFragmentNode);

  const blocks =
    kind === 'youtube' && options.live
      ? ['youtube-live', ...first.blocks]
      : first.blocks;
  let last = id;
  for (const pane of [plainPane(first.words), ...blocks.map(blockPane)]) {
    // With no title and slug of its own a pane takes them from the page.
    last =
      ctx.addTemplatePane(
        id,
        { ...pane, title: '', slug: '' },
        last,
        'after'
      ) ?? last;
  }
  return { ctx, id, slug };
}
