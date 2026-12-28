import type { APIRoute } from '@/types/astro';
import { setStagingMode } from '@/stores/backend';
import { goBackendUrl } from '@/utils/goBackend';
import { getTenantId } from '@/utils/tenantResolver';

export const prerender = false;

const answer = (status: number, body: string) =>
  new Response(body, {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

// Turns staging mode on or off. The Go server decides who may, and saves it; only then
// do the pages follow.
export const PUT: APIRoute = async ({ request, locals }) => {
  const tenantId = getTenantId({ locals });
  const body = await request.json().catch(() => null);
  if (typeof body?.on !== 'boolean') {
    return answer(400, JSON.stringify({ error: 'Invalid request' }));
  }
  try {
    const response = await fetch(`${goBackendUrl()}/api/v1/config/advanced`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-ID': tenantId,
        Cookie: request.headers.get('cookie') || '',
      },
      body: JSON.stringify({ STAGING_MODE: body.on }),
    });
    const text = await response.text();
    if (response.ok) setStagingMode(tenantId, body.on);
    return answer(response.status, text);
  } catch (error) {
    console.error('Staging mode was not changed:', error);
    return answer(502, JSON.stringify({ error: 'No answer' }));
  }
};
