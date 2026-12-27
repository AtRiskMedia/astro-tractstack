import { describe, expect, it } from 'vitest';
import {
  buildBlockPage,
  defaultBlockOptions,
} from '@/utils/compositor/blockPage';
import { transformLivePaneForSave } from '@/utils/etl/index';
import { withResourceType } from '@/utils/resourceTypes';
import { NodesContext } from '@/stores/nodes';
import type { StoryFragmentNode } from '@/types/compositorTypes';

const pageOf = (ctx: NodesContext, id: string) =>
  ctx.allNodes.get().get(id) as StoryFragmentNode;
const blocksOf = (ctx: NodesContext, id: string) =>
  pageOf(ctx, id).paneIds.map(
    (pane) =>
      (
        transformLivePaneForSave(ctx, pane, false).optionsPayload as {
          codeHookTarget?: string;
        }
      ).codeHookTarget
  );

describe('the first page of a kind of story', () => {
  it('is words to rewrite, then the blocks of the kind', () => {
    for (const [kind, blocks] of [
      ['bookings', ['service-list']],
      ['store', ['shopify-product-grid']],
      ['youtube', ['youtube-latest', 'youtube-video-grid']],
    ] as const) {
      const { ctx, id } = buildBlockPage(kind, { takenSlugs: [] });
      expect(blocksOf(ctx, id), kind).toEqual([undefined, ...blocks]);
      expect(pageOf(ctx, id).title.length).toBeGreaterThanOrEqual(5);
    }
  });

  it('shows the live broadcast only when broadcasts are followed', () => {
    const { ctx, id } = buildBlockPage('youtube', {
      takenSlugs: [],
      live: true,
    });
    expect(blocksOf(ctx, id)).toContain('youtube-live');
  });

  it('is always a new page, with pane slugs of its own', () => {
    const { ctx, id, slug } = buildBlockPage('bookings', {
      takenSlugs: ['book-a-time'],
    });
    expect(slug).not.toBe('book-a-time');
    const slugs = pageOf(ctx, id).paneIds.map(
      (pane) => transformLivePaneForSave(ctx, pane, false).slug
    );
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.every((item) => item.startsWith(slug))).toBe(true);
  });

  it('has the menu of the home page', () => {
    const { ctx, id } = buildBlockPage('store', {
      takenSlugs: [],
      menuId: 'menu-1',
    });
    expect(pageOf(ctx, id).menuId).toBe('menu-1');
  });

  it('is not made for a video, which has a way of its own', () => {
    expect(() => buildBlockPage('video', { takenSlugs: [] })).toThrow();
  });

  it('gives each block the options the editor gives it', () => {
    expect(JSON.parse(defaultBlockOptions('service-list')!).category).toBe(
      'product|service'
    );
    expect(defaultBlockOptions('youtube-latest')).not.toBeNull();
    expect(defaultBlockOptions('contact-form')).toContain('Send message');
  });
});

describe('the resource types of a feature', () => {
  it('bind a product to a service, whichever came first', () => {
    const one = withResourceType(withResourceType({}, 'service'), 'product');
    const two = withResourceType(withResourceType({}, 'product'), 'service');
    expect(one.product.serviceBound).toEqual(two.product.serviceBound);
    expect(one.product.serviceBound).toBeDefined();
    expect(
      withResourceType({}, 'product').product.serviceBound
    ).toBeUndefined();
  });
  it('leave the types a site has', () => {
    const mine = {
      people: { role: { type: 'string', optional: true } },
    } as never;
    expect(withResourceType(mine, 'youtube-video')).toMatchObject(mine);
  });
});
