// What a site says of its own sandbox, in src/custom/sandbox.ts. Every part is optional: a
// file made for one release must go on working in the next.

export interface SandboxPlan {
  // The plan's name at the hub.
  id: string;
  name: string;
  price: string;
  about?: string;
}

export interface SandboxSite {
  hub?: {
    // The hub's address, https.
    address: string;
    plans: SandboxPlan[];
  };
  hand?: false | { title?: string; text?: string };
}

// The hub's rule for a site's id (tractstack-saas, reservation.go).
export const SITE_ID = /^[a-z0-9][a-z0-9-]{1,10}[a-z0-9]$/;

// The site's hub, when it named one that can be used.
export function hubOf(site: SandboxSite | undefined): SandboxSite['hub'] {
  const hub = site?.hub;
  if (!hub?.address || !hub.plans?.length) return undefined;
  try {
    const url = new URL(hub.address);
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    if (url.protocol !== 'https:' && !local) return undefined;
    return { address: url.origin, plans: hub.plans };
  } catch {
    return undefined;
  }
}

// Bcrypt reads 72 bytes and the hub refuses more with an error that says nothing.
export const passwordError = (password: string): string =>
  password.length < 8
    ? 'At least 8 characters'
    : new TextEncoder().encode(password).length > 72
      ? 'Shorter, please: 72 letters at most, fewer with accents'
      : '';

export interface HostingOrder {
  siteId: string;
  name: string;
  email: string;
  password: string;
  plan: string;
}

export function orderError(order: HostingOrder): string {
  if (!order.name.trim()) return 'Tell us your name.';
  if (!SITE_ID.test(order.siteId)) {
    return 'The site id is 3 to 12 lowercase letters and digits, with hyphens only inside.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(order.email.trim())) {
    return 'That email address does not look right.';
  }
  const password = passwordError(order.password);
  return password ? `Password: ${password}.` : '';
}

const MOST = 12 * 1024 * 1024;

export async function siteIdFree(
  hub: string,
  siteId: string
): Promise<boolean> {
  const response = await fetch(
    `${hub}/availability?tenant_id=${encodeURIComponent(siteId)}`
  );
  const answer = await response.json().catch(() => null);
  if (!response.ok) throw new Error(answer?.error || 'Could not check the id.');
  return answer?.available === true;
}

// Sends the order with the draft in it, and gives the address to go on at.
export async function orderHosting(
  hub: string,
  order: HostingOrder,
  suitcase: string,
  back: string
): Promise<string> {
  const body = JSON.stringify({
    tenant_id: order.siteId,
    name: order.name.trim(),
    email: order.email.trim(),
    password: order.password,
    plan: order.plan,
    initialization_payload: suitcase,
    // Where someone who leaves the payment page comes back to.
    return_to: back,
  });
  // Too large, nginx refuses it in a way the browser shows as no answer at all.
  if (body.length > MOST) {
    throw new Error(
      'Your draft is too large to send. Download it, and bring it to your new site.'
    );
  }
  const response = await fetch(`${hub}/handoff`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer?.checkoutUrl) {
    throw new Error(answer?.error || 'The order was not taken. Try again.');
  }
  return answer.checkoutUrl;
}
