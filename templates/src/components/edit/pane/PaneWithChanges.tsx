import { IngestWarnings } from '@/components/edit/pane/IngestWarnings';
import type { IngestReport } from '@/utils/compositor/ingestReport';

interface PaneWithChangesProps {
  report: IngestReport;
  // What the confirm button says: the pane is inserted, or the design applied.
  confirmLabel?: string;
  // The line above the list.
  title?: string;
  onTryAgain: () => void;
  onConfirm: () => void;
}

// Shown in place of a step's form when a generated standard pane is ready but
// something in the reply could not be kept. With nothing lost this screen is
// never shown and the pane is used at once.
export const PaneWithChanges = ({
  report,
  confirmLabel = 'Insert pane',
  title = 'The pane is ready, with these changes:',
  onTryAgain,
  onConfirm,
}: PaneWithChangesProps) => (
  <div className="space-y-4 p-6">
    <p className="text-sm font-bold text-gray-900">{title}</p>
    <IngestWarnings report={report} />
    <div className="flex justify-end gap-3 border-t pt-4">
      <button
        onClick={onTryAgain}
        className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-bold text-gray-700 shadow-sm hover:bg-gray-50"
      >
        Try again
      </button>
      <button
        onClick={onConfirm}
        className="rounded-md bg-cyan-600 px-6 py-2 text-sm font-bold text-white shadow-sm hover:bg-cyan-700"
      >
        {confirmLabel}
      </button>
    </div>
  </div>
);

export default PaneWithChanges;
