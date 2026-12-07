import type { APIRoute } from '@/types/astro';
import {
  createDailyCounter,
  sandboxDailyAiCalls,
  verifySandboxToken,
} from '@/utils/sandboxToken';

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

// What is wrong with an AI call's payload, or null. The editor always sends an
// empty final_model and at most MAX_TOKENS.
function aiPayloadError(payload: any): string | null {
  if (!payload || typeof payload !== 'object') return 'Invalid payload.';
  const { prompt, input_text, final_model, max_tokens } = payload;
  if (typeof prompt !== 'string' || typeof input_text !== 'string') {
    return 'Invalid payload.';
  }
  if (final_model !== undefined && final_model !== '') {
    return 'The sandbox does not accept a model choice.';
  }
  if (
    max_tokens !== undefined &&
    (!Number.isInteger(max_tokens) || max_tokens < 0 || max_tokens > MAX_TOKENS)
  ) {
    return `max_tokens may be at most ${MAX_TOKENS}.`;
  }
  if (
    Buffer.byteLength(prompt, 'utf-8') +
      Buffer.byteLength(input_text, 'utf-8') >
    MAX_INPUT_BYTES
  ) {
    return 'The request is too large for the sandbox.';
  }
  return null;
}

export const POST: APIRoute = async ({ request, locals }) => {
  const tenantId =
    locals.tenant?.id || import.meta.env.PUBLIC_TENANTID || 'default';
  const goBackend =
    import.meta.env.PUBLIC_GO_BACKEND || 'http://localhost:8080';

  const token = verifySandboxToken(request);
  if (!token.ok) {
    return jsonError(token.status, token.error);
  }
  const sharedSecret = token.secret;

  try {
    const body = await request.json();
    const { action, payload } = body;

    // Editor previews: forwarded as they are, answered with the backend's own status,
    // body and Content-Type (ast-preview answers HTML).
    const previewPath =
      action === 'preview'
        ? '/api/v1/fragments/preview'
        : action === 'ast-preview'
          ? '/api/v1/fragments/ast-preview'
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

    if (action !== 'aai') {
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

    const backendResponse = await fetch(`${goBackend}/api/v1/aai/aai`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-ID': tenantId,
        Authorization: `Bearer ${sharedSecret}`,
      },
      body: JSON.stringify(payload),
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
