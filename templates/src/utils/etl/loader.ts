import type { PaneNode } from '@/types/compositorTypes';
import type {
  OptionsPayload,
  BackendSavePayload,
  BackendPreviewPayload,
} from './index';

export function formatForPreview(
  paneNode: PaneNode,
  optionsPayload: OptionsPayload
): BackendPreviewPayload {
  return {
    id: paneNode.id,
    title: paneNode.title,
    optionsPayload: optionsPayload,
  };
}

export function formatForSave(
  paneNode: PaneNode,
  optionsPayload: OptionsPayload,
  isContext?: boolean
): BackendSavePayload {
  // Only the meta keys changed since the pane was loaded or saved are sent: a
  // key with a value is stored, a key sent as null is deleted, and a key that
  // is not sent stays as the backend holds it. The backend keeps a pane's meta
  // beside the pane, never in its options.
  const changedMeta: Record<string, unknown> = {};
  for (const key of paneNode.metaChanged || []) {
    changedMeta[key] =
      (paneNode.meta as Record<string, unknown> | undefined)?.[key] ?? null;
  }
  return {
    ...(Object.keys(changedMeta).length > 0 && { meta: changedMeta }),
    id: paneNode.id,
    title: paneNode.title,
    slug: paneNode.slug,
    isDecorative: paneNode.isDecorative,
    isContextPane: isContext || paneNode.isContextPane,
    optionsPayload: optionsPayload,
    created: paneNode.created
      ? new Date(paneNode.created).toISOString()
      : undefined,
    changed: new Date().toISOString(),
  };
}
