import { useEffect, useState, useMemo, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import {
  youtubeActiveTabStore,
  youtubeData,
  type YouTubeLookupVideo,
} from '@/stores/youtube';
import ResourceForm from './controls/content/ResourceForm';
import YouTubeLookupTable from './controls/content/YouTubeLookupTable';
import YouTubeImportedTable from './controls/content/YouTubeImportedTable';
import YouTubeSettingsPanel from './controls/content/YouTubeSettingsPanel';
import { saveBrandConfigWithStateUpdate } from '@/utils/api/brandConfig';
import { deleteResource } from '@/utils/api/resourceConfig';
import {
  getYouTubeChannel,
  getYouTubeVideoResources,
  importYouTubeVideos,
  reconcileYouTubeVideos,
  syncYouTubeVideo,
  type YouTubeChannelCard,
} from '@/utils/api/youtubeConfig';
import { convertToLocalState } from '@/utils/api/brandHelpers';
import {
  YOUTUBE_VIDEO_CATEGORY,
  YOUTUBE_VIDEO_SCHEMA,
} from '@/constants/youtubeVideo';
import type {
  BrandConfig,
  BrandConfigState,
  FullContentMapItem,
  ResourceConfig,
} from '@/types/tractstack';

interface DashboardYouTubeProps {
  brandConfig: BrandConfig;
  fullContentMap: FullContentMapItem[];
}

type MachineState = 'INIT' | 'CONFIG' | 'UPDATE' | 'READY';

const tabs = [
  { id: 'videos', name: 'Videos' },
  { id: 'imported', name: 'Imported' },
  { id: 'settings', name: 'Settings' },
];

export default function StoryKeepDashboard_YouTube({
  brandConfig,
  fullContentMap,
}: DashboardYouTubeProps) {
  const activeTab = useStore(youtubeActiveTabStore);
  const lookup = useStore(youtubeData);

  const [machineState, setMachineState] = useState<MachineState>('INIT');
  const [internalBrandConfig, setInternalBrandConfig] =
    useState<BrandConfigState | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  const [channel, setChannel] = useState<YouTubeChannelCard | null>(null);
  const [videos, setVideos] = useState<ResourceConfig[]>([]);
  const [isLoadingVideos, setIsLoadingVideos] = useState(false);
  const [videosError, setVideosError] = useState<string | null>(null);

  // What is in progress: a video id, 'import', 'reconcile', or null.
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [draftResource, setDraftResource] = useState<ResourceConfig | null>(
    null
  );

  const tenantId = () => window.TRACTSTACK_CONFIG?.tenantId || 'default';

  useEffect(() => {
    if (brandConfig) {
      const localState = convertToLocalState(brandConfig);
      setInternalBrandConfig(localState);

      const hasVideoSchema =
        !!localState.knownResources[YOUTUBE_VIDEO_CATEGORY];
      setMachineState(hasVideoSchema ? 'READY' : 'CONFIG');
    }
  }, [brandConfig]);

  const refreshVideos = useCallback(async (): Promise<ResourceConfig[]> => {
    setIsLoadingVideos(true);
    setVideosError(null);
    try {
      const resources = await getYouTubeVideoResources(tenantId());
      setVideos(resources);
      return resources;
    } catch (error) {
      console.error('Failed to load imported YouTube videos', error);
      setVideosError(
        error instanceof Error
          ? error.message
          : 'Failed to load imported videos'
      );
      return [];
    } finally {
      setIsLoadingVideos(false);
    }
  }, []);

  useEffect(() => {
    if (machineState !== 'READY') return;
    void refreshVideos();
    getYouTubeChannel(tenantId())
      .then(setChannel)
      .catch((error) => {
        console.error('Failed to load the YouTube channel', error);
      });
  }, [machineState, refreshVideos]);

  const importedByVideoId = useMemo(() => {
    const byVideoId = new Map<string, ResourceConfig>();
    videos.forEach((video) => {
      const videoId = video.optionsPayload?.videoId;
      if (typeof videoId === 'string' && videoId) {
        byVideoId.set(videoId, video);
      }
    });
    return byVideoId;
  }, [videos]);

  const handleEdit = (resourceId: string) => {
    const resource = videos.find((video) => video.id === resourceId);
    if (resource) setDraftResource(resource);
  };

  const handleImport = async (videoIds: string[], openEditor: boolean) => {
    if (videoIds.length === 0) return;
    setBusyKey(videoIds.length === 1 ? videoIds[0] : 'import');
    setActionError(null);
    setNotice(null);
    try {
      const result = await importYouTubeVideos(tenantId(), videoIds);
      const resources = await refreshVideos();

      const parts: string[] = [];
      if (result.imported.length > 0 && !openEditor) {
        parts.push(
          `Imported ${result.imported.length} ${
            result.imported.length === 1 ? 'video' : 'videos'
          }.`
        );
      }
      result.skipped.forEach((skipped) => {
        parts.push(`${skipped.videoId} was skipped: ${skipped.reason}.`);
      });
      if (parts.length > 0) setNotice(parts.join(' '));

      if (openEditor && result.imported.length > 0) {
        const created = resources.find(
          (resource) => resource.id === result.imported[0].id
        );
        if (created) setDraftResource(created);
      }
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to import videos'
      );
    } finally {
      setBusyKey(null);
    }
  };

  // The newest uploads come from the first page of the unfiltered list.
  const handleImportLatest = async (count: number) => {
    setBusyKey('import');
    setActionError(null);
    setNotice(null);
    try {
      const response = await fetch('/api/youtube/getVideos');
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || 'Failed to fetch videos');
      }
      const latest = ((result.videos || []) as YouTubeLookupVideo[])
        .filter((video) => video.privacyStatus !== 'private')
        .slice(0, count)
        .map((video) => video.videoId);
      if (latest.length === 0) {
        setNotice('There are no uploads to import.');
        setBusyKey(null);
        return;
      }
      await handleImport(latest, false);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to import videos'
      );
      setBusyKey(null);
    }
  };

  const handleSync = async (videoId: string) => {
    setBusyKey(videoId);
    setActionError(null);
    setNotice(null);
    try {
      const resource = await syncYouTubeVideo(tenantId(), videoId);
      await refreshVideos();
      setNotice(
        resource.optionsPayload?.removedOnYouTube === true
          ? `YouTube no longer has "${resource.title}". It is now listed under Removed on YouTube in the Imported tab.`
          : `"${resource.title}" is up to date with YouTube.`
      );
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to re-sync the video'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleUnlink = async (resource: ResourceConfig) => {
    const confirmed = window.confirm(
      `Are you sure you want to remove "${resource.title}" from StoryKeep? Its group, featured and other settings here are removed with it. Nothing changes on YouTube. This action cannot be undone.`
    );
    if (!confirmed) return;

    const videoId = resource.optionsPayload?.videoId;
    setBusyKey(typeof videoId === 'string' && videoId ? videoId : resource.id);
    setActionError(null);
    setNotice(null);
    try {
      await deleteResource(tenantId(), resource.id);
      await refreshVideos();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to unlink the video'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleReconcile = async () => {
    setBusyKey('reconcile');
    setActionError(null);
    setNotice(null);
    try {
      const result = await reconcileYouTubeVideos(tenantId());
      await refreshVideos();
      setNotice(
        `Checked ${result.verified} ${
          result.verified === 1 ? 'video' : 'videos'
        } against YouTube: ${result.updated} updated, ${
          result.removed
        } no longer on YouTube.`
      );
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to reconcile videos'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfigContinue = async () => {
    if (!internalBrandConfig) return;
    setIsSaving(true);
    setConfigError(null);
    setMachineState('UPDATE');

    try {
      const updatedKnownResources = { ...internalBrandConfig.knownResources };
      updatedKnownResources[YOUTUBE_VIDEO_CATEGORY] = {
        ...YOUTUBE_VIDEO_SCHEMA,
      };

      const updatedState = {
        ...internalBrandConfig,
        knownResources: updatedKnownResources,
      };

      const freshConfig = await saveBrandConfigWithStateUpdate(
        tenantId(),
        updatedState
      );

      setInternalBrandConfig(freshConfig);
      setMachineState('READY');
    } catch (error) {
      console.error('Failed to configure YouTube video resources:', error);
      setConfigError(
        error instanceof Error
          ? error.message
          : 'Failed to configure YouTube video resources'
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
          <h2 className="text-xl font-bold text-gray-900">YouTube Setup</h2>
          <p className="mt-1 text-sm text-gray-500">
            Configure how your YouTube videos are kept in StoryKeep.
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
                    adds a '{YOUTUBE_VIDEO_CATEGORY}' resource type; each
                    imported video becomes one resource of that type.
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
        <h2 className="text-xl font-bold text-gray-900">YouTube</h2>
        <p className="mt-1 text-sm text-gray-500">
          Look up the videos of your connected YouTube channel and import the
          ones you want on your site.
        </p>
        {channel && (
          <div className="mt-4 flex items-center gap-3">
            {channel.avatar ? (
              <img
                src={channel.avatar}
                alt=""
                className="h-10 w-10 flex-shrink-0 rounded-full"
              />
            ) : (
              <div className="h-10 w-10 flex-shrink-0 rounded-full bg-gray-200" />
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-gray-900">
                {channel.title || channel.id}
              </p>
              <p className="text-xs text-gray-500">
                {lookup.lastFetched > 0 &&
                  `${lookup.uploads} ${
                    lookup.uploads === 1 ? 'upload' : 'uploads'
                  } · `}
                {videos.length} imported
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Tab Navigation Shell */}
      <div className="mb-8 border-b border-gray-200">
        <nav className="-mb-px flex flex-wrap gap-x-8" aria-label="Tabs">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => youtubeActiveTabStore.set(tab.id)}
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
        {actionError && (
          <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">
            {actionError}
          </div>
        )}
        {notice && (
          <div className="rounded-md bg-blue-50 p-4 text-sm text-blue-700">
            {notice}
          </div>
        )}

        {activeTab === 'videos' && (
          <div className="space-y-6">
            <div className="border-b border-gray-200 pb-4">
              <h2 className="text-2xl font-bold text-gray-900">Videos</h2>
              <p className="mt-2 text-sm text-gray-600">
                Every upload of your channel, including unlisted and private
                ones. Importing a video makes it available to your site; nothing
                changes on YouTube. Private videos cannot be imported.
              </p>
            </div>
            <YouTubeLookupTable
              importedByVideoId={importedByVideoId}
              busyKey={busyKey}
              onImport={(videoIds, openEditor) =>
                void handleImport(videoIds, openEditor)
              }
              onImportLatest={(count) => void handleImportLatest(count)}
              onEdit={handleEdit}
              onSync={(videoId) => void handleSync(videoId)}
              onUnlink={(resource) => void handleUnlink(resource)}
            />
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
                one-liner, group, featured and other settings; its title and
                everything else is kept in step with YouTube.
              </p>
            </div>
            <YouTubeImportedTable
              videos={videos}
              isLoading={isLoadingVideos}
              error={videosError}
              busyKey={busyKey}
              onEdit={handleEdit}
              onSync={(videoId) => void handleSync(videoId)}
              onUnlink={(resource) => void handleUnlink(resource)}
              onReconcile={() => void handleReconcile()}
            />
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="space-y-6">
            <div className="border-b border-gray-200 pb-4">
              <h2 className="text-2xl font-bold text-gray-900">Settings</h2>
              <p className="mt-2 text-sm text-gray-600">
                What StoryKeep does by itself when your channel changes. Each
                setting is saved as you change it.
              </p>
            </div>
            <YouTubeSettingsPanel
              pushStatus={channel?.youtubeWebSubStatus || ''}
            />
          </div>
        )}
      </div>

      {draftResource && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-gray-900 bg-opacity-50 backdrop-blur-sm">
          <div className="flex min-h-full items-center justify-center p-4">
            <div className="w-full max-w-2xl rounded-lg bg-white p-6 shadow-xl">
              <ResourceForm
                resourceData={draftResource}
                fullContentMap={fullContentMap}
                categorySlug={YOUTUBE_VIDEO_CATEGORY}
                categorySchema={
                  internalBrandConfig?.knownResources[YOUTUBE_VIDEO_CATEGORY] ||
                  {}
                }
                isCreate={false}
                onClose={(saved) => {
                  setDraftResource(null);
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
