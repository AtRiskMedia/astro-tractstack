import { useEffect, useMemo, useRef, useState } from 'react';
import { getCtx } from '@/stores/nodes';
import { cloneDeep } from '@/utils/helpers';
import BooleanParam from '@/components/fields/BooleanParam';
import {
  useImportedYouTubePlaylists,
  useImportedYouTubeVideos,
} from '@/hooks/useImportedYouTubeVideos';
import {
  YOUTUBE_PLAYLIST_HOOK,
  buildYouTubePlaylistOptions,
  parseYouTubePlaylistOptions,
  selectYouTubePlaylistVideos,
  type YouTubePlaylistOptions,
} from '@/utils/youtubeViews';
import type { PaneNode } from '@/types/compositorTypes';

interface YouTubePlaylistSetupProps {
  params: Record<string, unknown> | null;
  nodeId: string;
}

// Where the pane takes its videos from.
type PlaylistSource = 'playlist' | 'group';

const selectClass =
  'mt-1 block w-full rounded-md border-gray-300 py-2 pl-3 pr-10 text-base focus:border-cyan-600 focus:outline-none focus:ring-cyan-600 md:text-sm';
const labelClass = 'block text-sm font-bold text-gray-700';

const YouTubePlaylistSetup = ({
  params,
  nodeId,
}: YouTubePlaylistSetupProps) => {
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [options, setOptions] = useState<YouTubePlaylistOptions>(() =>
    parseYouTubePlaylistOptions(params)
  );
  const [source, setSource] = useState<PlaylistSource>(() =>
    !options.playlist && options.group ? 'group' : 'playlist'
  );
  const isInitialMount = useRef(true);
  const {
    videos,
    loaded: videosLoaded,
    error: videosError,
  } = useImportedYouTubeVideos(true);
  const {
    playlists,
    loaded: playlistsLoaded,
    error: playlistsError,
  } = useImportedYouTubePlaylists(true);

  const groups = useMemo(
    () =>
      Array.from(
        new Set(videos.map((video) => video.group).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b)),
    [videos]
  );
  const shown = useMemo(
    () => selectYouTubePlaylistVideos(videos, playlists, options),
    [videos, playlists, options]
  );

  // Every change is written to the pane at once, so nothing is lost when the
  // page is saved straight after.
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    if (!nodeId) return;
    const ctx = getCtx();
    const paneNode = cloneDeep(ctx.allNodes.get().get(nodeId)) as PaneNode;
    if (!paneNode) return;
    const updatedNode: PaneNode = {
      ...paneNode,
      codeHookTarget: YOUTUBE_PLAYLIST_HOOK,
      codeHookPayload: { options: buildYouTubePlaylistOptions(options) },
    };
    ctx.modifyNodes([updatedNode]);
  }, [options]);

  const update = (changes: Partial<YouTubePlaylistOptions>) =>
    setOptions((current) => ({ ...current, ...changes }));

  // The pane plays a playlist or a group, never both.
  const changeSource = (next: PlaylistSource) => {
    setSource(next);
    update(next === 'playlist' ? { group: '' } : { playlist: '' });
  };

  const loaded = videosLoaded && playlistsLoaded;
  const error = videosError || playlistsError;
  const chosen = source === 'playlist' ? options.playlist : options.group;
  // A stored choice that is no longer offered: an unlinked, removed or private
  // playlist, or a group no video has any more.
  const chosenIsMissing =
    loaded &&
    chosen !== '' &&
    (source === 'playlist'
      ? !playlists.some((playlist) => playlist.slug === chosen)
      : !groups.includes(chosen));

  const summary = !loaded
    ? 'Loading imported videos and playlists...'
    : error
      ? `Could not load the imported videos and playlists: ${error}`
      : videos.length === 0
        ? 'No YouTube videos have been imported yet. Import a playlist in the YouTube area of StoryKeep.'
        : chosen === ''
          ? source === 'playlist'
            ? playlists.length === 0
              ? 'No playlist has been imported yet. Import one in the Playlists tab of the YouTube area, or play a group instead.'
              : 'Choose a playlist. Until then this pane shows nothing.'
            : 'Choose a group. Until then this pane shows nothing.'
          : chosenIsMissing
            ? source === 'playlist'
              ? 'The chosen playlist is no longer available, so this pane shows nothing.'
              : 'No imported video is in the chosen group any more, so this pane shows nothing.'
            : shown.length === 0
              ? 'None of these videos can be played, so this pane shows nothing.'
              : `Playing ${shown.length} video${shown.length === 1 ? '' : 's'} in ${
                  source === 'playlist'
                    ? "the playlist's order on YouTube"
                    : 'sort order'
                }`;

  if (!isPanelOpen) {
    return (
      <div className="flex min-h-48 w-full flex-col items-center justify-center space-y-6 rounded-lg bg-slate-50 p-6">
        <button
          onClick={() => setIsPanelOpen(true)}
          className="rounded-lg bg-cyan-600 px-6 py-3 font-bold text-white shadow-md transition-colors hover:bg-cyan-700"
        >
          Edit YouTube Playlist
        </button>
        <div className="mt-3 text-center text-sm text-gray-600">{summary}</div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-6 bg-slate-50 p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-gray-900">
          Configure YouTube Playlist
        </h2>
        <button
          onClick={() => setIsPanelOpen(false)}
          className="rounded bg-gray-200 px-4 py-2 font-bold text-gray-800 transition-colors hover:bg-gray-300"
        >
          Close
        </button>
      </div>

      <div className="rounded-lg bg-white p-4 shadow">
        <div className="border-b border-gray-200 pb-4">
          <h3 className="text-lg font-bold text-gray-900">Videos</h3>
          <p className="mt-1 text-sm text-gray-500">{summary}</p>
        </div>
        <div className="space-y-4 pt-4">
          <div>
            <label
              htmlFor={`yt-playlist-source-${nodeId}`}
              className={labelClass}
            >
              Play
            </label>
            <select
              id={`yt-playlist-source-${nodeId}`}
              className={selectClass}
              value={source}
              onChange={(e) => changeSource(e.target.value as PlaylistSource)}
            >
              <option value="playlist">An imported playlist</option>
              <option value="group">A group of imported videos</option>
            </select>
          </div>

          {source === 'playlist' ? (
            <div>
              <label
                htmlFor={`yt-playlist-playlist-${nodeId}`}
                className={labelClass}
              >
                Playlist
              </label>
              <select
                id={`yt-playlist-playlist-${nodeId}`}
                className={selectClass}
                value={options.playlist}
                onChange={(e) => update({ playlist: e.target.value })}
              >
                <option value="">Choose a playlist</option>
                {/* A stored playlist that is no longer offered stays selected. */}
                {chosenIsMissing && (
                  <option value={options.playlist}>{options.playlist}</option>
                )}
                {playlists.map((playlist) => (
                  <option key={playlist.slug} value={playlist.slug}>
                    {playlist.title}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-sm text-gray-500">
                The videos play in the playlist's order on YouTube, and the pane
                follows the playlist when it changes there.
              </p>
            </div>
          ) : (
            <div>
              <label
                htmlFor={`yt-playlist-group-${nodeId}`}
                className={labelClass}
              >
                Group
              </label>
              <select
                id={`yt-playlist-group-${nodeId}`}
                className={selectClass}
                value={options.group}
                onChange={(e) => update({ group: e.target.value })}
              >
                <option value="">Choose a group</option>
                {/* A stored group no video has any more stays selected. */}
                {chosenIsMissing && (
                  <option value={options.group}>{options.group}</option>
                )}
                {groups.map((group) => (
                  <option key={group} value={group}>
                    {group}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-sm text-gray-500">
                The videos play by their sort order; videos with none come last,
                newest first.
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-lg bg-white p-4 shadow">
        <div className="border-b border-gray-200 pb-4">
          <h3 className="text-lg font-bold text-gray-900">Player</h3>
        </div>
        <div className="space-y-4 pt-4">
          <BooleanParam
            label="Play the next video by itself when one ends"
            value={options.autoAdvance}
            onChange={(checked) => update({ autoAdvance: checked })}
          />
          <BooleanParam
            label="Number the videos in the list"
            value={options.showIndex}
            onChange={(checked) => update({ showIndex: checked })}
          />
        </div>
      </div>
    </div>
  );
};

export default YouTubePlaylistSetup;
