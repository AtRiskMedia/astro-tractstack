import { useState } from 'react';
import { madeLine, madeOf } from '@/utils/compositor/paneMade';
import type { PaneNode } from '@/types/compositorTypes';

// What made the pane, in one line: the step, the model and the day. Earlier
// records are shown on a click. A pane no editor step made shows nothing. A
// hand edit does not remove the record: the pane's own "changed" date says it
// was touched since.
const PaneMadeLine = ({ pane }: { pane: PaneNode }) => {
  const [showEarlier, setShowEarlier] = useState(false);
  const records = madeOf(pane);
  if (records.length === 0) return null;
  const [latest, ...earlier] = records;

  return (
    <div className="mb-4 text-sm text-gray-600" data-pane-made>
      <p>
        <span className="font-bold text-gray-700">Made by:</span>{' '}
        {madeLine(latest)}
        {earlier.length > 0 && (
          <>
            {' '}
            <button
              type="button"
              onClick={() => setShowEarlier((shown) => !shown)}
              className="text-myblue underline hover:text-black"
            >
              {showEarlier ? 'Hide earlier' : `Earlier (${earlier.length})`}
            </button>
          </>
        )}
      </p>
      {showEarlier && (
        <ul className="mt-1 list-disc pl-5">
          {earlier.map((record, index) => (
            <li key={`${record.when}-${index}`}>{madeLine(record)}</li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default PaneMadeLine;
