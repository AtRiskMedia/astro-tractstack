import type { FieldDefinition } from '@/types/tractstack';

// knownResources category holding one resource per Bunny video.
// It is a separate namespace from the `bunny-video` codehook id.
export const BUNNY_VIDEO_CATEGORY = 'bunny-video';

// Schema written to knownResources by the Transcripts area CONFIG step.
// Every field later video features need is defined here, up front.
export const BUNNY_VIDEO_SCHEMA: Record<string, FieldDefinition> = {
  guid: { type: 'string', optional: false },
  libraryId: { type: 'string', optional: false },
  bunnyData: { type: 'string', optional: false },
  lengthSeconds: { type: 'number', optional: true },
  thumbnailUrl: { type: 'string', optional: true },
  encodeStatus: { type: 'string', optional: true },
  mediaUrl: { type: 'string', optional: true },
  pipelineStatus: { type: 'string', optional: true },
  pipelineError: { type: 'string', optional: true },
  transcriptId: { type: 'string', optional: true },
  pageStoryFragmentId: { type: 'string', optional: true },
};

// Fields the backend owns on a bunny-video resource. The editor shows them
// read-only; the backend ignores any change to them. Only the title and the
// one-liner are editable.
export const BUNNY_VIDEO_READONLY_FIELDS: string[] =
  Object.keys(BUNNY_VIDEO_SCHEMA);

// Tooltip on every transcription control while the site has no AssemblyAI key.
export const ASSEMBLYAI_REQUIRED_TITLE =
  'AssemblyAI required: add your AssemblyAI API key in Advanced settings';

// pipelineStatus values during which the backend is still working on a video.
export const BUNNY_PIPELINE_IN_PROGRESS: string[] = [
  'uploading',
  'encoding',
  'transcribing',
];

// pipelineStatus values at which the Transcribe action is offered, while the
// video has no transcript.
export const BUNNY_PIPELINE_CAN_TRANSCRIBE: string[] = [
  'idle',
  'encoded',
  'error',
];

// Maps Bunny's VideoModel.status to the encodeStatus the backend stores.
// Kept in step with EncodeStatusFromVideoStatus in tractstack-go.
export function bunnyEncodeStatusFromVideoStatus(status: number): string {
  switch (status) {
    case 0:
      return 'uploading';
    case 4:
      return 'finished';
    case 5:
    case 6:
      return 'error';
    default:
      return 'processing';
  }
}

// Formats a length in seconds as m:ss or h:mm:ss.
export function formatVideoLength(seconds: unknown): string {
  const total = typeof seconds === 'number' ? Math.floor(seconds) : NaN;
  if (!Number.isFinite(total) || total < 0) return '-';
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const paddedSecs = String(secs).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${paddedSecs}`;
  }
  return `${minutes}:${paddedSecs}`;
}
