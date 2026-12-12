import { useState, useRef, useEffect, type ChangeEvent } from 'react';
import { useStore } from '@nanostores/react';
import ChevronRightIcon from '@heroicons/react/24/outline/ChevronRightIcon';
import ChevronLeftIcon from '@heroicons/react/24/outline/ChevronLeftIcon';
import ArrowPathIcon from '@heroicons/react/24/outline/ArrowPathIcon';
import {
  bunnyData,
  bunnyStatus,
  fetchBunnyVideos,
  type BunnyLibraryVideo,
} from '@/stores/bunny';
import {
  bunnyEncodeStatusFromVideoStatus,
  formatVideoLength,
} from '@/constants/bunnyVideo';
import type { ResourceConfig } from '@/types/tractstack';

interface BunnyLibraryTableProps {
  // Imported video resources by Bunny guid. The "Imported" badge is computed
  // from this list, never from the (cached) search response.
  importedByGuid: Map<string, ResourceConfig>;
  importingGuid: string | null;
  onImport: (video: BunnyLibraryVideo) => void;
  // The guids (lower case) of the videos whose transcript AssemblyAI already
  // holds and this site does not: it can be brought in with nothing sent.
  // Left out where that is not known (the editor's import window).
  transcriptGuids?: Set<string>;
}

const NO_GUIDS = new Set<string>();

export default function BunnyLibraryTable({
  importedByGuid,
  importingGuid,
  onImport,
  transcriptGuids = NO_GUIDS,
}: BunnyLibraryTableProps) {
  const data = useStore(bunnyData);
  const status = useStore(bunnyStatus);

  const [inputValue, setInputValue] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [isDebouncing, setIsDebouncing] = useState(false);

  const debounceTimer = useRef<NodeJS.Timeout | null>(null);

  // Unlike the Shopify catalog, the whole library is listed without a search.
  useEffect(() => {
    fetchBunnyVideos('', 1);
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, []);

  const handleSearchChange = (e: ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputValue(val);
    setIsDebouncing(true);

    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    debounceTimer.current = setTimeout(() => {
      setIsDebouncing(false);
      const term = val.trim();
      setSearchTerm(term);
      fetchBunnyVideos(term, 1);
    }, 1000);
  };

  const handleRefresh = () => {
    fetchBunnyVideos(searchTerm, data.currentPage || 1);
  };

  const totalPages =
    data.itemsPerPage > 0
      ? Math.max(1, Math.ceil(data.totalItems / data.itemsPerPage))
      : 1;
  const currentPage = data.currentPage || 1;

  const handleNext = () => {
    if (currentPage < totalPages) {
      fetchBunnyVideos(searchTerm, currentPage + 1);
    }
  };

  const handlePrev = () => {
    if (currentPage > 1) {
      fetchBunnyVideos(searchTerm, currentPage - 1);
    }
  };

  const isLoading = status.isLoading || isDebouncing;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-4">
          <div className="flex-1">
            <input
              type="text"
              placeholder="Search videos..."
              value={inputValue}
              onChange={handleSearchChange}
              className="w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:border-cyan-700 focus:ring-cyan-700"
            />
          </div>
          <button
            onClick={handleRefresh}
            disabled={isLoading}
            className="inline-flex items-center rounded-md bg-white px-3 py-2 text-sm font-bold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50"
            title="Refresh current list"
          >
            <ArrowPathIcon
              className={`mr-1.5 h-5 w-5 ${isLoading ? 'animate-spin' : ''}`}
            />
            Sync
          </button>
        </div>
        <p className="text-xs text-gray-500">
          Search by video title. Results are cached for up to a minute.
        </p>
      </div>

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
                Encoding
              </th>
              <th className="relative px-6 py-3">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 bg-white">
            {status.error ? (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center">
                  <div className="font-bold text-red-600">{status.error}</div>
                  <div className="mt-1 text-sm text-red-500">
                    Please check your Bunny Stream settings in Advanced.
                  </div>
                </td>
              </tr>
            ) : isLoading ? (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center">
                  <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-cyan-600"></div>
                  <p className="mt-2 text-sm text-gray-500">
                    Loading videos from Bunny...
                  </p>
                </td>
              </tr>
            ) : data.videos.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  className="px-6 py-12 text-center text-gray-500"
                >
                  {searchTerm
                    ? 'No videos match your search.'
                    : 'This Bunny library has no videos yet.'}
                </td>
              </tr>
            ) : (
              data.videos.map((video) => {
                const imported = importedByGuid.get(video.guid);
                const isImporting = importingGuid === video.guid;

                return (
                  <tr key={video.guid} className="hover:bg-gray-50">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        {video.thumbnailUrl ? (
                          <img
                            src={video.thumbnailUrl}
                            alt=""
                            loading="lazy"
                            className="h-12 w-20 flex-shrink-0 rounded bg-gray-100 object-cover"
                          />
                        ) : (
                          <div className="h-12 w-20 flex-shrink-0 rounded bg-gray-100" />
                        )}
                        <div className="min-w-0">
                          <div
                            className="max-w-xs truncate font-bold text-gray-900"
                            title={video.title}
                          >
                            {video.title}
                          </div>
                          {(imported ||
                            transcriptGuids.has(video.guid.toLowerCase())) && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {imported && (
                                <span className="inline-flex items-center rounded-full bg-cyan-50 px-2 py-0.5 text-xs font-bold text-cyan-700 ring-1 ring-inset ring-cyan-200">
                                  Imported
                                </span>
                              )}
                              {transcriptGuids.has(
                                video.guid.toLowerCase()
                              ) && (
                                <span
                                  className="inline-flex items-center rounded-full bg-green-50 px-2 py-0.5 text-xs font-bold text-green-700 ring-1 ring-inset ring-green-200"
                                  title="AssemblyAI already has a transcript of this video. After importing, Import transcript brings it in; nothing is sent for transcription."
                                >
                                  Transcript at AssemblyAI
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-sm text-gray-500">
                      {formatVideoLength(video.length)}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-sm text-gray-500">
                      {bunnyEncodeStatusFromVideoStatus(video.status)}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-right text-sm font-bold">
                      <button
                        onClick={() => onImport(video)}
                        disabled={importingGuid !== null}
                        className={
                          imported
                            ? 'rounded border border-gray-300 bg-white px-3 py-1 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50'
                            : 'rounded bg-cyan-600 px-3 py-1 text-xs font-bold text-white shadow-sm hover:bg-cyan-500 disabled:opacity-50'
                        }
                        title={
                          imported
                            ? 'Fetch this video again from Bunny and update its resource'
                            : 'Import this video as a resource'
                        }
                      >
                        {isImporting
                          ? 'Importing...'
                          : imported
                            ? 'Re-import'
                            : 'Import'}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && !isLoading && data.videos.length > 0 && (
        <div className="flex items-center justify-center space-x-4 pt-4">
          <button
            onClick={handlePrev}
            disabled={currentPage <= 1}
            className="flex items-center gap-1 rounded px-3 py-2 text-sm font-bold text-gray-700 transition-colors hover:text-cyan-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ChevronLeftIcon className="h-4 w-4" />
            Previous
          </button>

          <span className="text-sm text-gray-500">
            Page {currentPage} of {totalPages}
          </span>

          <button
            onClick={handleNext}
            disabled={currentPage >= totalPages}
            className="flex items-center gap-1 rounded px-3 py-2 text-sm font-bold text-gray-700 transition-colors hover:text-cyan-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
            <ChevronRightIcon className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
