import {
  useEffect,
  useState,
  useMemo,
  useCallback,
  type ReactNode,
} from 'react';
import { useStore } from '@nanostores/react';
import {
  youtubeActiveTabStore,
  youtubeData,
  type YouTubeLookupPlaylist,
  type YouTubeLookupVideo,
} from '@/stores/youtube';
import ResourceForm from './controls/content/ResourceForm';
import YouTubeLookupTable from './controls/content/YouTubeLookupTable';
import YouTubeImportedTable from './controls/content/YouTubeImportedTable';
import YouTubePlaylistsTable, {
  youtubePlaylistBusyKey,
} from './controls/content/YouTubePlaylistsTable';
import YouTubeSettingsPanel from './controls/content/YouTubeSettingsPanel';
import { saveBrandConfigWithStateUpdate } from '@/utils/api/brandConfig';
import { deleteResource } from '@/utils/api/resourceConfig';
import {
  getYouTubeChannel,
  getYouTubePlaylistResources,
  getYouTubeVideoResources,
  importYouTubePlaylist,
  importYouTubeVideos,
  reconcileYouTubeVideos,
  syncYouTubeVideo,
  type YouTubeChannelCard,
} from '@/utils/api/youtubeConfig';
import { convertToLocalState } from '@/utils/api/brandHelpers';
import {
  YOUTUBE_PLAYLIST_CATEGORY,
  YOUTUBE_PLAYLIST_SCHEMA,
  YOUTUBE_VIDEO_CATEGORY,
  YOUTUBE_VIDEO_SCHEMA,
} from '@/constants/youtubeVideo';
import type {
  BrandConfig,
  BrandConfigState,
  FieldDefinition,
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
  { id: 'playlists', name: 'Playlists' },
  { id: 'settings', name: 'Settings' },
];

interface SetupStepProps {
  title: string;
  description: string;
  children: ReactNode;
  error: string | null;
  isSaving: boolean;
  onContinue: () => void;
}

// The confirm step that adds a resource type to the site before its tab is
// used for the first time.
function SetupStep({
  title,
  description,
  children,
  error,
  isSaving,
  onContinue,
}: SetupStepProps) {
  return (
    <>
      <div className="mb-6 border-b border-gray-100 pb-4">
        <h2 className="text-xl font-bold text-gray-900">{title}</h2>
        <p className="mt-1 text-sm text-gray-500">{description}</p>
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
                <p>{children}</p>
              </div>
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="pt-4">
          <button
            onClick={onContinue}
            disabled={isSaving}
            className="inline-flex items-center rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-offset-2 disabled:opacity-50"
          >
            {isSaving ? 'Configuring...' : 'Continue'}
          </button>
        </div>
      </div>
    </>
  );
}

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

  const [playlists, setPlaylists] = useState<ResourceConfig[]>([]);
  const [isSavingPlaylistSetup, setIsSavingPlaylistSetup] = useState(false);
  const [playlistSetupError, setPlaylistSetupError] = useState<string | null>(
    null
  );

  // What is in progress: a video id, a playlist's busy key, 'import',
  // 'reconcile', or null.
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

  // The imported playlists. A failure leaves the list as it was and is shown
  // where the action that needed it reports its own error.
  const refreshPlaylists = useCallback(async (): Promise<void> => {
    try {
      setPlaylists(await getYouTubePlaylistResources(tenantId()));
    } catch (error) {
      console.error('Failed to load imported YouTube playlists', error);
    }
  }, []);

  useEffect(() => {
    if (machineState !== 'READY') return;
    void refreshVideos();
    void refreshPlaylists();
    getYouTubeChannel(tenantId())
      .then(setChannel)
      .catch((error) => {
        console.error('Failed to load the YouTube channel', error);
      });
  }, [machineState, refreshVideos, refreshPlaylists]);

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

  // Imports a playlist with its videos, or brings an imported one in step
  // with YouTube.
  const handleImportPlaylist = async (playlist: YouTubeLookupPlaylist) => {
    const wasImported = playlists.some(
      (resource) => resource.optionsPayload?.playlistId === playlist.playlistId
    );
    setBusyKey(youtubePlaylistBusyKey(playlist.playlistId));
    setActionError(null);
    setNotice(null);
    try {
      const result = await importYouTubePlaylist(
        tenantId(),
        playlist.playlistId
      );
      await Promise.all([refreshVideos(), refreshPlaylists()]);

      const parts: string[] = [
        wasImported
          ? `"${result.playlist.title}" is up to date with YouTube.`
          : `Imported the playlist "${result.playlist.title}".`,
      ];
      if (result.imported.length > 0) {
        parts.push(
          `${result.imported.length} of its ${
            result.imported.length === 1 ? 'video was' : 'videos were'
          } imported.`
        );
      }
      if (result.skipped.length > 0) {
        parts.push(
          `${result.skipped.length} ${
            result.skipped.length === 1 ? 'video was' : 'videos were'
          } left out: private, deleted or from another channel.`
        );
      }
      setNotice(parts.join(' '));
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to import the playlist'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleUnlinkPlaylist = async (resource: ResourceConfig) => {
    const confirmed = window.confirm(
      `Are you sure you want to remove the playlist "${resource.title}" from StoryKeep? Its videos stay imported. Nothing changes on YouTube. This action cannot be undone.`
    );
    if (!confirmed) return;

    const playlistId = resource.optionsPayload?.playlistId;
    setBusyKey(
      typeof playlistId === 'string' && playlistId
        ? youtubePlaylistBusyKey(playlistId)
        : resource.id
    );
    setActionError(null);
    setNotice(null);
    try {
      await deleteResource(tenantId(), resource.id);
      await Promise.all([refreshVideos(), refreshPlaylists()]);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to unlink the playlist'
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
      await Promise.all([refreshVideos(), refreshPlaylists()]);
      setNotice(
        `Checked ${result.verified} ${
          result.verified === 1 ? 'video' : 'videos'
        } against YouTube: ${result.updated} updated, ${
          result.removed
        } no longer on YouTube.${
          result.playlists > 0
            ? ` ${result.playlists} ${
                result.playlists === 1 ? 'playlist was' : 'playlists were'
              } brought in step.`
            : ''
        }`
      );
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Failed to reconcile videos'
      );
    } finally {
      setBusyKey(null);
    }
  };

  // Writes a resource type into the site's known resources.
  const installCategory = async (
    current: BrandConfigState,
    category: string,
    schema: Record<string, FieldDefinition>
  ) => {
    const freshConfig = await saveBrandConfigWithStateUpdate(tenantId(), {
      ...current,
      knownResources: { ...current.knownResources, [category]: { ...schema } },
    });
    setInternalBrandConfig(freshConfig);
  };

  const handlePlaylistSetupContinue = async () => {
    if (!internalBrandConfig) return;
    setIsSavingPlaylistSetup(true);
    setPlaylistSetupError(null);
    try {
      await installCategory(
        internalBrandConfig,
        YOUTUBE_PLAYLIST_CATEGORY,
        YOUTUBE_PLAYLIST_SCHEMA
      );
    } catch (error) {
      console.error('Failed to configure YouTube playlist resources:', error);
      setPlaylistSetupError(
        error instanceof Error
          ? error.message
          : 'Failed to configure YouTube playlist resources'
      );
    } finally {
      setIsSavingPlaylistSetup(false);
    }
  };

  const handleConfigContinue = async () => {
    if (!internalBrandConfig) return;
    setIsSaving(true);
    setConfigError(null);
    setMachineState('UPDATE');

    try {
      await installCategory(
        internalBrandConfig,
        YOUTUBE_VIDEO_CATEGORY,
        YOUTUBE_VIDEO_SCHEMA
      );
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
        <SetupStep
          title="YouTube Setup"
          description="Configure how your YouTube videos are kept in StoryKeep."
          error={configError}
          isSaving={isSaving}
          onContinue={() => void handleConfigContinue()}
        >
          We need to create a content definition for your videos. This adds a '
          {YOUTUBE_VIDEO_CATEGORY}' resource type; each imported video becomes
          one resource of that type.
        </SetupStep>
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
                one-liner, group, featured and other settings; its title, its
                playlist and everything else is kept in step with YouTube.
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

        {activeTab === 'playlists' &&
          (internalBrandConfig?.knownResources[YOUTUBE_PLAYLIST_CATEGORY] ? (
            <div className="space-y-6">
              <div className="border-b border-gray-200 pb-4">
                <h2 className="text-2xl font-bold text-gray-900">Playlists</h2>
                <p className="mt-2 text-sm text-gray-600">
                  The playlists of your channel. Importing a playlist imports
                  its videos too and keeps their order in step with YouTube;
                  nothing changes on YouTube. Private playlists cannot be
                  imported.
                </p>
              </div>
              <YouTubePlaylistsTable
                playlists={playlists}
                importedByVideoId={importedByVideoId}
                busyKey={busyKey}
                onImportPlaylist={(playlist) =>
                  void handleImportPlaylist(playlist)
                }
                onEditPlaylist={setDraftResource}
                onUnlinkPlaylist={(resource) =>
                  void handleUnlinkPlaylist(resource)
                }
                onImport={(videoIds, openEditor) =>
                  void handleImport(videoIds, openEditor)
                }
                onEdit={handleEdit}
                onSync={(videoId) => void handleSync(videoId)}
                onUnlink={(resource) => void handleUnlink(resource)}
              />
            </div>
          ) : (
            <SetupStep
              title="Playlists Setup"
              description="Configure how your YouTube playlists are kept in StoryKeep."
              error={playlistSetupError}
              isSaving={isSavingPlaylistSetup}
              onContinue={() => void handlePlaylistSetupContinue()}
            >
              We need to create a content definition for your playlists. This
              adds a '{YOUTUBE_PLAYLIST_CATEGORY}' resource type; each imported
              playlist becomes one resource of that type.
            </SetupStep>
          ))}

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
                categorySlug={draftResource.categorySlug}
                categorySchema={
                  internalBrandConfig?.knownResources[
                    draftResource.categorySlug
                  ] || {}
                }
                isCreate={false}
                onClose={(saved) => {
                  setDraftResource(null);
                  if (saved) {
                    void refreshVideos();
                    void refreshPlaylists();
                  }
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
