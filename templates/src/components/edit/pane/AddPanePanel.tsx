import { useState } from 'react';
import { useStore } from '@nanostores/react';
import PlusCircleIcon from '@heroicons/react/24/outline/PlusCircleIcon';
import { settingsPanelStore } from '@/stores/storykeep';
import AddPaneNewPanel from './AddPanePanel_new';
import AddPaneBreakPanel from './AddPanePanel_break';
import AddPaneReUsePanel from './AddPanePanel_reuse';
import AddPaneCodeHookPanel from './AddPanePanel_codehook';
import AddPanePanel_paste from './AddPanePanel_paste';
import { NodesContext, ROOT_NODE_NAME, getCtx } from '@/stores/nodes';
import { PaneAddMode } from '@/types/compositorTypes';
import { revealAfterRender } from '@/utils/compositor/domHelpers';

interface AddPanePanelProps {
  nodeId: string;
  first?: boolean;
  ctx?: NodesContext;
  isStoryFragment?: boolean;
  isContextPane?: boolean;
  isSandboxMode?: boolean;
}

const AddPanePanel = ({
  nodeId,
  first = false,
  ctx,
  isStoryFragment = false,
  isContextPane = false,
  isSandboxMode = false,
}: AddPanePanelProps) => {
  const [reset, setReset] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  const lookup = first ? `${nodeId}-0` : nodeId;
  const nodesCtx = ctx || getCtx();

  const activePaneMode = useStore(nodesCtx.activePaneMode);
  const hasPanes = useStore(nodesCtx.hasPanes);
  const isTemplate = useStore(nodesCtx.isTemplate);

  const isActive =
    activePaneMode?.panel === 'add' && activePaneMode?.paneId === lookup;

  const mode =
    isActive && activePaneMode?.mode
      ? (activePaneMode?.mode as PaneAddMode)
      : !hasPanes && first && !reset
        ? PaneAddMode.NEW
        : PaneAddMode.DEFAULT;

  const setMode = (newMode: PaneAddMode, reset?: boolean) => {
    setReset(true);
    nodesCtx.setPanelMode(lookup, 'add', newMode);
    if (newMode === PaneAddMode.DEFAULT) {
      setIsExpanded(false);
    }
    if (reset) nodesCtx.notifyNode(ROOT_NODE_NAME);
    settingsPanelStore.set(null);
    // The panel now shows something else, or has made a pane and closed: its
    // start comes on screen. The editor may have redrawn the page by then, so
    // the panel is looked up again. A pane added first takes this panel's
    // place under its own first panel; a context pane takes it outright.
    revealAfterRender(
      () =>
        document.querySelector<HTMLElement>(`[data-add-pane="${lookup}"]`) ||
        (first
          ? document.querySelector<HTMLElement>('[data-add-pane]')
          : null) ||
        document.querySelector<HTMLElement>(
          `[data-panel-type][data-node-id="${nodeId}"]`
        )
    );
  };

  return (
    <div
      data-add-pane={lookup}
      className="add-pane-panel-wrapper border-b-2 border-t-2 border-dotted border-mydarkgrey"
    >
      {isExpanded && (
        <div className="border-t border-dotted border-mylightgrey">
          <div className="group flex w-full flex-wrap items-center gap-2 px-1.5 pb-0.5 pt-1.5">
            <button
              onClick={() => {
                setMode(PaneAddMode.DEFAULT);
                setIsExpanded(false);
              }}
              className="rounded-md bg-gray-200 px-2 py-1 text-sm font-bold text-gray-800"
            >
              &lt; Cancel
            </button>
          </div>
        </div>
      )}
      {mode === PaneAddMode.NEW || (!hasPanes && first && !reset) ? (
        <AddPaneNewPanel
          nodeId={nodeId}
          first={first}
          setMode={setMode}
          ctx={nodesCtx}
          isStoryFragment={isStoryFragment}
          isContextPane={isContextPane}
          isSandboxMode={isSandboxMode}
        />
      ) : mode === PaneAddMode.BREAK && !isContextPane ? (
        <AddPaneBreakPanel
          nodeId={nodeId}
          first={first}
          setMode={setMode}
          ctx={nodesCtx}
          isStoryFragment={isStoryFragment}
        />
      ) : mode === PaneAddMode.REUSE && !isContextPane ? (
        <AddPaneReUsePanel nodeId={nodeId} first={first} setMode={setMode} />
      ) : mode === PaneAddMode.CODEHOOK ? (
        <AddPaneCodeHookPanel
          nodeId={nodeId}
          first={first}
          setMode={setMode}
          isStoryFragment={isStoryFragment}
          isContextPane={isContextPane}
          isSandboxMode={isSandboxMode}
        />
      ) : mode === PaneAddMode.PASTE ? (
        <AddPanePanel_paste
          nodeId={nodeId}
          first={first}
          setMode={setMode}
          ctx={nodesCtx}
          isStoryFragment={isStoryFragment}
          isContextPane={isContextPane}
        />
      ) : isExpanded ? (
        <div className="border-t border-dotted border-mylightgrey">
          <div className="group flex w-full flex-wrap items-center gap-2 px-1.5 pb-0.5 pt-1.5">
            <div className={`flex flex-wrap gap-1 transition-opacity`}>
              <button
                onClick={() => setMode(PaneAddMode.NEW)}
                className="rounded bg-white px-2 py-1 text-sm text-cyan-700 shadow-sm transition-colors hover:bg-cyan-700 hover:text-white"
              >
                + Design New
              </button>
              {!isContextPane && (
                <>
                  <button
                    onClick={() => setMode(PaneAddMode.BREAK)}
                    className="rounded bg-white px-2 py-1 text-sm text-cyan-700 shadow-sm transition-colors hover:bg-cyan-700 hover:text-white"
                  >
                    + Visual Break
                  </button>
                  {!isTemplate && (
                    <button
                      onClick={() => setMode(PaneAddMode.REUSE)}
                      className="rounded bg-white px-2 py-1 text-sm text-cyan-700 shadow-sm transition-colors hover:bg-cyan-700 hover:text-white"
                    >
                      + Re-use Pane
                    </button>
                  )}
                </>
              )}
              {!isTemplate && (
                <button
                  onClick={() => setMode(PaneAddMode.CODEHOOK)}
                  className="rounded bg-white px-2 py-1 text-sm text-cyan-700 shadow-sm transition-colors hover:bg-cyan-700 hover:text-white"
                >
                  + Code Hook
                </button>
              )}
              <button
                onClick={() => setMode(PaneAddMode.PASTE)}
                className="rounded bg-white px-2 py-1 text-sm text-cyan-700 shadow-sm transition-colors hover:bg-cyan-700 hover:text-white"
              >
                + Paste Pane
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex border-t border-dotted border-mylightgrey p-0.5">
          <button
            onClick={() => setIsExpanded(true)}
            title="Insert Pane here"
            className="group w-full text-gray-500"
          >
            <div className="rounded-md text-mydarkgrey transition-colors duration-150 ease-in-out hover:bg-myoffwhite hover:bg-opacity-50">
              <PlusCircleIcon className="mx-auto h-8 w-8" />
            </div>
          </button>
        </div>
      )}
    </div>
  );
};

export default AddPanePanel;
