interface TenantResolution {
  id: string;
  source: 'env' | 'regex' | 'cache' | 'fetch' | 'default';
}

interface TenantLocals {
  tenant?: { id?: string };
}

// Go's tenant id rule (multi_tenant_service.go tenantIDPattern).
const TENANT_ID_PATTERN = /^[a-z0-9-]{3,12}$/;

const POSITIVE_TTL = 5 * 60 * 1000;
const NEGATIVE_TTL = 30 * 1000;
const CACHE_MAX_ENTRIES = 1000;
const LOOKUP_TIMEOUT = 3000;

// The tenant of a request, on every site: the one the middleware resolved
// (multi-tenant sites only), else the site's own.
export function getTenantId(ctx: { locals?: TenantLocals }): string {
  return ctx.locals?.tenant?.id || import.meta.env.PUBLIC_TENANTID || 'default';
}

// The requested hostname from a Host header value: lowercased, without the
// port. Null when the value is not a host.
export function normaliseHost(host: string | null): string | null {
  if (!host || /[\s/\\@?#]/.test(host)) return null;
  try {
    return new URL(`http://${host}`).hostname || null;
  } catch {
    return null;
  }
}

export function isValidTenantId(id: unknown): id is string {
  return typeof id === 'string' && TENANT_ID_PATTERN.test(id);
}

// The tenant id a platform hostname names by itself, or null:
// pro.freewebpress.com and pro.sandbox.freewebpress.com give "pro".
export function tenantIdFromHostname(hostname: string): string | null {
  const parts = hostname.split('.');
  const platform = ['freewebpress', 'tractstack'];
  if (parts.length === 3 && platform.includes(parts[1]) && parts[2] === 'com') {
    return parts[0];
  }
  if (
    parts.length >= 4 &&
    parts[1] === 'sandbox' &&
    platform.includes(parts[2]) &&
    parts[3] === 'com'
  ) {
    return parts[0];
  }
  return null;
}

interface CacheEntry {
  tenantId: string | null;
  expires: number;
}

// Looked-up hostnames, hits and misses. Cleared whole when full, so the
// hostnames a client can invent never grow it past maxEntries.
export function createDomainCache(maxEntries: number) {
  const entries = new Map<string, CacheEntry>();
  return {
    get(hostname: string, now: number): CacheEntry | undefined {
      const entry = entries.get(hostname);
      if (!entry) return undefined;
      if (now >= entry.expires) {
        entries.delete(hostname);
        return undefined;
      }
      return entry;
    },
    set(hostname: string, tenantId: string | null, expires: number) {
      if (!entries.has(hostname) && entries.size >= maxEntries) {
        entries.clear();
      }
      entries.set(hostname, { tenantId, expires });
    },
    size(): number {
      return entries.size;
    },
  };
}

const domainCache = createDomainCache(CACHE_MAX_ENTRIES);

export async function resolveTenantId(
  request: Request
): Promise<TenantResolution> {
  // A site that is not multi-tenant has exactly one tenant, named at build
  // time: there is nothing to resolve and no lookup is made.
  if (import.meta.env.PUBLIC_ENABLE_MULTI_TENANT !== 'true') {
    return {
      id: import.meta.env.PUBLIC_TENANTID || 'default',
      source: 'env',
    };
  }

  // The Host header is the requested host behind the site's proxy. A client
  // chooses the forwarded-host header, and request.url need not carry the Host.
  const hostname = normaliseHost(request.headers.get('host'));
  if (!hostname) return { id: 'default', source: 'default' };

  const named = tenantIdFromHostname(hostname);
  if (named !== null) {
    return isValidTenantId(named)
      ? { id: named, source: 'regex' }
      : { id: 'default', source: 'default' };
  }

  const cached = domainCache.get(hostname, Date.now());
  if (cached) {
    return cached.tenantId
      ? { id: cached.tenantId, source: 'cache' }
      : { id: 'default', source: 'default' };
  }

  let tenantId: string | null = null;
  try {
    const goBackend =
      import.meta.env.PUBLIC_GO_BACKEND || 'http://localhost:8080';
    const response = await fetch(
      `${goBackend}/api/v1/resolve-domain?host=${encodeURIComponent(hostname)}`,
      { signal: AbortSignal.timeout(LOOKUP_TIMEOUT) }
    );
    if (response.ok) {
      const data = await response.json();
      if (isValidTenantId(data.tenantId)) tenantId = data.tenantId;
    }
  } catch (error) {
    console.error(
      `[TenantResolver] Error resolving domain ${hostname}:`,
      error
    );
  }

  domainCache.set(
    hostname,
    tenantId,
    Date.now() + (tenantId ? POSITIVE_TTL : NEGATIVE_TTL)
  );
  return tenantId
    ? { id: tenantId, source: 'fetch' }
    : { id: 'default', source: 'default' };
}
