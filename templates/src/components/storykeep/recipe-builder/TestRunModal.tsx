import { useMemo, useState } from 'react';
import { NodesContext } from '@/stores/nodes';
import { cloneDeep } from '@/utils/helpers';
import { createEmptyStorykeep } from '@/utils/compositor/nodesHelper';
import {
  convertStorageToLiveTemplate,
  convertTemplateToAIShell,
} from '@/utils/compositor/designLibraryHelper';
import { parseAiCopyHtml } from '@/utils/compositor/aiPaneParser';
import {
  PanesPreviewGenerator,
  type PanePreviewRequest,
  type PaneFragmentResult,
} from '@/components/compositor/preview/PanesPreviewGenerator';
import { recipeHelpers } from '@/utils/api/recipeHelpers';
import { recipePlaceholders, recipeSectionKind } from '@/constants/pageRecipes';
import { findDesignEntry } from './DesignPicker';
import type { TemplatePane } from '@/types/compositorTypes';
import type { DesignLibraryConfig } from '@/types/tractstack';
import type { RecipeLLM, RecipeSection } from '@/types/pageRecipe';

interface TestRunModalProps {
  section: RecipeSection;
  llm: RecipeLLM | undefined;
  designLibrary: DesignLibraryConfig;
  onClose: () => void;
}

const SHORT_VALUES = ['VIDEO_TITLE', 'MOMENT_INDEX', 'MOMENT_COUNT'];

const INITIAL_VALUES: Record<string, string> = {
  MOMENT_INDEX: '1',
  MOMENT_COUNT: '3',
};

// Test-runs one section's prompt against pasted sample values and shows the
// copy in the section's design. Nothing is saved.
export default function TestRunModal({
  section,
  llm,
  designLibrary,
  onClose,
}: TestRunModalProps) {
  // SHELL_JSON is computed from the design, never typed.
  const placeholders = useMemo(
    () =>
      recipePlaceholders(section.input?.source).filter(
        (placeholder) => placeholder.name !== 'SHELL_JSON'
      ),
    [section.input?.source]
  );

  const [values, setValues] = useState<Record<string, string>>(INITIAL_VALUES);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requestId, setRequestId] = useState('');
  const [resultPane, setResultPane] = useState<TemplatePane | null>(null);
  const [previewHtml, setPreviewHtml] = useState('');

  const firstDesign = section.design;
  const designEntry = firstDesign
    ? findDesignEntry(designLibrary, firstDesign)
    : undefined;

  const handleRun = async () => {
    setError(null);
    setRequestId('');
    setResultPane(null);
    setPreviewHtml('');

    if (!firstDesign) {
      setError('Choose a design for this section first.');
      return;
    }
    if (!designEntry) {
      setError(
        `Design "${firstDesign.category} / ${firstDesign.title}" is not in the design library.`
      );
      return;
    }

    const liveTemplate = convertStorageToLiveTemplate(designEntry.template);
    if (!liveTemplate.markdown) {
      setError(
        `Design "${firstDesign.category} / ${firstDesign.title}" has no single text area to write copy into.`
      );
      return;
    }

    try {
      setIsRunning(true);
      const shellJson = convertTemplateToAIShell(liveTemplate);
      const sampleValues: Record<string, string> = {};
      placeholders.forEach((placeholder) => {
        sampleValues[placeholder.name] = values[placeholder.name] || '';
      });

      const result = await recipeHelpers.previewSection(
        section,
        llm,
        sampleValues,
        shellJson
      );

      const { nodes: newNodes } = parseAiCopyHtml(
        result.html,
        liveTemplate.markdown.id,
        { container: liveTemplate.markdown.defaultClasses || {} }
      );
      const finalPane = cloneDeep(liveTemplate);
      if (finalPane.markdown) {
        finalPane.markdown.nodes = newNodes;
      }
      setRequestId(result.requestId);
      setResultPane(finalPane);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test-run failed');
    } finally {
      setIsRunning(false);
    }
  };

  const fragmentRequest = useMemo((): PanePreviewRequest[] => {
    if (!resultPane?.id) return [];
    const ctx = new NodesContext();
    ctx.isTemplate.set(true);
    ctx.addNode(createEmptyStorykeep('tmp'));
    ctx.addTemplatePane('tmp', resultPane);
    return [{ id: resultPane.id, ctx }];
  }, [resultPane]);

  const handleFragmentComplete = (results: PaneFragmentResult[]) => {
    const result = results[0];
    if (result?.htmlString) {
      setPreviewHtml(result.htmlString);
    } else {
      setError(result?.error || 'Failed to render the preview.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900 bg-opacity-75 p-4 backdrop-blur-sm">
      <div
        className="flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-lg bg-white shadow-xl md:flex-row"
        style={{ maxHeight: '90vh' }}
      >
        <div className="w-full overflow-y-auto border-r border-gray-200 bg-gray-50 p-6 md:w-96">
          <div className="mb-6 flex items-center justify-between">
            <h3 className="text-lg font-bold text-gray-900">Sample values</h3>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-900 md:hidden"
            >
              &times;
            </button>
          </div>

          <div className="space-y-4">
            {placeholders.map((placeholder) => (
              <div key={placeholder.name}>
                <label className="mb-1 block text-xs font-bold text-gray-700">
                  {placeholder.name}
                </label>
                {SHORT_VALUES.includes(placeholder.name) ? (
                  <input
                    type="text"
                    value={values[placeholder.name] || ''}
                    onChange={(e) =>
                      setValues({
                        ...values,
                        [placeholder.name]: e.target.value,
                      })
                    }
                    className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-cyan-500 focus:ring-cyan-500"
                  />
                ) : (
                  <textarea
                    rows={6}
                    value={values[placeholder.name] || ''}
                    onChange={(e) =>
                      setValues({
                        ...values,
                        [placeholder.name]: e.target.value,
                      })
                    }
                    className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-cyan-500 focus:ring-cyan-500"
                  />
                )}
                <p className="mt-1 text-xs text-gray-500">
                  {placeholder.description}
                </p>
              </div>
            ))}
          </div>

          <button
            onClick={handleRun}
            disabled={isRunning}
            className="mt-8 w-full rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white hover:bg-cyan-500 disabled:opacity-50"
          >
            {isRunning ? 'Running...' : 'Run'}
          </button>

          {error && (
            <p className="mt-4 text-xs font-bold text-red-600">{error}</p>
          )}
        </div>

        <div className="flex flex-1 flex-col overflow-hidden bg-white">
          <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
            <div className="flex min-w-0 flex-col">
              <span className="text-xs font-bold text-gray-500">
                Test-run:{' '}
                {recipeSectionKind(section.kind)?.label || section.kind}
              </span>
              <span className="truncate text-sm font-bold text-gray-900">
                {firstDesign
                  ? `${firstDesign.category} / ${firstDesign.title}`
                  : 'No design chosen'}
              </span>
              {requestId && (
                <span className="truncate text-xs text-gray-400">
                  Request {requestId}
                </span>
              )}
            </div>
            <button
              onClick={onClose}
              className="hidden text-gray-400 hover:text-gray-900 md:block"
            >
              &times; Close
            </button>
          </div>

          <div className="flex-1 overflow-y-auto bg-gray-100 p-4">
            {fragmentRequest.length > 0 && !previewHtml && !error && (
              <PanesPreviewGenerator
                requests={fragmentRequest}
                onComplete={handleFragmentComplete}
                onError={(err) => setError(err)}
              />
            )}

            {previewHtml ? (
              <div
                className="w-full overflow-hidden rounded-md border bg-white"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-sm font-bold text-gray-400">
                {isRunning || (resultPane && !error)
                  ? 'Generating...'
                  : 'Paste sample values, then run.'}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
