import { TractStackAPI } from './api';
import type { HostedState } from '@/types/tractstack';

// A site that a host set up asks its host how it stands, and shows the answer as it
// comes. The plan's name, the notice, what can be bought and where to write are the
// host's words. Nothing of any host is written here: no name, no price, no address.

// The day new points come, in the reader's own time.
export function newPoints(newOn: string | undefined): string {
  const at = newOn ? new Date(newOn) : null;
  if (!at || Number.isNaN(at.getTime())) return '';
  return `New points on ${at.toLocaleDateString('en', { weekday: 'long' })}.`;
}

const points = (count: number) =>
  `${count.toLocaleString('en')} ${count === 1 ? 'point' : 'points'}`;

export function pointsLine(state: HostedState): string {
  return `${points(state.left)} left. ${newPoints(state.newOn)}`.trim();
}

// Go was pressed with too few points for a whole draft. How many a draft needs is the
// host's to say.
export const tooFewPoints = (left = 0, need?: number, newOn?: string): string =>
  `${
    need
      ? `A draft needs ${points(need)} to begin, and you have ${left.toLocaleString('en')}.`
      : `You have too few points to begin a draft: ${left.toLocaleString('en')}.`
  } ${newPoints(newOn)}`.trim();

// How the site stands, asked of its host now. Null when the host does not answer.
export async function askHost(tenantId: string): Promise<HostedState | null> {
  try {
    const answer = await new TractStackAPI(tenantId).get<HostedState>(
      '/api/v1/config/host'
    );
    const state = answer.success ? answer.data : null;
    if (!state || typeof state.plan !== 'string' || !state.plan) return null;
    return {
      ...state,
      notice: state.notice || '',
      contact: state.contact || '',
      offers: Array.isArray(state.offers) ? state.offers : [],
    };
  } catch {
    return null;
  }
}

const BEFORE = 'tractstack:beforePaying';

// Goes to the payment page for one of the host's offers. How the site stood is kept, to
// tell when the payment is in.
export async function goAndPay(
  tenantId: string,
  what: string,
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
        'The payment page does not open just now. Try again in a few minutes.'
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
