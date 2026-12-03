import type { APIRoute } from '@/types/astro';
import { resolveTenantId } from '@/utils/tenantResolver';

export const prerender = false;

const getBackendUrl = () => {
  return import.meta.env.PUBLIC_GO_BACKEND || 'http://localhost:8080';
};

export const GET: APIRoute = async ({ request }) => {
  const resolution = await resolveTenantId(request);
  const tenantId = resolution.id;

  const url = new URL(request.url);
  const backendUrl = new URL(`${getBackendUrl()}/api/v1/youtube/videos`);
  for (const key of ['q', 'filter', 'cursor', 'refresh', 'playlistId']) {
    const value = url.searchParams.get(key) || '';
    if (value) {
      backendUrl.searchParams.set(key, value);
    }
  }

  const cookieHeader = request.headers.get('cookie') || '';

  try {
    const backendResponse = await fetch(backendUrl.toString(), {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-ID': tenantId,
        Cookie: cookieHeader,
      },
    });

    const result = await backendResponse.json().catch(() => null);

    if (!backendResponse.ok) {
      // The backend's own message is what the owner can act on.
      return new Response(
        JSON.stringify({
          error:
            result?.error || `Backend Proxy Error: ${backendResponse.status}`,
        }),
        {
          status: backendResponse.status,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('YouTube proxy fetch failed:', error);
    return new Response(
      JSON.stringify({
        error:
          error instanceof Error ? error.message : 'Failed to fetch videos',
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
};
