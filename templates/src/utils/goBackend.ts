// The Go server's address, as the browser has to use it.
//
// A site's Go server answers at https://<the site's domain>:<its port>, and that address
// is compiled into the frontend as PUBLIC_GO_BACKEND. On a multi-tenant install one
// frontend serves every tenant, and a tenant may have a domain of its own. A page served
// under such a domain has to call the Go server under that same domain: the session
// cookie set there belongs to that host alone, and is sent to the Go server only at the
// same host, on its port. So the address the browser uses is worked out for the host a
// page was served under (goBackendForBrowser, on the server), handed to the page as
// window.TRACTSTACK_CONFIG.backendUrl, and read from there by everything that runs in
// the browser (goBackendUrl).
//
// Code that runs on the server only, and talks to the Go server from the same machine,
// keeps the compiled address.

const HOSTNAME =
  /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

// For code that runs in the browser: the address the page was given, and the compiled
// one where there is no page (on the server) or the page was given none.
export function goBackendUrl(): string {
  if (typeof window !== 'undefined') {
    const fromPage = (window as any).TRACTSTACK_CONFIG?.backendUrl;
    if (typeof fromPage === 'string' && fromPage !== '') {
      return fromPage;
    }
  }
  return import.meta.env.PUBLIC_GO_BACKEND || '';
}

// The address a page served under host hands to the browser. compiled is
// PUBLIC_GO_BACKEND. On a single-tenant site, and for the install's own domain and
// everything under it, that is the compiled address. For any other host of a
// multi-tenant install, which is a tenant's own domain, it is that host with the
// compiled address's scheme and port.
export function goBackendForHost(
  host: string | null,
  compiled: string,
  multiTenant: boolean
): string {
  if (!multiTenant || !host || !compiled) {
    return compiled;
  }
  let address: URL;
  try {
    address = new URL(compiled);
  } catch {
    return compiled;
  }
  const name = host.toLowerCase().replace(/:\d+$/, '');
  const install = address.hostname.toLowerCase();
  if (
    !HOSTNAME.test(name) ||
    name.length > 253 ||
    name === install ||
    name.endsWith(`.${install}`) ||
    name === 'localhost'
  ) {
    return compiled;
  }
  return `${address.protocol}//${name}${address.port ? `:${address.port}` : ''}`;
}

// For a page's server part: the address to put into the page, from the request's Host
// header, which is the host the tenant was resolved from (utils/tenantResolver.ts).
export function goBackendForBrowser(astro: { request: Request }): string {
  return goBackendForHost(
    astro.request.headers.get('host'),
    import.meta.env.PUBLIC_GO_BACKEND || '',
    import.meta.env.PUBLIC_ENABLE_MULTI_TENANT === 'true'
  );
}
