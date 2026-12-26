import { setPagePublished } from '@/utils/api/pagePublish';
import {
  getPendingImageOperation,
  clearPendingImageOperation,
  pendingHomePageIdStore,
} from '@/stores/storykeep';
import { cloneDeep } from '@/utils/helpers';
import {
  transformLivePaneForSave,
  transformStoryFragmentForSave,
} from '@/utils/etl/index';
import { processClassesForViewports } from '@/utils/compositor/reduceNodesClassNames';
import { scanAndReplaceBase64 } from '@/utils/compositor/htmlAst';
import type { NodesContext } from '@/stores/nodes';
import type {
  BaseNode,
  PaneNode,
  StoryFragmentNode,
  FlatNode,
  MarkdownPaneFragmentNode,
  GridLayoutNode,
} from '@/types/compositorTypes';

type PendingFileNode = BaseNode & {
  base64Data?: string;
  fileId?: string;
  src?: string;
  srcSet?: string;
};

export type SaveStage =
  | 'PREPARING'
  | 'SAVING_PENDING_FILES'
  | 'PROCESSING_OG_IMAGES'
  | 'COOKING_NODES'
  | 'PROCESSING_STYLES'
  | 'SAVING_PANES'
  | 'SAVING_STORY_FRAGMENTS'
  | 'LINKING_FILES'
  | 'PUBLISHING'
  | 'UPDATING_HOME_PAGE'
  | 'COMPLETED'
  | 'ERROR';

export interface SaveStageProgress {
  currentStep: number;
  totalSteps: number;
  currentFileName?: string;
  isUploading?: boolean;
}

export interface SavePipelineConfig {
  slug: string;
  isContext: boolean;
  isCreateMode: boolean;
  hydrate: boolean;
  tenantId: string;
  backendUrl: string;
  pendingHomePageId: string | null;
  /** The page to publish once everything is saved. A save alone never publishes. */
  publishPageId?: string | null;
}

export interface SavePipelineResult {
  /** The saved page's slug (a context pane's in context mode), as it is now. */
  savedSlug: string | null;
  /** True when there was nothing to save and no request was made. */
  nothingToSave: boolean;
}

/**
 * The sign-in has expired (or was ended): the save stopped before writing anything.
 * The caller asks the same account to sign in again and runs the save again.
 */
export class SessionExpiredError extends Error {
  constructor() {
    super('Your sign-in has expired.');
    this.name = 'SessionExpiredError';
  }
}

/**
 * Everything was saved, and the page is still a draft: only the publishing failed. The
 * same save run again has nothing left to write but that.
 */
export class PublishFailedError extends Error {
  constructor(reason: string) {
    super(`Saved, but not published: ${reason}`);
    this.name = 'PublishFailedError';
  }
}

export interface SavePipelineCallbacks {
  setStage: (stage: SaveStage) => void;
  setProgress: (percentage: number) => void;
  setStageProgress: (
    update: SaveStageProgress | ((prev: SaveStageProgress) => SaveStageProgress)
  ) => void;
  logDebug: (message: string) => void;
  setIsIndeterminateStage: (isIndeterminate: boolean) => void;
}

const PROGRESS_PHASES = {
  PREPARATION: 5,
  UPLOADS: 60,
  PROCESSING: 25,
  FINALIZATION: 10,
};

export async function executeSavePipeline(
  ctx: NodesContext,
  config: SavePipelineConfig,
  callbacks: SavePipelineCallbacks
): Promise<SavePipelineResult> {
  const {
    slug,
    isContext,
    isCreateMode,
    hydrate,
    tenantId,
    backendUrl,
    pendingHomePageId,
    publishPageId = null,
  } = config;
  const {
    setStage,
    setProgress,
    setStageProgress,
    logDebug,
    setIsIndeterminateStage,
  } = callbacks;

  const allDirtyNodes = ctx.getDirtyNodes();

  setStage('PREPARING');
  setProgress(PROGRESS_PHASES.PREPARATION);
  logDebug(
    `Starting save process... (${isContext ? 'Context' : 'StoryFragment'} mode, ${isCreateMode ? 'CREATE' : 'UPDATE'})`
  );
  logDebug(
    `Config: slug=${slug}, tenantId=${tenantId}, backendUrl=${backendUrl}`
  );

  let dirtyPanes = allDirtyNodes.filter(
    (node) => node.nodeType === 'Pane'
  ) as PaneNode[];
  let dirtyStoryFragments = allDirtyNodes.filter(
    (node) => node.nodeType === 'StoryFragment'
  ) as StoryFragmentNode[];

  if (isContext) {
    dirtyStoryFragments = [];
    logDebug('Context mode: Ignoring StoryFragment nodes');
  }

  const nodesWithPendingFiles = allDirtyNodes.filter(
    (node): node is BaseNode & { base64Data?: string } =>
      'base64Data' in node && !!node.base64Data
  );

  const storyFragmentsWithPendingImages = dirtyStoryFragments.filter(
    (fragment) => {
      const pendingOp = getPendingImageOperation(fragment.id);
      return pendingOp && pendingOp.type === 'upload';
    }
  );

  const totalFileBytes = nodesWithPendingFiles.reduce(
    (sum, node) => sum + (node.base64Data?.length || 0),
    0
  );
  const totalOgBytes = storyFragmentsWithPendingImages.reduce(
    (sum, fragment) => {
      const pendingOp = getPendingImageOperation(fragment.id);
      return sum + (pendingOp?.data?.length || 0);
    },
    0
  );
  const totalUploadBytes = totalFileBytes + totalOgBytes;
  let completedUploadBytes = 0;

  const relevantNodeCount = dirtyPanes.length + dirtyStoryFragments.length;
  logDebug(
    `Found ${relevantNodeCount} relevant dirty nodes to save (${dirtyPanes.length} Panes, ${dirtyStoryFragments.length} StoryFragments)`
  );
  logDebug(
    `Pending uploads: ${nodesWithPendingFiles.length} standard files, ${storyFragmentsWithPendingImages.length} OG images`
  );

  if (
    relevantNodeCount === 0 &&
    nodesWithPendingFiles.length === 0 &&
    storyFragmentsWithPendingImages.length === 0 &&
    !pendingHomePageId &&
    !publishPageId
  ) {
    logDebug('No changes to save');
    setStage('COMPLETED');
    setProgress(100);
    return { savedSlug: null, nothingToSave: true };
  }

  // Renew the sign-in before anything is written: every save extends the session,
  // and an expired one stops here with nothing half-saved. Go sets the renewed
  // cookie on this response, as it does at login.
  const refreshEndpoint = `${backendUrl}/api/v1/auth/refresh`;
  logDebug(`POST ${refreshEndpoint}`);
  const refreshResponse = await fetch(refreshEndpoint, {
    method: 'POST',
    headers: { 'X-Tenant-ID': tenantId },
    credentials: 'include',
  });
  if (refreshResponse.status === 401) {
    logDebug('Sign-in expired: nothing was saved.');
    throw new SessionExpiredError();
  }
  if (!refreshResponse.ok) {
    throw new Error(`Failed to renew the sign-in: ${refreshResponse.status}`);
  }

  const uploadedOGPaths: Record<string, string> = {};

  if (nodesWithPendingFiles.length > 0) {
    setStage('SAVING_PENDING_FILES');
    logDebug(
      `Starting processing of ${nodesWithPendingFiles.length} pending files...`
    );

    for (let i = 0; i < nodesWithPendingFiles.length; i++) {
      const fileNode = nodesWithPendingFiles[i];
      const fileBytes = fileNode.base64Data?.length || 0;
      const endpoint = `${backendUrl}/api/v1/nodes/files/create`;

      setStageProgress({
        currentStep: i + 1,
        totalSteps: nodesWithPendingFiles.length,
        currentFileName: `${fileNode.id}.jpg`,
        isUploading: true,
      });
      logDebug(
        `Processing file ${i + 1}/${nodesWithPendingFiles.length}: ${fileNode.id} -> POST ${endpoint}`
      );

      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Tenant-ID': tenantId,
          },
          credentials: 'include',
          body: JSON.stringify({ base64Data: fileNode.base64Data }),
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const result = await response.json();

        const updatedNode = cloneDeep(fileNode) as PendingFileNode;
        delete updatedNode.base64Data;

        updatedNode.fileId = result.fileId;
        updatedNode.src = result.src;
        if (result.srcSet) updatedNode.srcSet = result.srcSet;
        ctx.modifyNodes([updatedNode], { recordHistory: false });

        logDebug(
          `File ${fileNode.id} uploaded successfully - got fileId: ${result.fileId}`
        );
      } catch (error) {
        const errorMsg =
          error instanceof Error ? error.message : 'Unknown error';
        logDebug(`File ${fileNode.id} upload failed: ${errorMsg}`);
        throw new Error(`Failed to upload file ${fileNode.id}: ${errorMsg}`);
      }

      completedUploadBytes += fileBytes;
      const uploadProgress =
        totalUploadBytes > 0
          ? (completedUploadBytes / totalUploadBytes) * PROGRESS_PHASES.UPLOADS
          : 0;
      setProgress(PROGRESS_PHASES.PREPARATION + uploadProgress);
      setStageProgress((prev: SaveStageProgress) => ({
        ...prev,
        isUploading: false,
      }));
    }
  }

  const creativePanes = dirtyPanes.filter(
    (p) => p.htmlAst && p.htmlAst.editableElements
  );
  if (creativePanes.length > 0) {
    logDebug(
      `Scanning ${creativePanes.length} Creative Panes for embedded uploads...`
    );
    setIsIndeterminateStage(true);

    for (const pane of creativePanes) {
      if (!pane.htmlAst) continue;

      logDebug(`Scanning pane ${pane.id} for base64 assets...`);
      const { payload: cleanAst, failed } = await scanAndReplaceBase64(
        pane.htmlAst,
        async (base64Data) => {
          logDebug(
            `Uploading embedded asset for pane ${pane.id} (${base64Data.length} bytes)...`
          );
          const endpoint = `${backendUrl}/api/v1/nodes/files/create`;

          const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Tenant-ID': tenantId,
            },
            credentials: 'include',
            body: JSON.stringify({ base64Data }),
          });

          if (!response.ok) {
            const txt = await response.text();
            throw new Error(
              `Creative upload failed: ${response.status} - ${txt}`
            );
          }
          const res = await response.json();
          logDebug(`Asset uploaded. New fileId: ${res.fileId}`);
          return res;
        }
      );

      // Images that did upload stay in the pane, so a retry uploads only the rest.
      ctx.modifyNodes([{ ...pane, htmlAst: cleanAst } as PaneNode], {
        recordHistory: false,
      });
      if (failed.length > 0) {
        setIsIndeterminateStage(false);
        const detail = failed
          .map((f) => `${f.elementId}: ${f.message}`)
          .join('; ');
        logDebug(`Creative Pane ${pane.id} upload failed: ${detail}`);
        throw new Error(
          `Failed to upload images for pane ${pane.title || pane.id}: ${detail}`
        );
      }
      logDebug(`Creative Pane ${pane.id} assets processed and node updated.`);
    }
    setIsIndeterminateStage(false);
  }

  if (storyFragmentsWithPendingImages.length > 0) {
    setStage('PROCESSING_OG_IMAGES');
    logDebug(
      `Processing ${storyFragmentsWithPendingImages.length} OG images...`
    );

    for (let i = 0; i < storyFragmentsWithPendingImages.length; i++) {
      const fragment = storyFragmentsWithPendingImages[i];
      const pendingOp = getPendingImageOperation(fragment.id);
      const imageBytes = pendingOp?.data?.length || 0;

      if (pendingOp && pendingOp.type === 'upload' && pendingOp.data) {
        const ogUploadEndpoint = `${backendUrl}/api/v1/nodes/images/og`;
        logDebug(
          `Processing OG image ${i + 1}/${storyFragmentsWithPendingImages.length}: ${fragment.id} -> POST ${ogUploadEndpoint}`
        );

        setStageProgress({
          currentStep: i + 1,
          totalSteps: storyFragmentsWithPendingImages.length,
          currentFileName: pendingOp?.filename || `${fragment.id}-og.png`,
          isUploading: true,
        });

        const uploadPayload = {
          data: pendingOp.data,
          filename: pendingOp.filename || `${fragment.id}-${Date.now()}.png`,
        };

        try {
          const response = await fetch(ogUploadEndpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Tenant-ID': tenantId,
            },
            credentials: 'include',
            body: JSON.stringify(uploadPayload),
          });

          if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
          }

          const result = await response.json();
          uploadedOGPaths[fragment.id] = result.path;
          logDebug(`OG image uploaded successfully: ${result.path}`);
        } catch (error) {
          const errorMsg =
            error instanceof Error ? error.message : 'Unknown error';
          logDebug(`OG image upload failed for ${fragment.id}: ${errorMsg}`);
          throw new Error(
            `Failed to upload OG image for ${fragment.id}: ${errorMsg}`
          );
        }
        completedUploadBytes += imageBytes;
        const uploadProgress =
          totalUploadBytes > 0
            ? (completedUploadBytes / totalUploadBytes) *
              PROGRESS_PHASES.UPLOADS
            : 0;
        setProgress(PROGRESS_PHASES.PREPARATION + uploadProgress);
        setStageProgress((prev: SaveStageProgress) => ({
          ...prev,
          isUploading: false,
        }));
      }
    }
  }

  if (totalUploadBytes > 0) {
    setProgress(PROGRESS_PHASES.PREPARATION + PROGRESS_PHASES.UPLOADS);
  }

  const totalProcessingSteps = dirtyPanes.length + dirtyStoryFragments.length;
  let completedProcessingSteps = 0;

  if (allDirtyNodes.length > 0) {
    setStage('COOKING_NODES');
    setIsIndeterminateStage(true);
    logDebug(
      `Cooking ${allDirtyNodes.length} nodes for whitelist extraction...`
    );

    const cookingUpdates: BaseNode[] = [];
    const nodesToCookMap = new Map<string, BaseNode>();

    dirtyPanes.forEach((pane) => {
      const subtree = ctx.getNodesRecursively(pane);
      subtree.forEach((node) => {
        nodesToCookMap.set(node.id, node);
      });
    });

    nodesToCookMap.forEach((liveNode) => {
      try {
        let updatedNode: BaseNode | null = null;

        if (liveNode.nodeType === 'TagElement') {
          const flatNode = liveNode as FlatNode;
          const computedCSS = ctx.getNodeClasses(flatNode.id, 'auto', 0);
          if (flatNode.elementCss !== computedCSS) {
            updatedNode = {
              ...liveNode,
              elementCss: computedCSS,
            } as FlatNode;
          }
        } else if (liveNode.nodeType === 'Markdown') {
          const markdownNode = liveNode as MarkdownPaneFragmentNode;
          let needsUpdate = false;
          const nextNode = { ...markdownNode };

          if (markdownNode.parentClasses) {
            const computedParentCss = markdownNode.parentClasses.map(
              (_: any, index: number) =>
                ctx.getNodeClasses(liveNode.id, 'auto', index)
            );
            if (
              JSON.stringify(markdownNode.parentCss) !==
              JSON.stringify(computedParentCss)
            ) {
              nextNode.parentCss = computedParentCss;
              needsUpdate = true;
            }
          }

          if (markdownNode.gridClasses) {
            const [allClasses] = processClassesForViewports(
              markdownNode.gridClasses,
              {},
              1
            );
            if (allClasses && allClasses.length > 0) {
              const computedGridCss = allClasses[0];
              if (markdownNode.gridCss !== computedGridCss) {
                nextNode.gridCss = computedGridCss;
                needsUpdate = true;
              }
            }
          }

          if (needsUpdate) updatedNode = nextNode;
        } else if (liveNode.nodeType === 'GridLayoutNode') {
          const gridNode = liveNode as GridLayoutNode;
          let needsUpdate = false;
          const nextNode = { ...gridNode };

          if (gridNode.parentClasses) {
            const computedParentCss = gridNode.parentClasses.map(
              (_: any, index: number) =>
                ctx.getNodeClasses(liveNode.id, 'auto', index)
            );
            if (
              JSON.stringify(gridNode.parentCss) !==
              JSON.stringify(computedParentCss)
            ) {
              nextNode.parentCss = computedParentCss.join(` `);
              needsUpdate = true;
            }
          }

          if (gridNode.gridColumns) {
            const { mobile, tablet, desktop } = gridNode.gridColumns;
            let computedGridCss = `grid grid-cols-${mobile}`;
            if (tablet !== mobile) computedGridCss += ` md:grid-cols-${tablet}`;
            if (desktop !== tablet)
              computedGridCss += ` xl:grid-cols-${desktop}`;

            if (gridNode.gridCss !== computedGridCss) {
              nextNode.gridCss = computedGridCss;
              needsUpdate = true;
            }
          }

          if (needsUpdate) updatedNode = nextNode;
        }

        if (updatedNode) {
          cookingUpdates.push(updatedNode);
        }
      } catch (e) {
        console.warn(`Failed to cook node ${liveNode.id}`, e);
        logDebug(`Failed to cook node ${liveNode.id}: ${e}`);
      }
    });

    if (cookingUpdates.length > 0) {
      ctx.modifyNodes(cookingUpdates, {
        notify: false,
        recordHistory: false,
      });
      logDebug(`Cooked ${cookingUpdates.length} nodes successfully.`);
    } else {
      logDebug('No nodes needed cooking.');
    }
    setIsIndeterminateStage(false);
  }

  const baseFinalizationProgress =
    PROGRESS_PHASES.PREPARATION +
    PROGRESS_PHASES.UPLOADS +
    PROGRESS_PHASES.PROCESSING;

  if (dirtyPanes.length > 0) {
    setStage('SAVING_PANES');
    setIsIndeterminateStage(true);
    setStageProgress({
      currentStep: 0,
      totalSteps: dirtyPanes.length,
    });
    logDebug(`Preparing to save ${dirtyPanes.length} panes...`);

    const bulkPayload = dirtyPanes.map((paneNode) =>
      transformLivePaneForSave(ctx, paneNode.id, isContext)
    );
    logDebug(`Bulk payload constructed. Count: ${bulkPayload.length}`);

    const computedCssUpdates: BaseNode[] = [];
    bulkPayload.forEach((payload) => {
      payload.optionsPayload.nodes.forEach((transformedNode) => {
        const liveNode = ctx.allNodes.get().get(transformedNode.id);
        if (!liveNode) return;

        let needsUpdate = false;
        let updatedNode: BaseNode = { ...liveNode };

        if (
          transformedNode.nodeType === 'TagElement' &&
          transformedNode.elementCss
        ) {
          const flatNode = liveNode as FlatNode;
          if (flatNode.elementCss !== transformedNode.elementCss) {
            (updatedNode as FlatNode).elementCss = transformedNode.elementCss;
            needsUpdate = true;
          }
        }

        if (
          transformedNode.nodeType === 'Markdown' &&
          transformedNode.parentCss
        ) {
          const markdownNode = liveNode as MarkdownPaneFragmentNode;
          const currentParentCss = markdownNode.parentCss;
          const newParentCss = transformedNode.parentCss as string[];

          const isDifferent =
            !currentParentCss ||
            currentParentCss.length !== newParentCss.length ||
            currentParentCss.some((css, index) => css !== newParentCss[index]);

          if (isDifferent) {
            (updatedNode as MarkdownPaneFragmentNode).parentCss = newParentCss;
            needsUpdate = true;
          }
        }

        if (needsUpdate) computedCssUpdates.push(updatedNode);
      });
    });
    if (computedCssUpdates.length > 0) {
      ctx.modifyNodes(computedCssUpdates, {
        recordHistory: false,
        notify: false,
      });
    }

    const endpoint = `${backendUrl}/api/v1/nodes/panes/bulk`;
    logDebug(`Processing ${dirtyPanes.length} panes via -> POST ${endpoint}`);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
        },
        credentials: 'include',
        body: JSON.stringify({ panes: bulkPayload }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(
          `HTTP error! status: ${response.status} - ${errorText}`
        );
      }

      await response.json();
      logDebug(
        `${dirtyPanes.length} panes saved successfully via bulk endpoint.`
      );
    } catch (bulkError) {
      const errorMsg =
        bulkError instanceof Error
          ? bulkError.message
          : 'Unknown bulk save error';
      logDebug(`Bulk pane save failed: ${errorMsg}`);
      throw new Error(`Failed to save panes in bulk: ${errorMsg}`);
    } finally {
      setIsIndeterminateStage(false);
    }

    setStageProgress({
      currentStep: dirtyPanes.length,
      totalSteps: dirtyPanes.length,
    });
    completedProcessingSteps += dirtyPanes.length;
    const processingProgress =
      (completedProcessingSteps / totalProcessingSteps) *
      PROGRESS_PHASES.PROCESSING;
    setProgress(
      PROGRESS_PHASES.PREPARATION + PROGRESS_PHASES.UPLOADS + processingProgress
    );
  }

  if (!isContext && dirtyStoryFragments.length > 0) {
    setStage('SAVING_STORY_FRAGMENTS');
    setStageProgress({
      currentStep: 0,
      totalSteps: dirtyStoryFragments.length,
    });
    logDebug(`Saving ${dirtyStoryFragments.length} story fragments...`);

    for (let i = 0; i < dirtyStoryFragments.length; i++) {
      const fragment = dirtyStoryFragments[i];

      try {
        const payload = await transformStoryFragmentForSave(
          ctx,
          fragment.id,
          tenantId
        );

        if (uploadedOGPaths[fragment.id]) {
          payload.socialImagePath = uploadedOGPaths[fragment.id];
        }

        // Whatever the editor's mode: a page an earlier, partly failed save
        // already created is updated, not created twice.
        const pageEndpoint = `${backendUrl}/api/v1/nodes/storyfragments/${payload.id}`;
        logDebug(
          `Processing story fragment ${i + 1}/${dirtyStoryFragments.length}: ${fragment.id} -> GET ${pageEndpoint}`
        );
        const existing = await fetch(pageEndpoint, {
          method: 'GET',
          headers: { 'X-Tenant-ID': tenantId },
          credentials: 'include',
        });
        if (existing.status === 404) {
          const createEndpoint = `${backendUrl}/api/v1/nodes/storyfragments/create`;
          logDebug(`POST ${createEndpoint}`);
          const created = await fetch(createEndpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Tenant-ID': tenantId,
            },
            credentials: 'include',
            body: JSON.stringify(payload),
          });
          if (!created.ok) {
            throw new Error(`HTTP error! status: ${created.status}`);
          }
        } else if (!existing.ok) {
          throw new Error(`HTTP error! status: ${existing.status}`);
        }

        // Always the full payload, so topics and description are stored on create too.
        const completeEndpoint = `${pageEndpoint}/complete`;
        logDebug(`PUT ${completeEndpoint}`);
        const response = await fetch(completeEndpoint, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'X-Tenant-ID': tenantId,
          },
          credentials: 'include',
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        await response.json();
        logDebug(`StoryFragment ${fragment.id} saved successfully`);

        if (uploadedOGPaths[fragment.id]) {
          clearPendingImageOperation(fragment.id);
          logDebug(`Cleared pending image operation for ${fragment.id}`);
        }
      } catch (etlError) {
        const errorMsg =
          etlError instanceof Error ? etlError.message : 'Unknown error';
        logDebug(`StoryFragment ${fragment.id} ETL failed: ${errorMsg}`);
        throw new Error(
          `Failed to save story fragment ${fragment.id}: ${errorMsg}`
        );
      }

      setStageProgress((prev: SaveStageProgress) => ({
        ...prev,
        currentStep: i + 1,
      }));
      completedProcessingSteps++;
      const processingProgress =
        (completedProcessingSteps / totalProcessingSteps) *
        PROGRESS_PHASES.PROCESSING;
      setProgress(
        PROGRESS_PHASES.PREPARATION +
          PROGRESS_PHASES.UPLOADS +
          processingProgress
      );
    }
  }

  if (dirtyPanes.length > 0) {
    setStage('LINKING_FILES');
    setIsIndeterminateStage(true);
    setProgress(baseFinalizationProgress);
    logDebug('Starting file-pane relationship linking...');

    const relationships = [];
    for (const paneNode of dirtyPanes) {
      const fileIds = ctx.getPaneImageFileIds(paneNode.id);
      if (fileIds.length > 0) {
        logDebug(`Pane ${paneNode.id} has files: ${fileIds.join(', ')}`);
      }
      relationships.push({
        paneId: paneNode.id,
        fileIds: fileIds,
      });
    }

    // Every saved pane's list, empty ones included, so a pane whose last image
    // was removed loses its old links.
    try {
      const bulkEndpoint = `${backendUrl}/api/v1/nodes/panes/files/bulk`;
      logDebug(`Linking relationships: ${JSON.stringify(relationships)}`);

      const response = await fetch(bulkEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
        },
        credentials: 'include',
        body: JSON.stringify({ relationships }),
      });

      if (!response.ok) {
        const txt = await response.text();
        throw new Error(`HTTP error! status: ${response.status} - ${txt}`);
      }

      const result = await response.json();
      logDebug(
        `File-pane relationships linked successfully: ${result.message}`
      );
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      logDebug(`Failed to link file-pane relationships: ${errorMsg}`);
      throw new Error(`Failed to link file-pane relationships: ${errorMsg}`);
    } finally {
      setIsIndeterminateStage(false);
    }

    // Live CSS is built from the stored panes alone, now that this save's panes
    // are stored, and only when panes were saved.
    setStage('PROCESSING_STYLES');
    setIsIndeterminateStage(true);
    setProgress(baseFinalizationProgress + PROGRESS_PHASES.FINALIZATION / 2);
    logDebug('Processing styles from the saved panes...');

    try {
      const astroEndpoint = `/api/tailwind`;
      logDebug(`POST ${astroEndpoint}`);

      const astroResponse = await fetch(astroEndpoint, {
        method: 'POST',
        headers: { 'X-Tenant-ID': tenantId },
        credentials: 'include',
      });

      if (!astroResponse.ok) {
        throw new Error(
          `CSS generation failed! status: ${astroResponse.status}`
        );
      }

      const astroResult = await astroResponse.json();

      if (!astroResult.success || !astroResult.generatedCss) {
        throw new Error('CSS generation failed: no CSS returned');
      }

      logDebug(`CSS generated: ${astroResult.generatedCss.length} bytes.`);

      const goEndpoint = `${backendUrl}/api/v1/tailwind/update`;
      const goPayload = { frontendCss: astroResult.generatedCss };
      logDebug(`POST ${goEndpoint} - saving frontend CSS`);

      const goResponse = await fetch(goEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
        },
        credentials: 'include',
        body: JSON.stringify(goPayload),
      });

      if (!goResponse.ok) {
        throw new Error(`CSS save failed! status: ${goResponse.status}`);
      }

      const goResult = await goResponse.json();
      logDebug(`CSS saved successfully: stylesVer ${goResult.stylesVer}`);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      logDebug(`Styles processing failed: ${errorMsg}`);
      throw new Error(`Failed to process styles: ${errorMsg}`);
    } finally {
      setIsIndeterminateStage(false);
    }
  }

  // Clears the editor's state once what it held is stored.
  const markSaved = () => {
    ctx.cleanNodes(ctx.getDirtyNodes().map((node) => node.id));
    ctx.clearUndoHistory();
  };

  // Before the home page is moved: a draft cannot be the home page.
  if (publishPageId) {
    setStage('PUBLISHING');
    setIsIndeterminateStage(true);
    logDebug(`Publishing page ${publishPageId}`);
    try {
      await setPagePublished(tenantId, publishPageId, true);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unknown error';
      logDebug(`Publishing failed: ${reason}`);
      markSaved();
      throw new PublishFailedError(reason);
    } finally {
      setIsIndeterminateStage(false);
    }
  }

  if (pendingHomePageId) {
    setStage('UPDATING_HOME_PAGE');
    setIsIndeterminateStage(true);
    setProgress(baseFinalizationProgress + (PROGRESS_PHASES.FINALIZATION - 2));

    try {
      // The page's slug as saved above, so a rename is followed.
      const homeNode = ctx.allNodes.get().get(pendingHomePageId);
      if (!homeNode || homeNode.nodeType !== 'StoryFragment') {
        throw new Error(`page ${pendingHomePageId} is not in this editor`);
      }
      const homeSlug = (homeNode as StoryFragmentNode).slug;
      logDebug(`Updating home page to: ${homeSlug}`);

      const response = await fetch(`${backendUrl}/api/v1/config/brand/full`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
        },
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error(
          `Failed to get current brand config: ${response.status}`
        );
      }

      const currentBrandConfig = await response.json();

      const updatedBrandConfig = {
        ...currentBrandConfig,
        HOME_SLUG: homeSlug,
      };

      const updateResponse = await fetch(`${backendUrl}/api/v1/config/brand`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
        },
        credentials: 'include',
        body: JSON.stringify(updatedBrandConfig),
      });

      if (!updateResponse.ok) {
        throw new Error(`Failed to update home page: ${updateResponse.status}`);
      }

      logDebug('Home page updated successfully');
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      logDebug(`Home page update failed: ${errorMsg}`);
      throw new Error(`Failed to update home page: ${errorMsg}`);
    } finally {
      setIsIndeterminateStage(false);
    }
  }

  if (hydrate) {
    logDebug('Finalizing setup (Kill Switch)...');
    try {
      const response = await fetch(`${backendUrl}/api/v1/setup/complete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
        },
        credentials: 'include',
        body: JSON.stringify({}),
      });

      if (!response.ok) {
        throw new Error(`Kill Switch failed: ${response.status}`);
      }
      logDebug('Hydration token cleared.');
    } catch (e) {
      console.error('Kill switch error:', e);
      logDebug('Warning: Failed to clear hydration token.');
    }
  }

  // The whole save succeeded: only now is the editor's state cleared, so a failure
  // anywhere above leaves everything in place to be sent again.
  const savedNode = isContext ? dirtyPanes[0] : dirtyStoryFragments[0];
  const savedSlug = savedNode
    ? (ctx.allNodes.get().get(savedNode.id) as PaneNode | StoryFragmentNode)
        ?.slug || null
    : null;
  markSaved();
  if (pendingHomePageId) pendingHomePageIdStore.set(null);

  setStage('COMPLETED');
  setProgress(100);
  logDebug('Save process completed successfully!');
  return { savedSlug, nothingToSave: false };
}
