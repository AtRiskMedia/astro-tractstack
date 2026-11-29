import { useState, type FormEvent } from 'react';
import XMarkIcon from '@heroicons/react/24/outline/XMarkIcon';
import MagnifyingGlassIcon from '@heroicons/react/24/outline/MagnifyingGlassIcon';
import { SPAN_TYPES } from '@/constants/spanTypes';
import { formatTimecode, SEARCH_MAX_HITS } from './transcriptUtils';
import type { TranscriptTool } from './TranscriptView';

// One paragraph's search hits, for the results list.
export interface SearchResultGroup {
  paragraphStartMs: number;
  hits: { wordIndex: number; startMs: number; snippet: string }[];
}

interface TranscriptToolbarProps {
  title: string;
  saveLabel: string;
  tool: TranscriptTool;
  onToolChange: (tool: TranscriptTool) => void;

  query: string;
  onQueryChange: (query: string) => void;
  results: SearchResultGroup[];
  resultCount: number;
  onResultClick: (wordIndex: number) => void;
  onSeekTimecode: (text: string) => boolean;

  listening: boolean;
  onListeningChange: (listening: boolean) => void;
  follow: boolean;
  onFollowChange: (follow: boolean) => void;

  // What the next click on a word will do, when a pick is in progress.
  pickHint: string | null;
  // True while the word being spoken can stand in for a click.
  canUsePlayhead: boolean;
  onUsePlayhead: () => void;
  onCancelPick: () => void;

  onNewMoment: () => void;
  activeMomentLabel: string | null;
  // The selection types offered, and how many the active moment has of each.
  spanTypeIds: string[];
  spanCounts: Record<string, number>;
  spanType: string | null;
  onSpanTypeChange: (spanType: string | null) => void;

  onExclude: () => void;

  momentCount: number;
  onShowMoments: () => void;
  onClose?: () => void;
}

const buttonClass =
  'inline-flex items-center rounded-md bg-white px-3 py-1.5 text-sm font-bold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50';
const primaryButtonClass =
  'inline-flex items-center rounded-md bg-cyan-600 px-3 py-1.5 text-sm font-bold text-white shadow-sm hover:bg-cyan-500 disabled:opacity-50';
const inputClass =
  'rounded-md border border-gray-300 px-3 py-1.5 text-sm shadow-sm focus:border-cyan-700 focus:ring-cyan-700';

function toggleClass(on: boolean): string {
  return `inline-flex items-center rounded-md px-3 py-1.5 text-sm font-bold shadow-sm ring-1 ring-inset ${
    on
      ? 'bg-cyan-600 text-white ring-cyan-600'
      : 'bg-white text-gray-900 ring-gray-300 hover:bg-gray-50'
  }`;
}

// The bar pinned above the transcript: search, timecode, and the controls of
// the current tool.
export default function TranscriptToolbar(props: TranscriptToolbarProps) {
  const [timecode, setTimecode] = useState('');
  const [timecodeError, setTimecodeError] = useState(false);
  const [showResults, setShowResults] = useState(false);

  const handleTimecodeSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTimecodeError(!props.onSeekTimecode(timecode));
  };

  const hasQuery = props.query.trim() !== '';

  return (
    <div className="flex-shrink-0 space-y-2 border-b border-gray-200 bg-gray-50 px-3 py-2 md:px-6">
      {/* Title, save state, listen, close */}
      <div className="flex flex-wrap items-center gap-2">
        <h2
          className="min-w-0 flex-1 truncate text-base font-bold text-gray-900"
          title={props.title}
        >
          {props.title}
        </h2>
        <span className="text-xs text-gray-500" aria-live="polite">
          {props.saveLabel}
        </span>
        <button
          type="button"
          onClick={() => props.onListeningChange(!props.listening)}
          aria-pressed={props.listening}
          title="Show the video and follow it in the transcript"
          className={toggleClass(props.listening)}
        >
          Listen
        </button>
        {props.listening && (
          <button
            type="button"
            onClick={() => props.onFollowChange(!props.follow)}
            aria-pressed={props.follow}
            title="Keep the word being spoken in view"
            className={toggleClass(props.follow)}
          >
            Follow
          </button>
        )}
        <button
          type="button"
          onClick={props.onShowMoments}
          className={`${buttonClass} lg:hidden`}
        >
          Moments ({props.momentCount})
        </button>
        {props.onClose && (
          <button
            type="button"
            onClick={props.onClose}
            title="Close the transcript"
            aria-label="Close the transcript"
            className={buttonClass}
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Timecode and search */}
      <div className="flex flex-wrap items-start gap-2">
        <form onSubmit={handleTimecodeSubmit} className="flex gap-2">
          <input
            type="text"
            value={timecode}
            onChange={(event) => {
              setTimecode(event.target.value);
              setTimecodeError(false);
            }}
            placeholder="h:mm:ss"
            aria-label="Go to a time"
            aria-invalid={timecodeError}
            className={`${inputClass} w-24 ${timecodeError ? 'border-red-500' : ''}`}
          />
          <button type="submit" className={buttonClass}>
            Go
          </button>
        </form>

        <div className="relative min-w-0 flex-1">
          <div className="relative">
            <MagnifyingGlassIcon className="pointer-events-none absolute left-2 top-2 h-5 w-5 text-gray-400" />
            <input
              type="text"
              value={props.query}
              onChange={(event) => {
                props.onQueryChange(event.target.value);
                setShowResults(true);
              }}
              onFocus={() => setShowResults(true)}
              placeholder="Search the transcript..."
              aria-label="Search the transcript"
              className={`${inputClass} w-full pl-9 pr-9`}
            />
            {hasQuery && (
              <button
                type="button"
                onClick={() => props.onQueryChange('')}
                title="Clear the search"
                aria-label="Clear the search"
                className="absolute right-2 top-2 text-gray-400 hover:text-gray-700"
              >
                <XMarkIcon className="h-5 w-5" />
              </button>
            )}
          </div>

          {hasQuery && showResults && (
            <div className="absolute left-0 right-0 z-20 mt-1 max-h-72 overflow-y-auto rounded-md bg-white shadow-lg ring-1 ring-black ring-opacity-5">
              <div className="flex items-center justify-between border-b border-gray-100 px-3 py-2 text-xs text-gray-500">
                <span>
                  {props.resultCount === 0
                    ? 'Nothing found'
                    : props.resultCount >= SEARCH_MAX_HITS
                      ? `First ${SEARCH_MAX_HITS} results`
                      : `${props.resultCount} ${props.resultCount === 1 ? 'result' : 'results'}`}
                </span>
                <button
                  type="button"
                  onClick={() => setShowResults(false)}
                  className="font-bold text-cyan-700 hover:text-cyan-900"
                >
                  Hide
                </button>
              </div>
              {props.results.map((group) => (
                <div
                  key={group.paragraphStartMs}
                  className="border-b border-gray-100 px-3 py-2 last:border-b-0"
                >
                  <div className="text-xs font-bold text-gray-500">
                    Paragraph at {formatTimecode(group.paragraphStartMs)}
                  </div>
                  {group.hits.map((hit) => (
                    <button
                      key={hit.wordIndex}
                      type="button"
                      onClick={() => {
                        props.onResultClick(hit.wordIndex);
                        setShowResults(false);
                      }}
                      className="mt-1 block w-full rounded px-2 py-1 text-left text-sm text-gray-900 hover:bg-cyan-50"
                    >
                      <span className="mr-2 text-xs text-gray-500">
                        {formatTimecode(hit.startMs)}
                      </span>
                      {hit.snippet}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tool switch and the current tool's controls */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md shadow-sm" role="group">
          <button
            type="button"
            onClick={() => props.onToolChange('moments')}
            aria-pressed={props.tool === 'moments'}
            className={`rounded-l-md px-3 py-1.5 text-sm font-bold ring-1 ring-inset ${
              props.tool === 'moments'
                ? 'bg-gray-800 text-white ring-gray-800'
                : 'bg-white text-gray-900 ring-gray-300 hover:bg-gray-50'
            }`}
          >
            Moments
          </button>
          <button
            type="button"
            onClick={() => props.onToolChange('correct')}
            aria-pressed={props.tool === 'correct'}
            className={`-ml-px rounded-r-md px-3 py-1.5 text-sm font-bold ring-1 ring-inset ${
              props.tool === 'correct'
                ? 'bg-gray-800 text-white ring-gray-800'
                : 'bg-white text-gray-900 ring-gray-300 hover:bg-gray-50'
            }`}
          >
            Correct
          </button>
        </div>

        {props.pickHint ? (
          <>
            <span className="rounded-md bg-emerald-50 px-3 py-1.5 text-sm font-bold text-emerald-800">
              {props.pickHint}
            </span>
            {props.canUsePlayhead && (
              <button
                type="button"
                onClick={props.onUsePlayhead}
                title="Use the word being spoken"
                className={buttonClass}
              >
                At playhead
              </button>
            )}
            <button
              type="button"
              onClick={props.onCancelPick}
              className={buttonClass}
            >
              Cancel
            </button>
          </>
        ) : props.tool === 'moments' ? (
          <>
            <button
              type="button"
              onClick={props.onNewMoment}
              className={primaryButtonClass}
            >
              New moment
            </button>
            {props.activeMomentLabel !== null && (
              <>
                <span
                  className="max-w-[12rem] truncate text-sm text-gray-600"
                  title={props.activeMomentLabel}
                >
                  Select in {props.activeMomentLabel}:
                </span>
                {SPAN_TYPES.filter((type) =>
                  props.spanTypeIds.includes(type.id)
                ).map((type) => (
                  <button
                    key={type.id}
                    type="button"
                    onClick={() =>
                      props.onSpanTypeChange(
                        props.spanType === type.id ? null : type.id
                      )
                    }
                    aria-pressed={props.spanType === type.id}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-bold ${type.colourClass} ${
                      props.spanType === type.id
                        ? 'ring-2 ring-gray-800'
                        : 'ring-1 ring-inset ring-gray-300 hover:ring-gray-500'
                    }`}
                  >
                    {type.label}
                    <span className="rounded-full bg-white bg-opacity-70 px-1.5 text-xs">
                      {props.spanCounts[type.id] || 0}
                    </span>
                  </button>
                ))}
              </>
            )}
          </>
        ) : (
          <>
            <span className="text-sm text-gray-600">
              Click a word to retype it.
            </span>
            <button
              type="button"
              onClick={props.onExclude}
              title="Leave a stretch of words out of the text"
              className={buttonClass}
            >
              Exclude words
            </button>
          </>
        )}
      </div>
    </div>
  );
}
