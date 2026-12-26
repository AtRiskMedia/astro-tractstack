import { useRef, useState, useCallback, useMemo, useEffect } from 'react';
import { madeRecorder, withMade } from '@/utils/compositor/paneMade';
import prompts from '@/constants/prompts.json';
import {
  parseAiPane,
  createDefaultShell,
} from '@/utils/compositor/aiPaneParser';
import {
  generateCopy,
  generateShell,
} from '@/utils/compositor/standardGeneration';
import { type IngestReport } from '@/utils/compositor/ingestReport';
import { PaneReview } from '@/components/edit/pane/PaneReview';
import { markdownCopyToHtml } from '@/utils/compositor/markdownCopy';
import { CopyInputStep, type CopyMode } from './CopyInputStep';
import { AiDesignStep, type AiDesignConfig } from './AiDesignStep';
import BooleanToggle from '@/components/form/BooleanToggle';
import type { TemplatePane } from '@/types/compositorTypes';

type LayoutChoice = 'standard' | 'grid';
type ColumnPresetKey = 'left' | 'right';

interface AiStandardDesignStepProps {
  layoutChoice: LayoutChoice;
  onBack: () => void;
  onCreatePane: (template: TemplatePane) => void;
  isSandboxMode?: boolean;
}

export const AiStandardDesignStep = ({
  layoutChoice,
  onBack,
  onCreatePane,
  isSandboxMode = false,
}: AiStandardDesignStepProps) => {
  const [isGenerating, setIsGenerating] = useState(false);
  // Set while a second try is running: how many things it is fixing.
  const [fixing, setFixing] = useState(0);
  // A generated pane, shown for review: nothing joins the page until Accept.
  const [pending, setPending] = useState<{
    pane: TemplatePane;
    report: IngestReport;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showColors, setShowColors] = useState(false);

  const [copyMode, setCopyMode] = useState<CopyMode>('prompt');
  const [topic, setTopic] = useState('');
  const [showAdvancedPrompts, setShowAdvancedPrompts] = useState(false);
  const [additionalNotes, setAdditionalNotes] = useState('');

  const [promptValue, setPromptValue] = useState('');
  const [copyValue, setCopyValue] = useState('');

  const [overallPrompt, setOverallPrompt] = useState('');
  const [promptValueCol1, setPromptValueCol1] = useState('');
  const [promptValueCol2, setPromptValueCol2] = useState('');
  const [col1Copy, setCol1Copy] = useState('');
  const [col2Copy, setCol2Copy] = useState('');

  // Prompts State
  const [masterShellSystem, setMasterShellSystem] = useState('');
  const [masterShellUser, setMasterShellUser] = useState('');
  const [masterCopySystem, setMasterCopySystem] = useState('');
  const [masterCopyUser, setMasterCopyUser] = useState('');
  const [masterStyleSystem, setMasterStyleSystem] = useState('');
  const [masterStyleUser, setMasterStyleUser] = useState('');

  const [aiDesignConfig, setAiDesignConfig] = useState<AiDesignConfig>({
    harmony: 'Analogous',
    baseColor: '',
    accentColor: '',
    theme: 'Light',
  });

  const [selectedPromptId, setSelectedPromptId] = useState<string>('');
  const [isAiStyling, setIsAiStyling] = useState(false);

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

  // Load Prompt Templates
  useEffect(() => {
    if (!selectedPromptId) return;

    const activeConfig = prompts.aiPromptsIndex.find(
      (p) => p.id === selectedPromptId
    );
    if (!activeConfig) return;

    const promptKey = activeConfig.prompts.copy;
    const shellKey = activeConfig.prompts.shell;
    const styleKey = activeConfig.prompts.style; // New: Load style prompt key

    const copyPromptGroup = (prompts as any)[promptKey];
    const shellPromptGroup = (prompts as any)[shellKey];
    const stylePromptGroup = (prompts as any)[styleKey];

    if (shellPromptGroup) {
      setMasterShellSystem(shellPromptGroup.system || '');
      setMasterShellUser(shellPromptGroup.user_template || '');
    }
    if (copyPromptGroup) {
      setMasterCopySystem(copyPromptGroup.system || '');
      setMasterCopyUser(copyPromptGroup.user_template || '');
    }
    if (stylePromptGroup) {
      setMasterStyleSystem(stylePromptGroup.system || '');
      setMasterStyleUser(stylePromptGroup.user_template || '');
    }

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
  const finish = (shellResult: string, copy: string | string[]) => {
    const { pane, report } = parseAiPane(shellResult, copy, 'Text Only');
    setPending({ pane: pane as TemplatePane, report });
  };

  // Gathers which model answered each generation, until the pane is accepted.
  const madeRef = useRef<ReturnType<typeof madeRecorder> | null>(null);

  const handleGenerate = useCallback(async () => {
    setError(null);
    setFixing(0);
    setIsGenerating(true);

    try {
      const activeConfig = prompts.aiPromptsIndex.find(
        (p) => p.id === selectedPromptId
      );
      if (!activeConfig) throw new Error('Selected prompt type not found.');
      // A standard design is one shell generation and one to three copy
      // generations; each is recorded with the prompt it ran.
      const made = madeRecorder('standard-design');
      madeRef.current = made;

      const layoutType = 'Text Only';
      const promptMap = prompts as any;
      const injectTopic = (text: string) =>
        text.split('{{TOPIC}}').join(topic.trim());
      const isGrid = layoutChoice === 'grid';

      // --- 1. Shell ---
      let shellResult = '';

      if (isAiStyling) {
        let designInput = `Generate a design using a **${aiDesignConfig.harmony.toLowerCase()}** color scheme with a **${aiDesignConfig.theme.toLowerCase()}** theme.`;
        if (aiDesignConfig.baseColor)
          designInput += ` Base the colors around **${aiDesignConfig.baseColor}**.`;
        if (aiDesignConfig.accentColor)
          designInput += ` Use **${aiDesignConfig.accentColor}** as an accent color.`;
        if (additionalNotes)
          designInput += ` Refine with these notes: "${additionalNotes}"`;

        shellResult = await generateShell({
          system: masterShellSystem,
          userTemplate: masterShellUser,
          values: {
            DESIGN_INPUT: designInput,
            LAYOUT_TYPE: layoutType,
            COPY_INPUT: injectTopic(overallPrompt),
          },
          grid: isGrid,
          isSandboxMode,
          onSecondTry: setFixing,
          onReply: made.generation(activeConfig.prompts.shell),
        });
      } else {
        shellResult = JSON.stringify(createDefaultShell(layoutChoice));
      }

      const designInputForCopy = isAiStyling
        ? `Using a **${aiDesignConfig.harmony.toLowerCase()}** color scheme.`
        : 'Use the provided default classes.';

      // The style prompt turns the user's own Markdown into HTML; without AI
      // styling the same Markdown is converted here.
      const styleMarkdown = (markdown: string) =>
        isAiStyling
          ? generateCopy({
              system: masterStyleSystem,
              userTemplate: masterStyleUser,
              values: { SHELL_JSON: shellResult, COPY_INPUT: markdown },
              rules: 'standard',
              isSandboxMode,
              onSecondTry: setFixing,
              onReply: made.generation(activeConfig.prompts.style),
            })
          : Promise.resolve(markdownCopyToHtml(markdown));

      // --- 2. Content ---
      if (!isGrid) {
        const html =
          copyMode === 'prompt'
            ? await generateCopy({
                system: masterCopySystem,
                userTemplate: masterCopyUser,
                values: {
                  COPY_INPUT: injectTopic(promptValue),
                  DESIGN_INPUT: designInputForCopy,
                  LAYOUT_TYPE: layoutType,
                  SHELL_JSON: shellResult,
                },
                rules: 'standard',
                isSandboxMode,
                onSecondTry: setFixing,
                onReply: made.generation(activeConfig.prompts.copy),
              })
            : await styleMarkdown(copyValue);
        finish(shellResult, html);
      } else if (copyMode === 'raw') {
        const columns: string[] = [];
        for (const markdown of [col1Copy, col2Copy]) {
          columns.push(await styleMarkdown(markdown));
        }
        finish(shellResult, columns);
      } else {
        const copyPromptDetails = promptMap[activeConfig.prompts.copy];
        const preset =
          copyPromptDetails.presets?.[activeConfig.variants[0]] ||
          copyPromptDetails.presets?.heroDefault;

        const columns: string[] = [];
        const promptsToRun = [
          { prompt: promptValueCol1, presetKey: 'left' as ColumnPresetKey },
          { prompt: promptValueCol2, presetKey: 'right' as ColumnPresetKey },
        ];
        for (const item of promptsToRun) {
          columns.push(
            await generateCopy({
              system: masterCopySystem,
              userTemplate: masterCopyUser,
              values: {
                SHELL_JSON: shellResult,
                COPY_INPUT: injectTopic(overallPrompt),
                COLUMN_PROMPT: item.prompt,
                DESIGN_INPUT: designInputForCopy,
                LAYOUT_TYPE: layoutType,
                COLUMN_EXAMPLE: preset[item.presetKey].example,
              },
              rules: 'standard',
              isSandboxMode,
              onSecondTry: setFixing,
              onReply: made.generation(activeConfig.prompts.copy),
            })
          );
        }
        finish(shellResult, columns);
      }
    } catch (err: any) {
      console.error('AI Generation Error:', err);
      setError(err.message || 'The draft could not be made.');
    } finally {
      setIsGenerating(false);
      setFixing(0);
    }
  }, [
    aiDesignConfig,
    additionalNotes,
    copyMode,
    promptValue,
    copyValue,
    col1Copy,
    col2Copy,
    overallPrompt,
    promptValueCol1,
    promptValueCol2,
    isSandboxMode,
    layoutChoice,
    selectedPromptId,
    onCreatePane,
    masterShellUser,
    masterShellSystem,
    masterCopyUser,
    masterCopySystem,
    masterStyleUser,
    masterStyleSystem,
    topic,
    isAiStyling,
  ]);

  if (isGenerating) {
    return (
      <div className="flex min-h-96 flex-col items-center justify-center space-y-4 p-6">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-cyan-600"></div>
        <p className="text-sm text-gray-600">
          {isAiStyling
            ? 'Generating Design & Content...'
            : 'Processing Content...'}
        </p>
        <p className="text-xs text-gray-500">
          {fixing > 0
            ? `Fixing ${fixing} ${fixing === 1 ? 'thing' : 'things'} in the first draft.`
            : isAiStyling
              ? 'Creating a unique layout from scratch.'
              : 'Applying standard formatting.'}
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
        hasRetainedContent={false}
        promptOptions={promptOptions}
        selectedPromptId={selectedPromptId}
        onSelectedPromptIdChange={setSelectedPromptId}
        isAiStyling={isAiStyling}
        onIsAiStylingChange={setIsAiStyling}
        showStyleToggle={true}
        masterShellSystem={masterShellSystem}
        setMasterShellSystem={setMasterShellSystem}
        masterShellUser={masterShellUser}
        setMasterShellUser={setMasterShellUser}
        masterCopySystem={masterCopySystem}
        setMasterCopySystem={setMasterCopySystem}
        masterCopyUser={masterCopyUser}
        setMasterCopyUser={setMasterCopyUser}
      >
        {/* Style config is only relevant if AI Styling is ON */}
        {isAiStyling && (
          <div className="border-t pt-4">
            <div>
              <label
                htmlFor="dashboard-notes"
                className="block text-sm font-bold text-gray-700"
              >
                Design Notes
              </label>
              <textarea
                id="dashboard-notes"
                rows={2}
                className="mt-1 block w-full rounded-md border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-cyan-500 focus:ring-cyan-500"
                placeholder="e.g. Clean, minimal, high contrast..."
                value={additionalNotes}
                onChange={(e) => setAdditionalNotes(e.target.value)}
              />
            </div>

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
          </div>
        )}
      </CopyInputStep>

      {error && (
        <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="flex justify-between border-t pt-4">
        <button
          onClick={onBack}
          className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-bold text-gray-700 shadow-sm hover:bg-gray-50"
        >
          Cancel
        </button>
        <button
          onClick={handleGenerate}
          disabled={
            copyMode === 'prompt'
              ? !promptValue.trim() && !overallPrompt.trim()
              : copyMode === 'raw'
                ? !copyValue.trim() && (!col1Copy.trim() || !col2Copy.trim())
                : false
          }
          className="rounded-md bg-cyan-600 px-6 py-2 text-sm font-bold text-white shadow-sm hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isAiStyling ? '✨ Generate Pane' : 'Create Pane'}
        </button>
      </div>
    </div>
  );
};
