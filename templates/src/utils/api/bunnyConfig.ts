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

export interface BunnyUploadTicket {
  resourceId: string;
  guid: string;
  libraryId: string;
  expire: number;
  signature: string;
  tusEndpoint: string;
}

/**
 * Create a Bunny video and its resource, and get what the browser needs to
 * upload the file straight to Bunny. webhookBase is this site's PUBLIC_GO_BACKEND.
 */
export async function createBunnyUpload(
  tenantId: string,
  title: string,
  autoTranscribe: boolean,
  webhookBase: string
): Promise<BunnyUploadTicket> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post<BunnyUploadTicket>('/api/v1/bunny/uploads', {
    title,
    autoTranscribe,
    webhookBase,
  });
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to start the upload');
  }
  return response.data;
}

/**
 * Cancel an upload that did not finish. The backend removes the empty Bunny
 * video, the resource and its pipeline job.
 */
export async function cancelBunnyUpload(
  tenantId: string,
  resourceId: string
): Promise<void> {
  const api = new TractStackAPI(tenantId);
  const response = await api.request(`/api/v1/bunny/uploads/${resourceId}`, {
    method: 'DELETE',
  });
  if (!response.success) {
    throw new Error(response.error || 'Failed to cancel the upload');
  }
}

/**
 * Ask the backend to transcribe a video. webhookBase is this site's PUBLIC_GO_BACKEND.
 */
export async function transcribeBunnyVideo(
  tenantId: string,
  resourceId: string,
  webhookBase: string
): Promise<void> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post(
    `/api/v1/bunny/videos/${resourceId}/transcribe`,
    { webhookBase }
  );
  if (!response.success) {
    throw new Error(response.error || 'Failed to start transcription');
  }
}

/**
 * Record the page that was built from a video on its resource.
 */
export async function linkBunnyVideoPage(
  tenantId: string,
  resourceId: string,
  storyFragmentId: string
): Promise<void> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post(`/api/v1/bunny/videos/${resourceId}/page`, {
    storyFragmentId,
  });
  if (!response.success) {
    throw new Error(response.error || 'Failed to link the page to the video');
  }
}
