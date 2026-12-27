import { useRef, useState } from 'react';
import { madeRecorder, withMade } from '@/utils/compositor/paneMade';
import { useRevealOnChange } from '@/hooks/useRevealOnChange';
import SparklesIcon from '@heroicons/react/24/outline/SparklesIcon';
import { cleanHtml, restoreAssetIdentity } from '@/utils/compositor/htmlAst';
import { callLLM, generateChecked } from '@/utils/compositor/aiGeneration';
import { buildPrompt, withFaults } from '@/utils/compositor/aiPrompts';
import {
  changeNotes,
  draftMessages,
  withAsked,
  withAttributes,
} from '@/utils/press/make';
import type { PressBrief } from '@/utils/press/api';
import {
  creativeTemplate,
  ingestCreativeReply,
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
  // A section of a first draft: what it was made from.
  brief?: PressBrief;
}

const CHANGES: [string, string][] = [
  ['Shorter', 'Make it shorter: keep the point and cut the rest.'],
  ['Bolder', 'Make it bolder: larger type, stronger contrast, fewer things.'],
  [
    'Plainer',
    'Make it plainer: calmer type and less decoration. Keep the words.',
  ],
  [
    'Another layout',
    'Lay it out another way. Keep the words, pictures and links as they are.',
  ],
];
const AGAIN = 'Start again';

// A section drafted from nothing has its pictures in the brief's order, and gets back the
// ones the pane has, in the same order.
function withPicturesOf(
  fresh: CreativePanePayload,
  previous: CreativePanePayload | undefined
): CreativePanePayload {
  const had: { attrs: Record<string, string>; record: any }[] = [];
  if (previous) {
    withAttributes(previous, 'img', (attrs) => {
      had.push({ attrs: { ...attrs }, record: null });
    });
    Object.values(previous.editableElements)
      .filter((record) => record.tagName === 'img')
      .forEach((record, index) => {
        if (had[index]) had[index].record = record;
      });
  }
  const next = withAttributes(fresh, 'img', (attrs, index) => {
    const old = had[index]?.attrs;
    if (!old) return;
    for (const name of ['src', 'srcset', 'alt', 'data-file-id']) {
      if (old[name]) attrs[name] = old[name];
    }
  });
  Object.values(next.editableElements)
    .filter((record) => record.tagName === 'img')
    .forEach((record, index) => {
      const old = had[index]?.record;
      if (!old) return;
      record.src = old.src;
      record.srcSet = old.srcSet;
      record.fileId = old.fileId;
      record.base64Data = old.base64Data;
    });
  return next;
}

export const AiRefineDesignStep = ({
  onBack,
  onSuccess,
  onUpdatePane,
  isSandboxMode = false,
  initialHtml,
  initialCss,
  previous,
  brief,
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

  // What was asked last, kept with the pane once it is accepted.
  const askedRef = useRef('');

  const handleGenerate = async (asked = prompt) => {
    const again = brief !== undefined && asked === AGAIN;
    askedRef.current = asked;
    if (!asked.trim()) {
      setError('Please enter a refinement request.');
      return;
    }

    setIsGenerating(true);
    setFixing(0);
    setError(null);

    try {
      const built = again
        ? draftMessages(brief)
        : buildPrompt('aiPaneCreativeRefinePrompt', {
            DESIGN_NOTES: brief ? changeNotes(brief, asked) : asked,
            CSS_INPUT: initialCss,
            HTML_INPUT: cleanHtml(initialHtml),
          });

      // What answered, for the record of what made the pane.
      const made = madeRecorder(brief ? 'change-section' : 're-style');
      const onReply = made.generation(
        again ? 'aiPaneCreativePrompt' : 'aiPaneCreativeRefinePrompt'
      );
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
          const ingested = again
            ? await ingestCreativeReply(reply, 'temp-refine-preview')
            : await ingestRefinedHtml(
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
      const htmlAst = again
        ? withPicturesOf(result.htmlAst, previous)
        : restoreAssetIdentity(result.htmlAst, previous);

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
      const template = madeRef.current
        ? withMade(pendingTemplate, madeRef.current.record(report ?? undefined))
        : pendingTemplate;
      onUpdatePane(
        brief
          ? {
              ...template,
              meta: {
                ...template.meta,
                brief: withAsked(brief, askedRef.current),
              },
            }
          : template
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
              : 'This may take a few moments.'}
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
          className={`site-fonts w-full flex-1 overflow-y-auto rounded-md border bg-gray-50 p-4 font-main ${reviewCss.className}`}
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
        <h3 className="mt-2 text-lg font-bold text-gray-900">
          {brief ? 'What should change?' : 'Refine Design'}
        </h3>
        <p className="text-sm text-gray-500">
          {brief
            ? 'You see the new version first. Nothing changes until you keep it.'
            : 'Say what to change and get a new draft to review.'}
        </p>
      </div>

      {brief && (
        <div className="flex flex-wrap justify-center gap-2">
          {[...CHANGES, [AGAIN, AGAIN]].map(([name, asked]) => (
            <button
              key={name}
              type="button"
              onClick={() => void handleGenerate(asked)}
              disabled={isGenerating}
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-bold text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-50"
            >
              {name}
            </button>
          ))}
        </div>
      )}

      <div>
        <label className="block text-sm font-bold text-gray-700">
          {brief ? 'Or say it yourself' : 'Refinement Instructions'}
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
          onClick={() => void handleGenerate()}
          disabled={isGenerating || !prompt.trim()}
          className="flex items-center gap-2 rounded-md bg-purple-600 px-6 py-2 text-sm font-bold text-white shadow-sm hover:bg-purple-700 disabled:opacity-50"
        >
          <SparklesIcon className="h-4 w-4" />
          {brief ? 'Change It' : 'Refine'}
        </button>
      </div>
    </div>
  );
};
