import { useState } from 'react';
import ArrowPathIcon from '@heroicons/react/24/outline/ArrowPathIcon';
import CloudArrowDownIcon from '@heroicons/react/24/outline/CloudArrowDownIcon';
import { formatVideoLength } from '@/constants/bunnyVideo';
import {
  recoverBunnyTranscript,
  type RecoverableTranscript,
  type RecoveryCandidate,
} from '@/utils/api/bunnyConfig';

interface TranscriptRecoveryProps {
  // The transcripts AssemblyAI holds, newest first; null while they load.
  transcripts: RecoverableTranscript[] | null;
  isLoading: boolean;
  error: string | null;
  // Reads the list again.
  onRefresh: () => void;
  // Called after a recovery started: the Imported list and this list changed.
  onRecovered: () => void;
}

const day = (value: string): string => (value || '').slice(0, 10);

// What a transcript is in this list, by what can be done with it.
type RowState =
  // One video, no transcript here yet: can be recovered at once.
  | 'ready'
  // Several videos of its length: the user picks one.
  | 'choose'
  // Its video already has a transcript here.
  | 'done'
  // A newer transcript of the same video is the one used.
  | 'older'
  // No video in the Bunny library is this long.
  | 'none';

function rowState(entry: RecoverableTranscript): RowState {
  if (entry.candidates.length === 0) return 'none';
  if (entry.candidates.every((candidate) => candidate.hasTranscript)) {
    return 'done';
  }
  if (entry.superseded) return 'older';
  return entry.candidates.length === 1 ? 'ready' : 'choose';
}

// Recover transcripts: AssemblyAI keeps the transcripts an account has made.
// Each is shown with the Bunny video it matches, and can be given to that
// video here with nothing sent for transcription.
export default function TranscriptRecovery({
  transcripts,
  isLoading,
  error,
  onRefresh,
  onRecovered,
}: TranscriptRecoveryProps) {
  const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';

  // The video picked for a transcript that matches several, by transcript id.
  const [picked, setPicked] = useState<Record<string, string>>({});
  // The transcripts being recovered now, and what went wrong with any.
  const [busy, setBusy] = useState<string[]>([]);
  const [failures, setFailures] = useState<Record<string, string>>({});
  // Recovered in this visit: each transcript is stored before its request
  // answers.
  const [started, setStarted] = useState<string[]>([]);

  const rows = transcripts || [];
  const ready = rows.filter(
    (entry) =>
      rowState(entry) === 'ready' && !started.includes(entry.aaiTranscriptId)
  );

  const recover = async (entry: RecoverableTranscript, guid: string) => {
    const id = entry.aaiTranscriptId;
    setBusy((current) => [...current, id]);
    setFailures((current) => {
      const { [id]: _removed, ...rest } = current;
      return rest;
    });
    try {
      await recoverBunnyTranscript(tenantId, id, guid);
      setStarted((current) => [...current, id]);
      return true;
    } catch (recoverError) {
      setFailures((current) => ({
        ...current,
        [id]:
          recoverError instanceof Error
            ? recoverError.message
            : 'The transcript could not be recovered.',
      }));
      return false;
    } finally {
      setBusy((current) => current.filter((entry) => entry !== id));
    }
  };

  const handleRecover = async (entry: RecoverableTranscript, guid: string) => {
    if (await recover(entry, guid)) onRecovered();
  };

  // One at a time: each recovery imports its video.
  const handleRecoverAll = async () => {
    let any = false;
    for (const entry of ready) {
      if (await recover(entry, entry.candidates[0].guid)) any = true;
    }
    if (any) onRecovered();
  };

  const videoCell = (candidate: RecoveryCandidate) => (
    <div className="min-w-0">
      <div
        className="max-w-xs truncate font-bold text-gray-900"
        title={candidate.title}
      >
        {candidate.title}
      </div>
      <div className="text-xs text-gray-500">
        {formatVideoLength(candidate.lengthSeconds)}
        {candidate.dateUploaded && ` · uploaded ${day(candidate.dateUploaded)}`}
        {candidate.resourceId ? ' · imported' : ''}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-gray-600">
          AssemblyAI keeps the transcripts this account has made. Each one below
          is matched to the video in your Bunny library it was made from: by the
          video's own file when AssemblyAI was sent that, and otherwise by
          length. Recovering one stores it here; nothing is sent for
          transcription again. Corrections and moments are not part of what
          AssemblyAI holds.
        </p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading || busy.length > 0}
            className="inline-flex items-center gap-1 rounded-md bg-white px-3 py-2 text-sm font-bold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ArrowPathIcon className="h-5 w-5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleRecoverAll()}
            disabled={isLoading || busy.length > 0 || ready.length === 0}
            title="Recover every transcript that matches exactly one video"
            className="inline-flex items-center gap-1 rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CloudArrowDownIcon className="h-5 w-5" />
            Recover all ({ready.length})
          </button>
        </div>
      </div>

      {error && (
        <p className="rounded-md bg-red-50 p-3 text-sm font-bold text-red-700">
          {error}
        </p>
      )}

      {isLoading && transcripts === null ? (
        <p className="py-12 text-center text-sm font-bold text-gray-400">
          Reading the transcripts at AssemblyAI. The first time, each one is
          read once, which can take a minute.
        </p>
      ) : rows.length === 0 && !error ? (
        <p className="py-12 text-center text-sm font-bold text-gray-400">
          AssemblyAI holds no finished transcript for this account.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-gray-200 bg-white">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                  Transcript at AssemblyAI
                </th>
                <th className="px-6 py-3 text-left text-xs font-bold uppercase tracking-wide text-gray-500">
                  Video in Bunny
                </th>
                <th className="relative px-6 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {rows.map((entry) => {
                const id = entry.aaiTranscriptId;
                const state = rowState(entry);
                const isBusy = busy.includes(id);
                const isStarted = started.includes(id);
                const choice = picked[id] || '';
                // Nothing can be done with the row: it is shown greyed.
                const isMuted = state !== 'ready' && state !== 'choose';
                const open = entry.candidates.filter(
                  (candidate) => !candidate.hasTranscript
                );
                return (
                  <tr key={id} className={isMuted ? 'bg-gray-50' : ''}>
                    <td className="px-6 py-4 align-top text-sm">
                      <div className="font-bold text-gray-900">
                        {day(entry.created)} ·{' '}
                        {formatVideoLength(entry.audioDurationSeconds)}
                      </div>
                      <div className="mt-1 max-w-md text-xs text-gray-500">
                        “{entry.opening}…”
                      </div>
                      <div className="mt-1 text-xs text-gray-400">
                        {entry.wordCount.toLocaleString()} words
                      </div>
                    </td>
                    <td className="px-6 py-4 align-top text-sm">
                      {state === 'none' ? (
                        <span className="text-gray-500">
                          No video in the Bunny library is this long.
                        </span>
                      ) : state === 'choose' ? (
                        <div className="space-y-2">
                          <p className="text-xs font-bold text-amber-800">
                            {open.length} videos are this long. Pick the one
                            this transcript belongs to:
                          </p>
                          {open.map((candidate) => (
                            <label
                              key={candidate.guid}
                              className="flex items-start gap-2"
                            >
                              <input
                                type="radio"
                                name={`recover-${id}`}
                                checked={choice === candidate.guid}
                                onChange={() =>
                                  setPicked((current) => ({
                                    ...current,
                                    [id]: candidate.guid,
                                  }))
                                }
                                className="mt-1 h-4 w-4 border-gray-300 text-cyan-600 focus:ring-cyan-600"
                              />
                              {videoCell(candidate)}
                            </label>
                          ))}
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {entry.candidates.map((candidate) => (
                            <div key={candidate.guid}>
                              {videoCell(candidate)}
                            </div>
                          ))}
                          <div className="text-xs text-gray-400">
                            {entry.match === 'video'
                              ? "Made from this video's own file."
                              : 'Matched by length.'}
                          </div>
                        </div>
                      )}
                      {failures[id] && (
                        <p className="mt-2 text-xs font-bold text-red-700">
                          {failures[id]}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-right align-top text-sm font-bold">
                      {isStarted ? (
                        <span className="text-green-700">Recovered</span>
                      ) : state === 'done' ? (
                        <span className="text-gray-500">
                          Has its transcript
                        </span>
                      ) : state === 'older' ? (
                        <span
                          className="text-gray-500"
                          title="A newer transcript of the same video is the one used"
                        >
                          Older copy
                        </span>
                      ) : state === 'none' ? null : (
                        <button
                          type="button"
                          onClick={() =>
                            void handleRecover(
                              entry,
                              state === 'ready'
                                ? entry.candidates[0].guid
                                : choice
                            )
                          }
                          disabled={
                            isBusy ||
                            busy.length > 0 ||
                            (state === 'choose' && !choice)
                          }
                          className="rounded bg-cyan-600 px-3 py-1 text-xs font-bold text-white shadow-sm hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isBusy ? 'Recovering…' : 'Recover'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
