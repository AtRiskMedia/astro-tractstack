import { useEffect, useState, useMemo, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import {
  transcriptsActiveTabStore,
  type BunnyLibraryVideo,
} from '@/stores/bunny';
import ResourceForm from './controls/content/ResourceForm';
import TranscriptsTable from './controls/content/TranscriptsTable';
import BunnyLibraryTable from './controls/content/BunnyLibraryTable';
import VideoUploadForm from './controls/content/VideoUploadForm';
import RecipeList from './recipe-builder/RecipeList';
import TranscriptWorkspace from './transcript/TranscriptWorkspace';
import VideoPageSetup, {
  type VideoPageSetupResult,
} from './video-page/VideoPageSetup';
import VideoPageWizard, {
  clearStoredVideoPageWizard,
  readStoredVideoPageWizard,
} from './video-page/VideoPageWizard';
import { fullContentMapStore } from '@/stores/storykeep';
import { recipeHelpers } from '@/utils/api/recipeHelpers';
import { transcriptHelpers } from '@/utils/api/transcriptHelpers';
import { RECIPE_RESOURCE_CATEGORY } from '@/constants/pageRecipes';
import { saveBrandConfigWithStateUpdate } from '@/utils/api/brandConfig';
import {
  getBunnyVideoResources,
  getRecoverableTranscripts,
  guidsWithAvailableTranscript,
  importBunnyVideo,
  type RecoverableTranscript,
} from '@/utils/api/bunnyConfig';
import TranscriptRecovery from './controls/content/TranscriptRecovery';
import { convertToLocalState } from '@/utils/api/brandHelpers';
import {
  BUNNY_PIPELINE_IN_PROGRESS,
  BUNNY_VIDEO_CATEGORY,
  BUNNY_VIDEO_SCHEMA,
} from '@/constants/bunnyVideo';
import type {
  BrandConfig,
  BrandConfigState,
  FullContentMapItem,
  ResourceConfig,
} from '@/types/tractstack';
import { TractStackAPI } from '@/utils/api';
import {
  parseStoryRecord,
  STORY_META_KEY,
  type RecipeListEntry,
  type StoryRecord,
} from '@/types/pageRecipe';
import type { VideoPageInstances } from '@/utils/compositor/videoPageAssembler';

interface DashboardTranscriptsProps {
  brandConfig: BrandConfig;
  fullContentMap: FullContentMapItem[];
  // The Advanced page is for admins, so only they get the link to it.
  isAdmin: boolean;
  // The signed-in account, for the video page wizard's save.
  username: string;
}

// A video a page can be made from has a transcript that is ready.
const hasReadyTranscript = (video: ResourceConfig): boolean => {
  const payload = video.optionsPayload || {};
  return (
    typeof payload.transcriptId === 'string' &&
    payload.transcriptId !== '' &&
    payload.pipelineStatus === 'ready'
  );
};

type MachineState = 'INIT' | 'CONFIG' | 'UPDATE' | 'READY';

// How often the Imported list is reloaded while a video is still in progress.
const VIDEOS_POLL_INTERVAL_MS = 10000;

export default function StoryKeepDashboard_Transcripts({
  brandConfig,
  fullContentMap,
  isAdmin,
  username,
}: DashboardTranscriptsProps) {
  const activeTab = useStore(transcriptsActiveTabStore);
  // Once the Page recipes tab has been opened it stays mounted (hidden on the
  // other tabs), so a recipe being edited survives a tab switch.
  const [recipesOpened, setRecipesOpened] = useState(false);
  useEffect(() => {
    if (activeTab === 'recipes') setRecipesOpened(true);
  }, [activeTab]);

  const [machineState, setMachineState] = useState<MachineState>('INIT');
  const [internalBrandConfig, setInternalBrandConfig] =
    useState<BrandConfigState | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  const [videos, setVideos] = useState<ResourceConfig[]>([]);
  const [isLoadingVideos, setIsLoadingVideos] = useState(false);
  const [videosError, setVideosError] = useState<string | null>(null);

  const [importingGuid, setImportingGuid] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const [draftResource, setDraftResource] = useState<ResourceConfig | null>(
    null
  );
  const [showResourceModal, setShowResourceModal] = useState(false);
  // The video whose transcript workspace is open, full-screen.
  const [transcriptResourceId, setTranscriptResourceId] = useState<
    string | null
  >(null);
  // The moment the workspace opens on, when the page was reached from a
  // section in the editor ("Open in transcript").
  const [transcriptMomentId, setTranscriptMomentId] = useState<string | null>(
    null
  );
  const [urlChecked, setUrlChecked] = useState(false);

  // "Create Web Page": the page recipes, the video preselected from a row,
  // and the wizard once it is started (or resumed after a refresh).
  const [recipes, setRecipes] = useState<RecipeListEntry[]>([]);
  const [createResourceId, setCreateResourceId] = useState<string | null>(null);
  const [wizard, setWizard] = useState<{
    setup: VideoPageSetupResult;
    // Update mode: the saved story the wizard is opened on.
    page?: { id: string; slug: string };
    restored?: { instances: VideoPageInstances; removals?: string[] };
  } | null>(null);
  // The page record of each linked page that has one, by storyfragment id.
  const [storyRecords, setStoryRecords] = useState<Record<string, StoryRecord>>(
    {}
  );
  const [recordsLoaded, setRecordsLoaded] = useState(false);
  // Why "Update page" could not open the wizard.
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [resumeChecked, setResumeChecked] = useState(false);
  // Whether the Imported list and the recipes have been read at least once.
  const [videosLoaded, setVideosLoaded] = useState(false);
  const [recipesLoaded, setRecipesLoaded] = useState(false);
  // How many moments each transcribed video has. A page is built from a
  // video's moments, so a video without one can't have a page made.
  const [momentCounts, setMomentCounts] = useState<Record<string, number>>({});
  const [momentsLoaded, setMomentsLoaded] = useState(false);

  const hasAAI = Boolean(brandConfig?.HAS_AAI);

  // The slug of every existing page, by storyfragment id, and every slug in
  // use.
  const pageSlugs = useMemo(() => {
    const slugs: Record<string, string> = {};
    (fullContentMap || []).forEach((item) => {
      if (item.type === 'StoryFragment') slugs[item.id] = item.slug;
    });
    return slugs;
  }, [fullContentMap]);
  const existingSlugs = useMemo(
    () =>
      (fullContentMap || [])
        .filter((item) => ['Pane', 'StoryFragment'].includes(item.type))
        .map((item) => item.slug),
    [fullContentMap]
  );

  // The save pipeline finds the page's tractstack in the content map.
  useEffect(() => {
    fullContentMapStore.set(fullContentMap || []);
  }, [fullContentMap]);

  const transcribedVideos = useMemo(
    () => videos.filter(hasReadyTranscript),
    [videos]
  );
  const videosWithMoments = useMemo(
    () =>
      transcribedVideos.filter((video) => (momentCounts[video.id] || 0) > 0),
    [transcribedVideos, momentCounts]
  );
  // One page per video: a video that has its page isn't offered again.
  const pageableVideos = useMemo(
    () =>
      videosWithMoments.filter((video) => {
        const pageId = video.optionsPayload?.pageStoryFragmentId;
        return !(typeof pageId === 'string' && pageSlugs[pageId]);
      }),
    [videosWithMoments, pageSlugs]
  );
  // The videos whose page is a story made from them.
  const updatablePageIds = useMemo(
    () =>
      videos
        .filter((video) => {
          const pageId = video.optionsPayload?.pageStoryFragmentId;
          return (
            typeof pageId === 'string' &&
            !!pageSlugs[pageId] &&
            storyRecords[pageId]?.resourceId === video.id
          );
        })
        .map((video) => video.id),
    [videos, pageSlugs, storyRecords]
  );
  const hasRecipe = recipes.length > 0;
  const showCreateTab = videosWithMoments.length > 0 && hasRecipe;
  // The videos whose row offers "Create page".
  const creatablePageIds = useMemo(
    () => (hasRecipe ? pageableVideos.map((video) => video.id) : []),
    [hasRecipe, pageableVideos]
  );

  // Tab definitions. "Create Web Page" needs a recipe and a transcribed video
  // with at least one moment.
  const tabs = [
    { id: 'imported', name: 'Imported' },
    { id: 'library', name: 'Library' },
    { id: 'upload', name: 'Upload' },
    { id: 'recipes', name: 'Page recipes' },
    ...(hasAAI ? [{ id: 'recover', name: 'Recover transcripts' }] : []),
    ...(showCreateTab ? [{ id: 'create', name: 'Create Web Page' }] : []),
  ];

  useEffect(() => {
    if (brandConfig) {
      const localState = convertToLocalState(brandConfig);
      setInternalBrandConfig(localState);

      const hasVideoSchema = !!localState.knownResources[BUNNY_VIDEO_CATEGORY];
      if (hasVideoSchema) {
        setMachineState('READY');
      } else {
        setMachineState('CONFIG');
      }
    }
  }, [brandConfig]);

  // A silent refresh (the progress poll) shows no spinner and keeps the list
  // on screen if one reload fails.
  const refreshVideos = useCallback(async (silent: boolean = false) => {
    const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
    if (!silent) {
      setIsLoadingVideos(true);
      setVideosError(null);
    }
    try {
      const resources = await getBunnyVideoResources(tenantId);
      setVideos(resources);
      setVideosLoaded(true);
    } catch (error) {
      console.error('Failed to load imported videos', error);
      if (!silent) {
        setVideosError(
          error instanceof Error
            ? error.message
            : 'Failed to load imported videos'
        );
      }
    } finally {
      if (!silent) setIsLoadingVideos(false);
    }
  }, []);

  const handleRefreshVideos = useCallback(() => {
    void refreshVideos();
  }, [refreshVideos]);

  const handleVideosChanged = useCallback(() => {
    void refreshVideos(true);
  }, [refreshVideos]);

  // The transcripts AssemblyAI already holds, each matched to its Bunny video.
  // Read once the page is ready: the tables mark the videos whose transcript
  // can be brought in with nothing sent, and the Recover tab lists them all.
  const [recoverable, setRecoverable] = useState<
    RecoverableTranscript[] | null
  >(null);
  const [recoverableLoading, setRecoverableLoading] = useState(false);
  const [recoverableError, setRecoverableError] = useState<string | null>(null);
  const loadRecoverable = useCallback(() => {
    setRecoverableLoading(true);
    setRecoverableError(null);
    getRecoverableTranscripts(window.TRACTSTACK_CONFIG?.tenantId || 'default')
      .then((transcripts) => setRecoverable(transcripts))
      .catch((error) =>
        setRecoverableError(
          error instanceof Error
            ? error.message
            : 'The transcripts at AssemblyAI could not be listed.'
        )
      )
      .finally(() => setRecoverableLoading(false));
  }, []);
  useEffect(() => {
    if (machineState === 'READY' && hasAAI) loadRecoverable();
  }, [machineState, hasAAI, loadRecoverable]);
  const transcriptGuids = useMemo(
    () => guidsWithAvailableTranscript(recoverable || []),
    [recoverable]
  );
  const handleRecovered = useCallback(() => {
    void refreshVideos(true);
    loadRecoverable();
  }, [refreshVideos, loadRecoverable]);

  // While any video is uploading, encoding or transcribing, keep its status
  // current.
  const hasVideoInProgress = useMemo(
    () =>
      videos.some((video) => {
        const status = video.optionsPayload?.pipelineStatus;
        return (
          typeof status === 'string' &&
          BUNNY_PIPELINE_IN_PROGRESS.includes(status)
        );
      }),
    [videos]
  );

  useEffect(() => {
    if (machineState !== 'READY' || !hasVideoInProgress) return;

    const interval = window.setInterval(() => {
      void refreshVideos(true);
    }, VIDEOS_POLL_INTERVAL_MS);
    return () => {
      window.clearInterval(interval);
    };
  }, [machineState, hasVideoInProgress, refreshVideos]);

  useEffect(() => {
    if (machineState === 'READY') {
      void refreshVideos();
    }
  }, [machineState, refreshVideos]);

  useEffect(() => {
    if (!showResourceModal) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setShowResourceModal(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showResourceModal]);

  // The "Imported" state of a library video is derived from the imported
  // resources, so a cached library search can never show it stale.
  const importedByGuid = useMemo(() => {
    const map = new Map<string, ResourceConfig>();
    videos.forEach((video) => {
      const guid =
        typeof video.optionsPayload?.guid === 'string'
          ? video.optionsPayload.guid
          : '';
      if (guid) map.set(guid, video);
    });
    return map;
  }, [videos]);

  const handleImport = async (video: BunnyLibraryVideo) => {
    const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
    setImportingGuid(video.guid);
    setImportError(null);
    try {
      await importBunnyVideo(tenantId, video.guid);
      await refreshVideos();
    } catch (error) {
      console.error('Failed to import video', error);
      setImportError(
        error instanceof Error
          ? `Could not import "${video.title}": ${error.message}`
          : `Could not import "${video.title}".`
      );
    } finally {
      setImportingGuid(null);
    }
  };

  // The recipes are read again on every tab change, so one made or deleted
  // in the Page recipes tab shows at once.
  useEffect(() => {
    if (machineState !== 'READY') return;
    let cancelled = false;
    recipeHelpers
      .getRecipes()
      .then((all) => {
        if (cancelled) return;
        setRecipes(all[RECIPE_RESOURCE_CATEGORY] || []);
        setRecipesLoaded(true);
      })
      .catch((error) => {
        console.error('Failed to load page recipes', error);
      });
    return () => {
      cancelled = true;
    };
  }, [machineState, activeTab]);

  // Count the moments of every transcribed video. They are counted again
  // when the transcript workspace closes: moments are made there.
  const transcriptKey = transcribedVideos
    .map((video) => `${video.id}:${video.optionsPayload?.transcriptId}`)
    .join(',');
  useEffect(() => {
    if (machineState !== 'READY' || !videosLoaded) return;
    if (transcriptResourceId) return;
    let cancelled = false;

    const count = async () => {
      const counts: Record<string, number> = {};
      await Promise.all(
        transcribedVideos.map(async (video) => {
          try {
            const moments = await transcriptHelpers.getMoments(
              String(video.optionsPayload?.transcriptId || '')
            );
            counts[video.id] = moments.length;
          } catch (error) {
            console.error('Failed to load the moments of a video', error);
            counts[video.id] = 0;
          }
        })
      );
      if (cancelled) return;
      setMomentCounts(counts);
      setMomentsLoaded(true);
    };

    void count();
    return () => {
      cancelled = true;
    };
  }, [machineState, videosLoaded, transcriptKey, transcriptResourceId]);

  // "Open in transcript" arrives with ?video=<resource id>&moment=<moment id>.
  // Read once: the parameters are taken out of the address, so a reload, or
  // closing the workspace, does not open it again. An unknown video, or one
  // with no transcript, opens nothing.
  useEffect(() => {
    if (urlChecked || machineState !== 'READY' || !videosLoaded) return;
    setUrlChecked(true);
    const params = new URLSearchParams(window.location.search);
    const videoId = params.get('video');
    if (!videoId) return;
    const momentId = params.get('moment');
    params.delete('video');
    params.delete('moment');
    const query = params.toString();
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
    );
    const video = videos.find((candidate) => candidate.id === videoId);
    if (!video || !hasReadyTranscript(video)) return;
    transcriptsActiveTabStore.set('imported');
    setTranscriptMomentId(momentId);
    setTranscriptResourceId(videoId);
  }, [urlChecked, machineState, videosLoaded, videos]);

  // Read the page record of every page a video is linked to, in one request.
  // A page that has one is a story, and its row offers "Update page".
  const linkedPageIds = useMemo(
    () =>
      Array.from(
        new Set(
          videos
            .map((video) => video.optionsPayload?.pageStoryFragmentId)
            .filter(
              (pageId): pageId is string =>
                typeof pageId === 'string' && !!pageSlugs[pageId]
            )
        )
      ).sort(),
    [videos, pageSlugs]
  );
  const linkedPageKey = linkedPageIds.join(',');
  useEffect(() => {
    if (machineState !== 'READY' || !videosLoaded) return;
    if (linkedPageIds.length === 0) {
      setStoryRecords({});
      setRecordsLoaded(true);
      return;
    }
    let cancelled = false;
    const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
    new TractStackAPI(tenantId)
      .post<{
        storyFragments: { id: string; meta?: Record<string, unknown> }[];
      }>('/api/v1/nodes/storyfragments', { storyFragmentIds: linkedPageIds })
      .then((response) => {
        if (cancelled) return;
        const records: Record<string, StoryRecord> = {};
        (response.data?.storyFragments || []).forEach((page) => {
          const record = parseStoryRecord(page.meta?.[STORY_META_KEY]);
          if (record) records[page.id] = record;
        });
        setStoryRecords(records);
      })
      .catch((error) => {
        console.error('Failed to read the page records', error);
      })
      .finally(() => {
        if (!cancelled) setRecordsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [machineState, videosLoaded, linkedPageKey]);

  // After a browser refresh, a wizard that was open comes back with its work.
  // Anything that can't be resumed is dropped.
  useEffect(() => {
    if (
      resumeChecked ||
      machineState !== 'READY' ||
      !videosLoaded ||
      !recordsLoaded
    ) {
      return;
    }
    setResumeChecked(true);

    const stored = readStoredVideoPageWizard();
    if (!stored) return;
    const resource = videos.find((video) => video.id === stored.resourceId);
    // The wizard was open on a saved story: it comes back on that page.
    if (stored.mode === 'update') {
      if (!resource || !hasReadyTranscript(resource)) {
        clearStoredVideoPageWizard();
        return;
      }
      storySetup(resource)
        .then(({ setup, page }) => {
          if (page.id !== stored.storyFragmentId) {
            clearStoredVideoPageWizard();
            return;
          }
          setWizard({
            setup,
            page,
            restored: {
              instances: stored.instances,
              removals: stored.removals,
            },
          });
        })
        .catch((error) => {
          console.error('Failed to resume the video page wizard', error);
          clearStoredVideoPageWizard();
        });
      return;
    }
    const [category, name] = stored.recipe.split('/');
    if (!resource || !hasReadyTranscript(resource) || !category || !name) {
      clearStoredVideoPageWizard();
      return;
    }

    recipeHelpers
      .getRecipe(category, name)
      .then(({ recipe, validation }) => {
        if (validation.errors.length > 0) {
          clearStoredVideoPageWizard();
          return;
        }
        transcriptsActiveTabStore.set('create');
        setWizard({
          setup: {
            resource,
            recipeRef: stored.recipe,
            recipe,
            title: stored.title,
            slug: stored.slug,
          },
          restored: { instances: stored.instances },
        });
      })
      .catch((error) => {
        console.error('Failed to resume the video page wizard', error);
        clearStoredVideoPageWizard();
      });
  }, [resumeChecked, machineState, videosLoaded, recordsLoaded, videos]);

  // The tab goes away with the last recipe or transcribed video: fall back to
  // Imported.
  useEffect(() => {
    if (
      activeTab === 'create' &&
      !showCreateTab &&
      videosLoaded &&
      recipesLoaded &&
      momentsLoaded
    ) {
      transcriptsActiveTabStore.set('imported');
    }
  }, [activeTab, showCreateTab, videosLoaded, recipesLoaded, momentsLoaded]);

  const handleCreatePage = (resourceId: string) => {
    setCreateResourceId(resourceId);
    transcriptsActiveTabStore.set('create');
  };

  // What the wizard needs to open on a video's saved story: the recipe its
  // record names, and the page's title and slug. Throws when it cannot.
  const storySetup = async (
    resource: ResourceConfig
  ): Promise<{
    setup: VideoPageSetupResult;
    page: { id: string; slug: string };
  }> => {
    const pageId = resource.optionsPayload?.pageStoryFragmentId;
    const item = (fullContentMap || []).find(
      (entry) => entry.type === 'StoryFragment' && entry.id === pageId
    );
    const record = typeof pageId === 'string' ? storyRecords[pageId] : null;
    if (!item || !record) {
      throw new Error('This page can no longer be updated here.');
    }
    const [category, name] = record.recipe.split('/');
    let loaded;
    try {
      loaded = await recipeHelpers.getRecipe(category || '', name || '');
    } catch {
      throw new Error(
        `The page was made with the recipe "${record.recipe}", which is no longer there. Restore it under Page recipes to update the page.`
      );
    }
    if (loaded.validation.errors.length > 0) {
      throw new Error(
        `The recipe "${record.recipe}" has errors and can't be run: ${loaded.validation.errors[0].message} Fix it under Page recipes to update the page.`
      );
    }
    return {
      setup: {
        resource,
        recipeRef: record.recipe,
        recipe: loaded.recipe,
        title: item.title,
        slug: item.slug,
      },
      page: { id: item.id, slug: item.slug },
    };
  };

  const handleUpdatePage = (resourceId: string) => {
    const resource = videos.find((video) => video.id === resourceId);
    if (!resource) return;
    setUpdateError(null);
    storySetup(resource)
      .then(({ setup, page }) => setWizard({ setup, page }))
      .catch((error) =>
        setUpdateError(
          error instanceof Error
            ? error.message
            : 'The page could not be opened.'
        )
      );
  };

  const handleEditResource = (resourceId: string) => {
    const resource = videos.find((video) => video.id === resourceId);
    if (!resource) return;
    setDraftResource(resource);
    setShowResourceModal(true);
  };

  const handleConfigContinue = async () => {
    if (!internalBrandConfig) return;
    setIsSaving(true);
    setConfigError(null);
    setMachineState('UPDATE');

    try {
      const updatedKnownResources = { ...internalBrandConfig.knownResources };
      updatedKnownResources[BUNNY_VIDEO_CATEGORY] = { ...BUNNY_VIDEO_SCHEMA };

      const updatedState = {
        ...internalBrandConfig,
        knownResources: updatedKnownResources,
      };

      const freshConfig = await saveBrandConfigWithStateUpdate(
        window.TRACTSTACK_CONFIG?.tenantId || 'default',
        updatedState
      );

      setInternalBrandConfig(freshConfig);
      setMachineState('READY');
    } catch (error) {
      console.error('Failed to configure video resources:', error);
      setConfigError(
        error instanceof Error
          ? error.message
          : 'Failed to configure video resources'
      );
      setMachineState('CONFIG');
    } finally {
      setIsSaving(false);
    }
  };

  if (machineState === 'INIT') return null;

  if (machineState === 'CONFIG' || machineState === 'UPDATE') {
    return (
      <div className="mt-8 rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <div className="mb-6 border-b border-gray-100 pb-4">
          <h2 className="text-xl font-bold text-gray-900">Transcripts Setup</h2>
          <p className="mt-1 text-sm text-gray-500">
            Configure how your Bunny Stream videos are kept in StoryKeep.
          </p>
        </div>

        <div className="space-y-6">
          <div className="rounded-md bg-blue-50 p-4">
            <div className="flex">
              <div className="flex-shrink-0">
                <span className="text-blue-400">ℹ️</span>
              </div>
              <div className="ml-3">
                <h3 className="text-sm font-bold text-blue-800">
                  Resource Configuration
                </h3>
                <div className="mt-2 text-sm text-blue-700">
                  <p>
                    We need to create a content definition for your videos. This
                    adds a '{BUNNY_VIDEO_CATEGORY}' resource type; each imported
                    video becomes one resource of that type.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {configError && (
            <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">
              {configError}
            </div>
          )}

          <div className="pt-4">
            <button
              onClick={handleConfigContinue}
              disabled={isSaving}
              className="inline-flex items-center rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-offset-2 disabled:opacity-50"
            >
              {isSaving ? 'Configuring...' : 'Continue'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-8 rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
      <div className="mb-6 border-b border-gray-100 pb-4">
        <h2 className="text-xl font-bold text-gray-900">Transcripts</h2>
        <p className="mt-1 text-sm text-gray-500">
          Manage the videos of your connected Bunny Stream library.
        </p>
        {!hasAAI && (
          <div className="mt-3 rounded-md bg-blue-50 p-3 text-xs text-blue-800">
            To transcribe videos, connect AssemblyAI.
            {isAdmin && (
              <>
                {' '}
                <a
                  href="/storykeep/advanced#api-section-aai"
                  className="font-bold underline"
                >
                  Open the AssemblyAI section
                </a>
              </>
            )}
          </div>
        )}
      </div>

      {/* Tab Navigation Shell */}
      <div className="mb-8 border-b border-gray-200">
        <nav className="-mb-px flex flex-wrap gap-x-8" aria-label="Tabs">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => transcriptsActiveTabStore.set(tab.id)}
              className={`whitespace-nowrap border-b-2 px-1 py-4 text-sm font-bold ${
                activeTab === tab.id
                  ? 'border-cyan-500 text-cyan-600'
                  : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
              } `}
            >
              {tab.name}
            </button>
          ))}
        </nav>
      </div>

      <div className="space-y-6">
        {importError && (
          <div className="mb-6 rounded-md bg-red-50 p-4">
            <div className="ml-3">
              <h3 className="text-sm font-bold text-red-800">Error</h3>
              <div className="mt-2 text-sm text-red-700">
                <p>{importError}</p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'imported' && (
          <div className="space-y-6">
            <div className="border-b border-gray-200 pb-4">
              <h2 className="text-2xl font-bold text-gray-900">
                Imported Videos
              </h2>
              <p className="mt-2 text-sm text-gray-600">
                Videos you have imported into StoryKeep. You can edit a video's
                title and one-liner; everything else is kept in step with Bunny.
              </p>
            </div>
            {updateError && (
              <p className="rounded-md bg-red-50 p-3 text-sm font-bold text-red-700">
                {updateError}
              </p>
            )}
            <TranscriptsTable
              videos={videos}
              isLoading={isLoadingVideos}
              error={videosError}
              hasAAI={hasAAI}
              onEdit={handleEditResource}
              onTranscript={(resourceId) => {
                setTranscriptMomentId(null);
                setTranscriptResourceId(resourceId);
              }}
              pageSlugs={pageSlugs}
              creatablePageIds={creatablePageIds}
              onCreatePage={handleCreatePage}
              updatablePageIds={updatablePageIds}
              onUpdatePage={handleUpdatePage}
              transcriptGuids={transcriptGuids}
              onRefresh={handleRefreshVideos}
              onChanged={handleVideosChanged}
            />
          </div>
        )}

        {activeTab === 'library' && (
          <div className="space-y-6">
            <div className="border-b border-gray-200 pb-4">
              <h2 className="text-2xl font-bold text-gray-900">
                Library Search
              </h2>
              <p className="mt-2 text-sm text-gray-600">
                Search your Bunny Stream library to import videos into your
                StoryKeep. Importing a video again updates it from Bunny.
              </p>
            </div>
            <BunnyLibraryTable
              importedByGuid={importedByGuid}
              importingGuid={importingGuid}
              onImport={handleImport}
              transcriptGuids={transcriptGuids}
            />
          </div>
        )}

        {activeTab === 'recover' && hasAAI && (
          <div className="space-y-6">
            <div className="border-b border-gray-200 pb-4">
              <h2 className="text-2xl font-bold text-gray-900">
                Recover transcripts
              </h2>
              <p className="mt-2 text-sm text-gray-600">
                Bring back transcripts that were already made, without
                transcribing again.
              </p>
            </div>
            <TranscriptRecovery
              transcripts={recoverable}
              isLoading={recoverableLoading}
              error={recoverableError}
              onRefresh={loadRecoverable}
              onRecovered={handleRecovered}
            />
          </div>
        )}

        {/* Kept mounted while hidden, so switching tabs never loses an upload. */}
        <div className={activeTab === 'upload' ? 'space-y-6' : 'hidden'}>
          <div className="border-b border-gray-200 pb-4">
            <h2 className="text-2xl font-bold text-gray-900">Upload a Video</h2>
            <p className="mt-2 text-sm text-gray-600">
              Upload an MP4 to your Bunny Stream library. The file goes straight
              from this browser to Bunny, and the video appears in the Imported
              tab.
            </p>
          </div>
          <VideoUploadForm hasAAI={hasAAI} onChanged={handleVideosChanged} />
        </div>

        {(recipesOpened || activeTab === 'recipes') && (
          <div className={activeTab === 'recipes' ? 'space-y-6' : 'hidden'}>
            <div className="border-b border-gray-200 pb-4">
              <h2 className="text-2xl font-bold text-gray-900">Page recipes</h2>
              <p className="mt-2 text-sm text-gray-600">
                A recipe describes one type of page made from a video: its
                sections, the prompts that write them and the designs they use.
              </p>
            </div>
            <RecipeList designLibrary={brandConfig.DESIGN_LIBRARY || []} />
          </div>
        )}

        {activeTab === 'create' && showCreateTab && (
          <div className="space-y-6">
            <div className="border-b border-gray-200 pb-4">
              <h2 className="text-2xl font-bold text-gray-900">
                Create Web Page
              </h2>
              <p className="mt-2 text-sm text-gray-600">
                Turn a video into a page built from its moments: choose the
                video, name the page, and pick the recipe that shapes it.
                Nothing is saved until you accept the finished page.
              </p>
            </div>
            <VideoPageSetup
              videos={pageableVideos}
              recipes={recipes}
              existingSlugs={existingSlugs}
              homeSlug={brandConfig.HOME_SLUG || 'hello'}
              preselectedResourceId={createResourceId}
              onStart={(setup) => setWizard({ setup })}
            />
          </div>
        )}
      </div>

      {wizard && (
        <VideoPageWizard
          setup={wizard.setup}
          page={wizard.page}
          designLibrary={brandConfig.DESIGN_LIBRARY || []}
          restored={wizard.restored}
          onClose={() => setWizard(null)}
          username={username}
        />
      )}

      {transcriptResourceId && (
        <TranscriptWorkspace
          resourceId={transcriptResourceId}
          initialMomentId={transcriptMomentId || undefined}
          onClose={() => {
            setTranscriptResourceId(null);
            setTranscriptMomentId(null);
          }}
        />
      )}

      {showResourceModal && draftResource && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-gray-900 bg-opacity-50 backdrop-blur-sm">
          <div className="flex min-h-full items-center justify-center p-4">
            <div className="w-full max-w-2xl rounded-lg bg-white p-6 shadow-xl">
              <ResourceForm
                resourceData={draftResource}
                fullContentMap={videos as any}
                categorySlug={BUNNY_VIDEO_CATEGORY}
                categorySchema={
                  internalBrandConfig?.knownResources[BUNNY_VIDEO_CATEGORY] ||
                  {}
                }
                isCreate={false}
                onClose={(saved) => {
                  setShowResourceModal(false);
                  if (saved) void refreshVideos();
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
