import { goBackendUrl } from '@/utils/goBackend';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { ulid } from 'ulid';
import ArrowPathRoundedSquareIcon from '@heroicons/react/24/outline/ArrowPathRoundedSquareIcon';
import CheckIcon from '@heroicons/react/24/outline/CheckIcon';
import XMarkIcon from '@heroicons/react/24/outline/XMarkIcon';
import ChevronLeftIcon from '@heroicons/react/24/outline/ChevronLeftIcon';
import ChevronRightIcon from '@heroicons/react/24/outline/ChevronRightIcon';
import ExclamationTriangleIcon from '@heroicons/react/24/outline/ExclamationTriangleIcon';
import { formatTimecode } from '@/components/storykeep/transcript/transcriptUtils';
import {
  PanesPreviewGenerator,
  type PanePreviewRequest,
  type PaneFragmentResult,
} from '@/components/compositor/preview/PanesPreviewGenerator';
import { TractStackAPI } from '@/utils/api';
import { recipeHelpers } from '@/utils/api/recipeHelpers';
import {
  transcriptHelpers,
  type ResolvedMoment,
} from '@/utils/api/transcriptHelpers';
import {
  executeSavePipeline,
  PublishFailedError,
  SessionExpiredError,
  type SaveStage,
} from '@/utils/compositor/savePipeline';
import SignInDialog from '@/components/edit/state/SignInDialog';
import {
  assembleVideoPage,
  assembledStripes,
  buildPanePreviewContext,
  buildStoryRecord,
  buildVideoPageContext,
  designShellJson,
  getStoryRecord,
  isPaneOnPage,
  momentDesignRef,
  paneHeadingText,
  readPlayerChapters,
  recipeStripePair,
  type AssembledPane,
  type VideoPageInstances,
} from '@/utils/compositor/videoPageAssembler';
import {
  applyStoryUpdate,
  loadStoryPage,
  panePreviewView,
  storyShellColour,
  type StoryUpdateResult,
} from '@/utils/compositor/storyUpdate';
import type { PaneStripe } from '@/utils/compositor/striping';
import type { NodesContext } from '@/stores/nodes';
import type { DesignLibraryConfig } from '@/types/tractstack';
import type {
  LoadData,
  PaneNode,
  StoryFragmentNode,
  VideoMoment,
} from '@/types/compositorTypes';
import {
  STORY_META_KEY,
  type RecipeDesignRef,
  type RecipeInputHashItem,
  type RecipeSection,
} from '@/types/pageRecipe';
import type { VideoPageSetupResult } from './VideoPageSetup';

// What the wizard keeps in sessionStorage so a browser refresh doesn't lose
// the work. It holds choices and generated copy only, never pane or node ids:
// the page is assembled, or the saved page changed, again from these.
export interface StoredVideoPageWizard {
  // `create`: a new page. `update`: the wizard is open on a saved story.
  mode: 'create' | 'update';
  // The saved page, in update mode.
  storyFragmentId?: string;
  resourceId: string;
  // "<category>/<name>"
  recipe: string;
  title: string;
  slug: string;
  // Each instance with copy also holds the input hash of the run that wrote
  // it, so copy written before its source changed is not brought back.
  instances: VideoPageInstances;
  // Update mode: the deleted moments marked for removal from the page.
  removals?: string[];
}

const STORAGE_KEY = 'videoPageWizard';

export function readStoredVideoPageWizard(): StoredVideoPageWizard | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as StoredVideoPageWizard;
    if (
      !stored ||
      typeof stored.resourceId !== 'string' ||
      typeof stored.recipe !== 'string' ||
      typeof stored.title !== 'string' ||
      typeof stored.slug !== 'string' ||
      !stored.instances ||
      typeof stored.instances !== 'object'
    ) {
      return null;
    }
    if (stored.mode !== 'update') {
      stored.mode = 'create';
    } else if (typeof stored.storyFragmentId !== 'string') {
      return null;
    }
    if (!Array.isArray(stored.removals)) stored.removals = [];
    return stored;
  } catch {
    return null;
  }
}

export function clearStoredVideoPageWizard(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage is unavailable: there is nothing to clear.
  }
}

// A failed write (storage full or turned off) is ignored: the wizard still
// works, it just won't survive a refresh.
function writeStoredVideoPageWizard(stored: StoredVideoPageWizard): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Ignored on purpose.
  }
}

interface VideoPageWizardProps {
  setup: VideoPageSetupResult;
  designLibrary: DesignLibraryConfig;
  // Update mode: the saved story the wizard is opened on. Without it the
  // wizard makes a new page.
  page?: { id: string; slug: string };
  // Set when the wizard resumes after a browser refresh.
  restored?: { instances: VideoPageInstances; removals?: string[] };
  // Called once the wizard is closed without a page being saved.
  onClose: () => void;
  // The signed-in account; only it may sign in again when the session expired.
  username: string;
}

// One thing the wizard generates: the intro, or one moment.
interface WizardItem {
  // The section id (intro) or the moment id.
  key: string;
  label: string;
  section: RecipeSection;
  moment?: ResolvedMoment;
  // A moment's place among the video's moments.
  index: number;
  count: number;
  designRef?: RecipeDesignRef;
}

// One pane of the page as the wizard shows it.
interface ViewPane {
  // Names what the pane shows: two panes with the same content share it.
  key: string;
  // The stripe behind the pane, and a break's shape colour, as the page
  // gives them.
  style: CSSProperties;
  // The intro's section id or the moment's id, for a pane the wizard wrote.
  instanceKey?: string;
  // The player pane, which the wizard draws itself.
  player?: { chapters: VideoMoment[]; background?: string };
  // The context PanesPreviewGenerator renders the pane from.
  makeCtx: () => NodesContext;
}

type AcceptStage =
  | { kind: 'idle' }
  | { kind: 'saving'; progress: number; message: string }
  | { kind: 'save-failed'; error: string }
  // The save found the sign-in expired before writing anything.
  | { kind: 'signing-in' }
  | { kind: 'opening' };

const errorMessage = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message ? error.message : fallback;

// The inline style that puts a pane on its stripe. A pane's own colour, and a
// break's own shape colour, are drawn over it inside the pane.
const stripeStyle = (stripe: PaneStripe | undefined): CSSProperties =>
  stripe
    ? {
        backgroundColor: stripe.background,
        ...(stripe.fill ? { fill: stripe.fill } : {}),
      }
    : {};

// The video page wizard. It reads the video's moments (they are made and
// changed in the transcript, never chosen here) and writes the copy of the
// intro and of each moment, one step each, then shows the whole page.
//
// On a new page nothing exists outside the wizard until Accept saves it. On a
// saved story ("Update page") the wizard shows what is on the page, writes
// moments added since and redoes any step, and Save changes only those panes.
export default function VideoPageWizard({
  setup,
  designLibrary,
  page,
  restored,
  onClose,
  username,
}: VideoPageWizardProps) {
  const { resource, recipe, recipeRef, title, slug } = setup;
  const isUpdate = !!page;
  const tenantId =
    window.TRACTSTACK_CONFIG?.tenantId ||
    import.meta.env.PUBLIC_TENANTID ||
    'default';
  const goBackend = goBackendUrl();

  // The page's id: the saved page's, or one minted once for a new page.
  const storyFragmentId = useRef(page?.id || ulid()).current;
  // When this session's copy counts as written.
  const sessionTime = useRef(new Date().toISOString()).current;

  const momentsSection = useMemo(
    () => recipe.sections.find((section) => section.kind === 'moments') || null,
    [recipe]
  );
  const stripePair = useMemo(() => recipeStripePair(recipe), [recipe]);
  // The panes above the first moment pane of a new page: one for each section
  // before the moments section.
  const panesAboveMoments = useMemo(() => {
    const index = recipe.sections.findIndex(
      (section) => section.kind === 'moments'
    );
    return index === -1 ? 0 : index;
  }, [recipe]);

  // The video's moments this recipe can use, in position order, and the ones
  // it can't (they lack a selection the recipe requires).
  const [moments, setMoments] = useState<ResolvedMoment[]>([]);
  // What was written in this session.
  const [instances, setInstances] = useState<VideoPageInstances>(
    () => restored?.instances || {}
  );
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Update mode: the saved page as loaded (never changed), the ids of every
  // moment the video has now, and the deleted moments marked for removal.
  const [loadData, setLoadData] = useState<LoadData | null>(null);
  const [allMomentIds, setAllMomentIds] = useState<string[]>([]);
  const [removals, setRemovals] = useState<string[]>(
    () => restored?.removals || []
  );
  // The instances on the page whose transcript text changed since they were
  // written, and the stored copy a refresh did not bring back.
  const [changedKeys, setChangedKeys] = useState<string[]>([]);
  const [droppedKeys, setDroppedKeys] = useState<string[]>([]);

  // The step on screen: one per instance, then the review of the whole page.
  const [stepIndex, setStepIndex] = useState(0);
  // How the copy gets written. `ask`: the opening question. `auto`: every
  // section still to write is being written, one after another. `steps`: the
  // user goes through the sections one by one. Work brought back after a
  // refresh carries on in steps.
  const [flow, setFlow] = useState<'ask' | 'auto' | 'steps'>(() =>
    restored ? 'steps' : 'ask'
  );
  const stopAuto = useRef(false);
  const [generatingKey, setGeneratingKey] = useState<string | null>(null);
  const [runErrors, setRunErrors] = useState<Record<string, string>>({});

  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [previewErrors, setPreviewErrors] = useState<Record<string, string>>(
    {}
  );
  const [accept, setAccept] = useState<AcceptStage>({ kind: 'idle' });

  // The latest values, for the generation loop and for Accept.
  const instancesRef = useRef(instances);
  instancesRef.current = instances;
  // The last save's `publish`, for a save that had to wait for a sign-in.
  const publishRef = useRef(false);
  const busyRef = useRef(false);
  // The context of a failed save of a new page, kept so a second try saves
  // the same panes.
  const savedPage = useRef<{ signature: string; ctx: NodesContext } | null>(
    null
  );

  // The wizard covers the page, so the page behind it must not scroll.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // Read the video's moments, resolved for this recipe's moments section; in
  // update mode the saved page too. Then ask what each written instance would
  // be written from now, to say which sources changed.
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        if (!momentsSection) return;
        const transcriptId = resource.optionsPayload?.transcriptId;
        if (typeof transcriptId !== 'string' || !transcriptId) {
          throw new Error('This video has no transcript.');
        }
        const resolved = await transcriptHelpers.getMoments(
          transcriptId,
          momentsSection.input?.allowedSpanTypes,
          momentsSection.input?.requiredSpanTypes
        );

        let payload: LoadData | null = null;
        let pristine: NodesContext | null = null;
        if (page) {
          const response = await new TractStackAPI(tenantId).get<LoadData>(
            `/api/v1/nodes/storyfragments/slug/${encodeURIComponent(page.slug)}/full-payload`
          );
          if (!response.success || !response.data) {
            throw new Error(response.error || 'Failed to load the page.');
          }
          payload = response.data;
          pristine = loadStoryPage(payload);
          if (!getStoryRecord(pristine, page.id)) {
            throw new Error(
              'This page has no record of what it was made from, so it cannot be updated here.'
            );
          }
        }
        if (cancelled) return;

        // Every moment is written. One that lacks a selection the recipe
        // names is written from the rest of what was said in it.
        const usable = resolved;
        const usableIds = new Set(usable.map((moment) => moment.id));
        const sectionIds = new Set(
          recipe.sections
            .filter((section) => section.kind === 'text')
            .map((section) => section.id)
        );
        const hashItemOf = (key: string): RecipeInputHashItem | null => {
          if (sectionIds.has(key)) return { sectionId: key };
          if (usableIds.has(key)) {
            return { sectionId: momentsSection.id, momentId: key };
          }
          return null;
        };

        // The instances whose present source is worth knowing: those on the
        // page, and those a refresh is bringing back.
        const record =
          pristine && page ? getStoryRecord(pristine, page.id) : null;
        const onPageKeys = record
          ? Object.keys(record.instances).filter((key) =>
              isPaneOnPage(
                pristine as NodesContext,
                page!.id,
                record.instances[key].paneId
              )
            )
          : [];
        const storedKeys = Object.keys(restored?.instances || {}).filter(
          (key) => !!restored?.instances[key]?.html
        );
        const askKeys = Array.from(
          new Set([...onPageKeys, ...storedKeys])
        ).filter((key) => !!hashItemOf(key));
        const current: Record<string, string> = {};
        try {
          const answers = await recipeHelpers.inputHashes(
            resource.id,
            recipeRef,
            askKeys.map((key) => hashItemOf(key) as RecipeInputHashItem)
          );
          answers.forEach((answer, index) => {
            if (answer.inputHash) current[askKeys[index]] = answer.inputHash;
          });
        } catch {
          // Without the hashes nothing is marked as changed; the wizard still
          // works.
        }
        if (cancelled) return;

        setMoments(usable);
        setAllMomentIds(resolved.map((moment) => moment.id));
        setLoadData(payload);
        setChangedKeys(
          onPageKeys.filter((key) => {
            const written = record?.instances[key].inputHash;
            return !!written && !!current[key] && written !== current[key];
          })
        );

        // Copy kept for a moment that is gone goes; so
        // does copy written before its source changed.
        const dropped: string[] = [];
        setInstances((existing) => {
          const next: VideoPageInstances = {};
          Object.keys(existing).forEach((key) => {
            if (!sectionIds.has(key) && !usableIds.has(key)) return;
            const instance = existing[key];
            if (
              instance.html &&
              instance.inputHash &&
              current[key] &&
              instance.inputHash !== current[key]
            ) {
              dropped.push(key);
              // The user's edit of the prompt is kept.
              if (instance.override !== undefined) {
                next[key] = { override: instance.override };
              }
              return;
            }
            next[key] = instance;
          });
          // A prompt edit kept in the page record is where a Redo starts from.
          onPageKeys.forEach((key) => {
            const override = record?.instances[key].override;
            if (override !== undefined && next[key] === undefined) {
              next[key] = { override };
            }
          });
          return next;
        });
        setDroppedKeys(dropped);
        // A removal kept for a moment that is no longer on the page goes.
        setRemovals((existing) =>
          existing.filter((key) => onPageKeys.includes(key))
        );
      } catch (error) {
        if (!cancelled) {
          setLoadError(errorMessage(error, 'Failed to load the moments.'));
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Everything the wizard generates, in page order.
  const items = useMemo((): WizardItem[] => {
    const list: WizardItem[] = [];
    recipe.sections.forEach((section) => {
      if (section.kind === 'text') {
        list.push({
          key: section.id,
          label: section.label || section.id,
          section,
          index: 0,
          count: 1,
          designRef: section.design,
        });
      } else if (section.kind === 'moments') {
        moments.forEach((moment, index) => {
          list.push({
            key: moment.id,
            label: moment.label,
            section,
            moment,
            index,
            count: moments.length,
            designRef: momentDesignRef(section),
          });
        });
      }
    });
    return list;
  }, [recipe, moments]);

  // --- Update mode: the saved page and this session's changes -------------

  // The saved page as loaded, for showing what is on it now.
  const pristine = useMemo(
    () => (loadData ? loadStoryPage(loadData) : null),
    [loadData]
  );
  const storedRecord = useMemo(
    () => (pristine && page ? getStoryRecord(pristine, page.id) : null),
    [pristine]
  );
  const isOnPage = (key: string): boolean =>
    !!page &&
    !!pristine &&
    !!storedRecord?.instances[key] &&
    isPaneOnPage(pristine, page.id, storedRecord.instances[key].paneId);

  // The moments deleted in the transcript whose panes are still on the page.
  const deletedKeys = useMemo(() => {
    if (!storedRecord) return [];
    return Object.keys(storedRecord.instances).filter((key) => {
      const entry = storedRecord.instances[key];
      return (
        !!entry.momentId &&
        !allMomentIds.includes(entry.momentId) &&
        isOnPage(key)
      );
    });
  }, [storedRecord, allMomentIds]);

  // The saved page with this session's changes applied: rebuilt from the
  // loaded payload on every change, so what Review shows is what Save stores.
  const story = useMemo((): {
    result: StoryUpdateResult | null;
    error: string | null;
  } => {
    if (!page || !loadData) return { result: null, error: null };
    try {
      return {
        result: applyStoryUpdate({
          loadData,
          pageId: page.id,
          recipe,
          designLibrary,
          resource,
          moments,
          instances,
          removals,
          writtenAt: sessionTime,
        }),
        error: null,
      };
    } catch (error) {
      return {
        result: null,
        error: errorMessage(error, 'The page could not be updated.'),
      };
    }
  }, [loadData, recipe, designLibrary, resource, moments, instances, removals]);
  const storyRef = useRef(story.result);
  storyRef.current = story.result;

  const isWritten = (key: string): boolean =>
    !!instances[key]?.html || isOnPage(key);
  const pendingItems = items.filter((item) => !isWritten(item.key));
  // Written in this session.
  const generatedCount = items.filter(
    (item) => !!instances[item.key]?.html
  ).length;
  const writtenCount = items.length - pendingItems.length;
  // The last step is the review.
  const reviewStep = items.length;
  const currentStep = Math.min(stepIndex, reviewStep);
  const currentItem = currentStep < reviewStep ? items[currentStep] : null;

  // Keep the work across a browser refresh. Nothing is kept once the page is
  // saved.
  useEffect(() => {
    if (isLoading) return;
    if (accept.kind === 'opening') return;
    writeStoredVideoPageWizard({
      mode: isUpdate ? 'update' : 'create',
      ...(page ? { storyFragmentId: page.id } : {}),
      resourceId: resource.id,
      recipe: recipeRef,
      title,
      slug,
      instances,
      removals,
    });
  }, [isLoading, instances, removals, accept.kind]);

  // --- Generation --------------------------------------------------------

  // Generates one instance, leaving every other one as it is. A failed run
  // keeps the copy the instance already had.
  const runItem = useCallback(
    async (item: WizardItem): Promise<boolean> => {
      setGeneratingKey(item.key);
      setRunErrors((errors) => {
        const { [item.key]: _removed, ...rest } = errors;
        return rest;
      });
      try {
        const entry = item.designRef
          ? designLibrary.find(
              (candidate) =>
                candidate.category === item.designRef?.category &&
                candidate.title === item.designRef?.title
            )
          : undefined;
        if (!entry) {
          throw new Error(
            item.designRef
              ? `Design "${item.designRef.category} / ${item.designRef.title}" is not in the design library.`
              : 'This section has no design.'
          );
        }

        // On a striped page the copy is written for the stripe its pane will
        // show, not for the design's own background.
        let shownColour: string | undefined;
        const working = storyRef.current;
        if (page && working?.record) {
          shownColour = storyShellColour(
            working.ctx,
            page.id,
            working.record,
            moments.map((moment) => moment.id),
            item.key
          );
        } else if (!page && stripePair && item.moment) {
          shownColour = stripePair[(panesAboveMoments + item.index) % 2];
        }

        const template = item.section.prompt?.user_template || '';
        const override = instancesRef.current[item.key]?.override;
        const result = await recipeHelpers.runSection({
          resourceId: resource.id,
          recipe: recipeRef,
          sectionId: item.section.id,
          ...(item.moment
            ? {
                momentId: item.moment.id,
                momentIndex: item.index + 1,
                momentCount: item.count,
              }
            : {}),
          shellJson: designShellJson(entry, shownColour),
          ...(override !== undefined &&
          override.trim() !== '' &&
          override !== template
            ? { userTemplateOverride: override }
            : {}),
        });
        if (!result.html.trim()) {
          throw new Error('The model returned no copy. Try again.');
        }
        setInstances((current) => ({
          ...current,
          [item.key]: {
            ...current[item.key],
            html: result.html,
            warnings: result.warnings,
            inputHash: result.inputHash,
            vendor: result.vendor,
            model: result.model,
          },
        }));
        return true;
      } catch (error) {
        setRunErrors((errors) => ({
          ...errors,
          [item.key]: errorMessage(error, 'Generation failed.'),
        }));
        return false;
      } finally {
        setGeneratingKey(null);
      }
    },
    [
      designLibrary,
      resource.id,
      recipeRef,
      moments,
      stripePair,
      panesAboveMoments,
    ]
  );

  const handleGenerate = async (item: WizardItem) => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      await runItem(item);
    } finally {
      busyRef.current = false;
    }
  };

  // Writes every section still to write, in page order, then shows the review.
  // A section that fails is left unwritten and listed there.
  const handleWriteAll = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    stopAuto.current = false;
    setFlow('auto');
    try {
      for (const item of pendingItems) {
        if (stopAuto.current) break;
        await runItem(item);
      }
    } finally {
      busyRef.current = false;
      setStepIndex(reviewStep);
      setFlow('steps');
    }
  };

  const handleOverrideChange = (item: WizardItem, value: string) => {
    setInstances((current) => ({
      ...current,
      [item.key]: { ...current[item.key], override: value },
    }));
  };

  // Drops what this session wrote for a step on the page: the page keeps the
  // pane it has.
  const handleKeepPage = (item: WizardItem) => {
    setInstances((current) => {
      const {
        html: _html,
        warnings: _warnings,
        inputHash: _hash,
        ...kept
      } = current[item.key] || {};
      return { ...current, [item.key]: kept };
    });
  };

  const toggleRemoval = (key: string) =>
    setRemovals((current) =>
      current.includes(key)
        ? current.filter((entry) => entry !== key)
        : [...current, key]
    );

  // --- The page ------------------------------------------------------------

  // A new page, assembled from scratch on every change.
  const assembly = useMemo((): {
    panes: AssembledPane[];
    error: string | null;
  } => {
    if (isUpdate) return { panes: [], error: null };
    try {
      return {
        panes: assembleVideoPage({
          recipe,
          designLibrary,
          resource,
          moments,
          instances,
        }),
        error: null,
      };
    } catch (error) {
      return {
        panes: [],
        error: errorMessage(error, 'The page could not be assembled.'),
      };
    }
  }, [recipe, designLibrary, resource, moments, instances]);
  const pageError = isUpdate ? story.error : assembly.error;

  // The page as it will be saved, pane by pane.
  const viewPanes = useMemo((): ViewPane[] => {
    if (!isUpdate) {
      const stripes = assembledStripes(assembly.panes, stripePair);
      return assembly.panes.map((pane) => ({
        key: pane.key,
        style: stripeStyle(stripes[pane.template.id || '']),
        instanceKey: pane.instanceKey,
        player:
          pane.kind === 'player'
            ? {
                chapters: pane.chapters || [],
                background: pane.template.bgColour,
              }
            : undefined,
        makeCtx: () => buildPanePreviewContext(pane.template),
      }));
    }
    const working = story.result;
    if (!working || !page || !pristine) return [];
    const workingPage = working.ctx.allNodes.get().get(page.id) as
      | StoryFragmentNode
      | undefined;
    const original = new Set(
      (pristine.allNodes.get().get(page.id) as StoryFragmentNode | undefined)
        ?.paneIds || []
    );
    const keyOfPane: Record<string, string> = {};
    Object.entries(working.paneOf).forEach(([key, paneId]) => {
      keyOfPane[paneId] = key;
    });
    return (workingPage?.paneIds || []).map((paneId) => {
      const instanceKey = keyOfPane[paneId];
      const html = instanceKey ? instances[instanceKey]?.html : undefined;
      const untouched =
        original.has(paneId) &&
        !(instanceKey && working.replaced.includes(instanceKey));
      const pane = working.ctx.allNodes.get().get(paneId) as
        | PaneNode
        | undefined;
      return {
        key: untouched
          ? JSON.stringify(['page', paneId])
          : instanceKey && html
            ? JSON.stringify([
                'written',
                instanceKey,
                html,
                pane?.bgColour || null,
              ])
            : JSON.stringify(['added', paneId]),
        style: stripeStyle(working.ctx.getPaneStripe(paneId)),
        instanceKey,
        player:
          paneId === working.record?.playerPaneId
            ? {
                chapters: readPlayerChapters(working.ctx, paneId),
                background: pane?.bgColour,
              }
            : undefined,
        makeCtx: () => panePreviewView(working.ctx, paneId),
      };
    });
  }, [assembly, story, pristine, stripePair, instances]);

  // Update mode: the pane each redone instance has on the page now, shown
  // beside its new copy.
  const pagePaneOf = (key: string): ViewPane | null => {
    if (!page || !pristine || !storedRecord?.instances[key]) return null;
    const paneId = storedRecord.instances[key].paneId;
    if (!isPaneOnPage(pristine, page.id, paneId)) return null;
    return {
      key: JSON.stringify(['page', paneId]),
      style: stripeStyle(pristine.getPaneStripe(paneId)),
      instanceKey: key,
      makeCtx: () => panePreviewView(pristine, paneId),
    };
  };
  const comparePanes = items
    .filter((item) => !!instances[item.key]?.html)
    .map((item) => pagePaneOf(item.key))
    .filter((pane): pane is ViewPane => !!pane);

  // The panes whose preview hasn't been rendered yet. The player is drawn by
  // the wizard itself: its script doesn't run in a preview.
  const previewable = [...viewPanes, ...comparePanes].filter(
    (pane) => !pane.player
  );
  const missingPreviewKeys = previewable
    .filter(
      (pane) =>
        previews[pane.key] === undefined &&
        previewErrors[pane.key] === undefined
    )
    .map((pane) => pane.key);
  const missingSignature = Array.from(new Set(missingPreviewKeys)).join('\n');

  const previewRequests = useMemo((): PanePreviewRequest[] => {
    if (!missingSignature) return [];
    const wanted = new Set(missingSignature.split('\n'));
    const requests: PanePreviewRequest[] = [];
    previewable.forEach((pane) => {
      if (!wanted.has(pane.key)) return;
      wanted.delete(pane.key);
      requests.push({ id: pane.key, ctx: pane.makeCtx() });
    });
    return requests;
  }, [missingSignature]);

  const handlePreviewComplete = useCallback((results: PaneFragmentResult[]) => {
    const rendered: Record<string, string> = {};
    const failed: Record<string, string> = {};
    results.forEach((result) => {
      if (result.htmlString) {
        rendered[result.id] = result.htmlString;
      } else {
        failed[result.id] = result.error || 'Failed to render the preview.';
      }
    });
    setPreviews((current) => ({ ...current, ...rendered }));
    setPreviewErrors((current) => ({ ...current, ...failed }));
  }, []);

  // A preview that failed is tried again when the page next changes.
  useEffect(() => {
    setPreviewErrors({});
  }, [moments, instances, removals]);

  const previewRequestKeys = missingSignature;
  const handlePreviewError = useCallback(
    (message: string) => {
      const failed: Record<string, string> = {};
      previewRequestKeys
        .split('\n')
        .filter(Boolean)
        .forEach((key) => {
          failed[key] = message;
        });
      setPreviewErrors((current) => ({ ...current, ...failed }));
    },
    [previewRequestKeys]
  );

  // --- Accept: save, open --------------------------------------------------

  const openPage = () => {
    clearStoredVideoPageWizard();
    setAccept({ kind: 'opening' });
    window.location.href = `/${slug}/edit`;
  };

  // What a step is called: a moment's label, or the section's.
  const stepLabel = (item: WizardItem) =>
    item.moment ? item.label : item.section.label || item.section.id;
  // What an instance on the page is called, whatever became of its moment.
  const instanceLabel = (key: string): string => {
    const item = items.find((candidate) => candidate.key === key);
    if (item) return stepLabel(item);
    const paneId = storedRecord?.instances[key]?.paneId;
    return (
      (pristine && paneId && paneHeadingText(pristine, paneId)) ||
      'A deleted moment'
    );
  };

  const canSave = isUpdate
    ? !!story.result?.changed && !story.error
    : items.length > 0 && pendingItems.length === 0 && !assembly.error;

  // `confirmed`: the user already agreed to the panes being replaced. `publish`: a new
  // page is a draft, and this makes it public once it is saved.
  const handleAccept = async (
    confirmed = false,
    publish = publishRef.current
  ) => {
    publishRef.current = publish;
    if (busyRef.current || !canSave) return;

    // Redo runs freely; the save asks once, naming every pane that will be
    // replaced or removed.
    if (isUpdate && !confirmed && story.result) {
      const lines = [
        ...story.result.replaced.map(
          (key) => `Replaced: ${instanceLabel(key)}`
        ),
        ...story.result.removed.map((key) => `Removed: ${instanceLabel(key)}`),
      ];
      if (
        lines.length > 0 &&
        !window.confirm(
          `Save these changes to the page?\n\n${lines.join('\n')}\n\nAny changes made to these sections in the editor will be lost.`
        )
      ) {
        return;
      }
    }

    busyRef.current = true;
    setAccept({ kind: 'saving', progress: 0, message: 'Preparing...' });

    try {
      let ctx: NodesContext;
      if (isUpdate) {
        // The page with this session's changes: only the panes it touched,
        // and the page with its record, are marked changed.
        ctx = (story.result as StoryUpdateResult).ctx;
      } else {
        // A second try after a failed save sends the same panes again, so a
        // save that got part of the way leaves nothing behind.
        const signature = JSON.stringify([
          title,
          slug,
          assembly.panes.map((pane) => pane.key),
        ]);
        if (!savedPage.current || savedPage.current.signature !== signature) {
          const panes = assembleVideoPage({
            recipe,
            designLibrary,
            resource,
            moments,
            instances: instancesRef.current,
          });
          const built = buildVideoPageContext(
            { id: storyFragmentId, title, slug },
            panes,
            stripePair
          );
          // The record of what the page was made from is saved with it; the
          // backend links the video to the page in the same save.
          built.ctx.setPageMeta(
            storyFragmentId,
            STORY_META_KEY,
            buildStoryRecord({
              resourceId: resource.id,
              recipeRef,
              panes,
              paneIds: built.paneIds,
              instances: instancesRef.current,
              writtenAt: sessionTime,
            })
          );
          savedPage.current = { signature, ctx: built.ctx };
        }
        ctx = savedPage.current.ctx;
      }

      const stageLabels: Partial<Record<SaveStage, string>> = {
        PREPARING: 'Preparing...',
        COMPLETED: 'Saved.',
      };
      await executeSavePipeline(
        ctx,
        {
          slug,
          isContext: false,
          isCreateMode: !isUpdate,
          hydrate: false,
          tenantId,
          backendUrl: goBackend,
          pendingHomePageId: null,
          publishPageId: !isUpdate && publish ? storyFragmentId : null,
        },
        {
          setStage: (stage) =>
            setAccept((current) =>
              current.kind === 'saving'
                ? {
                    ...current,
                    message: stageLabels[stage] || 'Saving the page...',
                  }
                : current
            ),
          setProgress: (progress) =>
            setAccept((current) =>
              current.kind === 'saving' ? { ...current, progress } : current
            ),
          setStageProgress: () => {},
          logDebug: () => {},
          setIsIndeterminateStage: () => {},
        }
      );
    } catch (error) {
      busyRef.current = false;
      if (error instanceof PublishFailedError) {
        // The page is saved, and its editor offers Publish.
        window.alert(
          `${error.message}. The page is a draft: press Publish in the editor.`
        );
        openPage();
        return;
      }
      if (error instanceof SessionExpiredError) {
        setAccept({ kind: 'signing-in' });
        return;
      }
      setAccept({
        kind: 'save-failed',
        error: errorMessage(error, 'The page could not be saved.'),
      });
      return;
    }

    // The page is saved, with its record and its link to the video: nothing
    // of the wizard is kept from here on.
    busyRef.current = false;
    openPage();
  };

  const handleClose = () => {
    if (
      (generatedCount > 0 || removals.length > 0) &&
      !window.confirm(
        isUpdate
          ? 'Close without saving? The page stays as it is, and the copy written here will be discarded.'
          : 'Close without making the page? The generated copy will be discarded.'
      )
    ) {
      return;
    }
    clearStoredVideoPageWizard();
    onClose();
  };

  // --- Render ------------------------------------------------------------

  const saving =
    accept.kind === 'saving' ||
    accept.kind === 'signing-in' ||
    accept.kind === 'opening';
  // Once the page is saved the wizard can only finish.
  const pageSaved = accept.kind === 'opening';
  const working = !!generatingKey;
  const locked = working || saving || pageSaved;
  // The opening question shows while there is something to write and nothing
  // has been written in this session; it gives way to the progress of writing
  // everything.
  const showFlowChoice =
    flow === 'auto' ||
    (flow === 'ask' && pendingItems.length > 0 && generatedCount === 0);
  // Written since "write everything" was pressed.
  const autoDone = flow === 'auto' ? generatedCount : 0;
  const canAccept = canSave && !locked;

  const buttonClass =
    'inline-flex items-center gap-1 rounded-md bg-white px-3 py-2 text-sm font-bold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50';
  const primaryButtonClass =
    'inline-flex items-center gap-1 rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50';

  const renderPlayer = (pane: ViewPane) => {
    const thumbnailUrl =
      typeof resource.optionsPayload?.thumbnailUrl === 'string'
        ? resource.optionsPayload.thumbnailUrl
        : '';
    const chapters = pane.player?.chapters || [];
    return (
      <div
        className="p-6"
        style={{
          backgroundColor:
            pane.player?.background ||
            (pane.style.backgroundColor as string | undefined) ||
            '#ffffff',
        }}
      >
        <div className="mx-auto max-w-xl">
          <div className="relative aspect-video w-full overflow-hidden rounded-md bg-gray-900">
            {thumbnailUrl && (
              <img
                src={thumbnailUrl}
                alt=""
                className="h-full w-full object-cover opacity-75"
              />
            )}
            <span className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm font-bold text-white">
              Video player: {resource.title}
            </span>
          </div>
          {chapters.length > 0 && (
            <div className="mt-4 overflow-hidden rounded-md border border-gray-200 bg-white">
              <div className="bg-gray-50 px-4 py-2 text-sm font-bold text-gray-900">
                Video Chapters
              </div>
              <ul className="divide-y divide-gray-100">
                {chapters.map((chapter, chapterIndex) => (
                  <li
                    key={`${chapter.startTime}-${chapterIndex}`}
                    className="flex items-center justify-between gap-2 p-3 text-sm"
                  >
                    <span className="flex min-w-0 items-center">
                      <span className="mr-2 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-gray-200 text-xs">
                        {chapterIndex + 1}
                      </span>
                      <span className="truncate">{chapter.title}</span>
                    </span>
                    <span className="flex-shrink-0 text-gray-500">
                      {formatTimecode(chapter.startTime * 1000)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    );
  };

  // One pane of the page, read-only, on the stripe the page gives it: its
  // buttons and links do nothing here.
  const renderPane = (pane: ViewPane, index: number) => (
    <div
      key={`${pane.key}-${index}`}
      className="pointer-events-none"
      style={pane.style}
    >
      {pane.player ? (
        renderPlayer(pane)
      ) : previews[pane.key] !== undefined ? (
        <div dangerouslySetInnerHTML={{ __html: previews[pane.key] }} />
      ) : previewErrors[pane.key] !== undefined ? (
        <p className="p-4 text-xs font-bold text-red-600">
          {previewErrors[pane.key]}
        </p>
      ) : (
        <div className="flex h-24 animate-pulse items-center justify-center bg-gray-200 text-sm text-gray-500">
          Rendering the preview...
        </div>
      )}
    </div>
  );

  const renderItemStep = (item: WizardItem) => {
    const instance = instances[item.key];
    const onPage = isOnPage(item.key);
    // Written again in this session, over a pane that is on the page.
    const redone = onPage && !!instance?.html;
    const pane = viewPanes.find(
      (candidate) => candidate.instanceKey === item.key
    );
    const pagePane = redone ? pagePaneOf(item.key) : null;
    const warnings = instance?.warnings || [];
    const isGenerating = generatingKey === item.key;
    const template = item.section.prompt?.user_template || '';
    const promptEdited =
      instance?.override !== undefined && instance.override !== template;
    const sourceChanged = changedKeys.includes(item.key) && !instance?.html;

    return (
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="space-y-4">
          <div>
            <h3 className="text-xl font-bold text-gray-900">
              {stepLabel(item)}
            </h3>
            <p className="mt-1 text-sm text-gray-600">
              {item.moment
                ? `Moment ${item.index + 1} of ${item.count}, from ${formatTimecode(item.moment.startMs)} to ${formatTimecode(item.moment.endMs)}. The copy is written from what is said in the moment and the selections marked in it.`
                : 'The copy is written from the whole transcript.'}
            </p>
            {isUpdate && (
              <p className="mt-1 text-sm font-bold text-gray-700">
                {redone
                  ? 'On the page. Saving will replace it with the new copy.'
                  : onPage
                    ? 'On the page. Nothing changes unless you redo it.'
                    : instance?.html
                      ? 'Not on the page yet. Saving will add it.'
                      : 'Not on the page yet.'}
              </p>
            )}
          </div>

          {sourceChanged && (
            <p className="flex gap-2 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
              <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0" />
              <span>The transcript changed since this was written.</span>
            </p>
          )}

          <div>
            <label
              className="mb-1 block text-sm font-bold text-gray-700"
              htmlFor="video-page-prompt"
            >
              Prompt
            </label>
            <textarea
              id="video-page-prompt"
              rows={14}
              disabled={locked}
              className="block w-full rounded-md border border-gray-300 p-2 font-mono text-xs shadow-sm focus:border-cyan-500 focus:ring-cyan-500"
              value={instance?.override ?? template}
              onChange={(event) =>
                handleOverrideChange(item, event.target.value)
              }
            />
            <p className="mt-1 text-xs text-gray-500">
              Edit it to change what is written, then generate again. Your edit
              is used for this section only, and the recipe is not changed.
              Leave the{' '}
              <code className="bg-gray-100 px-1 font-mono font-bold">
                {'{{PLACEHOLDERS}}'}
              </code>{' '}
              as they are: they are filled from the transcript.
            </p>
            {promptEdited && (
              <button
                type="button"
                disabled={locked}
                onClick={() => handleOverrideChange(item, template)}
                className="mt-2 text-xs font-bold text-cyan-600 underline hover:text-cyan-900 disabled:opacity-50"
              >
                Back to the recipe's prompt
              </button>
            )}
          </div>

          {item.section.prompt?.system && (
            <details className="rounded-md border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600">
              <summary className="cursor-pointer font-bold text-gray-700">
                System prompt (set in the recipe)
              </summary>
              <p className="mt-2 whitespace-pre-wrap font-mono">
                {item.section.prompt.system}
              </p>
            </details>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleGenerate(item)}
              disabled={locked}
              className={primaryButtonClass}
            >
              <ArrowPathRoundedSquareIcon className="h-5 w-5" />
              {isGenerating
                ? 'Writing...'
                : instance?.html || onPage
                  ? 'Redo'
                  : 'Generate'}
            </button>
            {redone && !isGenerating && (
              <button
                type="button"
                onClick={() => handleKeepPage(item)}
                disabled={locked}
                className={buttonClass}
              >
                Keep the page as it is
              </button>
            )}
            {(instance?.html || onPage) && !isGenerating && (
              <span className="text-xs text-gray-500">
                Redo as often as you like. The other sections are not touched
                {isUpdate ? ', and nothing is saved until Save changes.' : '.'}
              </span>
            )}
          </div>

          {runErrors[item.key] && (
            <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">
              {runErrors[item.key]}
            </p>
          )}
          {warnings.length > 0 && (
            <ul className="space-y-1 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
              {warnings.map((warning, index) => (
                <li key={`${warning.field}-${index}`} className="flex gap-2">
                  <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0" />
                  <span>{warning.message}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-4">
          {pagePane && (
            <div>
              <h4 className="mb-2 text-sm font-bold text-gray-700">
                On the page now
              </h4>
              <div className="overflow-hidden rounded-md border border-gray-200 bg-white">
                {renderPane(pagePane, 0)}
              </div>
            </div>
          )}
          <div>
            <h4 className="mb-2 text-sm font-bold text-gray-700">
              {pagePane ? 'New' : 'Preview'}
            </h4>
            <div className="overflow-hidden rounded-md border border-gray-200 bg-white">
              {isGenerating ? (
                <div className="flex h-48 flex-col items-center justify-center gap-3 text-sm text-gray-600">
                  <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-cyan-600"></div>
                  Writing this section...
                </div>
              ) : pane ? (
                renderPane(pane, 0)
              ) : (
                <div className="flex h-48 items-center justify-center p-4 text-center text-sm font-bold text-gray-400">
                  {pageError || 'Not written yet. Press Generate.'}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    );
  };

  // The opening question, and the progress of writing everything.
  const renderFlowChoice = () => {
    const total = pendingItems.length + autoDone;
    return flow === 'auto' ? (
      <div className="mx-auto max-w-2xl space-y-4 py-8">
        <h3 className="text-xl font-bold text-gray-900">Writing the page</h3>
        <p className="text-sm text-gray-600">
          {generatingKey
            ? `Writing ${instanceLabel(generatingKey)}: ${autoDone + 1} of ${total}.`
            : 'Finishing...'}{' '}
          The page is shown for review when every section is written.
        </p>
        <div className="h-2 w-full overflow-hidden rounded bg-gray-200">
          <div
            className="h-2 bg-cyan-600 transition-all"
            style={{
              width: `${total > 0 ? Math.round((autoDone / total) * 100) : 100}%`,
            }}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            stopAuto.current = true;
          }}
          className={buttonClass}
        >
          Stop after this section
        </button>
      </div>
    ) : (
      <div className="mx-auto max-w-2xl space-y-4 py-8">
        <h3 className="text-xl font-bold text-gray-900">
          {isUpdate
            ? `${pendingItems.length} ${pendingItems.length === 1 ? 'section is' : 'sections are'} not on the page yet`
            : 'How do you want the page written?'}
        </h3>
        <p className="text-sm text-gray-600">
          Write everything now and go straight to the review, or go through each
          section yourself, where you can read and change the prompt before it
          is written. Either way, any section can be redone from the review.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void handleWriteAll()}
            className={primaryButtonClass}
          >
            <CheckIcon className="h-5 w-5" />
            Auto-generate first draft for all {pendingItems.length}
          </button>
          <button
            type="button"
            onClick={() => setFlow('steps')}
            className={buttonClass}
          >
            Advanced: customize content pipeline
          </button>
        </div>
      </div>
    );
  };

  const renderReview = () => (
    <div className="space-y-4">
      <div>
        <h3 className="text-xl font-bold text-gray-900">Review the page</h3>
        <p className="mt-1 text-sm text-gray-600">
          {isUpdate
            ? 'This is the page as it will be saved. Only the sections you wrote, redid or removed here change; every other section stays exactly as it is on the page. Saving opens the page in the editor.'
            : 'This is the page as it will be saved. Go back to any step to redo it. Accepting saves the page and opens it in the editor; it can be brought back here later with Update page.'}
        </p>
      </div>
      {pendingItems.length > 0 && (
        <div className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          <p className="font-bold">
            {isUpdate
              ? 'Not on the page. Write one to add it; the others stay off the page:'
              : 'Not written yet:'}
          </p>
          <ul className="mt-1 list-disc pl-5">
            {pendingItems.map((item) => (
              <li key={item.key}>
                <button
                  type="button"
                  className="underline"
                  onClick={() => setStepIndex(items.indexOf(item))}
                >
                  {stepLabel(item)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {deletedKeys.length > 0 && (
        <div className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          <p className="font-bold">
            These moments were deleted in the transcript. Their sections are
            still on the page:
          </p>
          <ul className="mt-2 space-y-2">
            {deletedKeys.map((key) => (
              <li key={key} className="flex flex-wrap items-center gap-3">
                <span className={removals.includes(key) ? 'line-through' : ''}>
                  {instanceLabel(key)}
                </span>
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => toggleRemoval(key)}
                  className={buttonClass}
                >
                  {removals.includes(key)
                    ? 'Keep on the page'
                    : 'Remove from the page'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {story.result?.chaptersSkipped && (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          The video player is no longer on the page, so no chapter is written
          for the new copy.
        </p>
      )}
      {pageError ? (
        <p className="rounded-md bg-red-50 p-4 text-sm text-red-700">
          {pageError}
        </p>
      ) : (
        viewPanes.length > 0 && (
          <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm">
            {viewPanes.map(renderPane)}
          </div>
        )
      )}
    </div>
  );

  return (
    <>
      {accept.kind === 'signing-in' && (
        <SignInDialog
          username={username}
          tenantId={tenantId}
          goBackend={goBackend}
          onSignedIn={() => void handleAccept(true)}
          onCancel={() =>
            setAccept({
              kind: 'save-failed',
              error: 'Your sign-in has expired.',
            })
          }
        />
      )}
      <div className="fixed inset-0 z-103 bg-black bg-opacity-75" />
      <div className="fixed inset-0 z-104 flex flex-col bg-white">
        <header className="flex-shrink-0 border-b border-gray-200 px-4 py-3 md:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-lg font-bold text-gray-900">
                {isUpdate ? `Update page: ${title}` : title}
              </h2>
              <p className="truncate text-xs text-gray-500">
                /{slug} &middot; {recipe.title}
              </p>
            </div>
            {!pageSaved && (
              <button
                type="button"
                onClick={handleClose}
                disabled={saving}
                className={buttonClass}
              >
                <XMarkIcon className="h-5 w-5" />
                Close
              </button>
            )}
          </div>

          {!isLoading && !loadError && items.length > 0 && !showFlowChoice && (
            <nav
              className="mt-3 flex flex-wrap gap-2"
              aria-label="Steps of the page"
            >
              {items.map((item, index) => {
                const done = isWritten(item.key);
                const failed = !!runErrors[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setStepIndex(index)}
                    disabled={locked}
                    aria-current={currentStep === index ? 'step' : undefined}
                    className={`inline-flex max-w-xs items-center gap-1 rounded-full px-3 py-1 text-xs font-bold disabled:cursor-not-allowed ${
                      currentStep === index
                        ? 'bg-cyan-600 text-white'
                        : failed
                          ? 'bg-red-100 text-red-800'
                          : done
                            ? 'bg-green-100 text-green-800'
                            : 'bg-gray-100 text-gray-700'
                    }`}
                  >
                    {done && <CheckIcon className="h-4 w-4 flex-shrink-0" />}
                    <span className="truncate">
                      {index + 1}. {stepLabel(item)}
                    </span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setStepIndex(reviewStep)}
                disabled={locked}
                aria-current={currentStep === reviewStep ? 'step' : undefined}
                className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold disabled:cursor-not-allowed ${
                  currentStep === reviewStep
                    ? 'bg-cyan-600 text-white'
                    : 'bg-gray-100 text-gray-700'
                }`}
              >
                {items.length + 1}. Review
              </button>
            </nav>
          )}
        </header>

        {accept.kind !== 'idle' && (
          <div className="flex-shrink-0 border-b border-gray-200 bg-gray-50 px-4 py-3 text-sm md:px-6">
            {accept.kind === 'saving' && (
              <div>
                <p className="font-bold text-gray-900">{accept.message}</p>
                <div className="mt-2 h-2 w-full overflow-hidden rounded bg-gray-200">
                  <div
                    className="h-2 bg-cyan-600 transition-all"
                    style={{ width: `${Math.min(100, accept.progress)}%` }}
                  />
                </div>
              </div>
            )}
            {accept.kind === 'save-failed' && (
              <p className="font-bold text-red-700">
                The page was not saved: {accept.error} Nothing is lost; press{' '}
                {isUpdate ? 'Save changes' : 'Save'} to try again.
              </p>
            )}
            {accept.kind === 'opening' && (
              <p className="font-bold text-gray-900">Opening the page...</p>
            )}
          </div>
        )}

        <main className="flex-1 overflow-y-auto bg-gray-50">
          <div className="mx-auto w-full max-w-7xl space-y-4 p-4 md:p-6">
            {isLoading ? (
              <p className="py-12 text-center text-sm font-bold text-gray-400">
                {isUpdate
                  ? "Loading the page and the video's moments..."
                  : "Loading the video's moments..."}
              </p>
            ) : loadError ? (
              <p className="rounded-md bg-red-50 p-4 text-sm text-red-700">
                {loadError}
              </p>
            ) : !isUpdate && momentsSection && moments.length === 0 ? (
              <p className="rounded-md bg-amber-50 p-4 text-sm text-amber-800">
                This video has no moments yet. Close this, open the video's
                transcript from the Imported tab, and mark its moments there.
              </p>
            ) : (
              <>
                {droppedKeys.length > 0 && (
                  <div className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
                    <p className="font-bold">
                      The transcript changed after this copy was written, so it
                      was not brought back. Write it again:
                    </p>
                    <ul className="mt-1 list-disc pl-5">
                      {droppedKeys.map((key) => (
                        <li key={key}>{instanceLabel(key)}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {showFlowChoice
                  ? renderFlowChoice()
                  : currentItem
                    ? renderItemStep(currentItem)
                    : renderReview()}
              </>
            )}
          </div>
        </main>

        {!isLoading && !loadError && items.length > 0 && !showFlowChoice && (
          <footer className="flex flex-shrink-0 flex-wrap items-center justify-between gap-3 border-t border-gray-200 bg-white px-4 py-3 md:px-6">
            <button
              type="button"
              onClick={() => setStepIndex(Math.max(0, currentStep - 1))}
              disabled={locked || currentStep === 0}
              className={buttonClass}
            >
              <ChevronLeftIcon className="h-5 w-5" />
              Back
            </button>
            <span className="text-xs text-gray-500">
              Step {currentStep + 1} of {items.length + 1} &middot;{' '}
              {isUpdate
                ? `${writtenCount} of ${items.length} on the page or written`
                : `${writtenCount} of ${items.length} written`}
            </span>
            {currentStep < reviewStep ? (
              <button
                type="button"
                onClick={() => setStepIndex(currentStep + 1)}
                disabled={locked}
                className={buttonClass}
              >
                Next
                <ChevronRightIcon className="h-5 w-5" />
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleAccept(false, false)}
                  disabled={!canAccept}
                  title={
                    isUpdate
                      ? canSave
                        ? 'Save the changes and open the page in the editor'
                        : 'Nothing has been changed yet'
                      : pendingItems.length > 0
                        ? 'Every section needs its copy first'
                        : 'Save the page as a draft and open it in the editor'
                  }
                  className="inline-flex items-center gap-1 rounded-md bg-green-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-green-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <CheckIcon className="h-5 w-5" />
                  {isUpdate ? 'Save changes' : 'Save'}
                </button>
                {!isUpdate && (
                  <button
                    type="button"
                    onClick={() => void handleAccept(false, true)}
                    disabled={!canAccept}
                    title={
                      pendingItems.length > 0
                        ? 'Every section needs its copy first'
                        : 'Everyone will be able to see this page'
                    }
                    className="inline-flex items-center gap-1 rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Save and publish
                  </button>
                )}
              </div>
            )}
          </footer>
        )}
      </div>

      {previewRequests.length > 0 && (
        <PanesPreviewGenerator
          requests={previewRequests}
          onComplete={handlePreviewComplete}
          onError={handlePreviewError}
        />
      )}
    </>
  );
}
