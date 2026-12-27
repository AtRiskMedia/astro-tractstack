import { useState, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { navigate } from 'astro:transitions/client';
import ArrowUturnLeftIcon from '@heroicons/react/24/outline/ArrowUturnLeftIcon';
import ArrowUturnRightIcon from '@heroicons/react/24/outline/ArrowUturnRightIcon';
import ViewfinderCircleIcon from '@heroicons/react/24/outline/ViewfinderCircleIcon';
import DevicePhoneMobileIcon from '@heroicons/react/24/outline/DevicePhoneMobileIcon';
import DeviceTabletIcon from '@heroicons/react/24/outline/DeviceTabletIcon';
import ComputerDesktopIcon from '@heroicons/react/24/outline/ComputerDesktopIcon';
import GlobeAltIcon from '@heroicons/react/24/outline/GlobeAltIcon';
import ExclamationTriangleIcon from '@heroicons/react/24/outline/ExclamationTriangleIcon';
import {
  viewportModeStore,
  setViewportMode,
  viewportKeyStore,
  settingsPanelStore,
  pendingHomePageIdStore,
  editorNoticeStore,
  pagePublishedStore,
} from '@/stores/storykeep';
import {
  getCtx,
  hasUnsavedEditorChanges,
  ROOT_NODE_NAME,
} from '@/stores/nodes';
import { confirmLeave, useUnsavedGuard } from '@/hooks/useUnsavedGuard';
import SaveModal from '@/components/edit/state/SaveModal';

interface StoryKeepHeaderProps {
  slug: string;
  isContext: boolean;
  /** The signed-in account (empty in /sandbox, which never saves). */
  username: string;
  isSandboxMode?: boolean;
}

const StoryKeepHeader = ({
  slug,
  isContext = false,
  username,
  isSandboxMode = false,
}: StoryKeepHeaderProps) => {
  const viewport = useStore(viewportModeStore);
  const ctx = getCtx();
  // Read on every change to the nodes or to the pending home page, which is
  // what hasUnsavedEditorChanges() looks at.
  useStore(ctx.allNodes);
  const pendingHomePageId = useStore(pendingHomePageIdStore);
  const isPublished = useStore(pagePublishedStore);
  const hasUnsavedChanges = hasUnsavedEditorChanges();
  // Reload, tab close, Back and links ask first. The sandbox editor never
  // saves, so it never asks.
  useUnsavedGuard(() => !isSandboxMode && hasUnsavedEditorChanges());
  const hasTitle = useStore(ctx.hasTitle);
  const hasPanes = useStore(ctx.hasPanes);
  const notice = useStore(editorNoticeStore);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [replayFailed, setReplayFailed] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  // The page the open save window is to publish, or null for a save alone.
  const [publishPageId, setPublishPageId] = useState<string | null>(null);

  useEffect(() => {
    const updateUndoRedo = () => {
      setCanUndo(ctx.history.canUndo());
      setCanRedo(ctx.history.canRedo());
      setReplayFailed(ctx.history.replayFailed.get());
    };
    updateUndoRedo();
    const unsubscribes = [
      ctx.history.headIndex.listen(updateUndoRedo),
      ctx.history.history.listen(updateUndoRedo),
      ctx.history.replayFailed.listen(updateUndoRedo),
    ];
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [ctx.history]);

  useEffect(() => {
    if (viewport !== 'auto') return;

    const handleResize = () => {
      const width = window.innerWidth;
      if (width >= 1368) {
        viewportKeyStore.setKey('value', 'desktop');
      } else if (width >= 801) {
        viewportKeyStore.setKey('value', 'tablet');
      } else {
        viewportKeyStore.setKey('value', 'mobile');
      }
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [viewport]);

  const handleSave = (publish = false) => {
    const page = Array.from(ctx.allNodes.get().values()).find(
      (node) => node.nodeType === 'StoryFragment'
    );
    setPublishPageId(publish && page ? page.id : null);
    setShowSaveModal(true);
  };

  const handleCloseSaveModal = () => {
    setShowSaveModal(false);
  };

  const handleUndo = () => {
    settingsPanelStore.set(null);
    ctx.history.undo();
    ctx.notifyNode(ROOT_NODE_NAME);
  };

  const handleRedo = () => {
    settingsPanelStore.set(null);
    ctx.history.redo();
    ctx.notifyNode(ROOT_NODE_NAME);
  };

  const handleVisitPage = () => {
    if (
      !confirmLeave(
        'You have unsaved changes. Do you want to visit the page anyway?'
      )
    ) {
      return;
    }
    navigate(!isContext ? `/${slug}` : `/context/${slug}`);
  };

  const activeIconClassName =
    '-rotate-2 w-8 h-8 text-white rounded bg-myblue p-1';
  const iconClassName =
    'w-8 h-8 text-myblue hover:text-myblue hover:bg-gray-200 rounded-xl hover:rounded bg-white p-1 cursor-pointer transition-all';

  // Viewport options and their corresponding icons
  const viewportOptions = [
    { value: 'auto', Icon: ViewfinderCircleIcon, title: 'Auto Viewport' },
    { value: 'mobile', Icon: DevicePhoneMobileIcon, title: 'Mobile Viewport' },
    { value: 'tablet', Icon: DeviceTabletIcon, title: 'Tablet Viewport' },
    { value: 'desktop', Icon: ComputerDesktopIcon, title: 'Desktop Viewport' },
  ];

  // Save shows exactly when there is something the save would write. A draft also has a
  // way to publish it, and says that there is nothing to save when there is not.
  const shouldShowSave = hasUnsavedChanges;
  const isDraft = !isContext && !isSandboxMode && !isPublished;
  // The home page is public, so a draft on its way to being it is not only saved.
  const canSaveAlone = !(isDraft && pendingHomePageId);
  const buttonClassName =
    'rounded-md bg-myblue px-3.5 py-1.5 font-action font-bold text-white disabled:cursor-not-allowed disabled:opacity-50';

  if (!hasTitle && !hasPanes) return null;

  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 p-2">
        {/* Viewport Section with stacked label */}
        <div className="flex flex-col items-center">
          <span className="text-xs font-bold text-gray-600">Viewport:</span>
          <span className="text-xs text-gray-700">{viewport}</span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1">
          {viewportOptions.map(({ value, Icon, title }) => (
            <button
              key={value}
              onClick={() =>
                setViewportMode(
                  value as 'auto' | 'mobile' | 'tablet' | 'desktop'
                )
              }
              title={title}
              className={
                viewport === value ? activeIconClassName : iconClassName
              }
            >
              <Icon />
            </button>
          ))}
        </div>

        {/* Visit Page Icon */}
        <div className={isSandboxMode ? 'hidden' : 'relative'}>
          <button
            onClick={handleVisitPage}
            title="Visit Page"
            className={`${iconClassName} relative`}
          >
            <GlobeAltIcon />
            {shouldShowSave && (
              <ExclamationTriangleIcon className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-white text-amber-500" />
            )}
          </button>
        </div>

        {(canUndo || canRedo) && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <ArrowUturnLeftIcon
              title="Undo"
              style={{
                visibility: canUndo ? 'visible' : 'hidden',
                display: canUndo ? 'block' : 'none',
              }}
              className={iconClassName}
              onClick={handleUndo}
            />
            <ArrowUturnRightIcon
              title="Redo"
              style={{
                visibility: canRedo ? 'visible' : 'hidden',
                display: canRedo ? 'block' : 'none',
              }}
              className={iconClassName}
              onClick={handleRedo}
            />
          </div>
        )}

        {replayFailed && (
          <p className="text-xs text-red-700">
            Undo failed. Save your work and reload the editor.
          </p>
        )}

        {import.meta.env.DEV && (
          <button
            onClick={() => {
              const allNodesMap = ctx.allNodes.get();
              const allNodesArray = Array.from(allNodesMap.values());

              console.group('Dev Mode: Full Nodes Context Inspection');
              console.log('Total Nodes in Store:', allNodesArray.length);
              console.log('Full Nodes Map:', allNodesMap);

              const creativePanes = allNodesArray.filter(
                (n) => n.nodeType === 'Pane' && 'htmlAst' in n
              );
              if (creativePanes.length > 0) {
                console.group('Creative Panes Detail (htmlAst Audit)');
                creativePanes.forEach((pane) => {
                  // Guarding slug access since it is not on BaseNode
                  const nodeSlug =
                    'slug' in pane ? (pane as any).slug : 'NO_SLUG';

                  console.log(`Pane ID: ${pane.id} | Slug: ${nodeSlug}`, {
                    editableElements: (pane as any).htmlAst?.editableElements,
                    tree: (pane as any).htmlAst?.tree,
                    css: (pane as any).htmlAst?.css,
                  });
                });
                console.groupEnd();
              }

              console.groupEnd();
            }}
            className="rounded-md bg-myblue px-3.5 py-1.5 font-action font-bold text-white hover:bg-myorange"
          >
            Nodes Dump
          </button>
        )}

        {!isContext && !isSandboxMode && (
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
              isDraft
                ? 'bg-amber-100 text-amber-800'
                : 'bg-green-100 text-green-800'
            }`}
          >
            {isDraft ? 'Draft' : 'Published'}
          </span>
        )}

        {/* The sandbox keeps every change by itself (components/sandbox). */}
        {!isSandboxMode && canSaveAlone && (shouldShowSave || isDraft) && (
          <button
            onClick={() => handleSave()}
            disabled={!shouldShowSave}
            title={shouldShowSave ? undefined : 'Everything is saved'}
            className={`${buttonClassName} ${shouldShowSave ? 'hover:bg-myorange' : ''}`}
          >
            Save
          </button>
        )}

        {isDraft && (
          <button
            onClick={() => handleSave(true)}
            disabled={!hasPanes}
            title={
              hasPanes
                ? 'Everyone will be able to see this page'
                : 'Add a section first'
            }
            className={`${buttonClassName} ${hasPanes ? 'hover:bg-myorange' : ''}`}
          >
            {shouldShowSave ? 'Save and publish' : 'Publish'}
          </button>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-start justify-center gap-4 border-t border-gray-200 bg-cyan-50 px-4 py-2 text-sm text-gray-800"
        >
          <p className="max-w-3xl">{notice}</p>
          <button
            type="button"
            onClick={() => editorNoticeStore.set('')}
            className="flex-shrink-0 font-bold text-cyan-700 underline hover:text-cyan-800"
          >
            Got it
          </button>
        </div>
      )}

      <SaveModal
        slug={slug}
        isContext={isContext}
        username={username}
        show={showSaveModal}
        onClose={handleCloseSaveModal}
        isSandboxMode={isSandboxMode}
        publishPageId={publishPageId}
      />
    </>
  );
};

export default StoryKeepHeader;
