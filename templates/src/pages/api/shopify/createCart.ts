import type { APIRoute } from '@/types/astro';
import { resolveTenantId } from '@/utils/tenantResolver';

export const prerender = false;

interface CreateCartPayload {
  lines: Array<{
    merchandiseId: string;
    quantity: number;
    attributes?: Array<{ key: string; value: string }>;
  }>;
  attributes?: Array<{
    key: string;
    value: string;
  }>;
  email?: string;
  traceId?: string;
}

const checkoutUnavailable = () =>
  new Response(JSON.stringify({ error: 'checkout unavailable' }), {
    status: 502,
    headers: { 'Content-Type': 'application/json' },
  });

const getBackendUrl = () => {
  return import.meta.env.PUBLIC_GO_BACKEND || 'http://localhost:8080';
};

export const POST: APIRoute = async ({ request }) => {
  const resolution = await resolveTenantId(request);
  const tenantId = resolution.id;

  const backendEndpoint = `${getBackendUrl()}/api/v1/shopify/checkout`;
  const cookieHeader = request.headers.get('cookie') || '';

  try {
    const body = (await request.json()) as CreateCartPayload;

    const backendResponse = await fetch(backendEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-ID': tenantId,
        Cookie: cookieHeader,
      },
      body: JSON.stringify(body),
    });

    if (!backendResponse.ok) {
      // The backend's detail stays in the server log; the buyer gets a generic
      // message.
      const errorText = await backendResponse.text();
      console.error(
        `Shopify proxy create cart failed: ${backendResponse.status} - ${errorText}`
      );
      return checkoutUnavailable();
    }

    const result = await backendResponse.json();

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Shopify proxy create cart failed:', error);
    return checkoutUnavailable();
  }
};
