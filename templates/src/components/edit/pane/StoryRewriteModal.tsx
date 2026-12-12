import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from 'react';
import { useStore } from '@nanostores/react';
import { Dialog } from '@ark-ui/react';
import FilmIcon from '@heroicons/react/24/outline/FilmIcon';
import XMarkIcon from '@heroicons/react/24/outline/XMarkIcon';
import ExclamationTriangleIcon from '@heroicons/react/24/outline/ExclamationTriangleIcon';
import { getCtx } from '@/stores/nodes';
import { selectionStore } from '@/stores/selection';
import { brandConfigStore } from '@/stores/storykeep';
import {
  PanesPreviewGenerator,
  type PanePreviewRequest,
  type PaneFragmentResult,
} from '@/components/compositor/preview/PanesPreviewGenerator';
import { recipeHelpers } from '@/utils/api/recipeHelpers';
import {
  transcriptHelpers,
  type ResolvedMoment,
} from '@/utils/api/transcriptHelpers';
import {
  buildCopyPane,
  buildMomentPane,
  buildPanePreviewContext,
  bunnyVideoId,
  designShellJson,
  isPaneOnPage,
} from '@/utils/compositor/videoPageAssembler';
import {
  applyStoryRewrite,
  panePreviewView,
  storyInstanceOfPane,
  storyShellColour,
} from '@/utils/compositor/storyUpdate';
import { clearStoryChange } from '@/utils/compositor/storyChanges';
import { findSpanType } from '@/constants/spanTypes';
import type { TemplatePane } from '@/types/compositorTypes';
import type {
  DesignLibraryConfig,
  DesignLibraryEntry,
  ResourceConfig,
} from '@/types/tractstack';
import type {
  PageRecipe,
  RecipeSection,
  RecipeValidationItem,
} from '@/types/pageRecipe';

// What the pane is written from, once it has been read.
interface RewriteSource {
  recipe: PageRecipe;
  resource: ResourceConfig;
  section: RecipeSection;
  design: DesignLibraryEntry;
  // The moment, for a pane of a moments section.
  moment: ResolvedMoment | null;
  // Its place among the video's usable moments, and their ids in order.
  index: number;
  count: number;
  momentIds: string[];
}

// One run's copy, poured into the section's design.
interface RewriteResult {
  serial: number;
  html: string;
  warnings: RecipeValidationItem[];
  inputHash: string;
  pane: TemplatePane;
}

const errorMessage = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message ? error.message : fallback;

// Rewrite from the moment: writes the copy of one pane of a story again from
// the transcript, and shows the pane as it is on the page beside the new
// copy. Nothing on the page changes until "Use this".
export const StoryRewriteModal = () => {
  const ctx = getCtx();
  const { isStoryRewriteModalOpen, paneToRewriteId } = useStore(selectionStore);
  const designLibrary: DesignLibraryConfig =
    brandConfigStore.get()?.DESIGN_LIBRARY || [];

  const instance = useMemo(
    () => (paneToRewriteId ? storyInstanceOfPane(ctx, paneToRewriteId) : null),
    [paneToRewriteId]
  );
  const entry = instance ? instance.record.instances[instance.key] : null;

  const [source, setSource] = useState<RewriteSource | null>(null);
  // Why the pane cannot be rewritten: a deleted moment, a recipe that is gone.
  const [blocked, setBlocked] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // The prompt for this pane's runs, and whether "Advanced" is open.
  const [override, setOverride] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [result, setResult] = useState<RewriteResult | null>(null);

  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [previewErrors, setPreviewErrors] = useState<Record<string, string>>(
    {}
  );

  const handleClose = () => {
    if (isGenerating) return;
    selectionStore.setKey('isStoryRewriteModalOpen', false);
    selectionStore.setKey('paneToRewriteId', null);
  };

  // Read what the pane is written from: the recipe its page record names,
  // the video, and for a moment its place among the video's moments.
  useEffect(() => {
    if (!isStoryRewriteModalOpen || !instance || !entry) return;
    let cancelled = false;
    setSource(null);
    setBlocked(null);
    setIsLoading(true);
    setResult(null);
    setRunError(null);
    setPreviews({});
    setPreviewErrors({});

    const load = async () => {
      const { record } = instance;
      const [category, name] = record.recipe.split('/');
      let loaded;
      try {
        loaded = await recipeHelpers.getRecipe(category || '', name || '');
      } catch {
        throw new Error(
          `This page was made with the recipe "${record.recipe}", which is no longer there. Restore it under Page recipes to rewrite this section.`
        );
      }
      if (loaded.validation.errors.length > 0) {
        throw new Error(
          `The recipe "${record.recipe}" has errors and can't be run: ${loaded.validation.errors[0].message}`
        );
      }
      const recipe = loaded.recipe;
      const section = recipe.sections.find(
        (candidate) => candidate.id === entry.sectionId
      );
      if (!section || !section.prompt) {
        throw new Error(
          `The recipe "${record.recipe}" no longer has the block this section was written from.`
        );
      }
      const design = section.design
        ? designLibrary.find(
            (candidate) =>
              candidate.category === section.design?.category &&
              candidate.title === section.design?.title
          )
        : undefined;
      if (!design) {
        throw new Error(
          section.design
            ? `Design "${section.design.category} / ${section.design.title}" is not in the design library.`
            : 'This block of the recipe has no design.'
        );
      }

      const resource = await transcriptHelpers.getVideoResource(
        record.resourceId
      );
      let moment: ResolvedMoment | null = null;
      let index = 0;
      let count = 1;
      let momentIds: string[] = [];
      if (entry.momentId) {
        const transcriptId = resource.optionsPayload?.transcriptId;
        if (typeof transcriptId !== 'string' || !transcriptId) {
          throw new Error('This video has no transcript.');
        }
        const resolved = await transcriptHelpers.getMoments(
          transcriptId,
          section.input?.allowedSpanTypes,
          section.input?.requiredSpanTypes
        );
        const found = resolved.find(
          (candidate) => candidate.id === entry.momentId
        );
        if (!found) {
          throw new Error(
            'The moment this section was written from was deleted in the transcript, so it cannot be written again.'
          );
        }
        if (found.missingSpanTypes.length > 0) {
          const needs = found.missingSpanTypes
            .map((id) => (findSpanType(id)?.label || id).toLowerCase())
            .join(' and ');
          throw new Error(
            `The moment "${found.label}" needs a ${needs} selection before it can be written again. Mark it in the transcript.`
          );
        }
        const usable = resolved.filter(
          (candidate) => candidate.missingSpanTypes.length === 0
        );
        moment = found;
        momentIds = usable.map((candidate) => candidate.id);
        index = momentIds.indexOf(found.id);
        count = usable.length;
      }
      return {
        recipe,
        resource,
        section,
        design,
        moment,
        index,
        count,
        momentIds,
      };
    };

    load()
      .then((loadedSource) => {
        if (cancelled) return;
        setSource(loadedSource);
        const template = loadedSource.section.prompt?.user_template || '';
        setOverride(entry.override ?? template);
        // The prompt stays out of the way unless this pane has its own.
        setShowAdvanced(entry.override !== undefined);
      })
      .catch((error) => {
        if (!cancelled) {
          setBlocked(errorMessage(error, 'This section cannot be rewritten.'));
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isStoryRewriteModalOpen, paneToRewriteId]);

  const template = source?.section.prompt?.user_template || '';
  const promptEdited = override !== template;

  const handleGenerate = async () => {
    if (!source || !instance || !entry || isGenerating) return;
    setIsGenerating(true);
    setRunError(null);
    try {
      // On a striped page the copy is written for the stripe the pane shows.
      const shownColour = storyShellColour(
        ctx,
        instance.pageId,
        instance.record,
        source.momentIds,
        instance.key
      );
      const run = await recipeHelpers.runSection({
        resourceId: source.resource.id,
        recipe: instance.record.recipe,
        sectionId: source.section.id,
        ...(source.moment
          ? {
              momentId: source.moment.id,
              momentIndex: source.index + 1,
              momentCount: source.count,
            }
          : {}),
        shellJson: designShellJson(source.design, shownColour),
        ...(promptEdited && override.trim() !== ''
          ? { userTemplateOverride: override }
          : {}),
      });
      if (!run.html.trim()) {
        throw new Error('The model returned no copy. Try again.');
      }
      const pane = source.moment
        ? buildMomentPane(
            source.section,
            designLibrary,
            bunnyVideoId(source.resource),
            source.moment,
            run.html
          )
        : buildCopyPane(source.design, run.html);
      setResult((previous) => ({
        serial: (previous?.serial || 0) + 1,
        html: run.html,
        warnings: run.warnings,
        inputHash: run.inputHash,
        pane,
      }));
    } catch (error) {
      setRunError(errorMessage(error, 'Generation failed.'));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleUse = () => {
    if (!source || !instance || !entry || !result) return;
    applyStoryRewrite(ctx, {
      pageId: instance.pageId,
      key: instance.key,
      pane: result.pane,
      moment: source.moment,
      inputHash: result.inputHash,
      override: promptEdited ? override : undefined,
      writtenAt: new Date().toISOString(),
    });
    clearStoryChange(entry.paneId);
    selectionStore.setKey('isStoryRewriteModalOpen', false);
    selectionStore.setKey('paneToRewriteId', null);
  };

  // --- Previews: the pane on the page now, and the new copy ----------------

  const nowKey = entry ? `now:${entry.paneId}` : '';
  const newKey = result ? `new:${result.serial}` : '';
  const striped = instance ? ctx.isPageStriped(instance.pageId) : false;
  // Both show on the stripe the page gives the pane.
  const stripe = entry ? ctx.getPaneStripe(entry.paneId) : undefined;
  const stripeStyle: CSSProperties = stripe
    ? { backgroundColor: stripe.background }
    : {};

  const missing = [nowKey, newKey].filter(
    (key) =>
      !!key && previews[key] === undefined && previewErrors[key] === undefined
  );
  const missingSignature = missing.join('\n');
  const previewRequests = useMemo((): PanePreviewRequest[] => {
    if (!missingSignature || !entry || !instance) return [];
    const requests: PanePreviewRequest[] = [];
    missingSignature.split('\n').forEach((key) => {
      if (key === nowKey) {
        if (isPaneOnPage(ctx, instance.pageId, entry.paneId)) {
          requests.push({ id: key, ctx: panePreviewView(ctx, entry.paneId) });
        }
      } else if (key === newKey && result) {
        // The new pane as it will sit on the page: auto on a striped page.
        const previewPane = { ...result.pane };
        if (striped) delete previewPane.bgColour;
        requests.push({ id: key, ctx: buildPanePreviewContext(previewPane) });
      }
    });
    return requests;
  }, [missingSignature]);

  const handlePreviewComplete = useCallback((results: PaneFragmentResult[]) => {
    const rendered: Record<string, string> = {};
    const failed: Record<string, string> = {};
    results.forEach((entry) => {
      if (entry.htmlString) rendered[entry.id] = entry.htmlString;
      else failed[entry.id] = entry.error || 'Failed to render the preview.';
    });
    setPreviews((current) => ({ ...current, ...rendered }));
    setPreviewErrors((current) => ({ ...current, ...failed }));
  }, []);
  const handlePreviewError = useCallback(
    (message: string) => {
      const failed: Record<string, string> = {};
      missingSignature
        .split('\n')
        .filter(Boolean)
        .forEach((key) => {
          failed[key] = message;
        });
      setPreviewErrors((current) => ({ ...current, ...failed }));
    },
    [missingSignature]
  );

  if (!isStoryRewriteModalOpen) return null;

  const renderPreview = (key: string, empty: string) => (
    <div
      className="pointer-events-none overflow-hidden rounded-md border border-gray-200 bg-white"
      style={stripeStyle}
    >
      {!key ? (
        <div className="flex h-48 items-center justify-center p-4 text-center text-sm font-bold text-gray-400">
          {empty}
        </div>
      ) : previews[key] !== undefined ? (
        <div dangerouslySetInnerHTML={{ __html: previews[key] }} />
      ) : previewErrors[key] !== undefined ? (
        <p className="p-4 text-xs font-bold text-red-600">
          {previewErrors[key]}
        </p>
      ) : (
        <div className="flex h-24 animate-pulse items-center justify-center bg-gray-200 text-sm text-gray-500">
          Rendering the preview...
        </div>
      )}
    </div>
  );

  const buttonClass =
    'inline-flex items-center gap-1 rounded-md bg-white px-3 py-2 text-sm font-bold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50';
  const primaryButtonClass =
    'inline-flex items-center gap-1 rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <>
      <Dialog.Root
        open={isStoryRewriteModalOpen}
        onOpenChange={(e) => !e.open && handleClose()}
      >
        <Dialog.Backdrop className="fixed inset-0 z-103 bg-black bg-opacity-75" />
        <Dialog.Positioner className="fixed inset-0 z-104 flex items-center justify-center p-4">
          <Dialog.Content className="flex w-full max-w-7xl flex-col rounded-lg bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b p-4">
              <h3 className="flex items-center gap-2 text-lg font-bold">
                <FilmIcon className="h-5 w-5 text-cyan-600" />
                Rewrite from the {entry?.momentId ? 'moment' : 'transcript'}
                {source?.moment ? `: ${source.moment.label}` : ''}
              </h3>
              <button
                onClick={handleClose}
                disabled={isGenerating}
                className="rounded-full p-1 text-gray-600 hover:bg-gray-100 disabled:opacity-50"
              >
                <XMarkIcon className="h-6 w-6" />
              </button>
            </div>

            <div
              className="space-y-4 overflow-y-auto p-6"
              style={{ maxHeight: '80vh' }}
            >
              {isLoading ? (
                <p className="py-12 text-center text-sm font-bold text-gray-400">
                  Reading the transcript...
                </p>
              ) : blocked || !source ? (
                <p className="rounded-md bg-amber-50 p-4 text-sm text-amber-800">
                  {blocked || 'This section cannot be rewritten.'}
                </p>
              ) : (
                <>
                  <p className="text-sm text-gray-600">
                    {source.moment
                      ? 'The copy is written again from what is said in the moment and the selections marked in it.'
                      : 'The copy is written again from the whole transcript.'}{' '}
                    Nothing on the page changes until you press Use this.
                  </p>

                  <details
                    open={showAdvanced}
                    onToggle={(event) =>
                      setShowAdvanced(
                        (event.currentTarget as HTMLDetailsElement).open
                      )
                    }
                    className="rounded-md border border-gray-200 bg-gray-50 p-3"
                  >
                    <summary className="cursor-pointer text-sm font-bold text-gray-700">
                      Advanced
                    </summary>
                    <div className="mt-2">
                      <label
                        className="mb-1 block text-sm font-bold text-gray-700"
                        htmlFor="story-rewrite-prompt"
                      >
                        Prompt
                      </label>
                      <textarea
                        id="story-rewrite-prompt"
                        rows={12}
                        disabled={isGenerating}
                        className="block w-full rounded-md border border-gray-300 p-2 font-mono text-xs shadow-sm focus:border-cyan-500 focus:ring-cyan-500"
                        value={override}
                        onChange={(event) => setOverride(event.target.value)}
                      />
                      <p className="mt-1 text-xs text-gray-500">
                        Your edit is used for this section only, and the recipe
                        is not changed. Leave the{' '}
                        <code className="bg-gray-100 px-1 font-mono font-bold">
                          {'{{PLACEHOLDERS}}'}
                        </code>{' '}
                        as they are: they are filled from the transcript.
                      </p>
                      {promptEdited && (
                        <button
                          type="button"
                          disabled={isGenerating}
                          onClick={() => setOverride(template)}
                          className="mt-2 text-xs font-bold text-cyan-600 underline hover:text-cyan-900 disabled:opacity-50"
                        >
                          Back to the recipe's prompt
                        </button>
                      )}
                    </div>
                  </details>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleGenerate()}
                      disabled={isGenerating}
                      className={primaryButtonClass}
                    >
                      <FilmIcon className="h-5 w-5" />
                      {isGenerating
                        ? 'Writing...'
                        : result
                          ? 'Write it again'
                          : 'Generate'}
                    </button>
                  </div>

                  {runError && (
                    <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">
                      {runError}
                    </p>
                  )}
                  {result && result.warnings.length > 0 && (
                    <ul className="space-y-1 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
                      {result.warnings.map((warning, index) => (
                        <li
                          key={`${warning.field}-${index}`}
                          className="flex gap-2"
                        >
                          <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0" />
                          <span>{warning.message}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                    <section>
                      <h4 className="mb-2 text-sm font-bold text-gray-700">
                        On the page now
                      </h4>
                      {renderPreview(nowKey, '')}
                    </section>
                    <section>
                      <h4 className="mb-2 text-sm font-bold text-gray-700">
                        New
                      </h4>
                      {isGenerating ? (
                        <div className="flex h-48 flex-col items-center justify-center gap-3 rounded-md border border-gray-200 bg-white text-sm text-gray-600">
                          <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-cyan-600"></div>
                          Writing this section...
                        </div>
                      ) : (
                        renderPreview(
                          newKey,
                          'Not written yet. Press Generate.'
                        )
                      )}
                    </section>
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t p-4">
              <button
                type="button"
                onClick={handleClose}
                disabled={isGenerating}
                className={buttonClass}
              >
                Keep the page as it is
              </button>
              <button
                type="button"
                onClick={handleUse}
                disabled={!result || isGenerating}
                className={primaryButtonClass}
              >
                Use this
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Dialog.Root>

      {previewRequests.length > 0 && (
        <PanesPreviewGenerator
          requests={previewRequests}
          onComplete={handlePreviewComplete}
          onError={handlePreviewError}
        />
      )}
    </>
  );
};
