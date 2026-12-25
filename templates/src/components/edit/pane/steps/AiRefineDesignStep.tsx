import { useRef, useState } from 'react';
import { madeRecorder, withMade } from '@/utils/compositor/paneMade';
import { useRevealOnChange } from '@/hooks/useRevealOnChange';
import SparklesIcon from '@heroicons/react/24/outline/SparklesIcon';
import { cleanHtml, restoreAssetIdentity } from '@/utils/compositor/htmlAst';
import { callLLM, generateChecked } from '@/utils/compositor/aiGeneration';
import { buildPrompt, withFaults } from '@/utils/compositor/aiPrompts';
import {
  creativeTemplate,
  ingestRefinedHtml,
} from '@/utils/compositor/creativeIngest';
import type { IngestReport } from '@/utils/compositor/ingestReport';
import { IngestWarnings } from '@/components/edit/pane/IngestWarnings';
import { ReviewActions } from '@/components/edit/pane/PaneReview';
import type {
  CreativePanePayload,
  TemplatePane,
} from '@/types/compositorTypes';
import { scopedPaneCss } from '@/utils/compositor/scopeCss';

interface AiRefineDesignStepProps {
  onBack: () => void;
  onSuccess: () => void;
  onUpdatePane: (template: TemplatePane) => void;
  isSandboxMode?: boolean;
  initialHtml: string;
  initialCss: string;
  // The pane as it is now. Each image that keeps its place in the refined pane
  // keeps the file, artpack image or unsaved upload it had.
  previous?: CreativePanePayload;
}

export const AiRefineDesignStep = ({
  onBack,
  onSuccess,
  onUpdatePane,
  isSandboxMode = false,
  initialHtml,
  initialCss,
  previous,
}: AiRefineDesignStepProps) => {
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  // Set while a second try is running: how many things it is fixing.
  const [fixing, setFixing] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [reviewMode, setReviewMode] = useState(false);
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [report, setReport] = useState<IngestReport | null>(null);
  // Gathers which model answered, until the pane is accepted.
  const madeRef = useRef<ReturnType<typeof madeRecorder> | null>(null);
  const [pendingTemplate, setPendingTemplate] = useState<TemplatePane | null>(
    null
  );

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      setError('Please enter a refinement request.');
      return;
    }

    setIsGenerating(true);
    setFixing(0);
    setError(null);

    try {
      const built = buildPrompt('aiPaneCreativeRefinePrompt', {
        DESIGN_NOTES: prompt,
        CSS_INPUT: initialCss,
        HTML_INPUT: cleanHtml(initialHtml),
      });

      // What answered, for the record of what made the pane.
      const made = madeRecorder('re-style');
      const onReply = made.generation('aiPaneCreativeRefinePrompt');
      madeRef.current = made;

      const { result, report: ingestReport } = await generateChecked({
        call: (faults) =>
          callLLM({
            system: built.system,
            user: withFaults(built.user, faults),
            isSandboxMode,
            // The reply is the whole pane again, as a new design's is.
            maxTokens: 20000,
            onReply,
          }),
        ingest: async (reply) => {
          const ingested = await ingestRefinedHtml(
            reply,
            initialCss,
            'temp-refine-preview',
            previous
          );
          return { result: ingested, report: ingested.report };
        },
        onSecondTry: setFixing,
      });

      // The model is shown the pane without its upload identities; give each
      // image that kept its place the identity it had.
      const htmlAst = restoreAssetIdentity(result.htmlAst, previous);

      setPendingTemplate(creativeTemplate(htmlAst, 'Refined Pane'));
      setPreviewHtml(result.previewHtml);
      setReport(ingestReport);
      setReviewMode(true);
    } catch (err: any) {
      console.error('Refine Generation Error:', err);
      setError(err.message || 'Failed to refine design.');
    } finally {
      setIsGenerating(false);
      setFixing(0);
    }
  };

  const handleAccept = () => {
    if (pendingTemplate) {
      // The record goes with the template; the store adds it to the front of
      // the pane's history (applyShellToPane).
      onUpdatePane(
        madeRef.current
          ? withMade(
              pendingTemplate,
              madeRef.current.record(report ?? undefined)
            )
          : pendingTemplate
      );
      onSuccess();
    }
  };

  const handleCancel = () => {
    setReviewMode(false);
    setPendingTemplate(null);
    setPreviewHtml('');
    setReport(null);
    onBack();
  };

  const handleRedo = () => {
    setReviewMode(false);
    setPendingTemplate(null);
    setPreviewHtml('');
    setReport(null);
  };

  // The form, the wait and the preview replace one another.
  const viewRef = useRevealOnChange<HTMLDivElement>(
    `${isGenerating}:${reviewMode && !!previewHtml}`
  );

  if (isGenerating) {
    return (
      <div
        ref={viewRef}
        className="flex min-h-96 flex-col items-center justify-center space-y-4 p-8"
      >
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-cyan-600"></div>
        <div className="text-center">
          <p className="font-bold text-gray-900">
            {reviewMode ? 'Compiling Design...' : 'Refining Design...'}
          </p>
          <p className="mt-1 text-sm text-gray-500">
            {fixing > 0
              ? `Fixing ${fixing} ${fixing === 1 ? 'thing' : 'things'} in the first draft.`
              : 'AI is refactoring your component.'}
          </p>
        </div>
      </div>
    );
  }

  if (reviewMode && previewHtml) {
    // The preview shares the document with every pane on the canvas, so its CSS
    // is kept to the preview's own box.
    const reviewCss = scopedPaneCss(
      pendingTemplate?.htmlAst?.css || '',
      'review-restyle'
    );
    return (
      <div ref={viewRef} className="relative flex h-full flex-col">
        <ReviewActions
          onCancel={handleCancel}
          onBack={handleRedo}
          onAccept={handleAccept}
        />

        <IngestWarnings report={report} className="mb-3 mr-40" />

        <style dangerouslySetInnerHTML={{ __html: reviewCss.css }} />
        <div
          className={`w-full flex-1 overflow-y-auto rounded-md border bg-gray-50 p-4 ${reviewCss.className}`}
          dangerouslySetInnerHTML={{ __html: previewHtml }}
        />
      </div>
    );
  }

  return (
    <div ref={viewRef} className="space-y-6 p-4">
      <div className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-purple-50">
          <SparklesIcon
            className="h-6 w-6 text-purple-600"
            aria-hidden="true"
          />
        </div>
        <h3 className="mt-2 text-lg font-bold text-gray-900">Refine Design</h3>
        <p className="text-sm text-gray-500">
          Modify the existing design using AI instructions.
        </p>
      </div>

      <div>
        <label className="block text-sm font-bold text-gray-700">
          Refinement Instructions
        </label>
        <textarea
          rows={6}
          className="mt-1 block w-full rounded-md border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-purple-500 focus:ring-purple-500"
          placeholder="e.g. Change the background to dark blue, make the title larger, and switch the button color to yellow."
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          disabled={isGenerating}
        />
      </div>

      {error && (
        <div className="rounded-md bg-red-50 p-3">
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      <div className="flex justify-between border-t border-gray-100 pt-4">
        <button
          onClick={onBack}
          disabled={isGenerating}
          className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-bold text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          onClick={handleGenerate}
          disabled={isGenerating || !prompt.trim()}
          className="flex items-center gap-2 rounded-md bg-purple-600 px-6 py-2 text-sm font-bold text-white shadow-sm hover:bg-purple-700 disabled:opacity-50"
        >
          <SparklesIcon className="h-4 w-4" />
          Refine
        </button>
      </div>
    </div>
  );
};
