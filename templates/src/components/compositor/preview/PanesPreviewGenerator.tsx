import { useEffect, useState } from 'react';
import { transformLivePaneForPreview } from '@/utils/etl';
import type { NodesContext } from '@/stores/nodes';
import { TractStackAPI } from '@/utils/api';
import { sandboxTokenStore } from '@/stores/storykeep';

const PREVIEW_CHUNK_SIZE = 50;

export interface PanePreviewRequest {
  id: string;
  ctx: NodesContext;
}

export interface PaneFragmentResult {
  id: string;
  htmlString: string;
  error?: string;
}

export interface PanesPreviewGeneratorProps {
  requests: PanePreviewRequest[];
  onComplete: (results: PaneFragmentResult[]) => void;
  onError?: (error: string) => void;
}

export const PanesPreviewGenerator = ({
  requests,
  onComplete,
  onError,
}: PanesPreviewGeneratorProps) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const tenantId =
    window.TRACTSTACK_CONFIG?.tenantId ||
    import.meta.env.PUBLIC_TENANTID ||
    'default';

  useEffect(() => {
    if (requests.length === 0) return;
    if (isGenerating) return;

    const generateFragments = async () => {
      setIsGenerating(true);

      try {
        const previewPayloads = [];
        const requestMap = new Map<string, string>();

        for (const request of requests) {
          const rootNodeId = request.ctx.rootNodeId.get();

          let actualPaneId = rootNodeId;
          const rootNode = request.ctx.allNodes.get().get(rootNodeId);

          if (rootNode?.nodeType === 'StoryFragment') {
            const allNodes = Array.from(request.ctx.allNodes.get().values());
            const childPanes = allNodes.filter(
              (node) => node.nodeType === 'Pane' && node.parentId === rootNodeId
            );

            if (childPanes.length > 0) {
              actualPaneId = childPanes[0].id;
            } else {
              throw new Error(
                `No Pane found under StoryFragment ${rootNodeId}`
              );
            }
          }

          const previewPayload = transformLivePaneForPreview(
            request.ctx,
            actualPaneId
          );

          previewPayloads.push(previewPayload);
          requestMap.set(previewPayload.id, request.id);
        }

        const api = new TractStackAPI(tenantId);
        // Only the /sandbox editor sets a sandbox token; it has no session, so its
        // previews go through the sandbox proxy, as callAaiAPI does.
        const sandboxToken = sandboxTokenStore.get();
        const fragments: Record<string, string> = {};
        const errors: Record<string, string> = {};

        // Go accepts at most 200 panes per request; a long video page has more.
        for (let i = 0; i < previewPayloads.length; i += PREVIEW_CHUNK_SIZE) {
          const panes = previewPayloads.slice(i, i + PREVIEW_CHUNK_SIZE);
          let data: any;

          if (sandboxToken) {
            const response = await fetch(`/api/sandbox`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Tenant-ID': tenantId,
                'X-Sandbox-Token': sandboxToken,
              },
              credentials: 'include',
              body: JSON.stringify({ action: 'preview', payload: { panes } }),
            });
            if (!response.ok) {
              const errorText = await response.text();
              throw new Error(
                `Sandbox preview failed: ${response.status} ${errorText}`
              );
            }
            data = await response.json();
          } else {
            const response = await api.post('/api/v1/fragments/preview', {
              panes,
            });
            if (!response.success) {
              throw new Error(response.error || `Preview API failed`);
            }
            // TractStackAPI unwraps the response.data for us
            data = response.data;
          }

          Object.assign(fragments, data?.fragments || {});
          Object.assign(errors, data?.errors || {});
        }

        const results: PaneFragmentResult[] = [];

        for (const [paneId, requestId] of requestMap.entries()) {
          if (fragments && fragments[paneId]) {
            results.push({
              id: requestId,
              htmlString: fragments[paneId],
            });
          } else if (errors && errors[paneId]) {
            results.push({
              id: requestId,
              htmlString: '',
              error: errors[paneId],
            });
          } else {
            results.push({
              id: requestId,
              htmlString: '',
              error: 'No fragment returned',
            });
          }
        }

        onComplete(results);
      } catch (error) {
        console.error('Batch fragment generation failed:', error);
        onError?.(error instanceof Error ? error.message : 'Unknown error');
      } finally {
        setIsGenerating(false);
      }
    };

    generateFragments();
  }, [requests, isGenerating, onComplete, onError]);

  return null;
};
