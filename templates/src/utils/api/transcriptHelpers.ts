import { TractStackAPI } from '../api';
import type { ResourceConfig } from '@/types/tractstack';

// One stored word: [text, startMs, endMs, confidence]. A word's global index
// is its position in the whole transcript.
export type TranscriptWord = [string, number, number, number];

// A sentence or paragraph: [firstWord, lastWord, startMs, endMs], with global
// word indices (inclusive).
export type TranscriptSegment = [number, number, number, number];

export interface WordRange {
  startWord: number;
  endWord: number;
}

// Corrections laid over a transcript. wordOverrides is keyed by global word
// index.
export interface TranscriptEditsData {
  wordOverrides: Record<string, string>;
  excluded: WordRange[];
}

export interface TranscriptEdits {
  data: TranscriptEditsData;
  version: number;
}

export interface Transcript {
  id: string;
  resourceId: string;
  bunnyGuid: string;
  languageCode: string;
  speechModel: string;
  audioDurationMs: number;
  wordCount: number;
  chunkSize: number;
  chunkCount: number;
  sentences: TranscriptSegment[];
  paragraphs: TranscriptSegment[];
  edits: TranscriptEdits;
}

export interface TranscriptWordChunk {
  chunkIndex: number;
  firstWord: number;
  words: TranscriptWord[];
}

// A selection inside a moment. `type` is a span type id (constants/spanTypes).
export interface MomentSpan {
  type: string;
  startWord: number;
  endWord: number;
}

export interface ResolvedMomentSpan extends MomentSpan {
  startMs: number;
  endMs: number;
  // Corrected text, words joined by single spaces.
  text: string;
}

export interface ResolvedMoment {
  id: string;
  label: string;
  startMs: number;
  endMs: number;
  startWord: number;
  endWord: number;
  position: number;
  // The required span types the moment lacks.
  // Raised by every update. An update sends the version it was built from.
  version: number;
  missingSpanTypes: string[];
  spans: ResolvedMomentSpan[];
  // Corrected text from the moment's start to its stop, paragraphs separated
  // by blank lines.
  text: string;
}

export interface MomentInput {
  label: string;
  startWord: number;
  endWord: number;
  spans: MomentSpan[];
}

export type SaveEditsResult =
  | { conflict: false; version: number }
  // The save was refused as stale; `edits` is what the server holds now.
  | { conflict: true; edits: TranscriptEdits };

export type UpdateMomentResult =
  | { conflict: false; moment: ResolvedMoment }
  // The update was refused as stale; `moment` is what the server holds now.
  | { conflict: true; moment: ResolvedMoment };

// A moment request the server refused or that failed. `status` is the HTTP
// status when the server answered: 404 for a moment deleted elsewhere.
export class MomentRequestError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'MomentRequestError';
    this.status = status;
  }
}

// The backend reads at most this many word chunks per call.
export const TRANSCRIPT_MAX_CHUNKS_PER_READ = 10;

const VERSION_CONFLICT = 'version_conflict';

const getApi = () => {
  return new TractStackAPI(
    typeof window !== 'undefined'
      ? (window as any).TRACTSTACK_CONFIG?.tenantId || 'default'
      : 'default'
  );
};

const spanTypesQuery = (
  allowedSpanTypes?: string[],
  requiredSpanTypes?: string[]
): string => {
  const params = new URLSearchParams();
  if (allowedSpanTypes && allowedSpanTypes.length > 0) {
    params.set('allowedSpanTypes', allowedSpanTypes.join(','));
  }
  if (requiredSpanTypes && requiredSpanTypes.length > 0) {
    params.set('requiredSpanTypes', requiredSpanTypes.join(','));
  }
  const query = params.toString();
  return query ? `?${query}` : '';
};

export const transcriptHelpers = {
  // Loads one bunny-video resource, with its guid, libraryId and transcriptId.
  getVideoResource: async (resourceId: string): Promise<ResourceConfig> => {
    const api = getApi();
    const response = await api.post<{ resources: ResourceConfig[] }>(
      '/api/v1/nodes/resources',
      { resourceIds: [resourceId] }
    );
    if (!response.success || !response.data) {
      throw new Error(response.error || 'Failed to load the video');
    }
    const resource = (response.data.resources || [])[0];
    if (!resource) {
      throw new Error('The video was not found');
    }
    return resource;
  },

  getTranscript: async (transcriptId: string): Promise<Transcript> => {
    const api = getApi();
    const response = await api.get<Transcript>(
      `/api/v1/transcripts/${transcriptId}`
    );
    if (!response.success || !response.data) {
      throw new Error(response.error || 'Failed to load the transcript');
    }
    return response.data;
  },

  // Word chunks fromChunk..toChunk (inclusive), at most
  // TRANSCRIPT_MAX_CHUNKS_PER_READ per call.
  getWords: async (
    transcriptId: string,
    fromChunk: number,
    toChunk: number
  ): Promise<TranscriptWordChunk[]> => {
    const api = getApi();
    const response = await api.get<{ chunks: TranscriptWordChunk[] }>(
      `/api/v1/transcripts/${transcriptId}/words?fromChunk=${fromChunk}&toChunk=${toChunk}`
    );
    if (!response.success || !response.data) {
      throw new Error(response.error || 'Failed to load the transcript words');
    }
    return response.data.chunks || [];
  },

  // Saves the corrections. A stale version is not an error: it comes back as a
  // conflict carrying the server's edits. The API client drops the HTTP
  // status, so the conflict is recognised by the body's `error`.
  saveEdits: async (
    transcriptId: string,
    data: TranscriptEditsData,
    version: number
  ): Promise<SaveEditsResult> => {
    const api = getApi();
    const response = await api.put(
      `/api/v1/transcripts/${transcriptId}/edits`,
      { data, version }
    );
    if (!response.success) {
      const serverEdits = response.data as TranscriptEdits | undefined;
      if (response.error === VERSION_CONFLICT && serverEdits) {
        return { conflict: true, edits: serverEdits };
      }
      throw new Error(response.error || 'Failed to save the corrections');
    }
    const saved = response.data as { version: number };
    return { conflict: false, version: saved.version };
  },

  // Corrected text of the whole transcript, or of a range of words.
  getText: async (
    transcriptId: string,
    format: 'plain' | 'prompt',
    range?: WordRange
  ): Promise<string> => {
    const api = getApi();
    const params = new URLSearchParams({ format });
    if (range) {
      params.set('startWord', String(range.startWord));
      params.set('endWord', String(range.endWord));
    }
    const response = await api.get<{ text: string }>(
      `/api/v1/transcripts/${transcriptId}/text?${params.toString()}`
    );
    if (!response.success || !response.data) {
      throw new Error(response.error || 'Failed to load the transcript text');
    }
    return response.data.text || '';
  },

  // Every moment of the transcript, in position order.
  getMoments: async (
    transcriptId: string,
    allowedSpanTypes?: string[],
    requiredSpanTypes?: string[]
  ): Promise<ResolvedMoment[]> => {
    const api = getApi();
    const response = await api.get<{ moments: ResolvedMoment[] }>(
      `/api/v1/transcripts/${transcriptId}/moments${spanTypesQuery(allowedSpanTypes, requiredSpanTypes)}`
    );
    if (!response.success || !response.data) {
      throw new Error(response.error || 'Failed to load the moments');
    }
    return response.data.moments || [];
  },

  createMoment: async (
    transcriptId: string,
    moment: MomentInput
  ): Promise<ResolvedMoment> => {
    const api = getApi();
    const response = await api.post<ResolvedMoment>(
      `/api/v1/transcripts/${transcriptId}/moments`,
      moment
    );
    if (!response.success || !response.data) {
      throw new MomentRequestError(
        response.error || 'Failed to create the moment',
        response.status
      );
    }
    return response.data;
  },

  // `ids` lists every moment of the transcript once, in the new order.
  reorderMoments: async (
    transcriptId: string,
    ids: string[]
  ): Promise<void> => {
    const api = getApi();
    const response = await api.put(
      `/api/v1/transcripts/${transcriptId}/moments/order`,
      { ids }
    );
    if (!response.success) {
      throw new MomentRequestError(
        response.error || 'Failed to reorder the moments',
        response.status
      );
    }
  },

  // Updates a moment built from `version`. A stale version is not an error:
  // it comes back as a conflict carrying the server's moment (recognised by
  // the body's `error`, as saveEdits does).
  updateMoment: async (
    momentId: string,
    moment: MomentInput,
    version: number
  ): Promise<UpdateMomentResult> => {
    const api = getApi();
    const response = await api.put<ResolvedMoment>(
      `/api/v1/transcript-moments/${momentId}`,
      { ...moment, version }
    );
    if (!response.success || !response.data) {
      if (response.error === VERSION_CONFLICT && response.data) {
        return { conflict: true, moment: response.data };
      }
      throw new MomentRequestError(
        response.error || 'Failed to save the moment',
        response.status
      );
    }
    return { conflict: false, moment: response.data };
  },

  deleteMoment: async (momentId: string): Promise<void> => {
    const api = getApi();
    const response = await api.request(
      `/api/v1/transcript-moments/${momentId}`,
      { method: 'DELETE' }
    );
    if (!response.success) {
      throw new MomentRequestError(
        response.error || 'Failed to delete the moment',
        response.status
      );
    }
  },
};
