import { useEffect, useState } from 'react';
import { TractStackAPI } from '@/utils/api';
import {
  askHost,
  beforePaying,
  forgetPaying,
  goAndPay,
  paymentIsIn,
  pointsLine,
} from '@/utils/hosted';
import type { HostedState } from '@/types/tractstack';

const SECONDS = 60;

type Paying = 'none' | 'waiting' | 'in' | 'late';

// How a hosted site stands, above every tab of StoryKeep: its plan, its points, a notice
// and what can be bought. All of it is its host's own answer, asked for when the page
// opens and shown as it comes. The buttons are the main admin's.
//
// Someone who comes back from the payment page (?paid) is told so: the payment reaches
// the site by another way, a moment later, so the host is asked every second for a minute.
export default function HostPanel() {
  const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
  const [state, setState] = useState<HostedState | null>(null);
  const [asked, setAsked] = useState(false);
  const [isMain, setIsMain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState<Paying>('none');

  useEffect(() => {
    let stopped = false;
    new TractStackAPI(tenantId)
      .get<{ isMain?: boolean }>('/api/v1/auth/me')
      .then((me) => !stopped && setIsMain(me.data?.isMain === true))
      .catch(() => {});

    const back = new URLSearchParams(window.location.search).has('paid');
    void (async () => {
      const first = await askHost(tenantId);
      if (stopped) return;
      setState(first);
      setAsked(true);
      if (!back) return;
      history.replaceState(history.state, '', window.location.pathname);
      setPaying('waiting');
      let before = beforePaying() || first;
      for (let second = 0; second < SECONDS && !stopped; second += 1) {
        const now = second === 0 ? first : await askHost(tenantId);
        if (stopped) return;
        if (now) {
          setState(now);
          if (before && paymentIsIn(before, now)) {
            forgetPaying();
            setPaying('in');
            return;
          }
          before = before || now;
        }
        await new Promise((done) => setTimeout(done, 1000));
      }
      if (!stopped) setPaying('late');
    })();
    return () => {
      stopped = true;
    };
  }, []);

  if (!asked) return null;

  const buy = async (what: string) => {
    setBusy(true);
    setError('');
    try {
      await goAndPay(tenantId, what, state || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Try again.');
      setBusy(false);
    }
  };

  return (
    <div
      id="host-panel"
      className="mb-4 rounded-md border border-gray-200 bg-white p-4 text-sm text-gray-900"
    >
      {paying !== 'none' && (
        <p role="status" className="mb-2 font-bold">
          {paying === 'waiting' &&
            'Thank you. Your payment is on its way to your site.'}
          {paying === 'in' && 'Thank you. Your payment is in.'}
          {paying === 'late' &&
            "It's taking longer than usual. It will show here within the hour."}
        </p>
      )}
      {!state ? (
        <p role="status">Your host does not answer just now.</p>
      ) : (
        <>
          <p>
            <span className="font-bold">{state.plan}</span>
            <span className="ml-2 text-gray-700">{pointsLine(state)}</span>
          </p>
          {state.notice && <p className="mt-2">{state.notice}</p>}
          {isMain && state.offers.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {state.offers.map((offer) => (
                <button
                  key={offer.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void buy(offer.id)}
                  className="rounded-md bg-white px-3 py-1.5 text-sm font-bold text-cyan-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50"
                >
                  {offer.label}
                </button>
              ))}
            </div>
          )}
          {error && (
            <p className="mt-2 text-sm font-bold text-red-600" role="alert">
              {error}
            </p>
          )}
          {state.contact && (
            <p className="mt-2 text-gray-700">{state.contact}</p>
          )}
        </>
      )}
    </div>
  );
}
