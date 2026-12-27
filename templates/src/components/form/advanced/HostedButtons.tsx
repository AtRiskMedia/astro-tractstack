import { useState } from 'react';
import { goAndPay, type Purchase } from '@/utils/hosted';
import type { HostedState } from '@/types/tractstack';

interface HostedButtonsProps {
  tenantId: string;
  isMain: boolean;
  offers: Purchase[];
  state?: HostedState;
}

const WORDS: Record<Purchase, string> = {
  starter: 'Get Starter',
  points: 'Get more points',
  card: 'Card, invoices and cancelling',
};

// The buttons that buy for a hosted site. Only its main admin has them.
export default function HostedButtons({
  tenantId,
  isMain,
  offers,
  state,
}: HostedButtonsProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (offers.length === 0) return null;
  if (!isMain) {
    return (
      <p className="mt-2 text-sm text-gray-700">
        Ask your main admin to get more points.
      </p>
    );
  }
  const go = async (what: Purchase) => {
    setBusy(true);
    setError('');
    try {
      await goAndPay(tenantId, what, state);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Try again.');
      setBusy(false);
    }
  };
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-3">
        {offers.map((what) => (
          <button
            key={what}
            type="button"
            disabled={busy}
            onClick={() => void go(what)}
            className={
              what === 'card'
                ? 'text-sm font-bold text-cyan-700 underline hover:text-cyan-800 disabled:opacity-50'
                : 'rounded-md bg-white px-3 py-1.5 text-sm font-bold text-cyan-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50'
            }
          >
            {WORDS[what]}
          </button>
        ))}
      </div>
      {error && (
        <p className="mt-2 text-sm font-bold text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
