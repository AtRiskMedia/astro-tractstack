import { afterEach, describe, expect, it, vi } from 'vitest';
import { menusLinkingTo } from '@/utils/api/pagePublish';
import {
  getCachedFullContentMap,
  getFullContentMap,
  getStoryKeepContentMap,
} from '@/stores/analytics';
import { NodesContext } from '@/stores/nodes';
import {
  PublishFailedError,
  executeSavePipeline,
} from '@/utils/compositor/savePipeline';
import type { MenuNode } from '@/types/tractstack';

afterEach(() => vi.unstubAllGlobals());

const menu = (title: string, ...lisp: string[]) =>
  ({
    id: title,
    title,
    optionsPayload: lisp.map((actionLisp) => ({ name: 'x', actionLisp })),
  }) as unknown as MenuNode;

describe('the menus a page is linked from', () => {
  it('are those that go to it or to a section of it', () => {
    const menus = [
      menu('main', '(goto (storyFragment about))'),
      menu('foot', '(goto (home))', '(goto (storyFragmentPane about team))'),
      menu(
        'other',
        '(goto (storyFragment about-us))',
        '(goto (context about))'
      ),
    ];
    expect(menusLinkingTo(menus, 'about').map((item) => item.title)).toEqual([
      'main',
      'foot',
    ]);
    expect(menusLinkingTo(menus, 'about-us').map((item) => item.title)).toEqual(
      ['other']
    );
  });
});

describe('the two lists of pages', () => {
  it('never mix: what staff are given is not kept for visitors', async () => {
    const live = { id: 'a', type: 'StoryFragment', slug: 'a' };
    const draft = {
      id: 'b',
      type: 'StoryFragment',
      slug: 'b',
      isPublished: false,
    };
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      const cookie = new Headers(init?.headers).get('cookie');
      return new Response(
        JSON.stringify({
          data: { data: cookie ? [live, draft] : [live], lastUpdated: 1 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    const request = { headers: new Headers() } as Request;
    // A browser forbids setting this header; the server render does not.
    vi.spyOn(request.headers, 'get').mockReturnValue('admin_auth_default=x');
    expect(await getStoryKeepContentMap({ request }, 'two')).toHaveLength(2);
    expect(getCachedFullContentMap('two')).toEqual([]);
    expect(await getFullContentMap('two')).toEqual([live]);
    await getStoryKeepContentMap({ request }, 'two');
    expect(getCachedFullContentMap('two')).toEqual([live]);
  });
});

describe('a save that also publishes', () => {
  const run = async (publishPageId: string | null, publishAnswer = 200) => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const path = String(url).replace('http://go', '');
      asked.push(`${init?.method || 'GET'} ${path}`);
      const status = path.endsWith('/published') ? publishAnswer : 200;
      return new Response(
        JSON.stringify(
          status === 200 ? { success: true } : { error: 'no answer' }
        ),
        { status, headers: { 'Content-Type': 'application/json' } }
      );
    });
    const ctx = new NodesContext();
    ctx.addNode({
      id: 'sf',
      nodeType: 'StoryFragment',
      parentId: null,
      title: 'Page',
      slug: 'page',
      paneIds: [],
    } as never);
    const save = executeSavePipeline(
      ctx,
      {
        slug: 'page',
        isContext: false,
        isCreateMode: false,
        hydrate: false,
        tenantId: 'default',
        backendUrl: 'http://go',
        pendingHomePageId: null,
        publishPageId,
      },
      {
        setStage() {},
        setProgress() {},
        setStageProgress() {},
        logDebug() {},
        setIsIndeterminateStage() {},
      }
    );
    return {
      ctx,
      asked,
      outcome: await save.then(
        () => null,
        (error) => error
      ),
    };
  };
  const publishes = (asked: string[]) =>
    asked.filter((item) => item.endsWith('/published'));

  it('publishes nothing when it is a save alone', async () => {
    const { asked, outcome } = await run(null);
    expect(outcome).toBeNull();
    expect(publishes(asked)).toEqual([]);
  });

  it('publishes last, once everything is saved', async () => {
    const { asked, outcome } = await run('sf');
    expect(outcome).toBeNull();
    expect(publishes(asked)).toEqual([
      expect.stringContaining('storyfragments/sf/published'),
    ]);
    expect(asked.at(-1)).toContain('/published');
  });

  it('says so when only the publishing failed, and leaves nothing unsaved', async () => {
    const { ctx, outcome } = await run('sf', 500);
    expect(outcome).toBeInstanceOf(PublishFailedError);
    expect(outcome.message).toContain('Saved, but not published');
    expect(ctx.getDirtyNodes()).toEqual([]);
  });
});
