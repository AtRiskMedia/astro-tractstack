import {
  toolDragStore,
  updateToolDragPosition,
  updateActiveDropZone,
  endToolDrag,
  type ToolDragState,
} from '@/stores/toolDrag';
import { getCtx } from '@/stores/nodes';
import { getTemplateNode } from '@/utils/compositor/nodesHelper';
import type { ToolAddMode } from '@/types/compositorTypes';

type DropZone = NonNullable<ToolDragState['activeDropZone']>;

// The place a release at this point would act on, or null when the drag may
// not land there. A reorder takes the innermost element under the pointer
// that accepts the dragged one; an insert follows the rule of the click path.
const findDropZone = (
  state: ToolDragState,
  x: number,
  y: number
): DropZone | null => {
  if (!state.payload) return null;
  const ctx = getCtx();
  const overlays = document
    .elementsFromPoint(x, y)
    .filter((el) => el.hasAttribute('data-node-overlay'));

  const zoneOf = (overlay: Element): DropZone => {
    const rect = overlay.getBoundingClientRect();
    return {
      nodeId: overlay.getAttribute('data-node-overlay') || '',
      location: y < rect.top + rect.height / 2 ? 'before' : 'after',
    };
  };

  if (state.dragType === 'reorder') {
    const payload = state.payload;
    // Over the dragged element itself there is no target, whatever holds it.
    if (overlays.some((el) => el.getAttribute('data-node-overlay') === payload))
      return null;
    const overlay = overlays.find((el) =>
      ctx.canMoveNodeTo(payload, el.getAttribute('data-node-overlay') || '')
    );
    return overlay ? zoneOf(overlay) : null;
  }

  if (state.dragType === 'insert' && overlays.length > 0) {
    const zone = zoneOf(overlays[0]);
    const allowed = ctx.allowInsert(zone.nodeId, state.payload);
    return (
      zone.location === 'before'
        ? allowed.allowInsertBefore
        : allowed.allowInsertAfter
    )
      ? zone
      : null;
  }

  return null;
};

export const initToolDragListeners = () => {
  const handleMouseMove = (e: MouseEvent) => {
    const state = toolDragStore.get();
    if (!state.isDragging) return;

    e.preventDefault();
    updateToolDragPosition(e.clientX, e.clientY);
    updateActiveDropZone(findDropZone(state, e.clientX, e.clientY));
  };

  const removeListeners = () => {
    window.removeEventListener('mousemove', handleMouseMove);
    window.removeEventListener('mouseup', handleMouseUp);
  };

  const handleMouseUp = (_: MouseEvent) => {
    const state = toolDragStore.get();
    if (!state.isDragging) {
      removeListeners();
      return;
    }

    try {
      // The zone was accepted while hovering; moveNodeTo checks a move again.
      const zone = state.activeDropZone;
      if (zone && state.payload) {
        const ctx = getCtx();
        if (state.dragType === 'reorder') {
          ctx.moveNodeTo(state.payload, zone.nodeId, zone.location);
        } else if (state.dragType === 'insert') {
          const template = getTemplateNode(state.payload as ToolAddMode);
          if (template) {
            ctx.addTemplateNode(
              zone.nodeId,
              template,
              zone.nodeId,
              zone.location
            );
          }
        }
      }
    } finally {
      endToolDrag();
      removeListeners();
    }
  };

  window.addEventListener('mousemove', handleMouseMove);
  window.addEventListener('mouseup', handleMouseUp);
};
