import type { APIRoute } from '@/types/astro';
import { getTenantId } from '@/utils/tenantResolver';

export const prerender = false;

export const GET: APIRoute = async ({ request, locals }) => {
  const goBackend =
    import.meta.env.PUBLIC_GO_BACKEND || 'http://localhost:8080';

  try {
    // Forward authentication cookies to the backend
    const cookieHeader = request.headers.get('cookie') || '';

    // Create abort controller for request timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000); // 30s timeout for analysis

    try {
      const goResponse = await fetch(
        `${goBackend}/api/v1/admin/orphan-analysis`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            Cookie: cookieHeader,
            'X-Tenant-ID': getTenantId({ locals }),
          },
          signal: controller.signal,
        }
      );

      clearTimeout(timeoutId);

      if (!goResponse.ok) {
        console.error(
          'Orphan Analysis API: Go backend error:',
          goResponse.status
        );

        // Handle authentication errors
        if (goResponse.status === 401 || goResponse.status === 403) {
          return new Response(
            JSON.stringify({
              error: 'Authentication required',
              status: 'error',
            }),
            {
              status: goResponse.status,
              headers: { 'Content-Type': 'application/json' },
            }
          );
        }

        return new Response(
          JSON.stringify({
            error: 'Backend error',
            status: 'error',
          }),
          {
            status: goResponse.status,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }

      const responseData = await goResponse.json();

      return new Response(JSON.stringify(responseData), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
        },
      });
    } catch (fetchError) {
      clearTimeout(timeoutId);

      if (fetchError instanceof Error && fetchError.name === 'AbortError') {
        console.error('Orphan analysis request timeout');
        return new Response(
          JSON.stringify({
            error: 'Analysis timeout - this may indicate a large dataset',
            status: 'error',
          }),
          {
            status: 408,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }
      throw fetchError;
    }
  } catch (error) {
    console.error('Orphan Analysis API Proxy: Error:', error);
    return new Response(
      JSON.stringify({
        error: 'Proxy error',
        status: 'error',
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
};
