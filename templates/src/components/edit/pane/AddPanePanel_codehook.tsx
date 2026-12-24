import { useState, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import { ulid } from 'ulid';
import CheckIcon from '@heroicons/react/20/solid/CheckIcon';
import CodeBracketIcon from '@heroicons/react/24/outline/CodeBracketIcon';
import { codehookMapStore, fullContentMapStore } from '@/stores/storykeep';
import { getCtx } from '@/stores/nodes';
import { findUniqueSlug } from '@/utils/helpers';
import { youtubeCodeHookDefaultOptions } from '@/utils/youtubeViews';
import { PaneAddMode, type TemplatePane } from '@/types/compositorTypes';

interface AddPaneCodeHookPanelProps {
  nodeId: string;
  first: boolean;
  setMode: (mode: PaneAddMode) => void;
  isStoryFragment?: boolean;
  isContextPane?: boolean;
}

const AddPaneCodeHookPanel = ({
  nodeId,
  first,
  setMode,
  isStoryFragment = false,
  isContextPane = false,
}: AddPaneCodeHookPanelProps) => {
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const $contentMap = useStore(fullContentMapStore);

  const existingSlugs = $contentMap
    .filter((item) => ['Pane', 'StoryFragment'].includes(item.type))
    .map((item) => item.slug);

  const hasStoryFragments = useMemo(() => {
    return $contentMap.some((item) => item.type === 'StoryFragment');
  }, [$contentMap]);

  const availableCodeHooks = codehookMapStore.get();

  // Filter hooks based on search query. The list itself already holds only the
  // hooks this tenant is offered (offeredCodeHooks).
  const filteredHooks = useMemo(
    () =>
      query === ''
        ? [...availableCodeHooks]
        : availableCodeHooks.filter((hook) =>
            hook.toLowerCase().includes(query.toLowerCase())
          ),
    [availableCodeHooks, query]
  );

  const isHookAvailable = (hookName: string) => {
    if (
      (hookName === 'list-content' || hookName === 'featured-article') &&
      !hasStoryFragments
    ) {
      return false;
    }
    return true;
  };

  const getDisplayName = (hookName: string) => {
    if (hookName === 'list-content' && !hasStoryFragments) {
      return `${hookName} (not yet available; no pages found)`;
    }
    return hookName;
  };

  const handleUseCodeHook = () => {
    if (!selected) return;

    // Don't proceed if selected hook is not available
    if (!isHookAvailable(selected)) return;

    const ctx = getCtx();
    const youtubeOptions = youtubeCodeHookDefaultOptions(selected);
    const template: TemplatePane = {
      id: ulid(),
      nodeType: 'Pane',
      title: selected,
      slug: findUniqueSlug(
        selected.toLowerCase().replace(/\s+/g, '-'),
        existingSlugs
      ),
      isDecorative: false,
      parentId: '',
      codeHookTarget: selected,
      isContextPane: isContextPane,
      ...(selected === 'shopify-product-grid' || selected === 'service-list'
        ? {
            codeHookPayload: {
              options: JSON.stringify({
                category: 'product|service',
                group: '',
                title: '',
                bgColor: '#f9f9f9',
              }),
            },
          }
        : {}),
      ...(youtubeOptions !== null
        ? { codeHookPayload: { options: youtubeOptions } }
        : {}),
    };
    const targetId =
      isStoryFragment || isContextPane
        ? nodeId
        : ctx.getClosestNodeTypeFromId(nodeId, 'StoryFragment');
    const newPaneId = ctx.addTemplatePane(
      targetId,
      template,
      nodeId,
      first ? 'before' : 'after'
    );
    if (newPaneId) {
      ctx.notifyNode('root');
    }
    setSelected(null);
    setQuery('');
    setMode(PaneAddMode.DEFAULT);
  };

  // The same frame as the other ways to add a pane: a header line, then a body
  // tall enough to hold the choice. Every hook is on screen as a tile, the
  // chosen one is marked, and the button below is always there, so choosing
  // moves nothing.
  return (
    <div className="bg-white p-2 shadow-inner">
      <div className="mb-2 flex w-full items-center gap-1 rounded-md bg-white p-1.5">
        <button
          onClick={() => setMode(PaneAddMode.NEW)}
          className="w-fit rounded bg-gray-100 px-3 py-1 text-sm text-gray-700 transition-colors hover:bg-gray-200"
        >
          ← All options
        </button>
        <div className="ml-4 flex-none rounded px-2 py-2.5 font-action text-sm font-bold text-cyan-700 shadow-sm">
          + Add Code Hook
        </div>
      </div>

      <div className="flex min-h-96 flex-col rounded-md border bg-gray-50 p-4">
        <input
          type="text"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search for a code hook..."
          className="w-full max-w-xl rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-cyan-500 focus:ring-cyan-500"
        />

        <div className="mt-4 flex-1">
          {filteredHooks.length === 0 ? (
            <p className="text-sm text-gray-600">Nothing found.</p>
          ) : (
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-4">
              {filteredHooks.map((hook) => {
                const isAvailable = isHookAvailable(hook);
                const isSelected = selected === hook;
                return (
                  <button
                    key={hook}
                    disabled={!isAvailable}
                    aria-pressed={isSelected}
                    onClick={() => setSelected(isSelected ? null : hook)}
                    className={`flex items-center gap-3 rounded-lg border bg-white p-3 text-left transition-all duration-200 ${
                      !isAvailable
                        ? 'cursor-not-allowed border-gray-200 opacity-50'
                        : isSelected
                          ? 'border-cyan-600 shadow-md'
                          : 'border-gray-200 hover:border-cyan-500 hover:shadow-md'
                    }`}
                  >
                    <div
                      className={`flex-none rounded-full p-2 ${
                        isSelected
                          ? 'bg-cyan-600 text-white'
                          : 'bg-cyan-50 text-cyan-600'
                      }`}
                    >
                      {isSelected ? (
                        <CheckIcon className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <CodeBracketIcon
                          className="h-5 w-5"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <span className="text-sm font-bold text-gray-800">
                      {getDisplayName(hook)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-gray-200 pt-4">
          <p className="text-sm text-gray-600">
            {selected ? (
              <>
                Selected: <span className="font-bold">{selected}</span>
              </>
            ) : (
              'Choose a code hook.'
            )}
          </p>
          <button
            onClick={handleUseCodeHook}
            disabled={!selected}
            className="rounded bg-cyan-600 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Use Selected Hook
          </button>
        </div>
      </div>
    </div>
  );
};

export default AddPaneCodeHookPanel;
