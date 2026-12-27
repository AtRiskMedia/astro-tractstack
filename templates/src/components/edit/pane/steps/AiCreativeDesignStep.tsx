import { useRef, useState } from 'react';
import { madeRecorder, withMade } from '@/utils/compositor/paneMade';
import { useRevealOnChange } from '@/hooks/useRevealOnChange';
import SparklesIcon from '@heroicons/react/24/outline/SparklesIcon';
import { getCtx } from '@/stores/nodes';
import { lookNotes, lookOf } from '@/utils/press/look';
import prompts from '@/constants/prompts.json';
import type { TemplatePane } from '@/types/compositorTypes';
import { callLLM, generateChecked } from '@/utils/compositor/aiGeneration';
import {
  buildPrompt,
  promptRules,
  withFaults,
} from '@/utils/compositor/aiPrompts';
import {
  creativeTemplate,
  ingestCreativeReply,
} from '@/utils/compositor/creativeIngest';
import type { IngestReport } from '@/utils/compositor/ingestReport';
import { IngestWarnings } from '@/components/edit/pane/IngestWarnings';
import { ReviewActions } from '@/components/edit/pane/PaneReview';
import BooleanToggle from '@/components/form/BooleanToggle';
import { AiDesignStep, type AiDesignConfig } from './AiDesignStep';
import { scopedPaneCss } from '@/utils/compositor/scopeCss';

interface AiCreativeDesignStepProps {
  onBack: () => void;
  onSuccess: () => void;
  onCreatePane: (template: TemplatePane) => void;
  isSandboxMode?: boolean;
  initialTopic?: string;
}

export const AiCreativeDesignStep = ({
  onBack,
  onSuccess,
  onCreatePane,
  isSandboxMode = false,
  initialTopic = '',
}: AiCreativeDesignStepProps) => {
  const [topic, setTopic] = useState(initialTopic);
  const [designNotes, setDesignNotes] = useState('');
  const [showColors, setShowColors] = useState(false);
  // The look of the page the section is for, when it was drafted in one.
  const [look] = useState(() => {
    const ctx = getCtx();
    return lookOf(ctx.allNodes.get().get(ctx.rootNodeId.get()) as any);
  });
  const [inLook, setInLook] = useState(look !== null);
  const [aiDesignConfig, setAiDesignConfig] = useState<AiDesignConfig>({
    harmony: 'Analogous',
    baseColor: '',
    accentColor: '',
    theme: 'Light',
  });

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customTemplate, setCustomTemplate] = useState(
    prompts.aiPaneCreativePrompt.user_template
  );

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
    if (!topic.trim()) {
      setError('Please enter a topic.');
      return;
    }

    setIsGenerating(true);
    setFixing(0);
    setError(null);

    try {
      let colorContext = '';
      if (showColors) {
        colorContext = `Generate a design using a **${aiDesignConfig.harmony.toLowerCase()}** color scheme with a **${aiDesignConfig.theme.toLowerCase()}** theme.`;
        if (aiDesignConfig.baseColor)
          colorContext += ` Base the colors around **${aiDesignConfig.baseColor}**.`;
        if (aiDesignConfig.accentColor)
          colorContext += ` Use **${aiDesignConfig.accentColor}** as an accent color.`;
      }

      const combinedNotes = [
        designNotes || (inLook ? '' : 'Clean, modern, high contrast.'),
        inLook && look ? lookNotes(look) : '',
        colorContext,
      ]
        .filter(Boolean)
        .join(' ');

      // The rules are the system message and are always sent. Only the request
      // can be edited (the Master Prompt Template).
      const prompt = buildPrompt(
        'aiPaneCreativePrompt',
        { TOPIC: topic, DESIGN_NOTES: combinedNotes },
        showAdvanced ? { template: customTemplate } : {}
      );

      // What answered, for the record of what made the pane.
      const made = madeRecorder('creative-design');
      const onReply = made.generation('aiPaneCreativePrompt');
      madeRef.current = made;

      const { result, report: ingestReport } = await generateChecked({
        call: (faults) =>
          callLLM({
            system: prompt.system,
            user: withFaults(prompt.user, faults),
            isSandboxMode,
            maxTokens: 20000,
            onReply,
          }),
        ingest: async (reply) => {
          const ingested = await ingestCreativeReply(reply, 'preview-temp');
          return { result: ingested, report: ingested.report };
        },
        onSecondTry: setFixing,
      });

      setPendingTemplate(
        creativeTemplate(result.htmlAst, `Creative: ${topic.slice(0, 20)}`)
      );
      setPreviewHtml(result.previewHtml);
      setReport(ingestReport);
      setReviewMode(true);
    } catch (err: any) {
      console.error('Creative Generation Error:', err);
      setError(err.message || 'Failed to generate design.');
    } finally {
      setIsGenerating(false);
      setFixing(0);
    }
  };

  const handleAccept = () => {
    if (pendingTemplate) {
      // The pane carries the record of what made it: the step, the model, the
      // release, now, and what the report listed as lost.
      onCreatePane(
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
          <p className="font-bold text-gray-900">Writing your draft...</p>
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
      'review-design'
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
          className={`site-fonts w-full flex-1 overflow-y-auto rounded-md border bg-gray-50 font-main ${reviewCss.className}`}
          dangerouslySetInnerHTML={{ __html: previewHtml }}
        />
      </div>
    );
  }

  return (
    <div ref={viewRef} className="space-y-6 p-4">
      <div className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-pink-50">
          <SparklesIcon className="h-6 w-6 text-pink-600" aria-hidden="true" />
        </div>
        <h3 className="mt-2 text-lg font-bold text-gray-900">
          Creative Design
        </h3>
        <p className="text-sm text-gray-500">
          Describe the section you want and get a draft to edit.
        </p>
      </div>

      <div className="space-y-4">
        {!showAdvanced && (
          <>
            <div>
              <label className="block text-sm font-bold text-gray-700">
                Topic / Content Brief
              </label>
              <textarea
                rows={6}
                className="mt-1 block w-full rounded-md border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-pink-500 focus:ring-pink-500"
                placeholder="e.g. A pricing table for a SaaS product..."
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                disabled={isGenerating}
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-gray-700">
                Design Notes (Optional)
              </label>
              <textarea
                rows={3}
                className="mt-1 block w-full rounded-md border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-pink-500 focus:ring-pink-500"
                placeholder="e.g. Dark mode, use rounded cards, neon accents..."
                value={designNotes}
                onChange={(e) => setDesignNotes(e.target.value)}
                disabled={isGenerating}
              />
            </div>

            {look && (
              <div className="my-4 flex items-center">
                <BooleanToggle
                  label="In this page's look"
                  value={inLook}
                  onChange={setInLook}
                  size="sm"
                />
              </div>
            )}

            <div className="my-4 flex items-center">
              <BooleanToggle
                label="Customize Colors"
                value={showColors}
                onChange={setShowColors}
                size="sm"
              />
            </div>

            {showColors && (
              <div className="rounded-lg border border-gray-100 bg-gray-50 p-4">
                <AiDesignStep
                  designConfig={aiDesignConfig}
                  onDesignConfigChange={setAiDesignConfig}
                />
              </div>
            )}
          </>
        )}

        <div className="my-4 flex items-center border-t border-gray-100 pt-4">
          <BooleanToggle
            label="Advanced: Edit Full Prompt"
            value={showAdvanced}
            onChange={setShowAdvanced}
            size="sm"
          />
        </div>

        {showAdvanced && (
          <div className="rounded-md border border-yellow-200 bg-yellow-50 p-4">
            <label className="mb-2 block text-sm font-bold text-gray-800">
              Master Prompt Template
            </label>
            <p className="mb-3 text-xs text-gray-600">
              This is the request sent with your inputs. Leave{' '}
              <code className="bg-gray-100 px-1 font-mono font-bold">
                {`{{TOPIC}}`}
              </code>{' '}
              and{' '}
              <code className="bg-gray-100 px-1 font-mono font-bold">
                {`{{DESIGN_NOTES}}`}
              </code>{' '}
              as-is; they will be replaced by your inputs (which are hidden
              while this mode is active).
            </p>
            <textarea
              rows={12}
              className="block w-full rounded-md border-gray-300 p-2 font-mono text-xs shadow-sm focus:border-pink-500 focus:ring-pink-500"
              value={customTemplate}
              onChange={(e) => setCustomTemplate(e.target.value)}
            />
            <details className="mt-3">
              <summary className="cursor-pointer text-xs font-bold text-gray-700">
                Rules that are always sent (read only)
              </summary>
              <p className="mt-2 text-xs text-gray-600">
                These keep the pane editable and servable. They are sent with
                every request and cannot be changed here.
              </p>
              <pre className="mt-2 whitespace-pre-wrap rounded-md bg-white p-2 font-mono text-xs text-gray-700">
                {promptRules('creative')}
              </pre>
            </details>
          </div>
        )}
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
          disabled={isGenerating || !topic.trim()}
          className="flex items-center gap-2 rounded-md bg-pink-600 px-6 py-2 text-sm font-bold text-white shadow-sm hover:bg-pink-700 disabled:opacity-50"
        >
          <SparklesIcon className="h-4 w-4" />
          Generate
        </button>
      </div>
    </div>
  );
};
