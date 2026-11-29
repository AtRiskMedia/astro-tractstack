import { useEffect, useRef, useState } from 'react';
import * as tus from 'tus-js-client';
import { cancelBunnyUpload, createBunnyUpload } from '@/utils/api/bunnyConfig';
import { ASSEMBLYAI_REQUIRED_TITLE } from '@/constants/bunnyVideo';
import type { ChangeEvent } from 'react';

interface VideoUploadFormProps {
  hasAAI: boolean;
  onChanged: () => void;
}

type UploadPhase = 'idle' | 'starting' | 'uploading' | 'done' | 'error';

// Bunny's documented retry schedule for TUS uploads.
const TUS_RETRY_DELAYS = [0, 3000, 5000, 10000, 20000, 60000, 60000];

function titleFromFilename(filename: string): string {
  return filename.replace(/\.[^.]+$/, '').trim();
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function VideoUploadForm({
  hasAAI,
  onChanged,
}: VideoUploadFormProps) {
  const goBackend =
    import.meta.env.PUBLIC_GO_BACKEND || 'http://localhost:8080';

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [autoTranscribe, setAutoTranscribe] = useState(false);
  const [phase, setPhase] = useState<UploadPhase>('idle');
  const [bytesUploaded, setBytesUploaded] = useState(0);
  const [bytesTotal, setBytesTotal] = useState(0);
  const [message, setMessage] = useState('');

  const uploadRef = useRef<tus.Upload | null>(null);
  const resourceIdRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isBusy = phase === 'starting' || phase === 'uploading';

  // The upload lives only in this page: leaving it loses the upload.
  useEffect(() => {
    if (!isBusy) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isBusy]);

  const resetForm = () => {
    setFile(null);
    setTitle('');
    setAutoTranscribe(false);
    setBytesUploaded(0);
    setBytesTotal(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Removes an upload that did not finish: the backend deletes the empty Bunny
  // video, the resource and its job.
  const cleanUp = async (): Promise<boolean> => {
    const resourceId = resourceIdRef.current;
    uploadRef.current = null;
    resourceIdRef.current = null;
    if (!resourceId) return true;

    try {
      await cancelBunnyUpload(
        window.TRACTSTACK_CONFIG?.tenantId || 'default',
        resourceId
      );
      return true;
    } catch (error) {
      console.error('Failed to clean up the upload', error);
      return false;
    } finally {
      onChanged();
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] || null;
    setFile(selected);
    setMessage('');
    if (phase === 'done' || phase === 'error') setPhase('idle');
    if (selected && !title.trim()) {
      setTitle(titleFromFilename(selected.name));
    }
  };

  const handleUpload = async () => {
    if (!file || !title.trim() || isBusy) return;

    const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
    const videoTitle = title.trim();
    setPhase('starting');
    setMessage('');
    setBytesUploaded(0);
    setBytesTotal(file.size);

    let ticket;
    try {
      ticket = await createBunnyUpload(
        tenantId,
        videoTitle,
        autoTranscribe && hasAAI,
        goBackend
      );
    } catch (error) {
      console.error('Failed to start the upload', error);
      setPhase('error');
      setMessage(
        error instanceof Error
          ? `The upload could not start: ${error.message}`
          : 'The upload could not start.'
      );
      return;
    }

    resourceIdRef.current = ticket.resourceId;
    onChanged();

    // The browser sends the file straight to Bunny. There is no resume after a
    // reload, so nothing is stored for one and no earlier upload is looked up.
    const upload = new tus.Upload(file, {
      endpoint: ticket.tusEndpoint,
      retryDelays: TUS_RETRY_DELAYS,
      storeFingerprintForResuming: false,
      headers: {
        AuthorizationSignature: ticket.signature,
        AuthorizationExpire: String(ticket.expire),
        VideoId: ticket.guid,
        LibraryId: ticket.libraryId,
      },
      metadata: {
        filetype: file.type || 'video/mp4',
        title: videoTitle,
      },
      onProgress: (uploaded: number, total: number) => {
        setBytesUploaded(uploaded);
        setBytesTotal(total);
      },
      onError: (error: Error) => {
        // Reached only after the retries have run out.
        console.error('Upload failed', error);
        if (uploadRef.current !== upload) return;
        void cleanUp().then((cleaned) => {
          setPhase('error');
          setMessage(
            cleaned
              ? 'The upload did not complete, so it was removed. Check your connection and upload the file again.'
              : 'The upload did not complete. Its entry in the Imported tab will be removed automatically; you can also remove it there now.'
          );
        });
      },
      onSuccess: () => {
        if (uploadRef.current !== upload) return;
        uploadRef.current = null;
        resourceIdRef.current = null;
        setPhase('done');
        setMessage(
          autoTranscribe && hasAAI
            ? `"${videoTitle}" is uploaded. Bunny is encoding it now, and it will be transcribed when encoding finishes. Follow it in the Imported tab.`
            : `"${videoTitle}" is uploaded. Bunny is encoding it now. Follow it in the Imported tab.`
        );
        resetForm();
        onChanged();
      },
    });

    uploadRef.current = upload;
    setPhase('uploading');
    upload.start();
  };

  const handleCancel = async () => {
    const upload = uploadRef.current;
    if (!upload) return;

    // Detach first, so the aborted upload's callbacks are ignored.
    uploadRef.current = null;
    try {
      await upload.abort();
    } catch (error) {
      console.error('Failed to stop the upload', error);
    }
    uploadRef.current = upload;

    const cleaned = await cleanUp();
    setPhase('idle');
    setBytesUploaded(0);
    setMessage(
      cleaned
        ? 'Upload cancelled. Nothing was kept.'
        : 'Upload cancelled. Its entry in the Imported tab will be removed automatically; you can also remove it there now.'
    );
  };

  const percent =
    bytesTotal > 0 ? Math.floor((bytesUploaded / bytesTotal) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div>
          <label
            htmlFor="video-upload-file"
            className="block text-sm font-bold text-gray-900"
          >
            Video file (MP4)
          </label>
          <div className="mt-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isBusy}
              className="rounded-md bg-gray-100 px-4 py-2 text-sm font-bold text-gray-700 hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Choose file
            </button>
          </div>
          <input
            id="video-upload-file"
            ref={fileInputRef}
            type="file"
            accept="video/mp4"
            onChange={handleFileChange}
            disabled={isBusy}
            className="hidden"
          />
          {file && (
            <p className="mt-1 text-xs text-gray-500">
              {file.name} ({formatBytes(file.size)})
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="video-upload-title"
            className="block text-sm font-bold text-gray-900"
          >
            Title
          </label>
          <input
            id="video-upload-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={isBusy}
            placeholder="Title of the video"
            className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:border-cyan-700 focus:ring-cyan-700 disabled:opacity-50"
          />
        </div>

        <label
          className={`flex items-center gap-2 text-sm ${
            hasAAI ? 'text-gray-900' : 'cursor-not-allowed text-gray-400'
          }`}
          title={hasAAI ? undefined : ASSEMBLYAI_REQUIRED_TITLE}
        >
          <input
            type="checkbox"
            checked={autoTranscribe && hasAAI}
            onChange={(e) => setAutoTranscribe(e.target.checked)}
            disabled={isBusy || !hasAAI}
            className="h-4 w-4 rounded border-gray-300 text-cyan-600 focus:ring-cyan-500 disabled:opacity-50"
          />
          Transcribe when encoding finishes
        </label>
      </div>

      {isBusy && (
        <div className="space-y-3">
          <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            Keep this tab open until the upload completes. Closing or reloading
            it stops the upload, and the file will have to be uploaded again.
          </div>
          <div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-gray-200">
              <div
                className="h-3 rounded-full bg-cyan-600 transition-all"
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-gray-600">
              {phase === 'starting'
                ? 'Preparing the upload...'
                : `${percent}% (${formatBytes(bytesUploaded)} of ${formatBytes(bytesTotal)})`}
            </p>
          </div>
        </div>
      )}

      {message && (
        <div
          className={`rounded-md p-4 text-sm ${
            phase === 'error'
              ? 'bg-red-50 text-red-700'
              : phase === 'done'
                ? 'bg-green-50 text-green-800'
                : 'bg-gray-50 text-gray-700'
          }`}
        >
          {message}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button
          onClick={handleUpload}
          disabled={!file || !title.trim() || isBusy}
          className="inline-flex items-center rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-offset-2 disabled:opacity-50"
        >
          {isBusy ? 'Uploading...' : 'Upload'}
        </button>
        {phase === 'uploading' && (
          <button
            onClick={handleCancel}
            className="inline-flex items-center rounded-md bg-white px-4 py-2 text-sm font-bold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
