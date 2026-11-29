import { useState, type KeyboardEvent } from 'react';
import ChevronUpIcon from '@heroicons/react/24/outline/ChevronUpIcon';
import ChevronDownIcon from '@heroicons/react/24/outline/ChevronDownIcon';
import PencilIcon from '@heroicons/react/24/outline/PencilIcon';
import TrashIcon from '@heroicons/react/24/outline/TrashIcon';
import XMarkIcon from '@heroicons/react/24/outline/XMarkIcon';
import { SPAN_TYPES, findSpanType } from '@/constants/spanTypes';
import { formatTimecode } from './transcriptUtils';
import type { ResolvedMoment } from '@/utils/api/transcriptHelpers';

interface MomentListProps {
  // In position order: the order the moments take on a page.
  moments: ResolvedMoment[];
  activeMomentId: string | null;
  // The span types counted on each moment.
  spanTypeIds: string[];
  busy: boolean;
  onActivate: (momentId: string) => void;
  onRename: (momentId: string, label: string) => void;
  onMove: (momentId: string, direction: 'up' | 'down') => void;
  onDelete: (momentId: string) => void;
  onHide: () => void;

  // Select mode: the moments are ticked for use, and one that lacks a required
  // selection can't be ticked.
  selecting: boolean;
  selectedIds: string[];
  onToggleSelected: (momentId: string) => void;
  onUseSelected: () => void;
}

function missingReason(moment: ResolvedMoment): string {
  const labels = moment.missingSpanTypes.map((id) =>
    (findSpanType(id)?.label || id).toLowerCase()
  );
  return `Needs a ${labels.join(' and a ')} selection`;
}

// Every moment of the transcript, with what it holds. The list can be
// reordered, and a moment renamed or deleted.
export default function MomentList(props: MomentListProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftLabel, setDraftLabel] = useState('');

  const startRename = (moment: ResolvedMoment) => {
    setRenamingId(moment.id);
    setDraftLabel(moment.label);
  };

  const commitRename = () => {
    const label = draftLabel.trim();
    if (renamingId && label !== '') {
      props.onRename(renamingId, label);
    }
    setRenamingId(null);
  };

  const handleRenameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitRename();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setRenamingId(null);
    }
  };

  const totals: Record<string, number> = {};
  props.moments.forEach((moment) => {
    moment.spans.forEach((span) => {
      totals[span.type] = (totals[span.type] || 0) + 1;
    });
  });
  const shownTypes = SPAN_TYPES.filter((type) =>
    props.spanTypeIds.includes(type.id)
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-shrink-0 items-center gap-2 border-b border-gray-200 px-3 py-2">
        <h3 className="flex-1 text-sm font-bold text-gray-900">
          Moments ({props.moments.length})
        </h3>
        {shownTypes.map((type) => (
          <span
            key={type.id}
            title={`${type.label} selections in all moments`}
            className={`rounded-full px-2 py-0.5 text-xs font-bold ${type.colourClass}`}
          >
            {totals[type.id] || 0}
          </span>
        ))}
        <button
          type="button"
          onClick={props.onHide}
          title="Back to the transcript"
          aria-label="Back to the transcript"
          className="lg:hidden text-gray-500 hover:text-gray-800"
        >
          <XMarkIcon className="h-5 w-5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {props.moments.length === 0 ? (
          <p className="p-4 text-sm text-gray-500">
            No moments yet. Press "New moment", then click the word where it
            starts and the word where it stops.
          </p>
        ) : (
          <ul className="divide-y divide-gray-200">
            {props.moments.map((moment, index) => {
              const isActive = moment.id === props.activeMomentId;
              const isMissing = moment.missingSpanTypes.length > 0;
              return (
                <li
                  key={moment.id}
                  className={`px-3 py-2 ${isActive ? 'bg-emerald-50' : 'bg-white'}`}
                >
                  <div className="flex items-start gap-2">
                    {props.selecting && (
                      <input
                        type="checkbox"
                        checked={props.selectedIds.includes(moment.id)}
                        disabled={isMissing}
                        onChange={() => props.onToggleSelected(moment.id)}
                        aria-label={`Use ${moment.label}`}
                        className="mt-1 h-4 w-4 rounded border-gray-300 text-cyan-600 focus:ring-cyan-600 disabled:opacity-40"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      {renamingId === moment.id ? (
                        <input
                          type="text"
                          value={draftLabel}
                          autoFocus
                          onChange={(event) =>
                            setDraftLabel(event.target.value)
                          }
                          onKeyDown={handleRenameKeyDown}
                          onBlur={commitRename}
                          aria-label="Moment name"
                          className="w-full rounded-md border border-gray-300 px-2 py-1 text-sm shadow-sm focus:border-cyan-700 focus:ring-cyan-700"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => props.onActivate(moment.id)}
                          title="Show this moment in the transcript"
                          className="block w-full truncate text-left text-sm font-bold text-gray-900 hover:text-cyan-700"
                        >
                          {moment.label}
                        </button>
                      )}
                      <div className="mt-0.5 text-xs text-gray-500">
                        {formatTimecode(moment.startMs)} to{' '}
                        {formatTimecode(moment.endMs)}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {shownTypes.map((type) => {
                          const count = moment.spans.filter(
                            (span) => span.type === type.id
                          ).length;
                          return (
                            <span
                              key={type.id}
                              className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                                count > 0
                                  ? type.colourClass
                                  : 'bg-gray-100 text-gray-400'
                              }`}
                            >
                              {type.label} {count}
                            </span>
                          );
                        })}
                      </div>
                      {isMissing && (
                        <p className="mt-1 text-xs font-bold text-red-700">
                          {missingReason(moment)}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => props.onMove(moment.id, 'up')}
                        disabled={props.busy || index === 0}
                        title="Move up"
                        aria-label={`Move ${moment.label} up`}
                        className="text-gray-500 hover:text-gray-900 disabled:opacity-30"
                      >
                        <ChevronUpIcon className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => props.onMove(moment.id, 'down')}
                        disabled={
                          props.busy || index === props.moments.length - 1
                        }
                        title="Move down"
                        aria-label={`Move ${moment.label} down`}
                        className="text-gray-500 hover:text-gray-900 disabled:opacity-30"
                      >
                        <ChevronDownIcon className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startRename(moment)}
                        disabled={props.busy}
                        title="Rename"
                        aria-label={`Rename ${moment.label}`}
                        className="text-cyan-600 hover:text-cyan-900 disabled:opacity-30"
                      >
                        <PencilIcon className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => props.onDelete(moment.id)}
                        disabled={props.busy}
                        title="Delete this moment and its selections"
                        aria-label={`Delete ${moment.label}`}
                        className="text-red-600 hover:text-red-900 disabled:opacity-30"
                      >
                        <TrashIcon className="h-5 w-5" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {props.selecting && (
        <div className="flex-shrink-0 border-t border-gray-200 p-3">
          <button
            type="button"
            onClick={props.onUseSelected}
            disabled={props.selectedIds.length === 0}
            className="w-full rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-cyan-500 disabled:opacity-50"
          >
            Use {props.selectedIds.length}{' '}
            {props.selectedIds.length === 1 ? 'moment' : 'moments'}
          </button>
        </div>
      )}
    </div>
  );
}
