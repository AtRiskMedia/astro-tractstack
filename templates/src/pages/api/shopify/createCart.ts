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
  holdSecret?: string;
}

const checkoutUnavailable = () =>
  new Response(JSON.stringify({ error: 'checkout unavailable' }), {
    status: 502,
    headers: { 'Content-Type': 'application/json' },
  });

// backendErrorMessage reads the error text of a tractstack-go JSON answer.
const backendErrorMessage = (text: string): string | null => {
  try {
    const parsed = JSON.parse(text);
    return typeof parsed?.error === 'string' && parsed.error
      ? parsed.error
      : null;
  } catch {
    return null;
  }
};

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
        ...(request.headers.get('Authorization') && {
          Authorization: request.headers.get('Authorization')!,
        }),
      },
      body: JSON.stringify(body),
    });

    if (!backendResponse.ok) {
      const errorText = await backendResponse.text();
      console.error(
        `Shopify proxy create cart failed: ${backendResponse.status} - ${errorText}`
      );
      // A 4xx carries tractstack-go's own message for the buyer (an expired hold, a
      // hold that is not theirs); anything else may carry Shopify's detail and gets
      // the generic message.
      if (backendResponse.status >= 400 && backendResponse.status < 500) {
        const message = backendErrorMessage(errorText);
        if (message) {
          return new Response(JSON.stringify({ error: message }), {
            status: backendResponse.status,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }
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
