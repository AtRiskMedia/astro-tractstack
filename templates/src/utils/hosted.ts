import { TractStackAPI } from './api';
import type { BrandConfig, HostedState } from '@/types/tractstack';

// The words for a site that tractstack-saas set up.

export const HOST_EMAIL = 'hello@tractstack.com';

// What must be left before a draft begins (PointsToBegin in the backend).
export const POINTS_TO_BEGIN = 500;

// The day new points come, in the reader's own time.
export function newPoints(newOn: string | undefined): string {
  const at = newOn ? new Date(newOn) : null;
  if (!at || Number.isNaN(at.getTime())) return '';
  return `New points on ${at.toLocaleDateString('en', { weekday: 'long' })}.`;
}

const points = (left: number) =>
  `${left.toLocaleString('en')} ${left === 1 ? 'point' : 'points'}`;

export function pointsLine(state: HostedState): string {
  if (state.status === 'stopped')
    return `Points are switched off for this site. Write to ${HOST_EMAIL}.`;
  if (state.status === 'ended')
    return `Your plan has ended. Write to ${HOST_EMAIL} to start it again.`;
  return `${points(state.left)} left. ${newPoints(state.newOn)}`.trim();
}

// Go was pressed with too few points for a whole draft.
export const tooFewPoints = (left = 0, newOn?: string): string =>
  `A draft needs ${POINTS_TO_BEGIN} points to begin, and you have ${left}. ${newPoints(newOn)}`.trim();

export const STARTER_PRICE = 'US$10 a month';

const DAY = 24 * 60 * 60 * 1000;
// The days a free site stays online after its weekly points end.
const ONLINE_AFTER = 30;

// How a free site's days stand, for its main admin. '' for any other site.
export function freeLine(brand: BrandConfig, now = new Date()): string {
  if (brand.HOSTED_PLAN !== 'free' || !brand.HOSTED_ENDS_ON) return '';
  if (brand.SITE_OFFLINE) {
    return "Visitors can't see your site. Starter puts it back.";
  }
  const ends = new Date(brand.HOSTED_ENDS_ON);
  if (Number.isNaN(ends.getTime())) return '';
  const left = Math.ceil((ends.getTime() - now.getTime()) / DAY);
  if (left > 0) {
    return `${left} ${left === 1 ? 'day' : 'days'} left on Free. Starter is ${STARTER_PRICE}.`;
  }
  const until = new Date(ends.getTime() + ONLINE_AFTER * DAY);
  return `Your weekly points have stopped. Visitors can see your site until ${until.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.`;
}

export type Purchase = 'starter' | 'points' | 'card';

const BEFORE = 'tractstack:beforePaying';

// Goes to the payment page. How the site stood is kept, to tell when the payment is in.
export async function goAndPay(
  tenantId: string,
  what: Purchase,
  state?: HostedState
): Promise<void> {
  const answer = await new TractStackAPI(tenantId).post<{ url: string }>(
    '/api/v1/config/buy',
    { what }
  );
  const url = answer.data?.url;
  if (!answer.success || !url) {
    throw new Error(
      answer.error ||
        "We can't open the payment page just now. Try again in a few minutes."
    );
  }
  if (state) sessionStorage.setItem(BEFORE, JSON.stringify(state));
  window.location.href = url;
}

// Whether a payment shows in how the site stands now.
export const paymentIsIn = (before: HostedState, now: HostedState): boolean =>
  now.plan !== before.plan || now.left > before.left;

export function beforePaying(): HostedState | null {
  try {
    return JSON.parse(sessionStorage.getItem(BEFORE) || 'null');
  } catch {
    return null;
  }
}

export const forgetPaying = () => sessionStorage.removeItem(BEFORE);
