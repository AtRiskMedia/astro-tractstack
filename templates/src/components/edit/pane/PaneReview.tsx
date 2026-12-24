import { useMemo, useState } from 'react';
import CheckIcon from '@heroicons/react/24/outline/CheckIcon';
import XMarkIcon from '@heroicons/react/24/outline/XMarkIcon';
import ArrowPathRoundedSquareIcon from '@heroicons/react/24/outline/ArrowPathRoundedSquareIcon';
import { NodesContext } from '@/stores/nodes';
import { createEmptyStorykeep } from '@/utils/compositor/nodesHelper';
import {
  PaneSnapshotGenerator,
  type SnapshotData,
} from '@/components/compositor/preview/PaneSnapshotGenerator';
import {
  PanesPreviewGenerator,
  type PanePreviewRequest,
  type PaneFragmentResult,
} from '@/components/compositor/preview/PanesPreviewGenerator';
import { IngestWarnings } from '@/components/edit/pane/IngestWarnings';
import type { IngestReport } from '@/utils/compositor/ingestReport';
import type { TemplatePane } from '@/types/compositorTypes';

interface ReviewActionsProps {
  // Leaves the step: nothing is kept.
  onCancel: () => void;
  // Back to the form the request was written on, with everything in it as it
  // was, to change it or send it again.
  onBack: () => void;
  // Uses what was generated.
  onAccept: () => void;
  acceptTitle?: string;
}

// The three choices every generated result is shown with, in every step.
export const ReviewActions = ({
  onCancel,
  onBack,
  onAccept,
  acceptTitle = 'Accept',
}: ReviewActionsProps) => (
  <div className="absolute right-4 top-4 z-50 flex gap-2">
    <button
      onClick={onCancel}
      className="rounded-full border border-gray-200 bg-white p-2 text-red-500 shadow-md transition-colors hover:bg-gray-100"
      title="Cancel"
    >
      <XMarkIcon className="h-6 w-6" />
    </button>
    <button
      onClick={onBack}
      className="rounded-full border border-gray-200 bg-white p-2 text-blue-500 shadow-md transition-colors hover:bg-gray-100"
      title="Back to the prompt"
    >
      <ArrowPathRoundedSquareIcon className="h-6 w-6" />
    </button>
    <button
      onClick={onAccept}
      className="rounded-full border border-green-600 bg-green-500 p-2 text-white shadow-md transition-colors hover:bg-green-600"
      title={acceptTitle}
    >
      <CheckIcon className="h-6 w-6" />
    </button>
  </div>
);

interface PaneReviewProps extends ReviewActionsProps {
  // The generated pane, not yet in the page.
  template?: TemplatePane;
  // Or, where the result is a change to a pane that is in the page: that pane
  // as it would become, built aside from the page.
  preview?: PanePreviewRequest;
  // What ingest could not keep, when there is anything.
  report: IngestReport | null;
}

// A generated standard pane, shown before it is used: a picture of it as the
// page will draw it, what could not be kept, and the three choices. Nothing is
// added to the page until Accept.
export const PaneReview = ({
  template,
  preview,
  report,
  onCancel,
  onBack,
  onAccept,
  acceptTitle,
}: PaneReviewProps) => {
  const [fragment, setFragment] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<SnapshotData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const previewId = preview?.id || template?.id || 'pane-review';
  const request = useMemo((): PanePreviewRequest[] => {
    if (preview) return [preview];
    if (!template) return [];
    const ctx = new NodesContext();
    ctx.isTemplate.set(true);
    ctx.addNode(createEmptyStorykeep('tmp'));
    ctx.addTemplatePane('tmp', template);
    return [{ id: previewId, ctx }];
  }, [template, preview, previewId]);

  const handleFragment = (results: PaneFragmentResult[]) => {
    const result = results[0];
    if (result?.htmlString) setFragment(result.htmlString);
    else setError(result?.error || 'The preview could not be drawn.');
  };

  return (
    <div className="relative flex min-h-96 flex-col p-4">
      <ReviewActions
        onCancel={onCancel}
        onBack={onBack}
        onAccept={onAccept}
        acceptTitle={acceptTitle}
      />

      <IngestWarnings report={report} className="mb-3 mr-40" />

      <div className="w-full flex-1 overflow-hidden rounded-md border bg-gray-50">
        {!snapshot && !error && (
          <div className="h-64 w-full animate-pulse bg-gray-200" />
        )}
        {error && (
          <p className="p-6 text-sm text-gray-600">
            {error} You can still accept the pane or go back to the prompt.
          </p>
        )}
        {!fragment && !error && request.length > 0 && (
          <PanesPreviewGenerator
            requests={request}
            onComplete={handleFragment}
            onError={setError}
          />
        )}
        {fragment && !snapshot && !error && (
          <PaneSnapshotGenerator
            id={previewId}
            htmlString={fragment}
            outputWidth={1500}
            onComplete={(_id, data) => setSnapshot(data)}
            onError={(_id, message) => setError(message)}
          />
        )}
        {snapshot && (
          <img
            src={snapshot.imageData}
            alt="The generated pane"
            className="block w-full"
          />
        )}
      </div>
    </div>
  );
};

export default PaneReview;
