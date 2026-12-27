import { useEffect, useState } from 'react';
import { announceBrandChange } from '@/stores/navigation';
import { getAdvancedConfigStatus } from '@/utils/api/advancedConfig';
import { beforePaying, forgetPaying, paymentIsIn } from '@/utils/hosted';
import type { HostedState } from '@/types/tractstack';

interface PaymentBackProps {
  tenantId: string;
  // Told how the site stands, each time it is asked.
  onState: (state: HostedState) => void;
}

const SECONDS = 60;

// Someone comes back from the payment page (?paid). The payment reaches the site by
// another way, a moment later: it is asked for every second, for a minute.
export default function PaymentBack({ tenantId, onState }: PaymentBackProps) {
  const [back] = useState(() =>
    new URLSearchParams(window.location.search).has('paid')
  );
  const [stage, setStage] = useState<'waiting' | 'in' | 'late'>('waiting');

  useEffect(() => {
    if (!back) return;
    history.replaceState(history.state, '', window.location.pathname);
    let stopped = false;
    let before = beforePaying();
    void (async () => {
      for (let second = 0; second < SECONDS && !stopped; second += 1) {
        const now = (await getAdvancedConfigStatus(tenantId).catch(() => null))
          ?.points;
        if (stopped) return;
        if (now) {
          onState(now);
          if (before && paymentIsIn(before, now)) {
            forgetPaying();
            setStage('in');
            announceBrandChange();
            return;
          }
          before = before || now;
        }
        await new Promise((done) => setTimeout(done, 1000));
      }
      if (!stopped) setStage('late');
    })();
    return () => {
      stopped = true;
    };
  }, [back]);

  if (!back) return null;
  return (
    <p
      role="status"
      className="rounded-md border border-cyan-200 bg-cyan-50 p-4 text-sm text-gray-900"
    >
      {stage === 'waiting' &&
        'Thank you. Your payment is on its way to your site.'}
      {stage === 'in' && 'Thank you. Your payment is in.'}
      {stage === 'late' &&
        "It's taking longer than usual. It will show here within the hour."}
    </p>
  );
}
