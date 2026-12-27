/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, type ReactNode } from 'react';
import SwatchIcon from '@heroicons/react/24/outline/SwatchIcon';
import SquaresPlusIcon from '@heroicons/react/24/outline/SquaresPlusIcon';
import DocumentIcon from '@heroicons/react/24/outline/DocumentIcon';
import PaintBrushIcon from '@heroicons/react/24/outline/PaintBrushIcon';
import CodeBracketIcon from '@heroicons/react/24/outline/CodeBracketIcon';
import CodeBracketSquareIcon from '@heroicons/react/24/outline/CodeBracketSquareIcon';
import ArrowsUpDownIcon from '@heroicons/react/24/outline/ArrowsUpDownIcon';
import DocumentDuplicateIcon from '@heroicons/react/24/outline/DocumentDuplicateIcon';
import { NodesContext, getCtx } from '@/stores/nodes';
import { cloneDeep } from '@/utils/helpers';
import { hasTextGenerationStore, isMainAdminStore } from '@/stores/storykeep';
import type { DesignLibraryEntry } from '@/types/tractstack';
import { PaneAddMode, type TemplatePane } from '@/types/compositorTypes';
import { useStore } from '@nanostores/react';
import { reusablePanes } from './AddPanePanel_reuse';
import { DesignLibraryStep } from './steps/DesignLibraryStep';
import { AiCreativeDesignStep } from './steps/AiCreativeDesignStep';
import { AiStandardDesignStep } from './steps/AiStandardDesignStep';
import { AiLibraryCopyStep } from './steps/AiLibraryCopyStep';
import { convertStorageToLiveTemplate } from '@/utils/compositor/designLibraryHelper';
import { CreativeInjectStep } from './steps/CreativeInjectStep';
import type { StoryFragmentNode } from '@/types/compositorTypes';
import { useRevealOnChange } from '@/hooks/useRevealOnChange';

type Step =
  | 'initial'
  | 'dashboard'
  | 'designLibrary'
  | 'library-copy'
  | 'error'
  | 'creativeInject'
  | 'ai-creative';

type InitialChoice = 'library' | 'ai' | 'blank';

// The colour of a tile: the kinds that write with a model stand apart.
type Tone = 'cyan' | 'purple' | 'pink';
const TONES: Record<Tone, { border: string; icon: string }> = {
  cyan: { border: 'hover:border-cyan-500', icon: 'bg-cyan-50 text-cyan-600' },
  purple: {
    border: 'hover:border-purple-500',
    icon: 'bg-purple-50 text-purple-600',
  },
  pink: { border: 'hover:border-pink-500', icon: 'bg-pink-50 text-pink-600' },
};
type LayoutChoice = 'standard' | 'grid' | 'creative';

interface AddPaneNewPanelProps {
  nodeId: string;
  first: boolean;
  setMode: (mode: PaneAddMode, reset: boolean) => void;
  ctx?: NodesContext;
  isStoryFragment?: boolean;
  isContextPane?: boolean;
  isSandboxMode?: boolean;
}

const AddPaneNewPanel = ({
  nodeId,
  first,
  setMode: setParentMode,
  ctx: providedCtx,
  isStoryFragment = false,
  isContextPane = false,
  isSandboxMode = false,
}: AddPaneNewPanelProps) => {
  const ctx = providedCtx || getCtx();
  const hasTextGeneration = useStore(hasTextGenerationStore);
  const isMainAdmin = useStore(isMainAdminStore);
  const isTemplate = useStore(ctx.isTemplate);
  const hasPanes = useStore(ctx.hasPanes);

  const [step, setStep] = useState<Step>('initial');
  const rootRef = useRevealOnChange<HTMLDivElement>(step);
  const [layoutChoice, setLayoutChoice] = useState<LayoutChoice>('standard');
  const [error, setError] = useState<string | null>(null);
  const [selectedLibraryEntry, setSelectedLibraryEntry] =
    useState<DesignLibraryEntry | null>(null);

  const handleInitialChoice = (
    choice: InitialChoice,
    layout?: LayoutChoice
  ) => {
    setError(null);

    if (choice === 'blank') {
      handleBlankSlate();
    } else if (choice === 'library') {
      setStep('designLibrary');
    } else if (choice === 'ai') {
      if (layout === 'creative') {
        setLayoutChoice('creative');
        setStep('ai-creative');
      } else {
        setLayoutChoice(layout || 'standard');
        setStep('dashboard');
      }
    }
  };

  const handleBack = () => {
    setError(null);
    if (step === 'dashboard' || step === 'ai-creative') {
      setStep('initial');
    } else if (
      step === 'designLibrary' ||
      step === 'error' ||
      step === 'creativeInject'
    ) {
      setStep('initial');
    } else if (step === 'library-copy') {
      setStep('designLibrary');
      setSelectedLibraryEntry(null);
    }
  };

  const handleBlankSlate = () => {
    const blankTemplate: TemplatePane = {
      id: '',
      nodeType: 'Pane',
      parentId: '',
      title: '',
      slug: '',
      isDecorative: false,
      markdown: {
        id: '',
        nodeType: 'Markdown',
        parentId: '',
        type: 'markdown',
        markdownId: '',
        defaultClasses: {},
        parentClasses: [],
        nodes: [],
      },
    };
    handleApplyTemplate(blankTemplate);
  };

  const handleApplyTemplate = async (template: any) => {
    if (!ctx) return;
    try {
      const insertTemplate = cloneDeep(template);
      const ownerId =
        isStoryFragment || isContextPane
          ? nodeId
          : ctx.getClosestNodeTypeFromId(nodeId, 'StoryFragment');
      insertTemplate.title = '';
      insertTemplate.slug = '';

      const newPaneId = ctx.addTemplatePane(
        ownerId,
        insertTemplate,
        nodeId,
        first ? 'before' : 'after'
      );

      if (!isContextPane) {
        const storyFragment = cloneDeep(
          ctx.allNodes.get().get(ownerId)
        ) as StoryFragmentNode;
        ctx.modifyNodes([{ ...storyFragment }]);
      }

      if (newPaneId) {
        const newPane = ctx.allNodes.get().get(newPaneId);
        if (newPane) {
          ctx.modifyNodes([{ ...newPane }]);
        }
      }

      ctx.notifyNode(`root`);
      setParentMode(PaneAddMode.DEFAULT, false);
    } catch (err) {
      console.error('Error inserting template:', err);
      setError(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while adding the pane.'
      );
      setStep('error');
    }
  };

  const handleDesignLibrarySelect = (entry: DesignLibraryEntry) => {
    setSelectedLibraryEntry(entry);

    if (entry.locked) {
      const liveTemplate = convertStorageToLiveTemplate(entry.template);
      handleApplyTemplate(liveTemplate);
      return;
    }

    setStep('library-copy');
  };

  // One tile of the menu: an icon, a name and a line of what it is.
  const tile = (
    key: string,
    title: string,
    text: string,
    icon: ReactNode,
    tone: Tone,
    onClick: () => void
  ) => (
    <button
      key={key}
      onClick={onClick}
      className={`flex items-start gap-3 rounded-lg border border-gray-200 bg-white p-3 text-left transition-all duration-200 hover:shadow-md ${TONES[tone].border}`}
    >
      <div className={`flex-none rounded-full p-2 ${TONES[tone].icon}`}>
        {icon}
      </div>
      <div>
        <h4 className="text-sm font-bold text-gray-800">{title}</h4>
        <p className="mt-0.5 text-xs text-gray-500">{text}</p>
      </div>
    </button>
  );

  // Everything a pane can be made from, on one level. The three that write
  // with a model need a text service; a context page has no breaks and no
  // re-use; a template has no library, re-use or code hook.
  const renderInitialStep = () => {
    const iconClass = 'h-5 w-5';
    const tiles = [
      hasTextGeneration &&
        tile(
          'standard',
          'Standard Layout',
          'One column. Say what it is for and get a draft to edit.',
          <DocumentIcon className={iconClass} />,
          'purple',
          () => handleInitialChoice('ai', 'standard')
        ),
      hasTextGeneration &&
        tile(
          'grid',
          'Two-Column Grid',
          'Two columns. Say what they are for and get a draft to edit.',
          <SquaresPlusIcon className={iconClass} />,
          'purple',
          () => handleInitialChoice('ai', 'grid')
        ),
      hasTextGeneration &&
        tile(
          'creative',
          'Creative Design',
          'A free-form section. Describe it and get a draft to edit.',
          <PaintBrushIcon className={iconClass} />,
          'pink',
          () => handleInitialChoice('ai', 'creative')
        ),
      !isTemplate &&
        tile(
          'library',
          'Design Library',
          'Ready-made and saved designs.',
          <SwatchIcon className={iconClass} />,
          'cyan',
          () => handleInitialChoice('library')
        ),
      tile(
        'paste-html',
        'Paste HTML',
        'A section of your own, with CSS if it needs any.',
        <CodeBracketSquareIcon className={iconClass} />,
        'cyan',
        () => setStep('creativeInject')
      ),
      !isTemplate &&
        tile(
          'codehook',
          'Ready-made Block',
          'Content lists, videos, products and more.',
          <CodeBracketIcon className={iconClass} />,
          'cyan',
          () => setParentMode(PaneAddMode.CODEHOOK, false)
        ),
      !isContextPane &&
        tile(
          'break',
          'Visual Break',
          'A shaped divider between two panes.',
          <ArrowsUpDownIcon className={iconClass} />,
          'cyan',
          () => setParentMode(PaneAddMode.BREAK, false)
        ),
      !isContextPane &&
        !isTemplate &&
        reusablePanes(nodeId).length > 0 &&
        tile(
          'reuse',
          'Re-use Pane',
          'A pane this site already has.',
          <DocumentDuplicateIcon className={iconClass} />,
          'cyan',
          () => setParentMode(PaneAddMode.REUSE, false)
        ),
    ];

    return (
      <div className="space-y-3 p-3">
        {!hasTextGeneration && (
          <div className="rounded-lg border-l-4 border-blue-400 bg-blue-50 p-3 shadow-sm">
            <p className="text-sm text-blue-800">
              Describe a section and get a draft to edit. This needs a key for
              Claude, ChatGPT, Gemini or AssemblyAI.{' '}
              {isMainAdmin ? (
                <a
                  href="/storykeep/advanced#api-section-claude"
                  className="font-bold underline"
                >
                  Add a key in Advanced
                </a>
              ) : (
                'Ask your main admin to add one.'
              )}
            </p>
          </div>
        )}

        {/* The welcome is for an empty page; between panes the menu is all. */}
        {!hasPanes && (
          <div className="mx-auto max-w-xl py-2 text-center">
            <h3 className="text-lg font-bold text-gray-800">
              {isContextPane
                ? 'One focused page for in-context links.'
                : "Don't publish a page. Stack your story."}
            </h3>
            <p className="text-sm text-gray-500">
              {isContextPane
                ? 'Readers open this URL from links on your Smart Tract—definitions, offers, FAQs, or anything that needs its own address without breaking the flow. Design this single pane for that job; they close the page and return to where they came from.'
                : 'A static page is a wall of text. A Smart Tract is a series of beats. Build one Pane at a time and give each one a single job. Every Pane acts as a listening device—telling you exactly when your audience leans in, and when they drift away.'}
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-4">
          {tiles}
        </div>

        <div className="flex justify-center">
          <button
            onClick={() => handleBlankSlate()}
            className="text-sm text-gray-500 underline transition-colors hover:text-gray-800"
          >
            Blank Slate
          </button>
        </div>
      </div>
    );
  };

  const renderError = () => (
    <div className="space-y-4 rounded-lg bg-red-50 p-6 text-center">
      <h4 className="text-lg font-bold text-red-800">Generation Failed</h4>
      <p className="text-sm text-red-700">{error}</p>
      <button
        onClick={handleBack}
        className="mt-2 rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-bold text-red-800 shadow-sm hover:bg-red-50"
      >
        ← Try Again
      </button>
    </div>
  );

  const renderStep = () => {
    switch (step) {
      case 'initial':
        return renderInitialStep();
      case 'dashboard':
        return (
          <AiStandardDesignStep
            layoutChoice={layoutChoice === 'grid' ? 'grid' : 'standard'}
            onBack={handleBack}
            onCreatePane={handleApplyTemplate}
            isSandboxMode={isSandboxMode}
          />
        );
      case 'designLibrary':
        return <DesignLibraryStep onSelect={handleDesignLibrarySelect} />;
      case 'library-copy':
        if (!selectedLibraryEntry) return renderInitialStep();
        return (
          <AiLibraryCopyStep
            entry={selectedLibraryEntry}
            onBack={handleBack}
            onCreatePane={handleApplyTemplate}
            isSandboxMode={isSandboxMode}
          />
        );
      case 'creativeInject':
        return (
          <CreativeInjectStep
            onBack={handleBack}
            onCreatePane={handleApplyTemplate}
          />
        );
      case 'ai-creative':
        return (
          <AiCreativeDesignStep
            onBack={handleBack}
            onSuccess={() => setParentMode(PaneAddMode.DEFAULT, true)}
            onCreatePane={handleApplyTemplate}
            isSandboxMode={isSandboxMode}
          />
        );
      case 'error':
        return renderError();
      default:
        return renderInitialStep();
    }
  };

  return (
    <div ref={rootRef} className="bg-white p-2 shadow-inner">
      <div className="group mb-2 flex w-full items-center gap-1 rounded-md bg-white p-1.5">
        {step !== 'initial' && (
          <button
            onClick={() => {
              setError(null);
              if (step === 'library-copy') {
                setStep('designLibrary');
                setSelectedLibraryEntry(null);
              } else {
                setStep('initial');
              }
            }}
            className="w-fit rounded bg-gray-100 px-3 py-1 text-sm text-gray-700 transition-colors hover:bg-gray-200"
          >
            ← All options
          </button>
        )}
        <div className="flex-none rounded px-2 py-2.5 font-action text-sm font-bold text-cyan-700 shadow-sm">
          + Add a Pane
        </div>
      </div>
      <div
        className={`rounded-md border bg-gray-50 ${step === 'initial' ? '' : 'min-h-96'}`}
      >
        {renderStep()}
      </div>
    </div>
  );
};

export default AddPaneNewPanel;
