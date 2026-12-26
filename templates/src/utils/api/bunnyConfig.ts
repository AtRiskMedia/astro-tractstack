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

// How many of a library's settings stand in the way of a transcript.
export function bunnySettingsToFix(status: BunnyLibraryStatus): number {
  return [
    status.enableMP4Fallback,
    status.keepOriginalFiles,
    status.exposeOriginals,
    !status.blockNoneReferrer,
    !status.hasReferrerRules,
    !status.zoneSecurityEnabled,
    !status.enableDRM,
  ].filter((ready) => !ready).length;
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

/** A Bunny video a transcript at AssemblyAI matches. */
export interface RecoveryCandidate {
  guid: string;
  title: string;
  lengthSeconds: number;
  dateUploaded: string;
  thumbnailUrl?: string;
  // Set when the video is imported on this site.
  resourceId?: string;
  // The video already has a transcript here: there is nothing to recover.
  hasTranscript: boolean;
}

/** One transcript AssemblyAI holds, with the Bunny videos it matches. */
export interface RecoverableTranscript {
  aaiTranscriptId: string;
  created: string;
  audioDurationSeconds: number;
  wordCount: number;
  // The transcript's first words, to see that a match is right.
  opening: string;
  // 'video': made from the video's own file (certain). 'length': its audio is
  // as long as the video. '': no video matches.
  match: 'video' | 'length' | '';
  candidates: RecoveryCandidate[];
  // A newer transcript matches the same one video; that one is used.
  superseded: boolean;
}

/**
 * The transcripts AssemblyAI holds for this site's key, newest first, each
 * with the Bunny videos it matches. Nothing is sent for transcription. The
 * first call reads every transcript once and can take a while.
 */
export async function getRecoverableTranscripts(
  tenantId: string
): Promise<RecoverableTranscript[]> {
  const api = new TractStackAPI(tenantId);
  const response = await api.get<{ transcripts: RecoverableTranscript[] }>(
    '/api/v1/bunny/transcripts/recoverable'
  );
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to list the transcripts');
  }
  return response.data.transcripts || [];
}

/**
 * Give a video the transcript AssemblyAI already holds for it. The video is
 * imported when it is not yet. Nothing is sent for transcription.
 */
export async function recoverBunnyTranscript(
  tenantId: string,
  aaiTranscriptId: string,
  guid: string
): Promise<void> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post('/api/v1/bunny/transcripts/recover', {
    aaiTranscriptId,
    guid,
  });
  if (!response.success) {
    throw new Error(response.error || 'Failed to recover the transcript');
  }
}

/**
 * The guids of the videos Transcribe will not send anywhere: AssemblyAI
 * already holds a transcript that matches the video and no other, and the
 * video has none here yet. This mirrors the backend's own choice.
 */
export function guidsWithAvailableTranscript(
  transcripts: RecoverableTranscript[]
): Set<string> {
  const guids = new Set<string>();
  transcripts.forEach((entry) => {
    if (entry.superseded || entry.candidates.length !== 1) return;
    const candidate = entry.candidates[0];
    if (!candidate.hasTranscript) guids.add(candidate.guid.toLowerCase());
  });
  return guids;
}
