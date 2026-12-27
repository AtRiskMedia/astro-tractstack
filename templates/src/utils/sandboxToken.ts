import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const TOKEN_LIFETIME = 2 * 60 * 60 * 1000;
const SID_PATTERN = /^[0-9a-f]{32}$/;
const DAY = 24 * 60 * 60 * 1000;
// A sandbox draft is kept this long, and so is the cookie that finds it again.
export const SANDBOX_DAYS = 7;
const DEFAULT_DAILY_AI_CALLS = 300;

// The cookie that ties a sandbox token to the browser the /sandbox page was
// served to.
export const SANDBOX_SID_COOKIE = 'sandbox_sid';

export type SandboxTokenCheck =
  | { ok: true; secret: string; sid: string }
  | { ok: false; status: number; error: string };

// The sandbox secret, or null when the sandbox is off: no usable secret, or a
// multi-tenant site (one secret would open every tenant's AI key, and the
// backend refuses it there).
export function sandboxSecret(): string | null {
  const secret = import.meta.env.PRIVATE_SANDBOX_SECRET;
  if (!secret || secret === 'false' || secret === 'true') return null;
  if (import.meta.env.PUBLIC_ENABLE_MULTI_TENANT === 'true') return null;
  return secret;
}

// The browser's sandbox id from its cookie when it has a well-formed one, else
// a new random one (128 bits).
export function sandboxSid(existing: string | undefined): string {
  return existing && SID_PATTERN.test(existing)
    ? existing
    : randomBytes(16).toString('hex');
}

function sign(secret: string, timestamp: string, sid: string): string {
  return createHmac('sha256', secret)
    .update(`${timestamp}.${sid}`)
    .digest('hex');
}

export function mintSandboxToken(
  secret: string,
  sid: string,
  now: number
): string {
  const timestamp = now.toString();
  return `${timestamp}.${sign(secret, timestamp, sid)}`;
}

function cookieValue(request: Request, name: string): string | undefined {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return undefined;
}

// The token the /sandbox page gives its editor, checked for every sandbox
// request: the relay (/api/sandbox) and the CSS compile (/api/css). It is
// valid for two hours and only with the cookie it was minted for. An open page
// renews it, for which one that ran out is still good (lifetime).
export function verifySandboxToken(
  request: Request,
  lifetime = TOKEN_LIFETIME
): SandboxTokenCheck {
  const secret = sandboxSecret();
  if (!secret) {
    return {
      ok: false,
      status: 501,
      error: 'Sandbox feature is not configured on the server.',
    };
  }

  const tokenHeader = request.headers.get('X-Sandbox-Token');
  if (!tokenHeader) {
    return {
      ok: false,
      status: 403,
      error: 'Unauthorized: Missing sandbox token',
    };
  }

  const [timestamp, signature] = tokenHeader.split('.');
  if (!timestamp || !signature) {
    return {
      ok: false,
      status: 403,
      error: 'Unauthorized: Invalid token format',
    };
  }

  if (!(Date.now() - parseInt(timestamp, 10) <= lifetime)) {
    return {
      ok: false,
      status: 403,
      error: 'Session expired. Please refresh the page.',
    };
  }

  const sid = cookieValue(request, SANDBOX_SID_COOKIE);
  const given = Buffer.from(signature);
  const expected = Buffer.from(sign(secret, timestamp, sid || ''));
  if (
    !sid ||
    !SID_PATTERN.test(sid) ||
    given.length !== expected.length ||
    !timingSafeEqual(given, expected)
  ) {
    return {
      ok: false,
      status: 403,
      error: 'Unauthorized: Invalid signature',
    };
  }

  return { ok: true, secret, sid };
}

// PRIVATE_SANDBOX_DAILY_AI_CALLS: unset is 300, a positive whole number is
// that limit, 0 is no limit; anything else counts as unset.
export function sandboxDailyAiCalls(raw: string | undefined): number {
  return raw !== undefined && /^\d+$/.test(raw.trim())
    ? parseInt(raw.trim(), 10)
    : DEFAULT_DAILY_AI_CALLS;
}

// Counts AI calls for this process. The 24 hours start at the first counted
// call; take() answers false once the limit is used up, until they end.
export function createDailyCounter(limit: number) {
  let windowStart: number | null = null;
  let count = 0;
  return {
    take(now: number): boolean {
      if (limit === 0) return true;
      if (windowStart === null || now - windowStart >= DAY) {
        windowStart = now;
        count = 0;
      }
      if (count >= limit) return false;
      count++;
      return true;
    },
  };
}

// A page that was left open, or a computer that slept, gets a new token for its old one
// as long as the cookie lives.
export const RENEW_LIFETIME = SANDBOX_DAYS * DAY;

// The visitor's network address, for the sandbox's limits. nginx sets X-Real-IP; behind a
// CDN PRIVATE_SANDBOX_ADDRESS_HEADER names the header it sets. X-Forwarded-For is never
// read: anyone can write it.
export function visitorAddress(
  request: Request,
  header: string | undefined
): string {
  const value = request.headers.get(header?.trim() || 'x-real-ip') || '';
  return /^[0-9a-fA-F.:]{3,45}$/.test(value.trim()) ? value.trim() : '';
}
