import {
  useState,
  useEffect,
  type SetStateAction,
  type Dispatch,
  type MouseEvent,
} from 'react';
import { useStore } from '@nanostores/react';
import CheckIcon from '@heroicons/react/24/outline/CheckIcon';
import XMarkIcon from '@heroicons/react/24/outline/XMarkIcon';
import PaintBrushIcon from '@heroicons/react/24/outline/PaintBrushIcon';
import ArchiveBoxArrowDownIcon from '@heroicons/react/24/outline/ArchiveBoxArrowDownIcon';
import ArrowPathRoundedSquareIcon from '@heroicons/react/24/outline/ArrowPathRoundedSquareIcon';
import ArrowDownTrayIcon from '@heroicons/react/24/outline/ArrowDownTrayIcon';
import SparklesIcon from '@heroicons/react/24/solid/SparklesIcon';
import TrashIcon from '@heroicons/react/24/outline/TrashIcon';
import ArrowUpIcon from '@heroicons/react/24/outline/ArrowUpIcon';
import ArrowDownIcon from '@heroicons/react/24/outline/ArrowDownIcon';
import FilmIcon from '@heroicons/react/24/outline/FilmIcon';
import DocumentTextIcon from '@heroicons/react/24/outline/DocumentTextIcon';
import {
  isContextPaneNode,
  hasBeliefPayload,
} from '@/utils/compositor/typeGuards';
import {
  settingsPanelStore,
  fullContentMapStore,
  brandConfigStore,
  hasTextGenerationStore,
} from '@/stores/storykeep';
import { selectionStore } from '@/stores/selection';
import { getCtx } from '@/stores/nodes';
import { copyPaneToClipboard } from '@/utils/compositor/designLibraryHelper';
import { revealAfterRender } from '@/utils/compositor/domHelpers';
import { SaveToLibraryModal } from '@/components/edit/state/SaveToLibraryModal';
import { RestylePaneModal } from '@/components/edit/pane/RestylePaneModal';
import { AiRestylePaneModal } from '@/components/edit/pane/AiRestylePaneModal';
import { StoryRewriteModal } from '@/components/edit/pane/StoryRewriteModal';
import { storyInstanceOfPane } from '@/utils/compositor/storyUpdate';
import {
  loadStoryChanges,
  storyChangedPanes,
} from '@/utils/compositor/storyChanges';
import PaneTitlePanel from './PanePanel_title';
import PaneMagicPathPanel from './PanePanel_path';
import PaneImpressionPanel from './PanePanel_impression';
import {
  PaneConfigMode,
  type PaneNode,
  type StoryFragmentNode,
} from '@/types/compositorTypes';

interface ConfigPanePanelProps {
  nodeId: string;
  isHtmlAstPane: boolean;
  isSandboxMode?: boolean;
}

const ConfigPanePanel = ({
  nodeId,
  isHtmlAstPane,
  isSandboxMode,
}: ConfigPanePanelProps) => {
  const ctx = getCtx();
  const isTemplate = useStore(ctx.isTemplate);
  const bgColorStyles = ctx.getNodeCSSPropertiesStyles(nodeId);
  const activePaneMode = useStore(ctx.activePaneMode);
  const isActiveMode =
    activePaneMode.panel === 'settings' && activePaneMode.paneId === nodeId;
  const $contentMap = useStore(fullContentMapStore);
  const {
    isRestyleModalOpen,
    isAiRestyleModalOpen,
    isStoryRewriteModalOpen,
    paneToRewriteId,
    paneToRestyleId,
  } = useStore(selectionStore);

  // A pane of a story that was written from the transcript: the intro, or a
  // moment. Only such a pane can be rewritten from its source.
  const storyInstance = storyInstanceOfPane(ctx, nodeId);
  const storyEntry = storyInstance
    ? storyInstance.record.instances[storyInstance.key]
    : null;
  // Re-Color and Re-Style open an AI step, so they need a text service.
  const hasTextGeneration = useStore(hasTextGenerationStore);
  const canRewrite =
    !!storyInstance &&
    !isSandboxMode &&
    Boolean(brandConfigStore.get()?.HAS_LLM);
  const sourceChanged = !!useStore(storyChangedPanes)[nodeId];
  // Once per page load: which of the story's panes have a changed source.
  useEffect(() => {
    if (canRewrite && storyInstance) {
      loadStoryChanges(storyInstance.pageId, storyInstance.record);
    }
  }, [canRewrite, storyInstance?.pageId]);

  const allNodes = ctx.allNodes.get();
  const paneNode = allNodes.get(nodeId) as PaneNode;
  if (!paneNode) return null;

  const codeHookPayload = ctx.getNodeCodeHookPayload(nodeId);
  const isCodeHook = !!codeHookPayload;

  const impressionNodes = ctx.getImpressionNodesForPanes([nodeId]);
  const isContextPane = isContextPaneNode(paneNode);
  const buttonClass =
    'px-2 py-1 bg-white text-cyan-700 text-sm rounded hover:bg-cyan-700 hover:text-white focus:bg-cyan-700 focus:text-white shadow-sm transition-colors whitespace-nowrap mb-1';

  // Determine Position for Reordering
  const parentNode = paneNode.parentId
    ? (allNodes.get(paneNode.parentId) as StoryFragmentNode)
    : null;
  let isFirst = false;
  let isLast = false;

  if (parentNode && parentNode.nodeType === 'StoryFragment') {
    if (parentNode.paneIds && Array.isArray(parentNode.paneIds)) {
      const idx = parentNode.paneIds.indexOf(nodeId);
      if (idx !== -1) {
        isFirst = idx === 0;
        isLast = idx === parentNode.paneIds.length - 1;
      }
    }
  }

  const [mode, setMode] = useState<PaneConfigMode>(
    isActiveMode && activePaneMode.mode
      ? (activePaneMode.mode as PaneConfigMode)
      : PaneConfigMode.DEFAULT
  );

  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [wasCopied, setWasCopied] = useState(false);

  useEffect(() => {
    if (isActiveMode && activePaneMode.mode) {
      setMode(activePaneMode.mode as PaneConfigMode);
    } else {
      setMode(PaneConfigMode.DEFAULT);
    }
  }, [isActiveMode, activePaneMode.mode]);

  const setSaveMode: Dispatch<SetStateAction<PaneConfigMode>> = (newMode) => {
    const resolvedMode =
      typeof newMode === 'function' ? newMode(mode) : newMode;
    setMode(resolvedMode);
    ctx.setPanelMode(nodeId, 'settings', resolvedMode);
  };

  const handleCodeHookConfig = () => {
    ctx.toolModeValStore.set({ value: 'text' });
    settingsPanelStore.set({
      action: 'setup-codehook',
      nodeId: nodeId,
      expanded: true,
    });
  };

  const handleEditStyles = () => {
    ctx.closeAllPanels();
    ctx.toolModeValStore.set({ value: 'text' });
    if (paneNode.isDecorative) {
      const childNodeIds = ctx.getChildNodeIDs(nodeId);
      const bgPaneId = childNodeIds.find((id) => {
        const node = ctx.allNodes.get().get(id);
        return node && node.nodeType === 'BgPane';
      });

      if (bgPaneId) {
        settingsPanelStore.set({
          action: 'style-break',
          nodeId: bgPaneId,
          expanded: true,
        });
      }
    } else {
      settingsPanelStore.set({
        action: 'style-parent',
        nodeId: nodeId,
        expanded: true,
      });
    }
  };

  // Design Library Handlers
  const handleRestyleClick = (e: MouseEvent) => {
    e.stopPropagation();
    selectionStore.setKey('paneToRestyleId', nodeId);
    selectionStore.setKey('isRestyleModalOpen', true);
  };

  const handleStoryRewriteClick = (e: MouseEvent) => {
    e.stopPropagation();
    selectionStore.setKey('paneToRewriteId', nodeId);
    selectionStore.setKey('isStoryRewriteModalOpen', true);
  };

  // Opens the transcript of the story's video, at this pane's moment. Unsaved
  // work brings the editor's usual question before the page is left.
  const handleOpenTranscriptClick = (e: MouseEvent) => {
    e.stopPropagation();
    if (!storyInstance || !storyEntry) return;
    const params = new URLSearchParams({
      video: storyInstance.record.resourceId,
    });
    if (storyEntry.momentId) params.set('moment', storyEntry.momentId);
    window.location.href = `/storykeep/transcripts?${params.toString()}`;
  };

  const handleAiRestyleClick = (e: MouseEvent) => {
    e.stopPropagation();
    selectionStore.setKey('paneToRestyleId', nodeId);
    selectionStore.setKey('isAiRestyleModalOpen', true);
  };

  const handleSaveClick = (e: MouseEvent) => {
    e.stopPropagation();
    setIsSaveModalOpen(true);
  };

  const handleCopyToClipboard = async (e: MouseEvent) => {
    e.stopPropagation();
    const success = await copyPaneToClipboard(nodeId);
    if (success) {
      setWasCopied(true);
      setTimeout(() => setWasCopied(false), 2000);
    }
  };

  // Delete & Reorder Handlers
  const handleDelete = (e: MouseEvent) => {
    e.stopPropagation();
    if (window.confirm('Are you sure you want to delete this pane?')) {
      ctx.deleteNode(nodeId);
    }
  };

  // A moved pane stays on screen: the window follows it to its new place.
  const followPane = () =>
    revealAfterRender(() =>
      document.querySelector<HTMLElement>(
        `[data-panel-type="settings"][data-node-id="${nodeId}"]`
      )
    );

  const handleMoveUp = (e: MouseEvent) => {
    e.stopPropagation();
    if (!isFirst) {
      ctx.moveNode(nodeId, 'before');
      if (paneNode.parentId) ctx.notifyNode(paneNode.parentId);
      followPane();
    }
  };

  const handleMoveDown = (e: MouseEvent) => {
    e.stopPropagation();
    if (!isLast) {
      ctx.moveNode(nodeId, 'after');
      if (paneNode.parentId) ctx.notifyNode(paneNode.parentId);
      followPane();
    }
  };

  if (mode === PaneConfigMode.TITLE) {
    return <PaneTitlePanel nodeId={nodeId} setMode={setSaveMode} />;
  } else if (mode === PaneConfigMode.PATH) {
    return <PaneMagicPathPanel nodeId={nodeId} setMode={setSaveMode} />;
  } else if (mode === PaneConfigMode.IMPRESSION) {
    return <PaneImpressionPanel nodeId={nodeId} setMode={setSaveMode} />;
  }

  return (
    <div
      className="border-t border-dotted border-mylightgrey bg-myoffwhite"
      style={bgColorStyles}
    >
      <div className="group w-full rounded-t-md px-1.5 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className={`flex flex-wrap gap-2 transition-opacity`}>
            {paneNode.isDecorative ? (
              <>
                <button className={buttonClass}>
                  <CheckIcon className="inline h-4 w-4" />
                  {` `}
                  <strong>Decorative Pane</strong>
                </button>
                <button onClick={handleEditStyles} className={buttonClass}>
                  <PaintBrushIcon className="inline h-4 w-4" />
                  {` `}
                  <span>Edit Visual Break</span>
                </button>
              </>
            ) : (
              <>
                {!isTemplate && (
                  <>
                    {$contentMap.some(
                      (item) => item.type === 'Pane' && item.id === nodeId
                    ) && (
                      <button
                        onClick={() => setSaveMode(PaneConfigMode.TITLE)}
                        className={buttonClass}
                      >
                        ID
                      </button>
                    )}
                    {!isHtmlAstPane && (
                      <button
                        onClick={() => setSaveMode(PaneConfigMode.IMPRESSION)}
                        className={buttonClass}
                      >
                        {impressionNodes.length ? (
                          <>
                            <CheckIcon className="inline h-4 w-4" />
                            {` `}
                            <span className="font-bold">Has Impression</span>
                          </>
                        ) : (
                          <>
                            <XMarkIcon className="inline h-4 w-4" />
                            {` `}
                            <span>No Impression</span>
                          </>
                        )}
                      </button>
                    )}
                  </>
                )}
                {isCodeHook && (
                  <button
                    onClick={handleCodeHookConfig}
                    className={buttonClass}
                  >
                    Configure Code Hook
                  </button>
                )}
                {!isCodeHook && !isHtmlAstPane && (
                  <button onClick={handleEditStyles} className={buttonClass}>
                    <PaintBrushIcon className="inline h-4 w-4" />
                    {` `}
                    <span>Style this Pane</span>
                  </button>
                )}
              </>
            )}
            {!isContextPane && !isTemplate && !isHtmlAstPane && (
              <button
                onClick={() => setSaveMode(PaneConfigMode.PATH)}
                className={buttonClass}
              >
                {hasBeliefPayload(paneNode) ? (
                  <>
                    <CheckIcon className="inline h-4 w-4" />
                    {` `}
                    <span className="font-bold">Has Magic Path</span>
                  </>
                ) : (
                  <>
                    <XMarkIcon className="inline h-4 w-4" />
                    {` `}
                    <span>No Magic Path</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Right Aligned Tools */}
          <div className="ml-auto flex items-center gap-2 px-2">
            {/* Delete & Reorder Tools */}
            {!isTemplate && !isContextPane && (
              <div className="flex items-center gap-1 border-r border-gray-300 pr-2">
                <button
                  onClick={handleMoveUp}
                  disabled={isFirst}
                  title={isFirst ? 'First pane' : 'Move pane up'}
                  className={`flex h-7 w-7 items-center justify-center rounded-full p-1 shadow-sm transition-colors ${
                    isFirst
                      ? 'cursor-not-allowed bg-gray-200 text-gray-400'
                      : 'bg-white text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <ArrowUpIcon className="h-4 w-4" />
                </button>
                <button
                  onClick={handleMoveDown}
                  disabled={isLast}
                  title={isLast ? 'Last pane' : 'Move pane down'}
                  className={`flex h-7 w-7 items-center justify-center rounded-full p-1 shadow-sm transition-colors ${
                    isLast
                      ? 'cursor-not-allowed bg-gray-200 text-gray-400'
                      : 'bg-white text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <ArrowDownIcon className="h-4 w-4" />
                </button>
                <button
                  onClick={handleDelete}
                  title="Delete Pane"
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white p-1 text-red-500 shadow-sm hover:bg-red-50 hover:text-red-700"
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Design Library Tools */}
            {!isHtmlAstPane && !isSandboxMode && (
              <button
                title="Save Pane to Design Library"
                onClick={handleSaveClick}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-cyan-600 p-1 shadow-sm hover:bg-cyan-700"
              >
                <ArchiveBoxArrowDownIcon className="h-4 w-4 text-white" />
              </button>
            )}

            {hasTextGeneration && (
              <button
                title={isHtmlAstPane ? 'Re-Style' : 'Re-Color'}
                onClick={handleAiRestyleClick}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-purple-600 p-1 shadow-sm hover:bg-purple-700"
              >
                <SparklesIcon className="h-3.5 w-3.5 text-white" />
              </button>
            )}

            {!isHtmlAstPane && (
              <button
                title="Restyle Pane from Design Library"
                onClick={handleRestyleClick}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 p-1 shadow-sm hover:bg-blue-700"
              >
                <ArrowPathRoundedSquareIcon className="h-4 w-4 text-white" />
              </button>
            )}
            {canRewrite && (
              <>
                <button
                  title={
                    sourceChanged
                      ? 'Rewrite from the moment. The transcript changed since this was written'
                      : storyEntry?.momentId
                        ? 'Rewrite from the moment'
                        : 'Rewrite from the transcript'
                  }
                  onClick={handleStoryRewriteClick}
                  className="relative flex h-7 w-7 items-center justify-center rounded-full bg-cyan-600 p-1 shadow-sm hover:bg-cyan-700"
                >
                  <FilmIcon className="h-4 w-4 text-white" />
                  {sourceChanged && (
                    <span
                      className="absolute h-2 w-2 rounded-full bg-amber-400 ring-1 ring-white"
                      style={{ top: '-2px', right: '-2px' }}
                    />
                  )}
                </button>
                <button
                  title="Open in transcript"
                  onClick={handleOpenTranscriptClick}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white p-1 text-gray-600 shadow-sm hover:bg-gray-100"
                >
                  <DocumentTextIcon className="h-4 w-4" />
                </button>
              </>
            )}
            {import.meta.env.DEV && !isHtmlAstPane && (
              <button
                title="Copy Pane Design to Clipboard"
                onClick={handleCopyToClipboard}
                className={`flex h-7 w-7 items-center justify-center rounded-full p-1 shadow-sm transition-colors ${
                  wasCopied ? 'bg-green-500' : 'bg-gray-600 hover:bg-gray-700'
                }`}
              >
                {wasCopied ? (
                  <CheckIcon className="h-4 w-4 text-white" />
                ) : (
                  <ArrowDownTrayIcon className="h-4 w-4 text-white" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Modals */}
      {isSaveModalOpen && (
        <SaveToLibraryModal
          paneId={nodeId}
          onClose={() => setIsSaveModalOpen(false)}
        />
      )}
      {/* Every pane has this panel: only the pane being restyled mounts the modal. */}
      {isRestyleModalOpen && paneToRestyleId === nodeId && <RestylePaneModal />}
      {isStoryRewriteModalOpen && paneToRewriteId === nodeId && (
        <StoryRewriteModal />
      )}
      {isAiRestyleModalOpen && paneToRestyleId === nodeId && (
        <AiRestylePaneModal isSandboxMode={isSandboxMode} />
      )}
    </div>
  );
};

export default ConfigPanePanel;
