import type { APIRoute } from '@/types/astro';
import { verifySandboxToken } from '@/utils/sandboxToken';

export const POST: APIRoute = async ({ request, locals }) => {
  const tenantId =
    locals.tenant?.id || import.meta.env.PUBLIC_TENANTID || 'default';
  const goBackend =
    import.meta.env.PUBLIC_GO_BACKEND || 'http://localhost:8080';

  const token = verifySandboxToken(request);
  if (!token.ok) {
    return new Response(
      JSON.stringify({ success: false, error: token.error }),
      { status: token.status, headers: { 'Content-Type': 'application/json' } }
    );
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
      return new Response(
        JSON.stringify({ success: false, error: 'Invalid action.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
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
