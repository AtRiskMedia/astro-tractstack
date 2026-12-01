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
import { RECIPE_DEFAULT_SEEK_BUTTON_LABEL } from '@/constants/pageRecipes';
import type {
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

// The design a moment's pane uses: `design` for the 1st, 3rd, 5th… of the
// chosen moments, `alternateDesign` for the others.
export function momentDesignRef(
  section: RecipeSection,
  index: number
): RecipeDesignRef | undefined {
  return index % 2 === 0 ? section.design : section.alternateDesign;
}

// The design shell sent with a run: the styled container the copy is written
// for.
export function designShellJson(entry: DesignLibraryEntry): string {
  return convertTemplateToAIShell(convertStorageToLiveTemplate(entry.template));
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
  pane.markdown.nodes = parseAiCopyHtml(html, pane.markdown.id);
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

// Assembles the whole page from scratch, in recipe order, from the copy
// generated so far. An instance with no copy yet gives no pane, no break and
// no chapter. Every call mints fresh ids; chapters link to the panes of the
// same call.
export function assembleVideoPage(
  input: AssembleVideoPageInput
): AssembledPane[] {
  const { recipe, designLibrary, resource, moments, instances } = input;
  const libGuid = bunnyVideoId(resource);

  // Moment panes first: the player's chapters link to them.
  const momentPanes: Record<
    string,
    { moment: ResolvedMoment; pane: TemplatePane; key: string }[]
  > = {};
  recipe.sections.forEach((section) => {
    if (section.kind !== 'moments') return;
    momentPanes[section.id] = [];
    moments.forEach((moment, index) => {
      const html = instances[moment.id]?.html;
      if (!html) return;
      const ref = momentDesignRef(section, index);
      const pane = buildCopyPane(requireDesign(designLibrary, ref), html);
      const secs = momentStartSeconds(moment);
      appendSeekButton(pane, section.seekButton, libGuid, secs);
      momentPanes[section.id].push({
        moment,
        pane,
        key: JSON.stringify([
          'moment',
          ref,
          html,
          secs,
          section.seekButton || null,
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
        template: buildCopyPane(
          requireDesign(designLibrary, section.design),
          html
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
      const breaks =
        section.breaks?.enabled && section.breaks.variants.length > 0
          ? section.breaks.variants
          : null;
      (momentPanes[section.id] || []).forEach((entry) => {
        if (breaks) {
          const index = moments.findIndex(
            (moment) => moment.id === entry.moment.id
          );
          const variant = breaks[index % breaks.length];
          const above = assembled[assembled.length - 1]?.template.bgColour;
          const breakPane = buildBreakPane(variant, above, entry.pane.bgColour);
          assembled.push({
            kind: 'break',
            key: JSON.stringify([
              'break',
              variant,
              above || null,
              entry.pane.bgColour || null,
            ]),
            template: breakPane,
          });
        }
        assembled.push({
          kind: 'copy',
          key: entry.key,
          instanceKey: entry.moment.id,
          template: entry.pane,
        });
      });
    }
  });

  return assembled;
}

// Puts an assembled page into a nodes context of its own, as a new, unsaved
// storyfragment ready for the save pipeline.
export function buildVideoPageContext(
  storyFragment: { id: string; title: string; slug: string },
  panes: AssembledPane[]
): NodesContext {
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
      'after'
    );
    if (paneId) lastPaneId = paneId;
  });
  return ctx;
}

// A context holding one pane, for PanesPreviewGenerator.
export function buildPanePreviewContext(pane: TemplatePane): NodesContext {
  const ctx = new NodesContext();
  ctx.isTemplate.set(true);
  ctx.addNode(createEmptyStorykeep('tmp'));
  ctx.addTemplatePane('tmp', pane);
  return ctx;
}
