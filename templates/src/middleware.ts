import type { APIContext, MiddlewareNext } from '@/types/astro';
import { normaliseHost, resolveTenantId } from '@/utils/tenantResolver';
import {
  stripBladeHeaders,
  tenantFromBladeRequest,
} from '@/lib/codeHookHelper';

interface Locals {
  tenant?: {
    id: string;
    domain: string | null;
    isMultiTenant: boolean;
    isLocalhost: boolean;
  };
}

export async function onRequest(
  context: APIContext & { locals: Locals },
  next: MiddlewareNext
) {
  // This server's own blade fetch names the page's tenant and proves itself
  // with the process token: nothing is resolved from its Host.
  const bladeTenantId = tenantFromBladeRequest(context.request);
  if (bladeTenantId) {
    context.locals.tenant = {
      id: bladeTenantId,
      domain: null,
      isMultiTenant: true,
      isLocalhost: true,
    };
    context.request.headers.set('X-Tenant-ID', bladeTenantId);
    return next();
  }

  // Any other request's blade headers are a client's: they go no further.
  stripBladeHeaders(context.request);

  const isMultiTenantEnabled =
    import.meta.env.PUBLIC_ENABLE_MULTI_TENANT === 'true';

  if (isMultiTenantEnabled && !import.meta.env.DEV) {
    // The tenant is always the one the requested host resolves to, `default`
    // included, and it replaces any X-Tenant-ID the client sent.
    const resolution = await resolveTenantId(context.request);

    context.locals.tenant = {
      id: resolution.id,
      domain: normaliseHost(context.request.headers.get('host')),
      isMultiTenant: true,
      isLocalhost: false,
    };

    context.request.headers.set('X-Tenant-ID', resolution.id);
  }

  return next();
}
