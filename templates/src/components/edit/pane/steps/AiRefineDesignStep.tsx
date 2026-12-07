import { useState } from 'react';
import { useRevealOnChange } from '@/hooks/useRevealOnChange';
import SparklesIcon from '@heroicons/react/24/outline/SparklesIcon';
import CheckIcon from '@heroicons/react/24/outline/CheckIcon';
import XMarkIcon from '@heroicons/react/24/outline/XMarkIcon';
import ArrowPathRoundedSquareIcon from '@heroicons/react/24/outline/ArrowPathRoundedSquareIcon';
import prompts from '@/constants/prompts.json';
import { htmlToHtmlAst, cleanHtml } from '@/utils/compositor/htmlAst';
import { callAaiAPI } from '@/utils/compositor/aiGeneration';
import { sandboxTokenStore } from '@/stores/storykeep';
import type { TemplatePane } from '@/types/compositorTypes';

interface AiRefineDesignStepProps {
  onBack: () => void;
  onSuccess: () => void;
  onUpdatePane: (template: TemplatePane) => void;
  isSandboxMode?: boolean;
  initialHtml: string;
  initialCss: string;
}

export const AiRefineDesignStep = ({
  onBack,
  onSuccess,
  onUpdatePane,
  isSandboxMode = false,
  initialHtml,
  initialCss,
}: AiRefineDesignStepProps) => {
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [reviewMode, setReviewMode] = useState(false);
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [pendingTemplate, setPendingTemplate] = useState<TemplatePane | null>(
    null
  );

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      setError('Please enter a refinement request.');
      return;
    }

    setIsGenerating(true);
    setError(null);

    try {
      const promptConfig = prompts.aiPaneCreativeRefinePrompt;
      const systemPrompt = promptConfig.system;
      let userPrompt = promptConfig.user_template;

      userPrompt = userPrompt.replace('{{DESIGN_NOTES}}', prompt);
      userPrompt = userPrompt.replace('{{CSS_INPUT}}', initialCss);
      userPrompt = userPrompt.replace('{{HTML_INPUT}}', cleanHtml(initialHtml));

      // 1. Get RAW output from AI
      const resultHtml = await callAaiAPI({
        prompt: userPrompt,
        context: systemPrompt,
        expectJson: false,
        isSandboxMode,
        temperature: 0.5,
        maxTokens: 8000,
      });

      // 2. Generate AST immediately
      const htmlAst = await htmlToHtmlAst(resultHtml, '');

      // 3. Construct the candidate TemplatePane
      const candidateTemplate: TemplatePane = {
        id: '',
        nodeType: 'Pane',
        parentId: '',
        title: 'Refined Pane',
        slug: '',
        isDecorative: false,
        htmlAst,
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

      const tenantId =
        (window as any).TRACTSTACK_CONFIG?.tenantId ||
        import.meta.env.PUBLIC_TENANTID ||
        'default';

      const goBackend =
        import.meta.env.PUBLIC_GO_BACKEND || 'http://localhost:8080';

      // 4. Send AST to backend to get SAFE/Sanitized HTML for preview
      // Only the /sandbox editor sets a sandbox token; it has no session, so its
      // previews go through the sandbox proxy, as callAaiAPI does.
      const sandboxToken = sandboxTokenStore.get();
      const previewBody = {
        id: 'temp-refine-preview',
        title: 'Refine Preview',
        tree: htmlAst.tree,
        simulateFrontend: true,
      };
      const response = sandboxToken
        ? await fetch(`/api/sandbox`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Tenant-ID': tenantId,
              'X-Sandbox-Token': sandboxToken,
            },
            credentials: 'include',
            body: JSON.stringify({
              action: 'ast-preview',
              payload: previewBody,
            }),
          })
        : await fetch(`${goBackend}/api/v1/fragments/ast-preview`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Tenant-ID': tenantId,
            },
            credentials: 'include',
            body: JSON.stringify(previewBody),
          });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(
          text || `Preview generation failed: ${response.status}`
        );
      }

      const safeHtml = await response.text();

      // 5. Store SAFE HTML for display and valid Template for acceptance
      setPendingTemplate(candidateTemplate);
      setPreviewHtml(safeHtml);
      setReviewMode(true);
    } catch (err: any) {
      console.error('Refine Generation Error:', err);
      setError(err.message || 'Failed to refine design.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleAccept = () => {
    if (pendingTemplate) {
      onUpdatePane(pendingTemplate);
      onSuccess();
    }
  };

  const handleCancel = () => {
    setReviewMode(false);
    setPendingTemplate(null);
    setPreviewHtml('');
    onBack();
  };

  const handleRedo = () => {
    setReviewMode(false);
    setPendingTemplate(null);
    setPreviewHtml('');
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
            AI is refactoring your component.
          </p>
        </div>
      </div>
    );
  }

  if (reviewMode && previewHtml) {
    return (
      <div ref={viewRef} className="relative flex h-full flex-col">
        <div className="absolute right-4 top-4 z-50 flex gap-2">
          <button
            onClick={handleCancel}
            className="rounded-full border border-gray-200 bg-white p-2 text-red-500 shadow-md transition-colors hover:bg-gray-100"
            title="Cancel"
          >
            <XMarkIcon className="h-6 w-6" />
          </button>
          <button
            onClick={handleRedo}
            className="rounded-full border border-gray-200 bg-white p-2 text-blue-500 shadow-md transition-colors hover:bg-gray-100"
            title="Redo with same prompt"
          >
            <ArrowPathRoundedSquareIcon className="h-6 w-6" />
          </button>
          <button
            onClick={handleAccept}
            className="rounded-full border border-green-600 bg-green-500 p-2 text-white shadow-md transition-colors hover:bg-green-600"
            title="Accept"
          >
            <CheckIcon className="h-6 w-6" />
          </button>
        </div>

        <style
          dangerouslySetInnerHTML={{
            __html: pendingTemplate?.htmlAst?.css || '',
          }}
        />
        <div
          className="w-full flex-1 overflow-y-auto rounded-md border bg-gray-50 p-4"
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
