import type { APIRoute } from '@/types/astro';
import {
  createDailyCounter,
  RENEW_LIFETIME,
  mintSandboxToken,
  sandboxDailyAiCalls,
  verifySandboxToken,
  visitorAddress,
} from '@/utils/sandboxToken';
import { pressPath } from '@/utils/press/api';

// The most one AI call may ask for: the editor's largest request (Creative
// Design) and about twice its largest prompt and input.
const MAX_TOKENS = 20000;
const MAX_INPUT_BYTES = 256 * 1024;

const aiCalls = createDailyCounter(
  sandboxDailyAiCalls(import.meta.env.PRIVATE_SANDBOX_DAILY_AI_CALLS)
);

const jsonError = (status: number, error: string) =>
  new Response(JSON.stringify({ success: false, error }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

// What is wrong with an AI call's payload, or null. The editor sends a system
// and a user message, at most MAX_TOKENS, and an optional JSON schema; it never
// names a model, and the backend would not read one.
function aiPayloadError(payload: any): string | null {
  if (!payload || typeof payload !== 'object') return 'Invalid payload.';
  const { system, user, max_tokens } = payload;
  if (typeof user !== 'string' || !user) return 'Invalid payload.';
  if (system !== undefined && typeof system !== 'string') {
    return 'Invalid payload.';
  }
  if (
    max_tokens !== undefined &&
    (!Number.isInteger(max_tokens) || max_tokens < 0 || max_tokens > MAX_TOKENS)
  ) {
    return `max_tokens may be at most ${MAX_TOKENS}.`;
  }
  const schemaBytes =
    payload.schema === undefined
      ? 0
      : Buffer.byteLength(JSON.stringify(payload.schema), 'utf-8');
  if (
    Buffer.byteLength(user, 'utf-8') +
      Buffer.byteLength(system || '', 'utf-8') +
      schemaBytes >
    MAX_INPUT_BYTES
  ) {
    return 'The request is too large for the sandbox.';
  }
  return null;
}

export const POST: APIRoute = async ({ request, locals }) => {
  const tenantId =
    locals.tenant?.id || import.meta.env.PUBLIC_TENANTID || 'default';
  const goBackend = import.meta.env.PUBLIC_GO_BACKEND;

  try {
    const body = await request.json();
    const { action, payload } = body;

    const token = verifySandboxToken(
      request,
      action === 'renew' ? RENEW_LIFETIME : undefined
    );
    if (!token.ok) {
      return jsonError(token.status, token.error);
    }
    const sharedSecret = token.secret;

    if (action === 'renew') {
      return Response.json({
        token: mintSandboxToken(sharedSecret, token.sid, Date.now()),
      });
    }

    // A draft's own requests, each by name. Go counts what they may cost, and is told who
    // asks by two headers that only this relay can set.
    if (action === 'press') {
      const asked = pressPath(payload?.call, payload?.parts);
      if (!asked) return jsonError(400, 'Invalid action.');
      const answer = await fetch(`${goBackend}${asked.path}`, {
        method: asked.method,
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
          Authorization: `Bearer ${sharedSecret}`,
          'X-Sandbox-Visitor': token.sid,
          'X-Sandbox-Address': visitorAddress(
            request,
            import.meta.env.PRIVATE_SANDBOX_ADDRESS_HEADER
          ),
        },
        ...(asked.method !== 'GET' && {
          body: JSON.stringify(payload.body ?? {}),
        }),
      });
      return new Response(await answer.text(), {
        status: answer.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Editor previews: forwarded as they are, answered with the backend's own status,
    // body and Content-Type (ast-preview answers HTML, ast-check JSON).
    const previewPath =
      action === 'preview'
        ? '/api/v1/fragments/preview'
        : action === 'ast-preview'
          ? '/api/v1/fragments/ast-preview'
          : action === 'ast-check'
            ? '/api/v1/fragments/ast-check'
            : null;
    if (previewPath) {
      const previewResponse = await fetch(`${goBackend}${previewPath}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
          Authorization: `Bearer ${sharedSecret}`,
        },
        body: JSON.stringify(payload),
      });
      return new Response(await previewResponse.text(), {
        status: previewResponse.status,
        headers: {
          'Content-Type':
            previewResponse.headers.get('Content-Type') || 'application/json',
        },
      });
    }

    if (action !== 'llm') {
      return jsonError(400, 'Invalid action.');
    }

    // Only AI calls cost the site money, so only they are capped and counted.
    const payloadError = aiPayloadError(payload);
    if (payloadError) {
      return jsonError(400, payloadError);
    }
    if (!aiCalls.take(Date.now())) {
      return jsonError(
        429,
        'The sandbox has used up its AI generations for today. Please try again tomorrow.'
      );
    }

    const backendResponse = await fetch(`${goBackend}/api/v1/llm/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-ID': tenantId,
        Authorization: `Bearer ${sharedSecret}`,
      },
      body: JSON.stringify({
        system: payload.system || '',
        user: payload.user,
        max_tokens: payload.max_tokens,
        schema: payload.schema,
        schema_name: payload.schema_name,
      }),
    });

    if (!backendResponse.ok) {
      const errorText = await backendResponse.text();
      return new Response(errorText, {
        status: backendResponse.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const data = await backendResponse.json();
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : 'An unknown error occurred.';
    return new Response(
      JSON.stringify({ success: false, error: errorMessage }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
};
