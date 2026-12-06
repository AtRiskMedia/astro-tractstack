import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ulid } from 'ulid';
import ArrowPathRoundedSquareIcon from '@heroicons/react/24/outline/ArrowPathRoundedSquareIcon';
import CheckIcon from '@heroicons/react/24/outline/CheckIcon';
import XMarkIcon from '@heroicons/react/24/outline/XMarkIcon';
import ChevronLeftIcon from '@heroicons/react/24/outline/ChevronLeftIcon';
import ChevronRightIcon from '@heroicons/react/24/outline/ChevronRightIcon';
import { findSpanType } from '@/constants/spanTypes';
import ExclamationTriangleIcon from '@heroicons/react/24/outline/ExclamationTriangleIcon';
import { formatTimecode } from '@/components/storykeep/transcript/transcriptUtils';
import {
  PanesPreviewGenerator,
  type PanePreviewRequest,
  type PaneFragmentResult,
} from '@/components/compositor/preview/PanesPreviewGenerator';
import { recipeHelpers } from '@/utils/api/recipeHelpers';
import { linkBunnyVideoPage } from '@/utils/api/bunnyConfig';
import {
  transcriptHelpers,
  type ResolvedMoment,
} from '@/utils/api/transcriptHelpers';
import {
  executeSavePipeline,
  SessionExpiredError,
  type SaveStage,
} from '@/utils/compositor/savePipeline';
import SignInDialog from '@/components/edit/state/SignInDialog';
import {
  assembleVideoPage,
  buildPanePreviewContext,
  buildVideoPageContext,
  designShellJson,
  momentDesignRef,
  type AssembledPane,
  type VideoPageInstances,
} from '@/utils/compositor/videoPageAssembler';
import type { NodesContext } from '@/stores/nodes';
import type { DesignLibraryConfig } from '@/types/tractstack';
import type { RecipeDesignRef, RecipeSection } from '@/types/pageRecipe';
import type { VideoPageSetupResult } from './VideoPageSetup';

// What the wizard keeps in sessionStorage so a browser refresh doesn't lose
// the work. It holds choices and generated copy only, never pane or node ids:
// the page is assembled again from these.
export interface StoredVideoPageWizard {
  resourceId: string;
  // "<category>/<name>"
  recipe: string;
  title: string;
  slug: string;
  instances: VideoPageInstances;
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
  // Set when the wizard resumes after a browser refresh.
  restored?: { instances: VideoPageInstances };
  // Called once the wizard is closed without a page being made.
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
  // A moment's place among the chosen moments.
  index: number;
  count: number;
  designRef?: RecipeDesignRef;
}

type AcceptStage =
  | { kind: 'idle' }
  | { kind: 'saving'; progress: number; message: string }
  | { kind: 'save-failed'; error: string }
  // The save found the sign-in expired before writing anything.
  | { kind: 'signing-in' }
  | { kind: 'linking' }
  | { kind: 'link-failed'; error: string }
  | { kind: 'opening' };

const errorMessage = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message ? error.message : fallback;

// The video page wizard: choose the moments, generate the copy of the intro
// and of each moment, review the whole page, redo any part, then accept.
// Nothing exists outside the wizard until Accept saves the page.
export default function VideoPageWizard({
  setup,
  designLibrary,
  restored,
  onClose,
  username,
}: VideoPageWizardProps) {
  const { resource, recipe, recipeRef, title, slug } = setup;
  const tenantId =
    window.TRACTSTACK_CONFIG?.tenantId ||
    import.meta.env.PUBLIC_TENANTID ||
    'default';
  const goBackend =
    import.meta.env.PUBLIC_GO_BACKEND || 'http://localhost:8080';

  // The new page's id, minted once for this run of the wizard.
  const storyFragmentId = useRef(ulid()).current;

  const momentsSection = useMemo(
    () => recipe.sections.find((section) => section.kind === 'moments') || null,
    [recipe]
  );

  // The video's moments this recipe can use, in position order, and the ones
  // it can't (they lack a selection the recipe requires). The wizard uses the
  // moments as they are; they are made and changed in the transcript.
  const [moments, setMoments] = useState<ResolvedMoment[]>([]);
  const [skippedMoments, setSkippedMoments] = useState<ResolvedMoment[]>([]);
  const [instances, setInstances] = useState<VideoPageInstances>(
    () => restored?.instances || {}
  );
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // The step on screen: one per instance, then the review of the whole page.
  const [stepIndex, setStepIndex] = useState(0);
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
  const busyRef = useRef(false);
  // The context of a failed save, kept so a second try saves the same panes.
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

  // Read the video's moments, resolved for this recipe's moments section.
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
        if (cancelled) return;
        const usable = resolved.filter(
          (moment) => moment.missingSpanTypes.length === 0
        );
        setMoments(usable);
        setSkippedMoments(
          resolved.filter((moment) => moment.missingSpanTypes.length > 0)
        );
        // Copy kept for a moment that is gone, or no longer usable, goes.
        const keep = new Set([
          ...recipe.sections.map((section) => section.id),
          ...usable.map((moment) => moment.id),
        ]);
        setInstances((current) => {
          const next: VideoPageInstances = {};
          Object.keys(current).forEach((key) => {
            if (keep.has(key)) next[key] = current[key];
          });
          return next;
        });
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
            designRef: momentDesignRef(section, index),
          });
        });
      }
    });
    return list;
  }, [recipe, moments]);
  const pendingItems = items.filter((item) => !instances[item.key]?.html);
  const generatedCount = items.length - pendingItems.length;
  // The last step is the review.
  const reviewStep = items.length;
  const currentStep = Math.min(stepIndex, reviewStep);
  const currentItem = currentStep < reviewStep ? items[currentStep] : null;

  // Keep the work across a browser refresh. Nothing is kept once the page is
  // saved.
  useEffect(() => {
    if (isLoading) return;
    if (
      accept.kind === 'linking' ||
      accept.kind === 'link-failed' ||
      accept.kind === 'opening'
    ) {
      return;
    }
    writeStoredVideoPageWizard({
      resourceId: resource.id,
      recipe: recipeRef,
      title,
      slug,
      instances,
    });
  }, [isLoading, instances, accept.kind]);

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
          shellJson: designShellJson(entry),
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
    [designLibrary, resource.id, recipeRef]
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

  const handleOverrideChange = (item: WizardItem, value: string) => {
    setInstances((current) => ({
      ...current,
      [item.key]: { ...current[item.key], override: value },
    }));
  };

  // --- The page, assembled from scratch on every change -------------------

  const assembly = useMemo((): {
    panes: AssembledPane[];
    error: string | null;
  } => {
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

  // The panes whose preview hasn't been rendered yet. The player is drawn by
  // the wizard itself: its script doesn't run in a preview.
  const missingPreviewKeys = assembly.panes
    .filter(
      (pane) =>
        pane.kind !== 'player' &&
        previews[pane.key] === undefined &&
        previewErrors[pane.key] === undefined
    )
    .map((pane) => pane.key);
  const missingSignature = Array.from(new Set(missingPreviewKeys)).join('\n');

  const previewRequests = useMemo((): PanePreviewRequest[] => {
    if (!missingSignature) return [];
    const wanted = new Set(missingSignature.split('\n'));
    const requests: PanePreviewRequest[] = [];
    assembly.panes.forEach((pane) => {
      if (!wanted.has(pane.key)) return;
      wanted.delete(pane.key);
      requests.push({
        id: pane.key,
        ctx: buildPanePreviewContext(pane.template),
      });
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
  }, [moments, instances]);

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

  // --- Accept: save, link, open ------------------------------------------

  const linkAndOpen = async () => {
    setAccept({ kind: 'linking' });
    try {
      await linkBunnyVideoPage(tenantId, resource.id, storyFragmentId);
    } catch (error) {
      setAccept({
        kind: 'link-failed',
        error: errorMessage(error, 'Failed to link the page to the video.'),
      });
      return;
    }
    openPage();
  };

  const openPage = () => {
    clearStoredVideoPageWizard();
    setAccept({ kind: 'opening' });
    window.location.href = `/${slug}/edit`;
  };

  const handleAccept = async () => {
    if (busyRef.current || pendingItems.length > 0 || assembly.error) return;
    busyRef.current = true;
    setAccept({ kind: 'saving', progress: 0, message: 'Preparing...' });

    try {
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
        savedPage.current = {
          signature,
          ctx: buildVideoPageContext(
            { id: storyFragmentId, title, slug },
            panes
          ),
        };
      }

      const stageLabels: Partial<Record<SaveStage, string>> = {
        PREPARING: 'Preparing...',
        COMPLETED: 'Saved.',
      };
      await executeSavePipeline(
        savedPage.current.ctx,
        {
          slug,
          isContext: false,
          isCreateMode: true,
          hydrate: false,
          tenantId,
          backendUrl: goBackend,
          pendingHomePageId: null,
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

    // The page exists now: nothing of the wizard is kept from here on.
    clearStoredVideoPageWizard();
    await linkAndOpen();
    busyRef.current = false;
  };

  const handleClose = () => {
    if (
      generatedCount > 0 &&
      !window.confirm(
        'Close without making the page? The generated copy will be discarded.'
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
    accept.kind === 'linking' ||
    accept.kind === 'opening';
  // Once the page is saved the wizard can only finish.
  const pageSaved =
    accept.kind === 'linking' ||
    accept.kind === 'link-failed' ||
    accept.kind === 'opening';
  const working = !!generatingKey;
  const locked = working || saving || pageSaved;
  const canAccept =
    items.length > 0 && pendingItems.length === 0 && !assembly.error && !locked;

  const buttonClass =
    'inline-flex items-center gap-1 rounded-md bg-white px-3 py-2 text-sm font-bold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50';
  const primaryButtonClass =
    'inline-flex items-center gap-1 rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50';

  const renderPlayer = (pane: AssembledPane) => {
    const thumbnailUrl =
      typeof resource.optionsPayload?.thumbnailUrl === 'string'
        ? resource.optionsPayload.thumbnailUrl
        : '';
    const chapters = pane.chapters || [];
    return (
      <div
        className="p-6"
        style={{ backgroundColor: pane.template.bgColour || '#ffffff' }}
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

  // One pane of the page, read-only: its buttons and links do nothing here.
  const renderPane = (pane: AssembledPane, index: number) => (
    <div key={`${pane.key}-${index}`} className="pointer-events-none">
      {pane.kind === 'player' ? (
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

  const stepLabel = (item: WizardItem) =>
    item.moment ? item.label : item.section.label || item.section.id;

  const renderItemStep = (item: WizardItem) => {
    const instance = instances[item.key];
    const pane = assembly.panes.find(
      (candidate) => candidate.instanceKey === item.key
    );
    const warnings = instance?.warnings || [];
    const isGenerating = generatingKey === item.key;
    const template = item.section.prompt?.user_template || '';
    const promptEdited =
      instance?.override !== undefined && instance.override !== template;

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
          </div>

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
                : instance?.html
                  ? 'Redo'
                  : 'Generate'}
            </button>
            {instance?.html && !isGenerating && (
              <span className="text-xs text-gray-500">
                Redo as often as you like. The other sections are not touched.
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

        <section>
          <h4 className="mb-2 text-sm font-bold text-gray-700">Preview</h4>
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
                {assembly.error || 'Not written yet. Press Generate.'}
              </div>
            )}
          </div>
        </section>
      </div>
    );
  };

  const renderReview = () => (
    <div className="space-y-4">
      <div>
        <h3 className="text-xl font-bold text-gray-900">Review the page</h3>
        <p className="mt-1 text-sm text-gray-600">
          This is the page as it will be saved. Go back to any step to redo it.
          Accepting saves the page and opens it in the editor; from then on it
          is edited there.
        </p>
      </div>
      {pendingItems.length > 0 && (
        <div className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          <p className="font-bold">Not written yet:</p>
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
      {assembly.error ? (
        <p className="rounded-md bg-red-50 p-4 text-sm text-red-700">
          {assembly.error}
        </p>
      ) : (
        assembly.panes.some((pane) => pane.kind === 'copy') && (
          <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm">
            {assembly.panes.map(renderPane)}
          </div>
        )
      )}
    </div>
  );

  const skippedReason = (moment: ResolvedMoment) =>
    moment.missingSpanTypes
      .map((id) => (findSpanType(id)?.label || id).toLowerCase())
      .join(' and ');

  return (
    <>
      {accept.kind === 'signing-in' && (
        <SignInDialog
          username={username}
          tenantId={tenantId}
          goBackend={goBackend}
          onSignedIn={() => void handleAccept()}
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
                {title}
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

          {!isLoading && items.length > 0 && (
            <nav
              className="mt-3 flex flex-wrap gap-2"
              aria-label="Steps of the page"
            >
              {items.map((item, index) => {
                const done = !!instances[item.key]?.html;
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
                The page was not saved: {accept.error} Nothing is lost; press
                Accept and save to try again.
              </p>
            )}
            {accept.kind === 'linking' && (
              <p className="font-bold text-gray-900">
                Linking the page to the video...
              </p>
            )}
            {accept.kind === 'link-failed' && (
              <div className="flex flex-wrap items-center gap-3">
                <p className="font-bold text-red-700">
                  The page is saved, but it could not be linked to the video:{' '}
                  {accept.error}
                </p>
                <button
                  type="button"
                  onClick={() => void linkAndOpen()}
                  className={primaryButtonClass}
                >
                  Try again
                </button>
                <button
                  type="button"
                  onClick={openPage}
                  className={buttonClass}
                >
                  Open the page anyway
                </button>
              </div>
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
                Loading the video's moments...
              </p>
            ) : loadError ? (
              <p className="rounded-md bg-red-50 p-4 text-sm text-red-700">
                {loadError}
              </p>
            ) : momentsSection && moments.length === 0 ? (
              <p className="rounded-md bg-amber-50 p-4 text-sm text-amber-800">
                None of this video's moments can be used with this recipe.
                {skippedMoments.length > 0 &&
                  ` Each one needs a ${skippedReason(skippedMoments[0])} selection.`}{' '}
                Close this, open the video's transcript from the Imported tab,
                and mark the selections there.
              </p>
            ) : (
              <>
                {skippedMoments.length > 0 && (
                  <div className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
                    <p className="font-bold">
                      Left out of this page, because the recipe needs a
                      selection they don't have:
                    </p>
                    <ul className="mt-1 list-disc pl-5">
                      {skippedMoments.map((moment) => (
                        <li key={moment.id}>
                          {moment.label} (needs a {skippedReason(moment)}{' '}
                          selection)
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {currentItem ? renderItemStep(currentItem) : renderReview()}
              </>
            )}
          </div>
        </main>

        {!isLoading && !loadError && items.length > 0 && (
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
              {generatedCount} of {items.length} written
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
              <button
                type="button"
                onClick={handleAccept}
                disabled={!canAccept}
                title={
                  pendingItems.length > 0
                    ? 'Every section needs its copy first'
                    : 'Save the page and open it in the editor'
                }
                className="inline-flex items-center gap-1 rounded-md bg-green-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-green-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckIcon className="h-5 w-5" />
                Accept and save
              </button>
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
