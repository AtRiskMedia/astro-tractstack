import { randomUUID, timingSafeEqual } from 'node:crypto';
import { getCachedFullContentMap, getFullContentMap } from '@/stores/analytics';
import { getCodeHookResources } from '@/lib/resources';
import { getTenantId } from '@/utils/tenantResolver';
import type { ResourceNode } from '@/types/compositorTypes';

export interface CodeHookBladeContext {
  tenantId: string;
  paneId: string;
  optionsStr: string;
  options?: { params: { options: string } };
}

export interface CodeHookResourceFilters {
  categories: string[];
  slugs: string[];
}

// The configured server.port and server.host of the site, set by the
// integration (vite.define in index.ts).
declare const __TRACTSTACK_SERVER_PORT__: number;
declare const __TRACTSTACK_SERVER_HOST__: string | boolean;

const HOOK_ID_RE = /^[A-Za-z0-9_-]+$/;
const BLADE_TOKEN_HEADER = 'x-t8k-blade-token';
const BLADE_TENANT_HEADER = 'x-t8k-blade-tenant';

interface BladeLocals {
  tenant?: { id: string };
}

// The tenant a blade renders is the site's own: the one the middleware put in
// locals, else the build's. It is never read from the query string.
export function parseCodeHookBladeContext(
  searchParams: URLSearchParams,
  locals?: BladeLocals
): CodeHookBladeContext {
  const tenantId = getTenantId({ locals });
  const paneId = searchParams.get('paneId') || '';
  const optionsStr = searchParams.get('options') || '';
  const options = optionsStr ? { params: { options: optionsStr } } : undefined;
  return { tenantId, paneId, optionsStr, options };
}

export async function resolveCodeHookFullContentMap(
  tenantId: string
): Promise<any[]> {
  let fullContentMap = getCachedFullContentMap(tenantId);
  if (!fullContentMap.length) {
    fullContentMap = await getFullContentMap(tenantId);
  }
  return fullContentMap;
}

export function parseCodeHookResourceFilters(
  optionsStr: string,
  logLabel?: string
): CodeHookResourceFilters {
  const categories: string[] = [];
  const slugs: string[] = [];
  if (!optionsStr) {
    return { categories, slugs };
  }
  try {
    const parsed = JSON.parse(optionsStr);
    if (typeof parsed.category === 'string' && parsed.category) {
      categories.push(...parsed.category.split('|'));
    }
    if (typeof parsed.slugs === 'string' && parsed.slugs) {
      slugs.push(...parsed.slugs.split(','));
    }
    if (typeof parsed.slug === 'string' && parsed.slug) {
      slugs.push(parsed.slug);
    }
  } catch (e) {
    console.error(`Invalid options for ${logLabel ?? 'codehook resources'}`, e);
  }
  return { categories, slugs };
}

export async function resolveCodeHookResources(
  tenantId: string,
  optionsStr: string,
  logLabel?: string,
  opts?: { ttlMs?: number }
): Promise<ResourceNode[]> {
  const { categories, slugs } = parseCodeHookResourceFilters(
    optionsStr,
    logLabel
  );
  return getCodeHookResources(tenantId, categories, slugs, opts);
}

// The path of a pane's blade, or null when the pane's hook id is not a plain
// id (it is set by an editor and goes into the path).
export function buildCodeHookBladePath(
  hookId: string,
  ctx: Pick<CodeHookBladeContext, 'paneId' | 'optionsStr'>
): string | null {
  if (!HOOK_ID_RE.test(hookId)) {
    console.error(
      `Refused codehook id ${JSON.stringify(hookId)} of pane ${ctx.paneId}: the pane is rendered empty.`
    );
    return null;
  }
  const params = new URLSearchParams({ paneId: ctx.paneId });
  if (ctx.optionsStr) {
    params.set('options', ctx.optionsStr);
  }
  return `/codehooks/${hookId}?${params.toString()}`;
}

// The address this Astro server itself listens on. Blades are fetched from
// there and nowhere else: never from SITE_URL or the request's Host.
export function resolveInternalSiteOrigin(): string {
  if (import.meta.env.DEV) {
    // astro dev binds localhost on the configured port.
    return `http://localhost:${__TRACTSTACK_SERVER_PORT__}`;
  }
  // The Node adapter binds PORT, else the configured port, on HOST, else the
  // configured host (true is every interface, false is localhost).
  const port = process.env.PORT
    ? Number(process.env.PORT)
    : __TRACTSTACK_SERVER_PORT__;
  let host =
    process.env.HOST ??
    (__TRACTSTACK_SERVER_HOST__ === true
      ? '0.0.0.0'
      : __TRACTSTACK_SERVER_HOST__ || 'localhost');
  // A server on every interface is reached on that family's loopback.
  if (host === '0.0.0.0') host = '127.0.0.1';
  if (host === '::') host = '::1';
  if (host.includes(':')) host = `[${host}]`;
  return `http://${host}:${port}`;
}

// A secret only this process knows. A blade request that carries it is this
// server's own fetch, so the tenant named beside it can be believed. Kept on
// globalThis so module reloads in dev keep it. Never put it in a URL, in HTML
// or in a log line.
type BladeTokenGlobal = { __t8kBladeToken?: string };
function bladeToken(): string {
  const g = globalThis as typeof globalThis & BladeTokenGlobal;
  g.__t8kBladeToken ??= randomUUID();
  return g.__t8kBladeToken;
}

export function bladeTokenHeaders(tenantId: string): Record<string, string> {
  return {
    [BLADE_TOKEN_HEADER]: bladeToken(),
    [BLADE_TENANT_HEADER]: tenantId,
  };
}

// The tenant a blade request names, only when the request carries this
// process's token; otherwise null.
export function tenantFromBladeRequest(request: Request): string | null {
  const given = request.headers.get(BLADE_TOKEN_HEADER);
  const tenantId = request.headers.get(BLADE_TENANT_HEADER);
  if (!given || !tenantId) return null;
  const a = Buffer.from(given);
  const b = Buffer.from(bladeToken());
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return tenantId;
}

// Removes the blade headers from a request that did not prove itself with the
// process token.
export function stripBladeHeaders(request: Request): void {
  request.headers.delete(BLADE_TOKEN_HEADER);
  request.headers.delete(BLADE_TENANT_HEADER);
}

// Fetches a blade from this server. The request carries no visitor cookie and
// follows no redirect.
export async function fetchCodeHookBladeHtml(
  bladePath: string,
  tenantId: string
): Promise<string> {
  try {
    const url = new URL(bladePath, resolveInternalSiteOrigin());
    const res = await fetch(url, {
      headers: {
        accept: 'text/html',
        ...bladeTokenHeaders(tenantId),
      },
      redirect: 'error',
    });
    if (!res.ok) {
      console.error(
        `Failed to SSR-fetch codehook blade ${bladePath}. Status: ${res.status}`
      );
      return '';
    }
    return res.text();
  } catch (error) {
    console.error(`Error SSR-fetching codehook blade ${bladePath}:`, error);
    return '';
  }
}

export async function fetchCodeHookBladesForPanes(options: {
  paneIds: string[];
  codeHookTargets: Record<string, string>;
  tenantId: string;
}): Promise<Record<string, string>> {
  const { paneIds, codeHookTargets, tenantId } = options;
  const result: Record<string, string> = {};

  await Promise.all(
    paneIds
      .filter((paneId) => codeHookTargets[paneId])
      .map(async (paneId) => {
        const hookId = codeHookTargets[paneId];
        const optionsStr = codeHookTargets[`${paneId}-${hookId}`] || '';
        const bladePath = buildCodeHookBladePath(hookId, {
          paneId,
          optionsStr,
        });
        result[paneId] = bladePath
          ? await fetchCodeHookBladeHtml(bladePath, tenantId)
          : '';
      })
  );

  return result;
}
