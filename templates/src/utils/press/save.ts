import { TractStackAPI } from '@/utils/api';
import { goBackendUrl } from '@/utils/goBackend';
import { createBelief, saveBelief } from '@/utils/api/beliefConfig';
import { createMenu } from '@/utils/api/menuConfig';
import { setPagePublished } from '@/utils/api/pagePublish';
import { executeSavePipeline } from '@/utils/compositor/savePipeline';
import {
  fullContentMapStore,
  setPendingImageOperation,
  storyFragmentTopicsStore,
} from '@/stores/storykeep';
import { press } from '@/utils/press/api';
import { getFullBrandConfig } from '@/utils/api/brandConfig';
import { brandColours } from '@/utils/press/look';
import { shareImage, siteCard } from '@/utils/siteImages';
import { cardDesignOf } from '@/utils/socialCard';
import { siteCategories } from '@/utils/api/listCategories';
import { createResource } from '@/utils/api/resourceConfig';
import { LIST_BLOCKS } from '@/constants/listBlocks';
import { release } from '@/utils/compositor/paneMade';
import {
  unpack,
  type Belief,
  type SiteFacts,
  type Suitcase,
  type Unpacked,
} from '@/utils/press/unpack';
import type { FullContentMapItem } from '@/types/tractstack';

// Saves a finished draft as pages. What was unpacked is kept between tries, so one that
// failed halfway goes on with the same ids and makes nothing twice.

const tenantId = () => window.TRACTSTACK_CONFIG?.tenantId || 'default';

async function siteFacts(blocks: string[]): Promise<{
  facts: SiteFacts;
  contentMap: FullContentMapItem[];
}> {
  const api = new TractStackAPI(tenantId());
  const answer = await api.get<any>('/api/v1/content/full-map');
  if (!answer.success) throw new Error('Could not read the site. Try again.');
  const contentMap: FullContentMapItem[] =
    answer.data?.data || answer.data || [];
  const beliefIds = contentMap
    .filter((item) => item.type === 'Belief')
    .map((item) => item.id);
  const beliefs = beliefIds.length
    ? (await api.post<any>('/api/v1/nodes/beliefs', { beliefIds })).data
        ?.beliefs || []
    : [];
  // Looked at now, just before the save: someone may have written it meanwhile.
  const home = (await api.get<any>('/api/v1/nodes/storyfragments/home')).data;
  const empty =
    home && home.isPublished === false && (home.paneIds || []).length === 0;
  const menus = contentMap.filter((item) => item.type === 'Menu');
  return {
    contentMap,
    facts: {
      takenSlugs: contentMap.map((item) => item.slug),
      beliefs: beliefs as Belief[],
      emptyHome: empty
        ? {
            id: home.id,
            slug: home.slug,
            tractStackId: home.tractStackId,
            menuId: home.menuId,
          }
        : null,
      blocks,
      categories: await siteCategories(tenantId()),
      hasMenu: menus.length > 0,
      menuId: home?.menuId || (menus.length === 1 ? menus[0].id : undefined),
    },
  };
}

export interface SavedDraft extends Unpacked {
  // The slug of the question the pages ask, or ''.
  belief: string;
}

export interface DraftSaver {
  save: (onStage: (words: string) => void) => Promise<SavedDraft>;
}

export function draftSaver(buildId: string, blocks: string[]): DraftSaver {
  let unpacked: Unpacked | null = null;
  const done = {
    menu: false,
    categories: false,
    questions: new Set<string>(),
    resources: new Set<string>(),
  };
  return {
    async save(onStage) {
      if (!unpacked) {
        onStage('Fetching the pictures at full size…');
        await press('full', { id: buildId }).catch(() => null);
        onStage('Putting the pages together…');
        const kit = await press<Suitcase>('suitcase', {
          id: buildId,
          release: release(),
        });
        const { facts, contentMap } = await siteFacts(blocks);
        fullContentMapStore.set(contentMap);
        unpacked = unpack(kit, facts);
      }
      for (const { belief, isNew, changed } of unpacked.questions) {
        if ((!isNew && !changed) || done.questions.has(belief.id)) continue;
        const state = { ...belief, customValues: belief.customValues || [] };
        await (isNew ? createBelief : saveBelief)(tenantId(), state);
        done.questions.add(belief.id);
      }
      if (unpacked.categories.length > 0 && !done.categories) {
        // Read again just before: only what is missing is added to what is there.
        const present = await siteCategories(tenantId());
        for (const { hook, name } of unpacked.categories) {
          present[name] = present[name] || LIST_BLOCKS[hook].fields;
        }
        const kept = await new TractStackAPI(tenantId()).put(
          '/api/v1/config/brand',
          { KNOWN_RESOURCES: present }
        );
        if (!kept.success) throw new Error(kept.error || 'Could not save');
        done.categories = true;
      }
      for (const [index, resource] of unpacked.resources.entries()) {
        if (done.resources.has(resource.slug)) continue;
        onStage(
          `Adding your people, news and events: ${index + 1} of ${unpacked.resources.length}…`
        );
        await createResource(tenantId(), resource as any);
        done.resources.add(resource.slug);
      }
      if (unpacked.menu && !done.menu) {
        // The server names the menu; the pages must point at the name it gave.
        const made: { menuId?: string } | undefined = (await createMenu(
          tenantId(),
          unpacked.menu
        )) as any;
        if (!made?.menuId) {
          throw new Error('The menu was not saved. Try again.');
        }
        for (const page of unpacked.pages) {
          const node = unpacked.ctx.allNodes.get().get(page.id);
          unpacked.ctx.modifyNodes([{ ...node, menuId: made.menuId } as any], {
            recordHistory: false,
          });
        }
        done.menu = true;
      }
      for (const [id, description] of Object.entries(unpacked.descriptions)) {
        storyFragmentTopicsStore.setKey(id, {
          topics: (unpacked.topics[id] || []).map((title) => ({ title })),
          description,
        });
      }
      onStage('Drawing the pictures for shared links…');
      const brand = await getFullBrandConfig(tenantId()).catch(() => null);
      const [ink, paper] =
        (unpacked.look && brandColours(unpacked.look.palette)) || [];
      const card =
        !brand?.OGCARD_BG && ink && paper
          ? { background: `#${ink}`, text: `#${paper}` }
          : cardDesignOf(brand);
      for (const { id, title } of unpacked.pages) {
        const picture = unpacked.shares[id];
        const data =
          (picture && (await shareImage(picture).catch(() => ''))) ||
          (await siteCard(title, card, unpacked!.logo).catch(() => ''));
        if (data) {
          setPendingImageOperation(id, {
            type: 'upload',
            data,
            filename: `${id}-og.${data.startsWith('data:image/png') ? 'png' : 'jpg'}`,
          });
        }
      }
      onStage('Saving the pages…');
      await executeSavePipeline(
        unpacked.ctx,
        {
          slug: unpacked.pages[0].slug,
          isContext: false,
          isCreateMode: true,
          tenantId: tenantId(),
          backendUrl: goBackendUrl(),
          pendingHomePageId: null,
        },
        {
          setStage: (stage) => {
            if (stage === 'PROCESSING_STYLES') onStage('Finishing the styles…');
          },
          setProgress: () => {},
          setStageProgress: () => {},
          logDebug: () => {},
          setIsIndeterminateStage: () => {},
        }
      );
      const belief = unpacked.questions[0]?.belief.slug || '';
      await press('saved', { id: buildId }, { belief });
      return { ...unpacked, belief };
    },
  };
}

// The other pages first, then home, so that no menu leads to a page nobody can see.
export async function publishTogether(pages: Unpacked['pages']): Promise<void> {
  for (const page of [
    ...pages.filter((page) => !page.home),
    ...pages.filter((page) => page.home),
  ]) {
    await setPagePublished(tenantId(), page.id, true);
  }
}
