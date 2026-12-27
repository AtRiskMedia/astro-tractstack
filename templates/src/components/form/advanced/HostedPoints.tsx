import { POINTS_TO_BEGIN, pointsLine, type Purchase } from '@/utils/hosted';
import type { HostedState } from '@/types/tractstack';
import HostedButtons from './HostedButtons';

interface HostedPointsProps {
  state: HostedState;
  tenantId: string;
  isMain: boolean;
  // Where a draft begins, buying is offered only when there are too few points for one.
  onlyWhenShort?: boolean;
}

// How many points a hosted site has left, and how it gets more.
export default function HostedPoints({
  state,
  tenantId,
  isMain,
  onlyWhenShort = false,
}: HostedPointsProps) {
  const short = state.left < POINTS_TO_BEGIN;
  const offers: Purchase[] = [];
  if (state.status === 'live' && (short || (!onlyWhenShort && isMain))) {
    if (state.plan === 'free') offers.push('starter');
    offers.push('points');
  }
  if (state.paid && isMain && !onlyWhenShort) offers.push('card');
  return (
    <div className="mt-4">
      <p className="text-sm text-gray-700">{pointsLine(state)}</p>
      <HostedButtons
        tenantId={tenantId}
        isMain={isMain}
        offers={offers}
        state={state}
      />
    </div>
  );
}
