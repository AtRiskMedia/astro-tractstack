import { goBackendUrl } from '@/utils/goBackend';
import { useState } from 'react';
import PencilIcon from '@heroicons/react/24/outline/PencilIcon';
import TrashIcon from '@heroicons/react/24/outline/TrashIcon';
import ArrowPathIcon from '@heroicons/react/24/outline/ArrowPathIcon';
import DocumentTextIcon from '@heroicons/react/24/outline/DocumentTextIcon';
import MicrophoneIcon from '@heroicons/react/24/outline/MicrophoneIcon';
import DocumentPlusIcon from '@heroicons/react/24/outline/DocumentPlusIcon';
import ArrowTopRightOnSquareIcon from '@heroicons/react/24/outline/ArrowTopRightOnSquareIcon';
import { deleteResource } from '@/utils/api/resourceConfig';
import {
  cancelBunnyUpload,
  transcribeBunnyVideo,
} from '@/utils/api/bunnyConfig';
import {
  ASSEMBLYAI_REQUIRED_TITLE,
  BUNNY_PIPELINE_CAN_TRANSCRIBE,
  formatVideoLength,
} from '@/constants/bunnyVideo';
import type { ResourceConfig } from '@/types/tractstack';
import type { MouseEvent } from 'react';

interface TranscriptsTableProps {
  videos: ResourceConfig[];
  isLoading: boolean;
  error: string | null;
  hasAAI: boolean;
  onEdit: (resourceId: string) => void;
  // Opens the transcript workspace of a video whose transcript is ready.
  onTranscript: (resourceId: string) => void;
  // The slug of each existing page, by storyfragment id. A video whose page
  // is among them offers that page; any other can have one made.
  pageSlugs: Record<string, string>;
  // The videos a page can be made from now: they have at least one moment
  // and no page yet, and a page recipe exists.
  creatablePageIds: string[];
  // Opens "Create Web Page" with the video selected.
  onCreatePage: (resourceId: string) => void;
  // The videos whose page is a story: it holds the record of what it was
  // made from, so the wizard can be opened on it again.
  updatablePageIds: string[];
  // Opens the wizard on the video's page.
  onUpdatePage: (resourceId: string) => void;
  // The guids (lower case) of the videos whose transcript AssemblyAI already
  // holds: Transcribe brings it in, and nothing is sent for transcription.
  transcriptGuids: Set<string>;
  onRefresh: () => void;
  // Reloads the list quietly after a row action.
  onChanged: () => void;
}

const pipelineStatusClasses: Record<string, string> = {
  idle: 'bg-gray-100 text-gray-800',
  uploading: 'bg-blue-100 text-blue-800',
  encoding: 'bg-blue-100 text-blue-800',
  encoded: 'bg-cyan-100 text-cyan-800',
  transcribing: 'bg-blue-100 text-blue-800',
  ready: 'bg-green-100 text-green-800',
  error: 'bg-red-100 text-red-800',
};

export default function TranscriptsTable({
  videos,
  isLoading,
  error,
  hasAAI,
  onEdit,
  onTranscript,
  pageSlugs,
  creatablePageIds,
  onCreatePage,
  updatablePageIds,
  onUpdatePage,
  transcriptGuids,
  onRefresh,
  onChanged,
}: TranscriptsTableProps) {
  const goBackend = goBackendUrl();

  const [searchTerm, setSearchTerm] = useState('');
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [isTranscribing, setIsTranscribing] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filteredVideos = videos.filter(
    (video) =>
      video.title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      video.slug?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleTranscribe = async (
    resourceId: string,
    title: string,
    event: MouseEvent
  ) => {
    event.stopPropagation();
    if (!hasAAI) return;

    setIsTranscribing(resourceId);
    setActionError(null);
    try {
      await transcribeBunnyVideo(
        window.TRACTSTACK_CONFIG?.tenantId || 'default',
        resourceId,
        goBackend
      );
      onChanged();
    } catch (transcribeError) {
      console.error('Transcribe failed:', transcribeError);
      setActionError(
        transcribeError instanceof Error
          ? `Could not transcribe "${title}": ${transcribeError.message}`
          : `Could not transcribe "${title}".`
      );
    } finally {
      setIsTranscribing(null);
    }
  };

  const handleDelete = async (
    resourceId: string,
    title: string,
    isUploading: boolean,
    event: MouseEvent
  ) => {
    event.stopPropagation();

    const confirmed = window.confirm(
      isUploading
        ? `Are you sure you want to remove "${title}"? Its upload has not finished, so it is also removed from your Bunny library. If it is still uploading in another tab, that upload will fail. This action cannot be undone.`
        : `Are you sure you want to remove "${title}" from StoryKeep? Its transcript and moments are removed with it. The video stays in your Bunny library. This action cannot be undone.`
    );

    if (!confirmed) {
      return;
    }

    setIsDeleting(resourceId);
    setActionError(null);
    try {
      const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
      if (isUploading) {
        // An unfinished upload is cleaned up in Bunny too. If it finished in
        // the meantime, fall back to the ordinary delete.
        try {
          await cancelBunnyUpload(tenantId, resourceId);
        } catch {
          await deleteResource(tenantId, resourceId);
        }
      } else {
        await deleteResource(tenantId, resourceId);
      }
      onRefresh();
    } catch (deleteError) {
      console.error('Delete failed:', deleteError);
      alert('Failed to delete video resource. Please try again.');
    } finally {
      setIsDeleting(null);
    }
  };

  const handleEdit = (resourceId: string, event: MouseEvent) => {
    event.stopPropagation();
    onEdit(resourceId);
  };

  return (
    <div className="space-y-4">
      {/* Search and refresh */}
      <div className="flex items-center gap-4">
        <div className="flex-1">
          <input
            type="text"
            placeholder="Search imported videos..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:border-cyan-700 focus:ring-cyan-700"
          />
        </div>
        <button
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex items-center rounded-md bg-white px-3 py-2 text-sm font-bold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50"
          title="Reload imported videos"
        >
          <ArrowPathIcon
            className={`mr-1.5 h-5 w-5 ${isLoading ? 'animate-spin' : ''}`}
          />
          Refresh
        </button>
      </div>

      {actionError && (
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">
          {actionError}
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto shadow ring-1 ring-black ring-opacity-5 md:rounded-lg">
        <table className="min-w-full divide-y divide-gray-300">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                Video
              </th>
              <th className="px-6 py-3 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                Length
              </th>
              <th className="px-6 py-3 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                Status
              </th>
              <th className="relative px-6 py-3">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 bg-white">
            {error ? (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center">
                  <div className="font-bold text-red-600">{error}</div>
                </td>
              </tr>
            ) : isLoading && videos.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center">
                  <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-cyan-600"></div>
                  <p className="mt-2 text-sm text-gray-500">
                    Loading imported videos...
                  </p>
                </td>
              </tr>
            ) : filteredVideos.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center">
                  <div className="text-gray-500">
                    {videos.length === 0
                      ? 'No videos imported yet. Import one from the Library tab.'
                      : 'No videos match your search'}
                  </div>
                </td>
              </tr>
            ) : (
              filteredVideos.map((video) => {
                const payload = video.optionsPayload || {};
                const thumbnailUrl =
                  typeof payload.thumbnailUrl === 'string'
                    ? payload.thumbnailUrl
                    : '';
                const pipelineStatus =
                  typeof payload.pipelineStatus === 'string' &&
                  payload.pipelineStatus
                    ? payload.pipelineStatus
                    : 'idle';
                const pipelineError =
                  typeof payload.pipelineError === 'string'
                    ? payload.pipelineError
                    : '';
                const hasTranscript =
                  typeof payload.transcriptId === 'string' &&
                  payload.transcriptId !== '';
                const canTranscribe =
                  !hasTranscript &&
                  BUNNY_PIPELINE_CAN_TRANSCRIBE.includes(pipelineStatus);
                const isRowBusy =
                  isDeleting === video.id || isTranscribing === video.id;
                const hasAvailableTranscript =
                  typeof payload.guid === 'string' &&
                  transcriptGuids.has(payload.guid.toLowerCase());
                const pageSlug =
                  typeof payload.pageStoryFragmentId === 'string'
                    ? pageSlugs[payload.pageStoryFragmentId] || ''
                    : '';

                return (
                  <tr
                    key={video.id}
                    className="cursor-pointer hover:bg-gray-50"
                    onClick={() => onEdit(video.id)}
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        {thumbnailUrl ? (
                          <img
                            src={thumbnailUrl}
                            alt=""
                            loading="lazy"
                            className="h-12 w-20 flex-shrink-0 rounded bg-gray-100 object-cover"
                          />
                        ) : (
                          <div className="h-12 w-20 flex-shrink-0 rounded bg-gray-100" />
                        )}
                        <div className="min-w-0">
                          <div
                            className="max-w-xs truncate text-sm font-bold text-gray-900"
                            title={video.title}
                          >
                            {video.title}
                          </div>
                          <div
                            className="max-w-xs truncate text-xs text-gray-500"
                            title={video.slug}
                          >
                            {video.slug}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-sm text-gray-500">
                      {formatVideoLength(payload.lengthSeconds)}
                    </td>
                    <td className="px-6 py-4 text-sm">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold ${
                          pipelineStatusClasses[pipelineStatus] ||
                          'bg-gray-100 text-gray-800'
                        }`}
                      >
                        {pipelineStatus}
                      </span>
                      {pipelineError && (
                        <p
                          className={`mt-1 max-w-md whitespace-normal text-xs ${
                            pipelineStatus === 'error'
                              ? 'text-red-700'
                              : 'text-gray-500'
                          }`}
                        >
                          {pipelineError}
                        </p>
                      )}
                    </td>
                    <td className="relative whitespace-nowrap py-4 pl-3 pr-4 text-right text-sm font-bold md:pr-6">
                      {/* Row actions. Later video features add theirs here. */}
                      <div className="flex items-center justify-end space-x-2">
                        {canTranscribe && (
                          <button
                            onClick={(e) =>
                              handleTranscribe(
                                video.id,
                                video.title || 'Untitled',
                                e
                              )
                            }
                            disabled={!hasAAI || isRowBusy}
                            title={
                              !hasAAI
                                ? ASSEMBLYAI_REQUIRED_TITLE
                                : hasAvailableTranscript
                                  ? 'AssemblyAI already has a transcript of this video. It is brought in; nothing is sent for transcription.'
                                  : 'Transcribe this video'
                            }
                            className={`inline-flex items-center gap-1 text-xs font-bold ${
                              hasAAI && !isRowBusy
                                ? 'text-cyan-600 hover:text-cyan-900'
                                : 'cursor-not-allowed text-gray-300'
                            }`}
                          >
                            {isTranscribing === video.id ? (
                              <div className="h-5 w-5 animate-spin rounded-full border-2 border-gray-300 border-t-cyan-600" />
                            ) : (
                              <MicrophoneIcon className="h-5 w-5" />
                            )}
                            {hasAvailableTranscript
                              ? 'Import transcript'
                              : 'Transcribe'}
                          </button>
                        )}
                        {hasTranscript && pipelineStatus === 'ready' && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onTranscript(video.id);
                            }}
                            disabled={isRowBusy}
                            title="Open the transcript: mark moments and correct words"
                            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-bold shadow-sm ${
                              !isRowBusy
                                ? 'bg-cyan-600 text-white hover:bg-cyan-500'
                                : 'cursor-not-allowed bg-gray-200 text-gray-400'
                            }`}
                          >
                            <DocumentTextIcon className="h-4 w-4" />
                            Open transcript
                          </button>
                        )}
                        {pageSlug && (
                          <a
                            href={`/${pageSlug}/edit`}
                            onClick={(e) => e.stopPropagation()}
                            title="Open this video's page in the editor"
                            className="inline-flex items-center gap-1 text-xs font-bold text-cyan-600 hover:text-cyan-900"
                          >
                            <ArrowTopRightOnSquareIcon className="h-5 w-5" />
                            Open page
                          </a>
                        )}
                        {pageSlug && updatablePageIds.includes(video.id) && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdatePage(video.id);
                            }}
                            disabled={isRowBusy}
                            title="Write a new moment, or redo a section, on this video's page"
                            className={`inline-flex items-center gap-1 text-xs font-bold ${
                              !isRowBusy
                                ? 'text-cyan-600 hover:text-cyan-900'
                                : 'cursor-not-allowed text-gray-300'
                            }`}
                          >
                            <DocumentPlusIcon className="h-5 w-5" />
                            Update page
                          </button>
                        )}
                        {!pageSlug && creatablePageIds.includes(video.id) && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onCreatePage(video.id);
                            }}
                            disabled={isRowBusy}
                            title="Create a web page from this video"
                            className={`inline-flex items-center gap-1 text-xs font-bold ${
                              !isRowBusy
                                ? 'text-cyan-600 hover:text-cyan-900'
                                : 'cursor-not-allowed text-gray-300'
                            }`}
                          >
                            <DocumentPlusIcon className="h-5 w-5" />
                            Create page
                          </button>
                        )}
                        <button
                          onClick={(e) => handleEdit(video.id, e)}
                          className="text-cyan-600 hover:text-cyan-900"
                          title="Edit title and one-liner"
                          disabled={isDeleting === video.id}
                        >
                          <PencilIcon className="h-5 w-5" />
                        </button>
                        <button
                          onClick={(e) =>
                            handleDelete(
                              video.id,
                              video.title || 'Untitled',
                              pipelineStatus === 'uploading',
                              e
                            )
                          }
                          disabled={isDeleting === video.id}
                          title="Remove video resource"
                          className={`transition-colors ${
                            isDeleting !== video.id
                              ? 'text-red-600 hover:text-red-900'
                              : 'cursor-not-allowed text-gray-300'
                          }`}
                        >
                          {isDeleting === video.id ? (
                            <div className="h-5 w-5 animate-spin rounded-full border-2 border-gray-300 border-t-red-600" />
                          ) : (
                            <TrashIcon className="h-5 w-5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
