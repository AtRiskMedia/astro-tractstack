import { madeRecorder, withMade } from '@/utils/compositor/paneMade';
import { ulid } from 'ulid';
import { NodesContext } from '@/stores/nodes';
import { cloneDeep } from '@/utils/helpers';
import { createEmptyStorykeep } from '@/utils/compositor/nodesHelper';
import {
  convertStorageToLiveTemplate,
  convertTemplateToAIShell,
} from '@/utils/compositor/designLibraryHelper';
import { parseAiCopyHtml } from '@/utils/compositor/aiPaneParser';
import { getTemplateVisualBreakPane } from '@/utils/compositor/TemplatePanes';
import { computeBreakColours } from '@/utils/compositor/breakColours';
import {
  computeStriping,
  STRIPING_META_KEY,
  type PaneStripe,
  type StripePair,
  type StripePaneInput,
} from '@/utils/compositor/striping';
import { RECIPE_DEFAULT_SEEK_BUTTON_LABEL } from '@/constants/pageRecipes';
import { STORY_META_KEY } from '@/types/pageRecipe';
import type {
  FlatNode,
  PaneNode,
  StoryFragmentNode,
  TemplateNode,
  TemplatePane,
  VideoMoment,
} from '@/types/compositorTypes';
import type {
  DesignLibraryConfig,
  DesignLibraryEntry,
  ResourceConfig,
} from '@/types/tractstack';
import type {
  PageRecipe,
  RecipeDesignRef,
  RecipeSection,
  RecipeSeekButton,
  RecipeValidationItem,
  StoryInstanceRecord,
  StoryRecord,
} from '@/types/pageRecipe';
import type { ResolvedMoment } from '@/utils/api/transcriptHelpers';

// What the wizard holds for one instance: the intro (keyed by its section id)
// or one moment (keyed by its moment id).
export interface VideoPageInstance {
  // The generated copy, as the backend returned it.
  html?: string;
  warnings?: RecipeValidationItem[];
  // The user's edit of the section's prompt, for this instance's runs only.
  override?: string;
  // What the transcript gave the run that wrote `html`.
  inputHash?: string;
  // What wrote `html`, as the backend named them.
  vendor?: string;
  model?: string;
}

// A generated pane with the record of what made it: the recipe section that
// was run and the model that answered. The section's id stands where an
// editor step names a prompt key.
export function withVideoMade(
  pane: TemplatePane,
  step: 'video-page' | 'rewrite-from-moment',
  sectionId: string,
  run: { vendor?: string; model?: string } | undefined
): TemplatePane {
  const made = madeRecorder(step);
  made.add({
    prompt: sectionId,
    vendor: run?.vendor || '',
    model: run?.model || '',
    secondTry: false,
  });
  return withMade(pane, made.record());
}

export type VideoPageInstances = Record<string, VideoPageInstance>;

// One pane of the assembled page, in page order.
export interface AssembledPane {
  kind: 'copy' | 'player' | 'break';
  // Identifies what the pane shows, whatever ids it was given: two assemblies
  // of the same content give the same key.
  key: string;
  // The intro's section id or the moment's id, for a copy pane.
  instanceKey?: string;
  // A copy pane's recipe section, and its moment when it has one.
  sectionId?: string;
  momentId?: string;
  // For a break: the id of the moment whose pane it stands in front of.
  breakOf?: string;
  // The pane takes its colours from the page's stripes: a moment pane or a
  // break of a striped page. Every other pane keeps its design's colour.
  auto?: boolean;
  template: TemplatePane;
  // The player pane's chapters.
  chapters?: VideoMoment[];
}

export interface AssembleVideoPageInput {
  recipe: PageRecipe;
  designLibrary: DesignLibraryConfig;
  resource: ResourceConfig;
  // The chosen moments, in position order.
  moments: ResolvedMoment[];
  instances: VideoPageInstances;
}

const HEADING_TAGS = ['h2', 'h3', 'h4', 'h5'];

function findDesign(
  designLibrary: DesignLibraryConfig,
  ref: RecipeDesignRef | undefined
): DesignLibraryEntry | undefined {
  if (!ref) return undefined;
  return designLibrary.find(
    (entry) => entry.category === ref.category && entry.title === ref.title
  );
}

function requireDesign(
  designLibrary: DesignLibraryConfig,
  ref: RecipeDesignRef | undefined
): DesignLibraryEntry {
  const entry = findDesign(designLibrary, ref);
  if (!entry) {
    throw new Error(
      ref
        ? `Design "${ref.category} / ${ref.title}" is not in the design library.`
        : 'A section of the recipe has no design.'
    );
  }
  return entry;
}

// The Bunny video id of a video resource: "LIB/GUID".
export function bunnyVideoId(resource: ResourceConfig): string {
  const payload = resource.optionsPayload || {};
  return `${String(payload.libraryId || '')}/${String(payload.guid || '')}`;
}

// The action of a seek button. Seconds are whole: the player parses an integer.
export function buildBunnyMomentLisp(libGuid: string, secs: number): string {
  return `(bunnyMoment (${libGuid} ${secs}))`;
}

// A moment's seek time and chapter bounds, in whole seconds.
export function momentStartSeconds(moment: ResolvedMoment): number {
  return Math.floor(moment.startMs / 1000);
}

export function momentEndSeconds(moment: ResolvedMoment): number {
  return Math.ceil(moment.endMs / 1000);
}

// The design of every moment pane. The page's stripes, not a second design,
// give the panes their alternating backgrounds.
export function momentDesignRef(
  section: RecipeSection
): RecipeDesignRef | undefined {
  return section.design;
}

// The recipe's stripe pair, when it has one.
export function recipeStripePair(recipe: PageRecipe): StripePair | null {
  const colours = recipe.striping?.colours;
  if (!colours || colours.length !== 2 || !colours[0] || !colours[1]) {
    return null;
  }
  return [colours[0], colours[1]];
}

// The design shell sent with a run: the styled container the copy is written
// for.
// `shownColour` replaces the design's own background: on a striped page the
// copy is written for the stripe its pane will show.
export function designShellJson(
  entry: DesignLibraryEntry,
  shownColour?: string
): string {
  const template = convertStorageToLiveTemplate(entry.template);
  if (shownColour) template.bgColour = shownColour;
  return convertTemplateToAIShell(template);
}

// A design-library entry holding generated copy in place of its own.
export function buildCopyPane(
  entry: DesignLibraryEntry,
  html: string
): TemplatePane {
  const pane = cloneDeep(convertStorageToLiveTemplate(entry.template));
  if (!pane.markdown) {
    throw new Error(
      `Design "${entry.category} / ${entry.title}" has no single text area to write copy into.`
    );
  }
  // The entry is the container: the copy brings no classes of its own for
  // headings and paragraphs, so the design's defaults style them.
  pane.markdown.nodes = parseAiCopyHtml(html, pane.markdown.id, {
    container: pane.markdown.defaultClasses || {},
  }).nodes;
  return pane;
}

// Adds the seek button to the end of a moment pane: a paragraph holding a
// button that plays the video from `secs`. The copy never writes it.
export function appendSeekButton(
  pane: TemplatePane,
  seekButton: RecipeSeekButton | undefined,
  libGuid: string,
  secs: number
): void {
  if (!pane.markdown) return;
  const paragraphId = ulid();
  const buttonId = ulid();
  const nodes: TemplateNode[] = [
    {
      id: paragraphId,
      nodeType: 'TagElement',
      parentId: pane.markdown.id,
      tagName: 'p',
    },
    {
      id: buttonId,
      nodeType: 'TagElement',
      parentId: paragraphId,
      tagName: 'button',
      buttonPayload: {
        callbackPayload: buildBunnyMomentLisp(libGuid, secs),
        buttonClasses: seekButton?.buttonClasses || {},
        buttonHoverClasses: seekButton?.buttonHoverClasses || {},
        bunnyPayload: { videoId: libGuid, t: String(secs) },
      },
    },
    {
      id: ulid(),
      nodeType: 'TagElement',
      parentId: buttonId,
      tagName: 'text',
      copy: seekButton?.label || RECIPE_DEFAULT_SEEK_BUTTON_LABEL,
    },
  ];
  pane.markdown.nodes = [...(pane.markdown.nodes || []), ...nodes];
}

// The text of a pane's first heading (h2 to h5), or '' when it has none.
export function firstHeadingText(pane: TemplatePane): string {
  const nodes = pane.markdown?.nodes || [];
  const heading = nodes.find(
    (node) => !!node.tagName && HEADING_TAGS.includes(node.tagName)
  );
  if (!heading) return '';

  const collect = (parentId: string | undefined): string =>
    nodes
      .filter((node) => !!parentId && node.parentId === parentId)
      .map((node) =>
        node.tagName === 'text' ? node.copy || '' : collect(node.id)
      )
      .join('');
  return collect(heading.id).replace(/\s+/g, ' ').trim();
}

// The player's chapters, sorted by start time.
export function buildChapters(
  entries: { moment: ResolvedMoment; pane: TemplatePane }[]
): VideoMoment[] {
  return entries
    .map(({ moment, pane }) => ({
      title: firstHeadingText(pane) || moment.label,
      startTime: momentStartSeconds(moment),
      endTime: momentEndSeconds(moment),
      linkedPaneId: pane.id,
    }))
    .sort((a, b) => a.startTime - b.startTime);
}

// The "Bunny Video" design entry with its player pointed at the video. The
// player node always comes from the entry; only its parameters are filled.
// With no chapters the third parameter is left out.
export function buildPlayerPane(
  entry: DesignLibraryEntry,
  libGuid: string,
  title: string,
  chapters: VideoMoment[]
): TemplatePane {
  const pane = cloneDeep(convertStorageToLiveTemplate(entry.template));
  const player = (pane.markdown?.nodes || []).find(
    (node) =>
      node.tagName === 'code' &&
      typeof node.copy === 'string' &&
      node.copy.startsWith('bunny(')
  );
  if (!player) {
    throw new Error(
      `Design "${entry.category} / ${entry.title}" has no Bunny video player.`
    );
  }
  player.copy = `bunny(${libGuid}|${title})`;
  player.codeHookParams =
    chapters.length > 0
      ? [libGuid, title, JSON.stringify(chapters)]
      : [libGuid, title];
  return pane;
}

// A visual break coloured for the panes above and below it.
export function buildBreakPane(
  variant: string,
  aboveColour: string | undefined,
  belowColour: string | undefined
): TemplatePane {
  const pane = getTemplateVisualBreakPane(variant);
  const { bgColour, svgFill } = computeBreakColours(
    aboveColour,
    belowColour,
    variant
  );
  pane.bgColour = bgColour;
  if (pane.bgPane && pane.bgPane.type === 'visual-break') {
    if (pane.bgPane.breakDesktop) pane.bgPane.breakDesktop.svgFill = svgFill;
    if (pane.bgPane.breakTablet) pane.bgPane.breakTablet.svgFill = svgFill;
    if (pane.bgPane.breakMobile) pane.bgPane.breakMobile.svgFill = svgFill;
  }
  pane.id = ulid();
  return pane;
}

// A visual break with no colours of its own, for a striped page: the page's
// stripes give it its colours wherever it stands.
export function buildAutoBreakPane(variant: string): TemplatePane {
  const pane = getTemplateVisualBreakPane(variant);
  delete pane.bgColour;
  if (pane.bgPane && pane.bgPane.type === 'visual-break') {
    if (pane.bgPane.breakDesktop) pane.bgPane.breakDesktop.svgFill = '';
    if (pane.bgPane.breakTablet) pane.bgPane.breakTablet.svgFill = '';
    if (pane.bgPane.breakMobile) pane.bgPane.breakMobile.svgFill = '';
  }
  pane.id = ulid();
  return pane;
}

// The break shape in front of a moment's pane: the section's shapes in turn,
// by the moment's place among the video's usable moments.
export function breakVariantOf(
  section: RecipeSection,
  momentIndex: number
): string | null {
  const variants =
    section.breaks?.enabled && section.breaks.variants.length > 0
      ? section.breaks.variants
      : null;
  if (!variants) return null;
  return variants[
    ((momentIndex % variants.length) + variants.length) % variants.length
  ];
}

// One moment's pane: the copy in the section's design, with its seek button.
export function buildMomentPane(
  section: RecipeSection,
  designLibrary: DesignLibraryConfig,
  libGuid: string,
  moment: ResolvedMoment,
  html: string
): TemplatePane {
  const pane = buildCopyPane(
    requireDesign(designLibrary, momentDesignRef(section)),
    html
  );
  appendSeekButton(
    pane,
    section.seekButton,
    libGuid,
    momentStartSeconds(moment)
  );
  return pane;
}

// A moment's chapter in the player, titled by its pane's first heading.
export function momentChapter(
  moment: ResolvedMoment,
  pane: TemplatePane,
  paneId: string
): VideoMoment {
  return {
    title: firstHeadingText(pane) || moment.label,
    startTime: momentStartSeconds(moment),
    endTime: momentEndSeconds(moment),
    linkedPaneId: paneId,
  };
}

// What the striping rule needs to know about each assembled pane.
export function assembledStripeInputs(
  panes: AssembledPane[]
): StripePaneInput[] {
  return panes.map((pane) => {
    const input: StripePaneInput = { id: pane.template.id || pane.key };
    if (pane.kind === 'break') {
      input.isBreak = true;
      const bgPane = pane.template.bgPane;
      if (bgPane && bgPane.type === 'visual-break') {
        input.breakVariant = bgPane.breakDesktop?.image || '';
      }
    }
    if (pane.template.bgColour) input.ownColour = pane.template.bgColour;
    return input;
  });
}

// What each assembled pane shows on the page, by its template's id: its own
// colour, or the stripe its place gives it. Empty without a stripe pair.
export function assembledStripes(
  panes: AssembledPane[],
  pair: StripePair | null
): Record<string, PaneStripe> {
  return computeStriping(assembledStripeInputs(panes), pair);
}

// Assembles the whole of a new page from scratch, in recipe order, from the
// copy generated so far. An instance with no copy yet gives no pane, no break
// and no chapter. Every call mints fresh ids; chapters link to the panes of
// the same call.
//
// When the recipe has a stripe pair the moment panes and their breaks are
// auto: they carry no colour of their own and take the page's stripes. The
// intro and the player keep their designs' colours.
export function assembleVideoPage(
  input: AssembleVideoPageInput
): AssembledPane[] {
  const { recipe, designLibrary, resource, moments, instances } = input;
  const libGuid = bunnyVideoId(resource);
  const striped = !!recipeStripePair(recipe);

  // Moment panes first: the player's chapters link to them.
  const momentPanes: Record<
    string,
    { moment: ResolvedMoment; pane: TemplatePane; key: string }[]
  > = {};
  recipe.sections.forEach((section) => {
    if (section.kind !== 'moments') return;
    momentPanes[section.id] = [];
    moments.forEach((moment) => {
      const html = instances[moment.id]?.html;
      if (!html) return;
      const pane = withVideoMade(
        buildMomentPane(section, designLibrary, libGuid, moment, html),
        'video-page',
        section.id,
        instances[moment.id]
      );
      if (striped) delete pane.bgColour;
      momentPanes[section.id].push({
        moment,
        pane,
        key: JSON.stringify([
          'moment',
          momentDesignRef(section),
          html,
          momentStartSeconds(moment),
          section.seekButton || null,
          striped,
        ]),
      });
    });
  });

  const assembled: AssembledPane[] = [];
  recipe.sections.forEach((section) => {
    if (section.kind === 'text') {
      const html = instances[section.id]?.html;
      if (!html) return;
      assembled.push({
        kind: 'copy',
        key: JSON.stringify(['text', section.design, html]),
        instanceKey: section.id,
        sectionId: section.id,
        template: withVideoMade(
          buildCopyPane(requireDesign(designLibrary, section.design), html),
          'video-page',
          section.id,
          instances[section.id]
        ),
      });
      return;
    }

    if (section.kind === 'player') {
      const chapters = buildChapters(
        recipe.sections
          .filter(
            (other) => other.kind === 'moments' && other.video === section.id
          )
          .flatMap((other) => momentPanes[other.id] || [])
      );
      assembled.push({
        kind: 'player',
        key: JSON.stringify([
          'player',
          section.design,
          libGuid,
          resource.title,
          chapters.map(({ title, startTime, endTime }) => [
            title,
            startTime,
            endTime,
          ]),
        ]),
        template: buildPlayerPane(
          requireDesign(designLibrary, section.design),
          libGuid,
          resource.title,
          chapters
        ),
        chapters,
      });
      return;
    }

    if (section.kind === 'moments') {
      (momentPanes[section.id] || []).forEach((entry) => {
        const index = moments.findIndex(
          (moment) => moment.id === entry.moment.id
        );
        const variant = breakVariantOf(section, index);
        if (variant) {
          if (striped) {
            assembled.push({
              kind: 'break',
              key: JSON.stringify(['break', variant, 'auto']),
              breakOf: entry.moment.id,
              auto: true,
              template: buildAutoBreakPane(variant),
            });
          } else {
            const above = assembled[assembled.length - 1]?.template.bgColour;
            assembled.push({
              kind: 'break',
              key: JSON.stringify([
                'break',
                variant,
                above || null,
                entry.pane.bgColour || null,
              ]),
              breakOf: entry.moment.id,
              template: buildBreakPane(variant, above, entry.pane.bgColour),
            });
          }
        }
        assembled.push({
          kind: 'copy',
          key: entry.key,
          instanceKey: entry.moment.id,
          sectionId: section.id,
          momentId: entry.moment.id,
          auto: striped,
          template: entry.pane,
        });
      });
    }
  });

  return assembled;
}

// A page in a nodes context of its own, with the id each assembled pane was
// given there (by the pane's place in the list).
export interface BuiltVideoPage {
  ctx: NodesContext;
  paneIds: string[];
}

// Puts an assembled page into a nodes context of its own, as a new, unsaved
// storyfragment ready for the save pipeline. With a stripe pair the page is
// striped: its `striping` meta is set, and the auto panes carry no colour.
export function buildVideoPageContext(
  storyFragment: { id: string; title: string; slug: string },
  panes: AssembledPane[],
  pair: StripePair | null = null
): BuiltVideoPage {
  const ctx = new NodesContext();
  ctx.addNode({
    id: storyFragment.id,
    nodeType: 'StoryFragment',
    parentId: null,
    title: storyFragment.title,
    slug: storyFragment.slug,
    paneIds: [],
    created: new Date(),
    changed: new Date(),
    // The save resolves the tractstack, as it does for a page made in the
    // editor.
  } as unknown as StoryFragmentNode);
  if (pair) {
    ctx.setPageMeta(storyFragment.id, STRIPING_META_KEY, { colours: pair });
  }

  const paneIds: string[] = [];
  let lastPaneId: string | null = null;
  panes.forEach((pane) => {
    const template = cloneDeep(pane.template);
    // An empty title and slug make the pane take them from the page.
    template.title = '';
    template.slug = '';
    const paneId = ctx.addTemplatePane(
      storyFragment.id,
      template,
      lastPaneId ?? storyFragment.id,
      'after',
      // Only the auto panes follow the stripes; the others keep the colour
      // their design gives them.
      { keepColour: !pane.auto }
    );
    paneIds.push(paneId || '');
    if (paneId) lastPaneId = paneId;
  });
  return { ctx, paneIds };
}

// The page record of a new page: which pane each instance was written into.
export function buildStoryRecord(input: {
  resourceId: string;
  recipeRef: string;
  panes: AssembledPane[];
  paneIds: string[];
  instances: VideoPageInstances;
  writtenAt: string;
}): StoryRecord {
  const { resourceId, recipeRef, panes, paneIds, instances, writtenAt } = input;
  const record: StoryRecord = {
    version: 1,
    resourceId,
    recipe: recipeRef,
    instances: {},
  };
  const breakOf: Record<string, string> = {};
  panes.forEach((pane, index) => {
    const paneId = paneIds[index];
    if (!paneId) return;
    if (pane.kind === 'player') record.playerPaneId = paneId;
    if (pane.kind === 'break' && pane.breakOf) breakOf[pane.breakOf] = paneId;
  });
  panes.forEach((pane, index) => {
    const paneId = paneIds[index];
    if (pane.kind !== 'copy' || !pane.instanceKey || !paneId) return;
    record.instances[pane.instanceKey] = storyInstanceRecord({
      sectionId: pane.sectionId || pane.instanceKey,
      momentId: pane.momentId,
      paneId,
      breakPaneId: breakOf[pane.instanceKey],
      instance: instances[pane.instanceKey],
      writtenAt,
    });
  });
  return record;
}

// One instance's entry in the page record.
export function storyInstanceRecord(input: {
  sectionId: string;
  momentId?: string;
  paneId: string;
  breakPaneId?: string;
  instance: VideoPageInstance | undefined;
  writtenAt: string;
}): StoryInstanceRecord {
  const entry: StoryInstanceRecord = {
    sectionId: input.sectionId,
    paneId: input.paneId,
    inputHash: input.instance?.inputHash || '',
    writtenAt: input.writtenAt,
  };
  if (input.momentId) entry.momentId = input.momentId;
  if (input.breakPaneId) entry.breakPaneId = input.breakPaneId;
  const override = input.instance?.override;
  if (override !== undefined && override.trim() !== '') {
    entry.override = override;
  }
  return entry;
}

// A context holding one pane, for PanesPreviewGenerator.
export function buildPanePreviewContext(pane: TemplatePane): NodesContext {
  const ctx = new NodesContext();
  ctx.isTemplate.set(true);
  ctx.addNode(createEmptyStorykeep('tmp'));
  ctx.addTemplatePane('tmp', pane);
  return ctx;
}

// --- A saved page -----------------------------------------------------------
//
// A story that is already saved is never assembled again. The page in the
// nodes context is the truth, and only the four functions below change it:
// redo one instance, add one moment, update one chapter, remove one instance.
// Each works on any nodes context that holds the page, the wizard's private
// one and the editor's alike.

// The page record a page carries, or null.
export function getStoryRecord(
  ctx: NodesContext,
  pageId: string
): StoryRecord | null {
  const page = ctx.allNodes.get().get(pageId) as StoryFragmentNode | undefined;
  const value = page?.meta?.[STORY_META_KEY] as StoryRecord | undefined;
  if (
    !value ||
    value.version !== 1 ||
    typeof value.resourceId !== 'string' ||
    typeof value.recipe !== 'string' ||
    !value.instances
  ) {
    return null;
  }
  return value;
}

// Whether a pane is on the page now.
export function isPaneOnPage(
  ctx: NodesContext,
  pageId: string,
  paneId: string | undefined
): boolean {
  if (!paneId) return false;
  const page = ctx.allNodes.get().get(pageId) as StoryFragmentNode | undefined;
  return !!page && (page.paneIds || []).includes(paneId);
}

// The colour a new pane would show at a place among the page's panes: the
// stripe of a pane inserted after `afterPaneId` (or first on the page, with
// null). Undefined on a page that is not striped.
export function stripeColourAfter(
  ctx: NodesContext,
  pageId: string,
  afterPaneId: string | null
): string | undefined {
  const page = ctx.allNodes.get().get(pageId) as StoryFragmentNode | undefined;
  const value = page?.meta?.[STRIPING_META_KEY] as
    | { colours?: unknown }
    | undefined;
  const colours = value?.colours;
  if (
    !Array.isArray(colours) ||
    colours.length !== 2 ||
    typeof colours[0] !== 'string' ||
    typeof colours[1] !== 'string'
  ) {
    return undefined;
  }
  const inputs = ctx.getStripeInputs(pageId);
  const upTo = afterPaneId
    ? inputs.findIndex((input) => input.id === afterPaneId) + 1
    : 0;
  const place = inputs.slice(0, upTo).filter((input) => !input.isBreak).length;
  return colours[place % 2];
}

// Redo one instance: the new pane's content replaces everything below the
// pane on the page, which keeps its id. On a striped page the pane goes in
// with no colour of its own; otherwise it takes its design's colour.
export function redoInstancePane(
  ctx: NodesContext,
  pageId: string,
  paneId: string,
  pane: TemplatePane
): void {
  const template = cloneDeep(pane);
  if (ctx.isPageStriped(pageId)) delete template.bgColour;
  ctx.restylePane(paneId, template);
}

// Where a new moment's pane goes: after the pane of the nearest earlier
// moment that is on the page; with none, before the pane of the nearest
// later one (and before its break, when it has one); with no moment pane on
// the page, after the player's pane; and when that is gone too, at the end.
export function newMomentAnchor(
  ctx: NodesContext,
  pageId: string,
  record: StoryRecord,
  // The video's usable moments, in order, and the one being added.
  momentIds: string[],
  momentId: string
): { paneId: string | null; location: 'before' | 'after' } {
  const index = momentIds.indexOf(momentId);
  const entryOf = (id: string) => {
    const entry = record.instances[id];
    return entry && isPaneOnPage(ctx, pageId, entry.paneId) ? entry : null;
  };
  for (let i = index - 1; i >= 0; i--) {
    const entry = entryOf(momentIds[i]);
    if (entry) return { paneId: entry.paneId, location: 'after' };
  }
  for (let i = index + 1; i < momentIds.length; i++) {
    const entry = entryOf(momentIds[i]);
    if (entry) {
      const first = isPaneOnPage(ctx, pageId, entry.breakPaneId)
        ? (entry.breakPaneId as string)
        : entry.paneId;
      return { paneId: first, location: 'before' };
    }
  }
  if (isPaneOnPage(ctx, pageId, record.playerPaneId)) {
    return { paneId: record.playerPaneId as string, location: 'after' };
  }
  const page = ctx.allNodes.get().get(pageId) as StoryFragmentNode | undefined;
  const last = page?.paneIds?.[page.paneIds.length - 1] || null;
  return { paneId: last, location: 'after' };
}

// Add one moment: its pane goes onto the page at the anchor, with a break in
// front of it when the section has breaks on. On a striped page both come in
// auto; otherwise the pane keeps its design's colour and the break is coloured
// once, from its neighbours. Returns the new pane ids.
export function addMomentPane(
  ctx: NodesContext,
  pageId: string,
  anchor: { paneId: string | null; location: 'before' | 'after' },
  pane: TemplatePane,
  breakVariant: string | null
): { paneId: string; breakPaneId?: string } {
  const page = ctx.allNodes.get().get(pageId) as StoryFragmentNode;
  const striped = ctx.isPageStriped(pageId);
  const insert = (
    template: TemplatePane,
    anchorId: string | null,
    location: 'before' | 'after'
  ): string => {
    const prepared = cloneDeep(template);
    // An empty title and slug make the pane take them from the page.
    prepared.title = '';
    prepared.slug = '';
    return (
      ctx.addTemplatePane(pageId, prepared, anchorId ?? pageId, location) || ''
    );
  };

  if (!breakVariant) {
    return { paneId: insert(pane, anchor.paneId, anchor.location) };
  }

  let breakPane: TemplatePane;
  if (striped) {
    breakPane = buildAutoBreakPane(breakVariant);
  } else {
    // The pane the break will stand under: the anchor itself, or the pane
    // before it.
    const paneIds = page.paneIds || [];
    const anchorIndex = anchor.paneId ? paneIds.indexOf(anchor.paneId) : -1;
    const aboveId =
      anchor.location === 'after'
        ? anchor.paneId
        : anchorIndex > 0
          ? paneIds[anchorIndex - 1]
          : null;
    const above = aboveId
      ? (ctx.allNodes.get().get(aboveId) as PaneNode | undefined)?.bgColour
      : undefined;
    breakPane = buildBreakPane(breakVariant, above, pane.bgColour);
  }
  const breakPaneId = insert(breakPane, anchor.paneId, anchor.location);
  const paneId = insert(pane, breakPaneId || anchor.paneId, 'after');
  return { paneId, breakPaneId: breakPaneId || undefined };
}

// The player node of a pane: the code node the Bunny widget lives in.
function findPlayerNode(ctx: NodesContext, paneId: string): FlatNode | null {
  const allNodes = ctx.allNodes.get();
  const queue = [...ctx.getChildNodeIDs(paneId)];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    const node = allNodes.get(id) as FlatNode | undefined;
    if (
      node &&
      node.tagName === 'code' &&
      typeof node.copy === 'string' &&
      node.copy.startsWith('bunny(')
    ) {
      return node;
    }
    queue.push(...ctx.getChildNodeIDs(id));
  }
  return null;
}

// The chapters a player node holds.
function readChapters(player: FlatNode): VideoMoment[] {
  const raw = player.codeHookParams?.[2];
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VideoMoment[]) : [];
  } catch {
    return [];
  }
}

// Writes a player node's chapters, sorted by start. With none the third
// parameter is left out, never written as "[]".
function writeChapters(
  ctx: NodesContext,
  player: FlatNode,
  chapters: VideoMoment[]
): void {
  const sorted = [...chapters].sort((a, b) => a.startTime - b.startTime);
  const next = cloneDeep(player);
  const [videoId, title] = (player.codeHookParams || []) as string[];
  next.codeHookParams =
    sorted.length > 0
      ? [videoId, title, JSON.stringify(sorted)]
      : [videoId, title];
  ctx.modifyNodes([next]);
}

// The chapters of the player in a pane of the page; empty when the pane holds
// no player.
export function readPlayerChapters(
  ctx: NodesContext,
  paneId: string
): VideoMoment[] {
  const player = findPlayerNode(ctx, paneId);
  return player ? readChapters(player) : [];
}

// The text of the first heading (h2 to h5) in a pane of a nodes context, or ''.
export function paneHeadingText(ctx: NodesContext, paneId: string): string {
  const allNodes = ctx.allNodes.get();
  const textOf = (id: string): string => {
    const node = allNodes.get(id) as FlatNode | undefined;
    if (node?.tagName === 'text') return node.copy || '';
    return ctx.getChildNodeIDs(id).map(textOf).join('');
  };
  const queue = [...ctx.getChildNodeIDs(paneId)];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    const node = allNodes.get(id) as FlatNode | undefined;
    if (node?.tagName && HEADING_TAGS.includes(node.tagName)) {
      return textOf(id).replace(/\s+/g, ' ').trim();
    }
    queue.push(...ctx.getChildNodeIDs(id));
  }
  return '';
}

// Update one chapter: the chapter linked to the pane is replaced, or added
// when the pane has none yet. Every other chapter is left as it is. Returns
// false, and writes nothing, when the player's pane is not on the page or
// holds no player.
export function updateChapter(
  ctx: NodesContext,
  pageId: string,
  playerPaneId: string | undefined,
  chapter: VideoMoment
): boolean {
  if (!isPaneOnPage(ctx, pageId, playerPaneId)) return false;
  const player = findPlayerNode(ctx, playerPaneId as string);
  if (!player) return false;
  const chapters = readChapters(player);
  const index = chapters.findIndex(
    (existing) => existing.linkedPaneId === chapter.linkedPaneId
  );
  if (index === -1) chapters.push(chapter);
  else chapters[index] = { ...chapters[index], ...chapter };
  writeChapters(ctx, player, chapters);
  return true;
}

// Remove one instance: its pane, the break the record names for it, and its
// chapter go from the page. Nothing else changes.
export function removeInstancePanes(
  ctx: NodesContext,
  pageId: string,
  playerPaneId: string | undefined,
  entry: StoryInstanceRecord
): void {
  if (isPaneOnPage(ctx, pageId, playerPaneId)) {
    const player = findPlayerNode(ctx, playerPaneId as string);
    if (player) {
      const chapters = readChapters(player);
      const kept = chapters.filter(
        (chapter) => chapter.linkedPaneId !== entry.paneId
      );
      if (kept.length !== chapters.length) writeChapters(ctx, player, kept);
    }
  }
  if (isPaneOnPage(ctx, pageId, entry.breakPaneId)) {
    ctx.deleteNode(entry.breakPaneId as string);
  }
  if (isPaneOnPage(ctx, pageId, entry.paneId)) {
    ctx.deleteNode(entry.paneId);
  }
}
