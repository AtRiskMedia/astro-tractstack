import {
  useEffect,
  useState,
  useRef,
  type MouseEvent as ReactMouseEvent, // Alias React's MouseEvent
} from 'react';
import { useStore } from '@nanostores/react';
import {
  viewportKeyStore,
  fullContentMapStore,
  hasTextGenerationStore,
  isMainAdminStore,
  editorNoticeStore,
  pagePublishedStore,
  urlParamsStore,
  canonicalURLStore,
  preferredThemeStore,
  codehookMapStore,
  hasArtpacksStore,
  settingsPanelStore,
  brandConfigStore,
  viewportModeStore,
  setViewportMode,
  sandboxTokenStore,
} from '@/stores/storykeep';
import { getCtx, ROOT_NODE_NAME, type NodesContext } from '@/stores/nodes';
import { resolveCollisions, stopLoadingAnimation } from '@/utils/helpers';
import { Node } from './Node';
import { orderSelection } from '@/utils/compositor/selectionRange';
import { ARTPACKS } from '@/constants/brandThemes';
import { selectionStore, resetSelectionStore } from '@/stores/selection';
import {
  addVisitorQuestion,
  takeQuestionFor,
} from '@/utils/compositor/visitorQuestion';
import type { LoadData } from '@/types/compositorTypes';
import type {
  Theme,
  BrandConfig,
  FullContentMapItem,
} from '@/types/tractstack';
import type { SelectionOrigin } from '@/types/nodeProps';

type SelectionRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

export type CompositorProps = {
  nodes: LoadData | null;
  ctx?: NodesContext;
  id: string;
  config: BrandConfig;
  // The editor is open for the site's main admin.
  isMain?: boolean;
  fullContentMap: FullContentMapItem[];
  availableCodeHooks: string[];
  urlParams: Record<string, string | boolean>;
  fullCanonicalURL: string;
  isSandboxMode?: boolean;
  sandboxToken?: string;
};

const VERBOSE = false;
const LOG_PREFIX = '[Compositor] ';

export const Compositor = (props: CompositorProps) => {
  //console.log(props.nodes)
  const [initialized, setInitialized] = useState(false);
  const [updateCounter, setUpdateCounter] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const [selectionRect, setSelectionRect] = useState<SelectionRect | null>(
    null
  );
  const isDragging = useRef(false);
  const selectionOrigin = useRef<SelectionOrigin | null>(null);
  const dragStartCoords = useRef<{ x: number; y: number } | null>(null);

  const $viewportKey = useStore(viewportKeyStore);
  const $selection = useStore(selectionStore);
  const viewportMaxWidth =
    $viewportKey.value === `mobile`
      ? 600
      : $viewportKey.value === `tablet`
        ? 1000
        : 1500;
  const viewportMinWidth =
    $viewportKey.value === `mobile`
      ? null
      : $viewportKey.value === `tablet`
        ? 801
        : 1368;

  const handleDragStart = (
    origin: SelectionOrigin,
    e: ReactMouseEvent<HTMLElement> // Use aliased React MouseEvent
  ) => {
    if (VERBOSE)
      console.log(LOG_PREFIX + 'handleDragStart FIRED', { origin, event: e });
    if (isDragging.current) {
      if (VERBOSE)
        console.log(LOG_PREFIX + 'handleDragStart aborted: already dragging.');
      return;
    }
    isDragging.current = true;
    selectionOrigin.current = origin;
    dragStartCoords.current = { x: e.clientX, y: e.clientY };

    resetSelectionStore();
    if (VERBOSE) console.log(LOG_PREFIX + 'Selection store reset.');
    selectionStore.setKey('isDragging', true);
    selectionStore.setKey('blockNodeId', origin.blockNodeId);
    selectionStore.setKey('lcaNodeId', origin.lcaNodeId);
    selectionStore.setKey('startNodeId', origin.startNodeId);
    selectionStore.setKey('startCharOffset', origin.startCharOffset);
    selectionStore.setKey('endNodeId', origin.endNodeId);
    selectionStore.setKey('endCharOffset', origin.endCharOffset);
    if (VERBOSE)
      console.log(
        LOG_PREFIX + 'Selection store updated with origin:',
        selectionStore.get()
      );

    const initialRect = {
      left: e.clientX,
      top: e.clientY,
      width: 0,
      height: 0,
    };
    setSelectionRect(initialRect);
    if (VERBOSE)
      console.log(LOG_PREFIX + 'Initial selectionRect set:', initialRect);

    if (VERBOSE) console.log(LOG_PREFIX + 'Adding window event listeners...');
    try {
      window.addEventListener('mousemove', handleDragMove);
      window.addEventListener('mouseup', handleMouseUp);
      if (VERBOSE)
        console.log(LOG_PREFIX + 'Window event listeners successfully added.');
    } catch (error) {
      console.error(LOG_PREFIX + 'Error adding window event listeners:', error);
    }
  };

  const handleDragMove = (e: globalThis.MouseEvent) => {
    if (
      !isDragging.current ||
      !selectionOrigin.current ||
      !dragStartCoords.current
    ) {
      return;
    }

    const startX = dragStartCoords.current.x;
    const startY = dragStartCoords.current.y;
    const currentX = e.clientX;
    const currentY = e.clientY;

    const newRect = {
      left: Math.min(startX, currentX),
      top: Math.min(startY, currentY),
      width: Math.abs(currentX - startX),
      height: Math.abs(currentY - startY),
    };
    setSelectionRect(newRect);

    const elementAtPoint = document.elementFromPoint(currentX, currentY);
    if (!elementAtPoint) return;

    const textNodeElement = elementAtPoint.closest(
      '[data-parent-text-node-id]'
    );

    if (textNodeElement) {
      const parentBlockNodeId =
        textNodeElement
          .closest('[data-node-id]')
          ?.getAttribute('data-node-id') || null;

      if (parentBlockNodeId !== selectionOrigin.current.blockNodeId) {
        return;
      }

      const hoveredNodeId = textNodeElement.getAttribute(
        'data-parent-text-node-id'
      );
      if (hoveredNodeId) {
        // Whichever way the pointer moved, the range runs from the earlier
        // word's start to the later word's end.
        const origin = selectionOrigin.current;
        const offset = (name: string) =>
          parseInt(textNodeElement.getAttribute(name) || '0', 10);
        const ordered = orderSelection(
          getCtx(props).getChildNodeIDs(origin.lcaNodeId),
          {
            nodeId: origin.startNodeId,
            start: origin.startCharOffset,
            end: origin.endCharOffset,
          },
          {
            nodeId: hoveredNodeId,
            start: offset('data-start-char-offset'),
            end: offset('data-end-char-offset'),
          }
        );
        selectionStore.setKey('startNodeId', ordered.startNodeId);
        selectionStore.setKey('startCharOffset', ordered.startCharOffset);
        selectionStore.setKey('endNodeId', ordered.endNodeId);
        selectionStore.setKey('endCharOffset', ordered.endCharOffset);
      }
    }
  };

  const handleMouseUp = async (e: globalThis.MouseEvent) => {
    if (VERBOSE) console.log(LOG_PREFIX + 'handleMouseUp FIRED', { event: e });
    if (!isDragging.current) {
      if (VERBOSE)
        console.log(LOG_PREFIX + 'handleMouseUp aborted: was not dragging.');
      return;
    }

    if (VERBOSE) console.log(LOG_PREFIX + 'Removing window event listeners...');
    try {
      window.removeEventListener('mousemove', handleDragMove);
      window.removeEventListener('mouseup', handleMouseUp);
      if (VERBOSE)
        console.log(
          LOG_PREFIX + 'Window event listeners successfully removed.'
        );
    } catch (error) {
      console.error(
        LOG_PREFIX + 'Error removing window event listeners:',
        error
      );
    }

    isDragging.current = false;
    dragStartCoords.current = null;
    setSelectionRect(null);
    if (VERBOSE)
      console.log(LOG_PREFIX + 'Drag state reset, selectionRect cleared.');

    const selectionRange = selectionStore.get();
    if (VERBOSE)
      console.log(
        LOG_PREFIX + 'Final selection range from store:',
        selectionRange
      );

    if (
      !selectionRange.startNodeId ||
      !selectionRange.endNodeId ||
      (selectionRange.startNodeId === selectionRange.endNodeId &&
        selectionRange.startCharOffset === selectionRange.endCharOffset)
    ) {
      if (VERBOSE)
        console.log(
          LOG_PREFIX +
            'handleMouseUp aborted: invalid or zero-length selection.'
        );
      resetSelectionStore();
      selectionOrigin.current = null;
      return;
    }

    if (VERBOSE)
      console.log(LOG_PREFIX + 'Calculating selection bounding box.');

    const startElement = document.querySelector(
      `[data-parent-text-node-id="${selectionRange.startNodeId}"][data-start-char-offset="${selectionRange.startCharOffset}"]`
    );
    const endElement = document.querySelector(
      `[data-parent-text-node-id="${selectionRange.endNodeId}"]`
    );

    let selectionBox = null;
    if (startElement && endElement) {
      const startRect = startElement.getBoundingClientRect();
      const endRect = endElement.getBoundingClientRect();
      const contentRect = document
        .getElementById('content')
        ?.getBoundingClientRect();

      if (contentRect) {
        selectionBox = {
          top: Math.min(startRect.top, endRect.top) - contentRect.top,
          left: Math.min(startRect.left, endRect.left) - contentRect.left,
        };
      }
    }

    if (selectionBox) {
      if (VERBOSE)
        console.log(LOG_PREFIX + 'Selection complete, setting isActive: true.');
      selectionStore.setKey('selectionBox', selectionBox);
      selectionStore.setKey('isActive', true);
    } else {
      if (VERBOSE)
        console.log(
          LOG_PREFIX + 'Could not calculate bounding box, resetting selection.'
        );
      resetSelectionStore();
    }

    selectionStore.setKey('isDragging', false);
    selectionOrigin.current = null;
  };

  useEffect(() => {
    window.addEventListener('resize', resolveCollisions);
    return () => window.removeEventListener('resize', resolveCollisions);
  }, []);

  useEffect(() => {
    resolveCollisions();
  });

  useEffect(() => {
    if (viewportModeStore.get() === 'auto') {
      setViewportMode('auto');
    }
  }, []);

  useEffect(() => {
    fullContentMapStore.set(props.fullContentMap);
    hasTextGenerationStore.set(props.config?.HAS_LLM || false);
    isMainAdminStore.set(props.isMain === true);
    urlParamsStore.set(props.urlParams);
    canonicalURLStore.set(props.fullCanonicalURL);
    preferredThemeStore.set(props.config.THEME as Theme);
    codehookMapStore.set(props.availableCodeHooks);
    brandConfigStore.set(props.config);
    if (props.sandboxToken) {
      sandboxTokenStore.set(props.sandboxToken);
    }
  }, [
    props.fullContentMap,
    props.urlParams,
    props.fullCanonicalURL,
    props.availableCodeHooks,
    props.config,
    props.sandboxToken,
  ]);

  // Initialize nodes tree and set up subscriptions
  useEffect(() => {
    if (VERBOSE) console.log(LOG_PREFIX + 'Compositor initializing...');
    getCtx(props).buildNodesTreeFromRowDataMadeNodes(props.nodes);
    hasArtpacksStore.set(ARTPACKS);
    const opened = getCtx(props).allNodes.get().get(props.id);
    pagePublishedStore.set(
      !(opened && 'isPublished' in opened && opened.isPublished === false)
    );
    // A question for visitors, made in Your StoryKeep, is added here so that its
    // author sees it before saving, and can undo it.
    if (props.urlParams?.ask) {
      const page = getCtx(props).allNodes.get().get(props.id);
      const asked =
        page && 'slug' in page ? takeQuestionFor(String(page.slug)) : null;
      if (asked) {
        addVisitorQuestion(getCtx(props), props.id, asked);
        editorNoticeStore.set(
          'Each new section shows only to people who chose that answer. Write each one, then save. To try it, open the published page in a private window.'
        );
      }
      history.replaceState(history.state, '', window.location.pathname);
    }
    setInitialized(true);
    if (VERBOSE)
      console.log(LOG_PREFIX + 'Nodes tree built, initialized set to true.');

    // Stop initial loading after initialization
    setTimeout(() => {
      setIsLoading(false);
      stopLoadingAnimation();
      if (VERBOSE)
        console.log(LOG_PREFIX + 'Initial loading animation stopped.');
    }, 300);

    const unsubscribe = getCtx(props).notifications.subscribe(
      ROOT_NODE_NAME,
      () => {
        if (VERBOSE)
          console.log(LOG_PREFIX + 'Received root notification, updating...');
        // Start loading state
        setIsLoading(true);

        // Update the tree immediately
        setUpdateCounter((prev) => prev + 1);

        // Stop loading after 300ms
        setTimeout(() => {
          setIsLoading(false);
          stopLoadingAnimation();
          if (VERBOSE)
            console.log(LOG_PREFIX + 'Update loading animation stopped.');
        }, 300);
      }
    );

    const unsubscribeToolAddMode = getCtx(props).toolAddModeStore.subscribe(
      (mode) => {
        if (mode.value !== 'span') resetSelectionStore();
      }
    );

    const unsubscribeToolMode = getCtx(props).toolModeValStore.subscribe(
      (mode) => {
        if (VERBOSE) console.log(LOG_PREFIX + 'Tool mode changed:', mode.value);
        if (mode.value !== 'insert') {
          if (VERBOSE)
            console.log(
              LOG_PREFIX + 'Exited styles mode, resetting selection store.'
            );
          resetSelectionStore();
          // Ensure drag state is also reset if mode changes mid-drag
          if (isDragging.current) {
            if (VERBOSE)
              console.log(
                LOG_PREFIX + 'Mode changed mid-drag, cleaning up listeners.'
              );
            window.removeEventListener('mousemove', handleDragMove);
            window.removeEventListener('mouseup', handleMouseUp);
            isDragging.current = false;
            dragStartCoords.current = null;
            setSelectionRect(null);
            selectionOrigin.current = null;
          }
        }
      }
    );

    // Cleanup function
    return () => {
      if (VERBOSE)
        console.log(LOG_PREFIX + 'Compositor unmounting, cleaning up...');
      unsubscribe();
      unsubscribeToolMode();
      unsubscribeToolAddMode();
      stopLoadingAnimation();
      // Ensure listeners are removed on unmount
      window.removeEventListener('mousemove', handleDragMove);
      window.removeEventListener('mouseup', handleMouseUp);
      if (VERBOSE) console.log(LOG_PREFIX + 'Cleanup complete.');
    };
  }, []);

  useEffect(() => {
    const handleAction = async () => {
      if (!$selection.isActive || !$selection.pendingAction) {
        return;
      }

      const ctx = getCtx(props);
      const range = $selection;

      if ($selection.pendingAction === 'link') {
        if (VERBOSE) console.log(LOG_PREFIX + 'useEffect acting on: link');
        const newAnchorNodeId = await ctx.wrapRangeInAnchor(range);
        if (newAnchorNodeId) {
          ctx.handleInsertSignal('a', newAnchorNodeId);
        }
        resetSelectionStore();
      } else if ($selection.pendingAction === 'style') {
        if (VERBOSE) console.log(LOG_PREFIX + 'useEffect acting on: style');
        const newSpanNodeId = await ctx.wrapRangeInSpan(range, 'span');
        if (newSpanNodeId) {
          ctx.toolModeValStore.set({ value: 'text' });
          ctx.toolAddModeStore.set({ value: 'p' });
          settingsPanelStore.set({
            action: 'style-element',
            nodeId: newSpanNodeId,
            expanded: true,
          });
        }
        resetSelectionStore();
      } else if ($selection.pendingAction === 'carousel') {
        if (VERBOSE) console.log(LOG_PREFIX + 'useEffect acting on: carousel');
        // The span is made as a carousel of the selected text in one
        // history step.
        const newSpanNodeId = await ctx.wrapRangeInSpan(range, 'span', {
          wordCarousel: true,
        });

        if (newSpanNodeId) {
          settingsPanelStore.set({
            action: 'style-word-carousel',
            nodeId: newSpanNodeId,
            expanded: true,
          });
        }
        resetSelectionStore();
      }
      ctx.notifyNode('root');
    };

    handleAction();
  }, [$selection.pendingAction, $selection.isActive]);

  return (
    <div
      id="content" // This ID is used by startLoadingAnimation
      className={`transition-all duration-300 ${
        isLoading ? 'opacity-60' : 'opacity-100'
      }`}
      style={{
        position: 'relative',
        ...(viewportMinWidth ? { minWidth: `${viewportMinWidth}px` } : {}),
        maxWidth: `${viewportMaxWidth}px`,
        margin: '0 auto',
        background: isLoading ? 'rgba(167, 177, 183, 0.2)' : 'white',
        minHeight: '100vh',
      }}
    >
      {/* Loading indicator */}
      {isLoading && (
        <div
          className="absolute inset-0 flex items-center justify-center"
          style={{ zIndex: '1007' }}
        ></div>
      )}

      {/* Selection drag box */}
      {selectionRect && (
        <div
          className="fixed z-50 border border-blue-600 bg-mygreen bg-opacity-20"
          style={{
            left: `${selectionRect.left}px`,
            top: `${selectionRect.top}px`,
            width: `${selectionRect.width}px`,
            height: `${selectionRect.height}px`,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Main content */}
      {initialized && (
        <Node
          nodeId={props.id}
          key={`${props.id}-${updateCounter}`}
          ctx={props.ctx}
          config={props.config}
          isSandboxMode={props.isSandboxMode}
          onDragStart={handleDragStart}
        />
      )}
    </div>
  );
};
