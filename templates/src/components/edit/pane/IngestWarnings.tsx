import ExclamationTriangleIcon from '@heroicons/react/24/outline/ExclamationTriangleIcon';
import {
  ingestWarnings,
  type IngestReport,
} from '@/utils/compositor/ingestReport';

interface IngestWarningsProps {
  // What ingest reported. Nothing is rendered when nothing was lost.
  report?: IngestReport | null;
  // Extra lines shown in the same list (the recipe steps add their own).
  extra?: string[];
  className?: string;
}

// The amber list of what was changed in a reply: one line for each thing that
// could not be kept. Repairs that lost nothing are not listed.
export const IngestWarnings = ({
  report,
  extra = [],
  className = '',
}: IngestWarningsProps) => {
  const lines = [...extra, ...(report ? ingestWarnings(report) : [])];
  if (lines.length === 0) return null;
  return (
    <ul
      className={`space-y-1 rounded-md bg-amber-50 p-3 text-sm text-amber-800 ${className}`}
    >
      {lines.map((line, index) => (
        <li key={`${index}-${line}`} className="flex gap-2">
          <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0" />
          <span>{line}</span>
        </li>
      ))}
    </ul>
  );
};

export default IngestWarnings;
