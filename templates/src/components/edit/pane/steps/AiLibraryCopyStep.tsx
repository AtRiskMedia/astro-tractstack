import { useRef, useState, useMemo, useEffect } from 'react';
import {
  madeRecorder,
  madeWithoutModel,
  withMade,
} from '@/utils/compositor/paneMade';
import { cloneDeep } from '@/utils/helpers';
import prompts from '@/constants/prompts.json';
import {
  convertStorageToLiveTemplate,
  convertTemplateToAIShell,
} from '@/utils/compositor/designLibraryHelper';
import { parseAiPane, parseAiCopyHtml } from '@/utils/compositor/aiPaneParser';
import { generateCopy } from '@/utils/compositor/standardGeneration';
import { type IngestReport } from '@/utils/compositor/ingestReport';
import { PaneReview } from '@/components/edit/pane/PaneReview';
import { CopyInputStep, type CopyMode } from './CopyInputStep';
import type { DesignLibraryEntry } from '@/types/tractstack';
import type { TemplatePane } from '@/types/compositorTypes';

interface AiLibraryCopyStepProps {
  entry: DesignLibraryEntry;
  onBack: () => void;
  onCreatePane: (template: TemplatePane) => void;
  isSandboxMode?: boolean;
}

type ColumnPresetKey = 'left' | 'right';

export const AiLibraryCopyStep = ({
  entry,
  onBack,
  onCreatePane,
  isSandboxMode = false,
}: AiLibraryCopyStepProps) => {
  const [isGenerating, setIsGenerating] = useState(false);
  // Set while a second try is running: how many things it is fixing.
  const [fixing, setFixing] = useState(0);
  // A generated pane, shown for review: nothing joins the page until Accept.
  const [pending, setPending] = useState<{
    pane: TemplatePane;
    report: IngestReport;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [copyMode, setCopyMode] = useState<CopyMode>(
    entry.retain ? 'original' : 'prompt'
  );

  const [topic, setTopic] = useState('');
  const [promptValue, setPromptValue] = useState('');
  const [copyValue, setCopyValue] = useState('');

  const [overallPrompt, setOverallPrompt] = useState('');
  const [promptValueCol1, setPromptValueCol1] = useState('');
  const [promptValueCol2, setPromptValueCol2] = useState('');
  const [col1Copy, setCol1Copy] = useState('');
  const [col2Copy, setCol2Copy] = useState('');

  const [showAdvancedPrompts, setShowAdvancedPrompts] = useState(false);
  const [selectedPromptId, setSelectedPromptId] = useState('');
  const [isAiStyling, setIsAiStyling] = useState(false);

  const liveTemplate = useMemo(() => {
    return convertStorageToLiveTemplate(entry.template);
  }, [entry]);

  const isGrid = !!liveTemplate.gridLayout;
  const layoutChoice = isGrid ? 'grid' : 'standard';

  const promptOptions = useMemo(() => {
    return prompts.aiPromptsIndex
      .filter((p) => p.layout === layoutChoice)
      .map((p) => ({ label: p.label, value: p.id }));
  }, [layoutChoice]);

  useEffect(() => {
    if (promptOptions.length > 0) {
      const currentValid = promptOptions.find(
        (p) => p.value === selectedPromptId
      );
      if (!currentValid) {
        setSelectedPromptId(promptOptions[0].value);
      }
    }
  }, [promptOptions, selectedPromptId]);

  useEffect(() => {
    if (!selectedPromptId) return;

    const activeConfig = prompts.aiPromptsIndex.find(
      (p) => p.id === selectedPromptId
    );
    if (!activeConfig) return;

    const promptKey = activeConfig.prompts.copy;
    const copyPromptGroup = (prompts as any)[promptKey];
    if (!copyPromptGroup) return;

    const variant = activeConfig.variants
      ? activeConfig.variants[0]
      : 'default';

    if (layoutChoice === 'standard') {
      const baseText = copyPromptGroup[variant] || '';
      setPromptValue(baseText);
    } else if (layoutChoice === 'grid') {
      const preset = copyPromptGroup.presets?.[variant];
      if (preset) {
        setOverallPrompt(preset.default || '');
        setPromptValueCol1(preset.left?.prompt || '');
        setPromptValueCol2(preset.right?.prompt || '');
      }
    }
  }, [selectedPromptId, layoutChoice]);

  // Holds a finished pane for review, with what could not be kept of it.
  const finish = (pane: TemplatePane, report: IngestReport) => {
    setPending({ pane, report });
  };

  // Gathers which model answered, until the pane is accepted.
  const madeRef = useRef<ReturnType<typeof madeRecorder> | null>(null);

  const handleGenerate = async () => {
    setError(null);
    setFixing(0);
    setIsGenerating(true);

    try {
      if (copyMode === 'original') {
        onCreatePane(withMade(liveTemplate, madeWithoutModel('library-copy')));
        return;
      }

      const shellResult = convertTemplateToAIShell(liveTemplate);
      const layoutType = 'Text Only';

      const activeConfig = prompts.aiPromptsIndex.find(
        (p) => p.id === selectedPromptId
      );
      if (!activeConfig) throw new Error('Selected prompt type not found.');

      const injectTopic = (text: string) =>
        text.split('{{TOPIC}}').join(topic.trim());

      // The design is the container: the model writes copy, and the rules it
      // is given (and the parser) keep classes off headings, paragraphs and lists.
      // Library copy has prompts of its own, whose examples carry no such class.
      const copyPromptKey = isGrid
        ? 'aiPaneLibraryCopyPrompt_2cols'
        : 'aiPaneLibraryCopyPrompt';
      const copyPromptDetails = (prompts as any)[copyPromptKey];
      // Which model answered each generation, for the record of what made the
      // pane.
      const made = madeRecorder('library-copy');
      madeRef.current = made;
      const writeCopy = (values: Record<string, string>) =>
        generateCopy({
          onReply: made.generation(copyPromptKey),
          system: copyPromptDetails.system || '',
          userTemplate: copyPromptDetails.user_template,
          values: { SHELL_JSON: shellResult, ...values },
          rules: 'container',
          isSandboxMode,
          maxTokens: 2000,
          onSecondTry: setFixing,
        });

      if (isGrid && liveTemplate.gridLayout) {
        if (copyMode === 'raw') {
          const nodes = liveTemplate.gridLayout.nodes;
          if (nodes && nodes[0]) nodes[0].markdownBody = col1Copy;
          if (nodes && nodes[1]) nodes[1].markdownBody = col2Copy;
          onCreatePane(
            withMade(liveTemplate, madeWithoutModel('library-copy'))
          );
          return;
        }

        if (copyMode === 'prompt') {
          const preset =
            copyPromptDetails.presets?.[activeConfig.variants[0]] ||
            copyPromptDetails.presets?.heroDefault;

          const copyResults: string[] = [];
          const promptsToRun = [
            { prompt: promptValueCol1, presetKey: 'left' as ColumnPresetKey },
            { prompt: promptValueCol2, presetKey: 'right' as ColumnPresetKey },
          ];
          for (const item of promptsToRun) {
            copyResults.push(
              await writeCopy({
                COPY_INPUT: injectTopic(overallPrompt),
                COLUMN_PROMPT: item.prompt,
                COLUMN_EXAMPLE: preset[item.presetKey].example,
              })
            );
          }

          const { pane, report } = parseAiPane(
            shellResult,
            copyResults,
            layoutType,
            { container: {} }
          );
          finish(pane as TemplatePane, report);
          return;
        }
      }

      if (!isGrid && liveTemplate.markdown) {
        if (copyMode === 'raw') {
          liveTemplate.markdown.markdownBody = copyValue;
          onCreatePane(
            withMade(liveTemplate, madeWithoutModel('library-copy'))
          );
          return;
        }

        if (copyMode === 'prompt') {
          if (!shellResult || shellResult === '{}') {
            throw new Error(
              'Could not generate a valid AI shell from this design.'
            );
          }

          const copyResult = await writeCopy({
            COPY_INPUT: injectTopic(promptValue),
          });

          const { nodes, report } = parseAiCopyHtml(
            copyResult,
            liveTemplate.markdown.id,
            { container: liveTemplate.markdown.defaultClasses || {} }
          );
          const finalPane = cloneDeep(liveTemplate);
          if (finalPane.markdown) {
            finalPane.markdown.nodes = nodes;
          }
          finish(finalPane, report);
          return;
        }
      }

      throw new Error(
        'Template configuration mismatch. Please try a different design.'
      );
    } catch (err: any) {
      console.error('Library Generation Error:', err);
      setError(err.message || 'Failed to generate content for this design.');
    } finally {
      setIsGenerating(false);
      setFixing(0);
    }
  };

  if (isGenerating) {
    return (
      <div className="flex min-h-96 flex-col items-center justify-center space-y-4 p-6">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-cyan-600"></div>
        <p className="text-sm text-gray-600">Writing Content...</p>
        <p className="text-xs text-gray-500">
          {fixing > 0
            ? `Fixing ${fixing} ${fixing === 1 ? 'thing' : 'things'} in the first draft.`
            : 'Adapting the design to your text.'}
        </p>
      </div>
    );
  }

  if (pending) {
    return (
      <PaneReview
        template={pending.pane}
        report={pending.report}
        onCancel={onBack}
        onBack={() => setPending(null)}
        onAccept={() =>
          onCreatePane(
            madeRef.current
              ? withMade(pending.pane, madeRef.current.record(pending.report))
              : pending.pane
          )
        }
      />
    );
  }

  return (
    <div className="space-y-6 p-4">
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <h3 className="font-bold text-gray-800">Customize Design</h3>
          <p className="text-xs text-gray-500">
            Selected: <span className="font-bold">{entry.title}</span>
          </p>
        </div>
        <button
          onClick={onBack}
          className="text-xs text-gray-500 hover:text-gray-700"
        >
          Change Design
        </button>
      </div>

      <CopyInputStep
        layoutChoice={layoutChoice}
        copyMode={copyMode}
        onCopyModeChange={setCopyMode}
        topic={topic}
        onTopicChange={setTopic}
        showAdvancedPrompts={showAdvancedPrompts}
        onShowAdvancedPromptsChange={setShowAdvancedPrompts}
        promptValue={promptValue}
        onPromptValueChange={setPromptValue}
        copyValue={copyValue}
        onCopyValueChange={setCopyValue}
        overallPrompt={overallPrompt}
        onOverallPromptChange={setOverallPrompt}
        promptValueCol1={promptValueCol1}
        onPromptValueCol1Change={setPromptValueCol1}
        promptValueCol2={promptValueCol2}
        onPromptValueCol2Change={setPromptValueCol2}
        col1Copy={col1Copy}
        onCol1CopyChange={setCol1Copy}
        col2Copy={col2Copy}
        onCol2CopyChange={setCol2Copy}
        hasRetainedContent={entry.retain}
        showStyleToggle={false}
        promptOptions={promptOptions}
        selectedPromptId={selectedPromptId}
        onSelectedPromptIdChange={setSelectedPromptId}
        isAiStyling={isAiStyling}
        onIsAiStylingChange={setIsAiStyling}
      />

      {error && (
        <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="mt-4 flex justify-end border-t pt-4">
        <button
          onClick={handleGenerate}
          disabled={
            copyMode === 'prompt'
              ? isGrid
                ? !promptValueCol1.trim() &&
                  !promptValueCol2.trim() &&
                  !overallPrompt.trim()
                : !promptValue.trim()
              : copyMode === 'raw'
                ? isGrid
                  ? !col1Copy.trim() || !col2Copy.trim()
                  : !copyValue.trim()
                : false
          }
          className="rounded-md bg-cyan-600 px-6 py-2 text-sm font-bold text-white shadow-sm hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {copyMode === 'original'
            ? 'Use Original Content'
            : '✨ Generate Pane'}
        </button>
      </div>
    </div>
  );
};
