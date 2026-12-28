import { goBackendUrl } from '@/utils/goBackend';
import { setStagingMode } from '@/stores/backend';
import { TractStackAPI } from '../api';
import { convertToLocalState, convertToBackendFormat } from './brandHelpers';
import type { BrandConfig, BrandConfigState } from '@/types/tractstack';

// On the server, what the Go server says of staging mode is kept for the pages.
function keepStagingMode(tenantId: string, config: BrandConfig): void {
  if (typeof window === 'undefined') {
    setStagingMode(tenantId, config?.STAGING_MODE === true);
  }
}

export async function saveBrandConfig(
  tenantId: string,
  brandConfig: BrandConfig
): Promise<BrandConfig> {
  const api = new TractStackAPI(tenantId);
  const config: any = brandConfig;
  delete config.TENANT_ID;
  try {
    const response = await api.put('/api/v1/config/brand', {
      ...config,
      SITE_INIT: true,
    });
    if (!response.success) {
      throw new Error(response.error || 'Failed to save brand configuration');
    }
    return response.data;
  } catch (error) {
    // If it's a network error (backend down), redirect to maintenance
    if (error instanceof TypeError && error.message.includes('fetch failed')) {
      window.location.href = `/maint?from=${encodeURIComponent(window.location.pathname)}`;
      throw error; // Still throw so caller knows something failed
    }
    throw error;
  }
}

// The answers of setup, and the few fields its first screen asks for. Each is sent alone,
// so nothing else of the brand config is touched. No other save sends STORYKEEPER_KINDS
// or SETUP_SKIPPED (convertToBackendFormat leaves them out): a form that was open while
// they changed would otherwise put the old ones back, or turn "never asked" into "none".
export type SetupFields = Pick<
  BrandConfig,
  | 'STORYKEEPER_KINDS'
  | 'SETUP_SKIPPED'
  | 'SITE_INIT'
  | 'OGTITLE'
  | 'ADMIN_EMAIL_NAME'
  | 'BRAND_COLOURS'
  | 'SITE_URL'
  | 'WORDMARK_MODE'
  | 'SITE_LANG'
  | 'SLOGAN'
  | 'FOOTER'
  | 'OGDESC'
  | 'OGAUTHOR'
  | 'OGCARD_BG'
  | 'OGCARD_TEXT'
  | 'OGCARD_LOGO'
> & {
  LOGO_BASE64?: string;
  FAVICON_BASE64?: string;
  OGLOGO_BASE64?: string;
  OG_BASE64?: string;
};

export async function saveSetupFields(
  tenantId: string,
  fields: SetupFields
): Promise<void> {
  const response = await new TractStackAPI(tenantId).put(
    '/api/v1/config/brand',
    fields
  );
  if (!response.success) {
    throw new Error(response.error || 'Could not save');
  }
}

export async function getBrandConfig(tenantId: string): Promise<BrandConfig> {
  const api = new TractStackAPI(tenantId);
  try {
    const response = await api.get('/api/v1/config/brand');
    if (!response.success) {
      // Check if it's a backend down scenario based on error message
      if (
        response.error &&
        (response.error.includes('Network error') ||
          response.error.includes('fetch failed'))
      ) {
        // Return empty/default config when backend is down
        return {
          TENANT_ID: tenantId,
          SITE_INIT: false,
          WORDMARK_MODE: '',
          BRAND_COLOURS: '',
          OPEN_DEMO: false,
          HOME_SLUG: 'hello',
          TRACTSTACK_HOME_SLUG: 'HELLO',
          THEME: 'Default',
          SOCIALS: '',
          LOGO: '',
          WORDMARK: '',
          OG: '',
          OGLOGO: '',
          FAVICON: '',
          SITE_URL: '',
          SLOGAN: '',
          FOOTER: '',
          OGTITLE: '',
          OGAUTHOR: '',
          OGDESC: '',
          GTAG: '',
          STYLES_VER: 1,
          KNOWN_RESOURCES: {},
          DESIGN_LIBRARY: [],
          HAS_AAI: false,
          HAS_LLM: false,
          ADMIN_EMAIL: '',
          ADMIN_EMAIL_NAME: '',
        } as BrandConfig;
      }
      throw new Error(response.error || 'Failed to get brand configuration');
    }
    keepStagingMode(tenantId, response.data);
    return { ...response.data, TENANT_ID: tenantId };
  } catch (error) {
    // If it's a network error (backend down), return default config
    if (error instanceof TypeError && error.message.includes('fetch failed')) {
      return {
        TENANT_ID: tenantId,
        SITE_INIT: false,
        WORDMARK_MODE: '',
        BRAND_COLOURS: '',
        OPEN_DEMO: false,
        HOME_SLUG: 'hello',
        TRACTSTACK_HOME_SLUG: 'HELLO',
        THEME: 'Default',
        SOCIALS: '',
        LOGO: '',
        WORDMARK: '',
        OG: '',
        OGLOGO: '',
        FAVICON: '',
        SITE_URL: '',
        SLOGAN: '',
        FOOTER: '',
        OGTITLE: '',
        OGAUTHOR: '',
        OGDESC: '',
        GTAG: '',
        STYLES_VER: 1,
        KNOWN_RESOURCES: {},
        DESIGN_LIBRARY: [],
        HAS_AAI: false,
        HAS_LLM: false,
        ADMIN_EMAIL: '',
        ADMIN_EMAIL_NAME: '',
      } as BrandConfig;
    }
    throw error;
  }
}

/**
 * Thrown by getFullBrandConfig when the backend refuses the session (401 or 403).
 */
export class BrandConfigSessionError extends Error {}

/**
 * The whole brand config, for StoryKeep and the editor: GET
 * /api/v1/config/brand/full, which needs a signed-in admin or editor. In the
 * browser the session cookie goes with credentials: 'include'; on the server the
 * caller passes the request's cookie header. There is no fallback config: a
 * writer that echoed one would remove the stored assets.
 */
export async function getFullBrandConfig(
  tenantId: string,
  cookie?: string
): Promise<BrandConfig> {
  const goBackend = goBackendUrl();
  const response = await fetch(`${goBackend}/api/v1/config/brand/full`, {
    method: 'GET',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Tenant-ID': tenantId,
      ...(cookie !== undefined && { Cookie: cookie }),
    },
  });
  if (response.status === 401 || response.status === 403) {
    // In the browser, StoryKeep cannot work without a session: sign in again.
    // `force` makes the sign-in page show its form: the cookie the backend
    // just refused still reads as signed in there, and without it the page
    // would send the browser straight back here, round and round.
    if (typeof window !== 'undefined') {
      window.location.href = `/storykeep/login?force=true&redirect=${encodeURIComponent(
        window.location.pathname + window.location.search
      )}`;
    }
    throw new BrandConfigSessionError('Your session has ended. Sign in again.');
  }
  if (!response.ok) {
    throw new Error(`Failed to get brand configuration: ${response.status}`);
  }
  const data = await response.json();
  keepStagingMode(tenantId, data);
  return { ...data, TENANT_ID: tenantId };
}

/**
 * The whole brand config for a StoryKeep or editor page's server render, with
 * the request's cookie forwarded. A refused session redirects to the sign-in
 * form, any other failure to the maintenance page.
 */
export async function loadStoryKeepBrandConfig(
  astro: any,
  tenantId: string
): Promise<BrandConfig | Response> {
  try {
    return await getFullBrandConfig(
      tenantId,
      astro.request.headers.get('cookie') || ''
    );
  } catch (error) {
    if (error instanceof BrandConfigSessionError) {
      // `force`: the refused cookie still reads as signed in on the sign-in
      // page, which would otherwise redirect back here without end.
      const target = encodeURIComponent(astro.url.pathname + astro.url.search);
      return astro.redirect(`/storykeep/login?force=true&redirect=${target}`);
    }
    return astro.redirect(
      `/maint?from=${encodeURIComponent(astro.url.pathname)}`
    );
  }
}

/**
 * Handle complete brand config save workflow including state updates
 */
export async function saveBrandConfigWithStateUpdate(
  tenantId: string,
  currentState: BrandConfigState
): Promise<BrandConfigState> {
  const backendFormat = convertToBackendFormat(currentState);

  try {
    // Send COMPLETE config, not just changed fields
    await saveBrandConfig(tenantId, backendFormat);

    // Get the complete updated config from backend
    const freshConfig = await getFullBrandConfig(tenantId);

    // Convert updated config back to local state format
    const newLocalState = convertToLocalState(freshConfig);

    return newLocalState;
  } catch (error) {
    throw error;
  }
}
