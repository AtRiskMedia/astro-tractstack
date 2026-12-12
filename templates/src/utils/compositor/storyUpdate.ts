import { atom } from 'nanostores';
import { NodesContext } from '@/stores/nodes';
import { cloneDeep } from '@/utils/helpers';
import {
  addMomentPane,
  breakVariantOf,
  buildCopyPane,
  buildMomentPane,
  bunnyVideoId,
  getStoryRecord,
  isPaneOnPage,
  momentChapter,
  newMomentAnchor,
  redoInstancePane,
  removeInstancePanes,
  storyInstanceRecord,
  stripeColourAfter,
  updateChapter,
  type VideoPageInstances,
} from '@/utils/compositor/videoPageAssembler';
import { STORY_META_KEY } from '@/types/pageRecipe';
import type {
  LoadData,
  StoryFragmentNode,
  TemplatePane,
} from '@/types/compositorTypes';
import type { DesignLibraryConfig, ResourceConfig } from '@/types/tractstack';
import type {
  PageRecipe,
  RecipeSection,
  StoryRecord,
} from '@/types/pageRecipe';
import type { ResolvedMoment } from '@/utils/api/transcriptHelpers';

// A saved story's page, as it was loaded, in a nodes context of its own.
// Nothing in it is marked changed.
export function loadStoryPage(loadData: LoadData): NodesContext {
  const ctx = new NodesContext();
  ctx.buildNodesTreeFromRowDataMadeNodes(cloneDeep(loadData));
  return ctx;
}

export interface StoryUpdateInput {
  // The page's full payload, as loaded. It is never changed.
  loadData: LoadData;
  pageId: string;
  recipe: PageRecipe;
  designLibrary: DesignLibraryConfig;
  resource: ResourceConfig;
  // The video's usable moments, in order.
  moments: ResolvedMoment[];
  // What was written in this session: only instances with `html` count.
  instances: VideoPageInstances;
  // The record keys of deleted moments whose panes are to be removed.
  removals: string[];
  writtenAt: string;
}

export interface StoryUpdateResult {
  // The page with this session's changes applied: what Review shows and what
  // the save stores.
  ctx: NodesContext;
  // The page record after the changes; null when the page had none.
  record: StoryRecord | null;
  // The pane each instance is in on the changed page, by instance key.
  paneOf: Record<string, string>;
  // Instance keys whose pane on the page is replaced, added and removed.
  replaced: string[];
  added: string[];
  removed: string[];
  // A chapter could not be written: the player's pane is not on the page.
  chaptersSkipped: boolean;
  // Something on the page changes.
  changed: boolean;
}

function findDesignEntry(
  designLibrary: DesignLibraryConfig,
  section: RecipeSection
) {
  const ref = section.design;
  const entry = ref
    ? designLibrary.find(
        (candidate) =>
          candidate.category === ref.category && candidate.title === ref.title
      )
    : undefined;
  if (!entry) {
    throw new Error(
      ref
        ? `Design "${ref.category} / ${ref.title}" is not in the design library.`
        : 'A section of the recipe has no design.'
    );
  }
  return entry;
}

// Applies a session's changes to a saved story. The page is rebuilt from its
// loaded payload every time, then changed pane by pane, so the same inputs
// always give the same page: a pane that was not written, redone or removed
// in this session is exactly as it was loaded.
//
//  - An instance written in this session whose pane is on the page: that
//    pane's content is replaced (the pane keeps its id).
//  - One whose pane is not on the page: a new pane is added. A moment's goes
//    where its place among the moments puts it; a text section's goes first
//    on the page.
//  - A removal: the pane, its break and its chapter go.
//  - Only the touched panes' chapters change.
export function applyStoryUpdate(input: StoryUpdateInput): StoryUpdateResult {
  const { loadData, pageId, recipe, designLibrary, resource, moments } = input;
  const ctx = loadStoryPage(loadData);
  const stored = getStoryRecord(ctx, pageId);
  const result: StoryUpdateResult = {
    ctx,
    record: stored,
    paneOf: {},
    replaced: [],
    added: [],
    removed: [],
    chaptersSkipped: false,
    changed: false,
  };
  if (!stored) return result;

  const record: StoryRecord = cloneDeep(stored);
  const libGuid = bunnyVideoId(resource);
  const momentIds = moments.map((moment) => moment.id);

  // Entries whose pane the user deleted in the editor no longer name anything.
  Object.keys(record.instances).forEach((key) => {
    if (!isPaneOnPage(ctx, pageId, record.instances[key].paneId)) {
      delete record.instances[key];
    }
  });

  input.removals.forEach((key) => {
    const entry = record.instances[key];
    if (!entry) return;
    removeInstancePanes(ctx, pageId, record.playerPaneId, entry);
    delete record.instances[key];
    result.removed.push(key);
  });

  const write = (
    key: string,
    section: RecipeSection,
    pane: TemplatePane,
    moment: ResolvedMoment | null,
    momentIndex: number
  ) => {
    const entry = record.instances[key];
    let paneId: string;
    let breakPaneId = entry?.breakPaneId;
    if (entry) {
      redoInstancePane(ctx, pageId, entry.paneId, pane);
      paneId = entry.paneId;
      result.replaced.push(key);
    } else if (moment) {
      const anchor = newMomentAnchor(ctx, pageId, record, momentIds, key);
      const added = addMomentPane(
        ctx,
        pageId,
        anchor,
        pane,
        breakVariantOf(section, momentIndex)
      );
      paneId = added.paneId;
      breakPaneId = added.breakPaneId;
      result.added.push(key);
    } else {
      // A text section whose pane is gone goes back first on the page.
      const page = ctx.allNodes.get().get(pageId) as StoryFragmentNode;
      const first = page.paneIds?.[0] || null;
      paneId = addMomentPane(
        ctx,
        pageId,
        { paneId: first, location: 'before' },
        pane,
        null
      ).paneId;
      result.added.push(key);
    }
    if (moment) {
      const written = updateChapter(
        ctx,
        pageId,
        record.playerPaneId,
        momentChapter(moment, pane, paneId)
      );
      if (!written) result.chaptersSkipped = true;
    }
    record.instances[key] = storyInstanceRecord({
      sectionId: section.id,
      momentId: moment?.id,
      paneId,
      breakPaneId,
      instance: input.instances[key],
      writtenAt: input.writtenAt,
    });
  };

  recipe.sections.forEach((section) => {
    if (section.kind === 'text') {
      const html = input.instances[section.id]?.html;
      if (!html) return;
      write(
        section.id,
        section,
        buildCopyPane(findDesignEntry(designLibrary, section), html),
        null,
        0
      );
    } else if (section.kind === 'moments') {
      moments.forEach((moment, index) => {
        const html = input.instances[moment.id]?.html;
        if (!html) return;
        write(
          moment.id,
          section,
          buildMomentPane(section, designLibrary, libGuid, moment, html),
          moment,
          index
        );
      });
    }
  });

  Object.entries(record.instances).forEach(([key, entry]) => {
    result.paneOf[key] = entry.paneId;
  });
  result.record = record;
  result.changed =
    result.replaced.length > 0 ||
    result.added.length > 0 ||
    result.removed.length > 0;
  // The record is saved with the page, and only when the page changes.
  if (result.changed) ctx.setPageMeta(pageId, STORY_META_KEY, record);
  return result;
}

// The colour the pane of an instance will show once written, on a striped
// page: for a pane on the page, the stripe of its place (a redone pane is
// auto); for a new moment, the stripe of the place it will be put. Undefined
// on a page that is not striped.
export function storyShellColour(
  ctx: NodesContext,
  pageId: string,
  record: StoryRecord,
  momentIds: string[],
  key: string
): string | undefined {
  if (!ctx.isPageStriped(pageId)) return undefined;
  const entry = record.instances[key];
  if (entry && isPaneOnPage(ctx, pageId, entry.paneId)) {
    return ctx.getPaneStripe(entry.paneId)?.background;
  }
  const page = ctx.allNodes.get().get(pageId) as StoryFragmentNode | undefined;
  const paneIds = page?.paneIds || [];
  if (!momentIds.includes(key)) {
    // A text section goes first on the page.
    return stripeColourAfter(ctx, pageId, null);
  }
  const anchor = newMomentAnchor(ctx, pageId, record, momentIds, key);
  if (anchor.location === 'after') {
    return stripeColourAfter(ctx, pageId, anchor.paneId);
  }
  const index = anchor.paneId ? paneIds.indexOf(anchor.paneId) : -1;
  return stripeColourAfter(ctx, pageId, index > 0 ? paneIds[index - 1] : null);
}

// The instance a pane of a story was written from: the page record's entry
// that names the pane, with its key. Null for any other pane, and for a pane
// of a page that has no record.
export function storyInstanceOfPane(
  ctx: NodesContext,
  paneId: string
): {
  pageId: string;
  key: string;
  record: StoryRecord;
} | null {
  const pane = ctx.allNodes.get().get(paneId);
  if (!pane?.parentId) return null;
  const record = getStoryRecord(ctx, pane.parentId);
  if (!record) return null;
  const key = Object.keys(record.instances).find(
    (candidate) => record.instances[candidate].paneId === paneId
  );
  return key ? { pageId: pane.parentId, key, record } : null;
}

// Rewrite one pane of a story in the editor: the new pane replaces the
// pane's content, a moment's chapter in the player follows its new heading
// and present times, and the page record takes the run's input hash and
// prompt edit. The three are recorded in one tick, so they are one undo step:
// one undo puts the pane, the chapter and the record back together.
export function applyStoryRewrite(
  ctx: NodesContext,
  input: {
    pageId: string;
    key: string;
    pane: TemplatePane;
    // The moment the pane is written from; null for a text section.
    moment: ResolvedMoment | null;
    inputHash: string;
    override?: string;
    writtenAt: string;
  }
): void {
  const record = getStoryRecord(ctx, input.pageId);
  const entry = record?.instances[input.key];
  if (!record || !entry || !isPaneOnPage(ctx, input.pageId, entry.paneId)) {
    return;
  }
  redoInstancePane(ctx, input.pageId, entry.paneId, input.pane);
  if (input.moment) {
    updateChapter(
      ctx,
      input.pageId,
      record.playerPaneId,
      momentChapter(input.moment, input.pane, entry.paneId)
    );
  }
  ctx.setPageMeta(input.pageId, STORY_META_KEY, {
    ...record,
    instances: {
      ...record.instances,
      [input.key]: storyInstanceRecord({
        sectionId: entry.sectionId,
        momentId: entry.momentId,
        paneId: entry.paneId,
        breakPaneId: entry.breakPaneId,
        instance: { inputHash: input.inputHash, override: input.override },
        writtenAt: input.writtenAt,
      }),
    },
  });
}

// A view of a page's context that PanesPreviewGenerator takes for one of its
// panes: the generator previews the pane its context's root names.
export function panePreviewView(
  ctx: NodesContext,
  paneId: string
): NodesContext {
  const view = Object.create(ctx) as NodesContext;
  view.rootNodeId = atom<string>(paneId);
  return view;
}
