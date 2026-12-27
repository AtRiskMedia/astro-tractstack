import type { ReactNode } from 'react';
import { primary } from '@/components/press/styles';

export const untilDay = (until: string): string =>
  new Date(until).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
  });

// Says all along where the draft is, until when, and how to keep it.
export default function SandboxBar({
  until,
  onKeep,
  children,
}: {
  until: string;
  onKeep: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 py-3 md:px-8">
      <div className="flex flex-wrap items-center gap-3">
        <strong className="text-gray-900">Your draft</strong>
        {children}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <span className="text-sm text-gray-600">
          Kept here until {untilDay(until)}
        </span>
        <button type="button" className={primary} onClick={onKeep}>
          Keep this
        </button>
      </div>
    </div>
  );
}
