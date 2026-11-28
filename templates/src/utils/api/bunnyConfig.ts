import { TractStackAPI } from '../api';
import { BUNNY_VIDEO_CATEGORY } from '@/constants/bunnyVideo';
import type { ResourceConfig } from '@/types/tractstack';

export interface BunnyLibrarySummary {
  id: string;
  name: string;
}

export interface BunnyLibraryStatus {
  libraryId: string;
  libraryName: string;
  enableMP4Fallback: boolean;
  keepOriginalFiles: boolean;
  exposeOriginals: boolean;
  enableDRM: boolean;
  playerTokenAuthenticationEnabled: boolean;
  webhookUrl: string;
  zoneSecurityEnabled: boolean;
  blockNoneReferrer: boolean;
  hasReferrerRules: boolean;
}

export interface BunnySkippedSetting {
  setting: string;
  reason: string;
}

export interface BunnyApplyResult {
  applied: string[];
  skipped: BunnySkippedSetting[];
  status: BunnyLibraryStatus;
}

/**
 * List the libraries of the tenant's Bunny account (ids and names only)
 */
export async function getBunnyLibraries(
  tenantId: string
): Promise<BunnyLibrarySummary[]> {
  const api = new TractStackAPI(tenantId);
  const response = await api.get<{ libraries: BunnyLibrarySummary[] }>(
    '/api/v1/bunny/libraries'
  );
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to list Bunny libraries');
  }
  return response.data.libraries || [];
}

/**
 * Get the readiness flags of the selected Bunny library
 */
export async function getBunnyLibraryStatus(
  tenantId: string
): Promise<BunnyLibraryStatus> {
  const api = new TractStackAPI(tenantId);
  const response = await api.get<BunnyLibraryStatus>(
    '/api/v1/bunny/library/status'
  );
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to read Bunny library status');
  }
  return response.data;
}

/**
 * Turn on the recommended settings of the selected Bunny library
 */
export async function applyBunnyRecommendedSettings(
  tenantId: string,
  goBackend: string
): Promise<BunnyApplyResult> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post<BunnyApplyResult>(
    '/api/v1/bunny/library/apply-recommended',
    { goBackend }
  );
  if (!response.success || !response.data) {
    throw new Error(
      response.error || 'Failed to apply recommended Bunny settings'
    );
  }
  return response.data;
}

/**
 * Import a Bunny video as a bunny-video resource (creates or updates it)
 */
export async function importBunnyVideo(
  tenantId: string,
  guid: string
): Promise<ResourceConfig> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post<ResourceConfig>('/api/v1/bunny/import', {
    guid,
  });
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to import video');
  }
  return response.data;
}

/**
 * Load every imported video resource, with its full optionsPayload
 */
export async function getBunnyVideoResources(
  tenantId: string
): Promise<ResourceConfig[]> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post<{ resources: ResourceConfig[] }>(
    '/api/v1/nodes/resources',
    { categories: [BUNNY_VIDEO_CATEGORY] }
  );
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to load imported videos');
  }
  return response.data.resources || [];
}
