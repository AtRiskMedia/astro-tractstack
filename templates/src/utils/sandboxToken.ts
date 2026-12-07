import { createHmac } from 'node:crypto';

const TOKEN_LIFETIME = 2 * 60 * 60 * 1000;

export type SandboxTokenCheck =
  | { ok: true; secret: string }
  | { ok: false; status: number; error: string };

// The token the /sandbox page gives its editor, checked for every sandbox
// request: the relay (/api/sandbox) and the CSS compile (/api/css).
export function verifySandboxToken(request: Request): SandboxTokenCheck {
  const secret = import.meta.env.PRIVATE_SANDBOX_SECRET;
  if (!secret || secret === 'false' || secret === 'true') {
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

  if (Date.now() - parseInt(timestamp, 10) > TOKEN_LIFETIME) {
    return {
      ok: false,
      status: 403,
      error: 'Session expired. Please refresh the page.',
    };
  }

  const expectedSignature = createHmac('sha256', secret)
    .update(timestamp)
    .digest('hex');
  if (signature !== expectedSignature) {
    return {
      ok: false,
      status: 403,
      error: 'Unauthorized: Invalid signature',
    };
  }

  return { ok: true, secret };
}
