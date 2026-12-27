/* eslint-disable @typescript-eslint/no-explicit-any */
import { useRef, useState } from 'react';
import { madeRecorder, withMade } from '@/utils/compositor/paneMade';
import { useStore } from '@nanostores/react';
import { Dialog } from '@ark-ui/react';
import XMarkIcon from '@heroicons/react/24/outline/XMarkIcon';
import SparklesIcon from '@heroicons/react/24/outline/SparklesIcon';
import { getCtx, NodesContext } from '@/stores/nodes';
import { selectionStore } from '@/stores/selection';
import { renderedPreviews } from '@/stores/previews';
import { AiDesignStep, type AiDesignConfig } from './steps/AiDesignStep';
import { AiRefineDesignStep } from './steps/AiRefineDesignStep';
import prompts from '@/constants/prompts.json';
import { parseAiPane } from '@/utils/compositor/aiPaneParser';
import { generateShell } from '@/utils/compositor/standardGeneration';
import { type IngestReport } from '@/utils/compositor/ingestReport';
import { PaneReview } from '@/components/edit/pane/PaneReview';
import type { PanePreviewRequest } from '@/components/compositor/preview/PanesPreviewGenerator';
import { createEmptyStorykeep } from '@/utils/compositor/nodesHelper';
import { cloneDeep } from '@/utils/helpers';
import type { BaseNode, PaneNode, TemplatePane } from '@/types/compositorTypes';

// A pane of the page as it would be with a new design, built aside from the
// page: a copy of the pane and everything in it, in the page's order, with the
// design applied to the copy. The page itself is not touched.
function restylePreview(
  paneId: string,
  shell: TemplatePane
): PanePreviewRequest | null {
  const live = getCtx();
  if (!live.allNodes.get().get(paneId)) return null;
  const copies: BaseNode[] = [];
  const copy = (id: string) => {
    const node = live.allNodes.get().get(id);
    if (!node) return;
    copies.push(cloneDeep(node));
    live.getChildNodeIDs(id).forEach(copy);
  };
  copy(paneId);
  copies[0].parentId = 'tmp';

  const aside = new NodesContext();
  aside.isTemplate.set(true);
  aside.addNode(createEmptyStorykeep('tmp'));
  aside.addNodes(copies);
  aside.applyShellToPane(paneId, shell);
  return { id: paneId, ctx: aside };
}

interface AiRestylePaneModalProps {
  isSandboxMode?: boolean;
}

export const AiRestylePaneModal = ({
  isSandboxMode = false,
}: AiRestylePaneModalProps) => {
  const ctx = getCtx();
  const { isAiRestyleModalOpen, paneToRestyleId } = useStore(selectionStore);
  const previews = useStore(renderedPreviews);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A generated design, shown for review: the pane is unchanged until Accept.
  const [pending, setPending] = useState<{
    shell: TemplatePane;
    preview: PanePreviewRequest | null;
    report: IngestReport;
  } | null>(null);
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [aiDesignConfig, setAiDesignConfig] = useState<AiDesignConfig>({
    harmony: 'Analogous',
    baseColor: '',
    accentColor: '',
    theme: 'Light',
  });

  const node = paneToRestyleId
    ? (ctx.allNodes.get().get(paneToRestyleId) as PaneNode)
    : null;
  const isCreative = !!node?.htmlAst;

  const handleClose = () => {
    if (loading) return;
    selectionStore.setKey('isAiRestyleModalOpen', false);
    selectionStore.setKey('paneToRestyleId', null);
    setError(null);
    setPending(null);
    setAdditionalNotes('');
  };

  // Gathers which model answered a Re-Color, until it is applied.
  const madeRef = useRef<ReturnType<typeof madeRecorder> | null>(null);

  const handleCreativeUpdate = (template: TemplatePane) => {
    if (!paneToRestyleId) return;
    ctx.applyShellToPane(paneToRestyleId, template);
  };

  const handleGenerate = async () => {
    if (!paneToRestyleId) return;
    setLoading(true);
    setError(null);

    try {
      const childIds = ctx.getChildNodeIDs(paneToRestyleId);
      const nodesMap = ctx.allNodes.get();
      const gridNode = childIds.find(
        (id) => nodesMap.get(id)?.nodeType === 'GridLayoutNode'
      );
      const isGrid = !!gridNode;

      const promptConfig = isGrid
        ? prompts.aiPromptsIndex.find((p) => p.layout === 'grid')
        : prompts.aiPromptsIndex.find((p) => p.layout === 'standard');

      if (!promptConfig) throw new Error('No suitable prompt found');

      let designInput = `Generate a design using a **${aiDesignConfig.harmony.toLowerCase()}** color scheme with a **${aiDesignConfig.theme.toLowerCase()}** theme.`;
      if (aiDesignConfig.baseColor)
        designInput += ` Base around **${aiDesignConfig.baseColor}**.`;
      if (aiDesignConfig.accentColor)
        designInput += ` Accent with **${aiDesignConfig.accentColor}**.`;
      if (additionalNotes) designInput += ` Notes: "${additionalNotes}"`;

      const shellPromptKey = promptConfig.prompts.shell as keyof typeof prompts;
      const shellPromptDetails = prompts[shellPromptKey] as any;

      // Which model answered, for the record of what made the pane.
      const made = madeRecorder('re-color');
      madeRef.current = made;

      const resultStr = await generateShell({
        system: shellPromptDetails.system || '',
        userTemplate: shellPromptDetails.user_template,
        values: {
          DESIGN_INPUT: designInput,
          COPY_INPUT: 'A generic content section',
          LAYOUT_TYPE: 'Text Only',
        },
        grid: isGrid,
        isSandboxMode,
        onReply: made.generation(String(shellPromptKey)),
      });

      const { pane: hydratedTemplate, report } = parseAiPane(
        resultStr,
        isGrid ? ['', ''] : '',
        'Text Only'
      );

      // Shown for review on the pane's own copy; the pane changes on Accept.
      const shell = hydratedTemplate as TemplatePane;
      setPending({
        shell,
        preview: restylePreview(paneToRestyleId, shell),
        report,
      });
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to restyle pane');
    } finally {
      setLoading(false);
    }
  };

  if (!isAiRestyleModalOpen) return null;

  return (
    <Dialog.Root
      open={isAiRestyleModalOpen}
      onOpenChange={(e) => !e.open && handleClose()}
    >
      <Dialog.Backdrop className="fixed inset-0 z-103 bg-black bg-opacity-75" />
      <Dialog.Positioner className="fixed inset-0 z-104 flex items-center justify-center p-4">
        <Dialog.Content className="flex w-full max-w-7xl flex-col rounded-lg bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b p-4">
            <h3 className="flex items-center gap-2 text-lg font-bold">
              <SparklesIcon className="h-5 w-5 text-purple-600" />
              {node?.meta?.brief
                ? 'Change This Section'
                : isCreative
                  ? 'Refine Creative Pane'
                  : 'Re-Color Pane'}
            </h3>
            <button
              onClick={handleClose}
              disabled={loading}
              className="rounded-full p-1 text-gray-600 hover:bg-gray-100 disabled:opacity-50"
            >
              <XMarkIcon className="h-6 w-6" />
            </button>
          </div>

          {isCreative ? (
            <div className="overflow-y-auto" style={{ maxHeight: `80vh` }}>
              <AiRefineDesignStep
                onBack={handleClose}
                onSuccess={handleClose}
                onUpdatePane={handleCreativeUpdate}
                isSandboxMode={isSandboxMode}
                initialHtml={
                  paneToRestyleId ? previews[paneToRestyleId] || '' : ''
                }
                initialCss={node?.htmlAst?.css || ''}
                previous={node?.htmlAst}
                brief={node?.meta?.brief}
              />
            </div>
          ) : pending ? (
            <PaneReview
              template={pending.preview ? undefined : pending.shell}
              preview={pending.preview || undefined}
              report={pending.report}
              acceptTitle="Apply design"
              onCancel={handleClose}
              onBack={() => setPending(null)}
              onAccept={() => {
                if (paneToRestyleId) {
                  ctx.applyShellToPane(
                    paneToRestyleId,
                    madeRef.current
                      ? withMade(
                          pending.shell,
                          madeRef.current.record(pending.report)
                        )
                      : pending.shell
                  );
                }
                handleClose();
              }}
            />
          ) : (
            <form className="p-6" onSubmit={(e) => e.preventDefault()}>
              <div className={loading ? 'pointer-events-none opacity-50' : ''}>
                <AiDesignStep
                  designConfig={aiDesignConfig}
                  onDesignConfigChange={setAiDesignConfig}
                />

                <div className="mt-6">
                  <label
                    htmlFor="restyle-notes"
                    className="block text-base font-bold text-gray-800"
                  >
                    Additional Design Notes (Optional)
                  </label>
                  <p className="mb-2 mt-1 text-sm text-gray-500">
                    Add specific requests like "use rounded corners", "add
                    subtle texture".
                  </p>
                  <textarea
                    id="restyle-notes"
                    value={additionalNotes}
                    onChange={(e) => setAdditionalNotes(e.target.value)}
                    placeholder="Enter additional notes..."
                    rows={3}
                    className="block w-full rounded-md border-gray-300 p-2 text-sm shadow-sm focus:border-cyan-500 focus:ring-cyan-500"
                  />
                </div>
              </div>

              {error && (
                <div className="mt-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <div className="mt-8 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={loading}
                  className="rounded-lg px-4 py-2 font-bold text-gray-600 hover:bg-gray-100 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={loading}
                  className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 px-6 py-2 font-bold text-white shadow transition-all hover:from-purple-500 hover:to-indigo-500 hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <div
                        className="h-5 w-5 animate-spin rounded-full border-2"
                        style={{
                          borderColor: 'rgba(255, 255, 255, 0.3)',
                          borderTopColor: '#ffffff',
                        }}
                      />
                      Generating...
                    </>
                  ) : (
                    <>
                      <SparklesIcon className="h-5 w-5" />
                      Apply Re-Color
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
};
