import { useState } from 'react';
import { useStore } from '@nanostores/react';
import ExclamationTriangleIcon from '@heroicons/react/24/outline/ExclamationTriangleIcon';
import { getCtx } from '@/stores/nodes';
import { brandConfigStore, fullContentMapStore } from '@/stores/storykeep';
import ColorPickerCombo from '@/components/fields/ColorPickerCombo';
import { tailwindToHex } from '@/utils/compositor/tailwindColors';
import { CONTRAST_AA, getContrastRatio } from '@/utils/compositor/contrast';
import {
  computeStriping,
  parseStriping,
  STRIPING_META_KEY,
  type StripePair,
} from '@/utils/compositor/striping';
import {
  StoryFragmentMode,
  type PaneNode,
  type StoryFragmentNode,
} from '@/types/compositorTypes';
import type { FullContentMapItem } from '@/types/tractstack';

interface StoryFragmentStripingPanelProps {
  nodeId: string;
  setMode: (mode: StoryFragmentMode) => void;
}

// The colours a page starts with when striping is turned on.
const DEFAULT_PAIR: StripePair = ['#ffffff', '#f8fafc'];

const HEX = /^#[0-9a-f]{6}$/i;

// Striping: the page's two colours. Panes take them in turn where they have
// no colour of their own; nothing is written into a pane.
const StoryFragmentStripingPanel = ({
  nodeId,
  setMode,
}: StoryFragmentStripingPanelProps) => {
  const ctx = getCtx();
  // Any change to the page or its panes shows here at once.
  const allNodes = useStore(ctx.allNodes);
  const contentMap = useStore(fullContentMapStore) as FullContentMapItem[];
  const brandColors = brandConfigStore.get()?.BRAND_COLOURS || '';

  // The shared panes ticked for the next Reset.
  const [ticked, setTicked] = useState<string[]>([]);

  const page = allNodes.get(nodeId) as StoryFragmentNode | undefined;
  if (!page) return null;

  const pair = parseStriping(page.meta?.[STRIPING_META_KEY]);
  const paneIds = page.paneIds || [];
  const paneTitle = (id: string) =>
    (allNodes.get(id) as PaneNode | undefined)?.title || id;

  // A pane placed on another page too (Re-use Pane) is the same pane there.
  const sharedPaneIds = paneIds.filter((id) =>
    contentMap.some(
      (item) =>
        item.type === 'StoryFragment' &&
        item.id !== nodeId &&
        (item.panes || []).includes(id)
    )
  );
  const ownColourIds = ctx.getPanesWithOwnColour(nodeId);
  const resettableIds = ownColourIds.filter(
    (id) => !sharedPaneIds.includes(id) || ticked.includes(id)
  );
  const sharedWithColour = ownColourIds.filter((id) =>
    sharedPaneIds.includes(id)
  );

  // The panes whose text does not read on the colour they show.
  const inputs = ctx.getStripeInputs(nodeId);
  const stripes = computeStriping(inputs, pair);
  const lowContrast = !pair
    ? []
    : inputs
        .filter((input) => !input.isBreak)
        .map((input) => {
          const shown = tailwindToHex(
            input.ownColour || stripes[input.id]?.background || '',
            brandColors
          );
          if (!HEX.test(shown)) return null;
          const failing = ctx.getPaneTextColours(input.id).filter((colour) => {
            const hex = tailwindToHex(colour, brandColors);
            return HEX.test(hex) && getContrastRatio(hex, shown) < CONTRAST_AA;
          });
          return failing.length > 0 ? { id: input.id, failing } : null;
        })
        .filter((entry): entry is { id: string; failing: string[] } => !!entry);

  const setPair = (next: StripePair | null) =>
    ctx.setPageMeta(nodeId, STRIPING_META_KEY, next ? { colours: next } : null);

  const handleColour = (index: 0 | 1, colour: string) => {
    if (!pair || !colour) return;
    const next: StripePair = [pair[0], pair[1]];
    next[index] = colour;
    setPair(next);
  };

  const handleReset = () => {
    ctx.resetPaneColours(resettableIds);
    setTicked([]);
  };

  const toggleTick = (id: string) =>
    setTicked((current) =>
      current.includes(id)
        ? current.filter((entry) => entry !== id)
        : [...current, id]
    );

  return (
    <div className="group mb-4 w-full rounded-b-md bg-white px-1.5 py-6">
      <div className="space-y-4 px-3.5">
        <div className="flex justify-between">
          <h3 className="text-lg font-bold">Striping</h3>
          <button
            onClick={() => setMode(StoryFragmentMode.DEFAULT)}
            className="text-myblue hover:text-black"
          >
            ← Close Panel
          </button>
        </div>

        <p className="max-w-3xl text-sm text-gray-600">
          A striped page has two colours. Each section takes them in turn, and
          each visual break takes its colours from the sections above and below
          it. Moving, adding or deleting a section keeps the page striped. A
          section with a colour of its own keeps it.
        </p>

        <label className="flex items-center gap-2 text-base">
          <input
            type="checkbox"
            checked={!!pair}
            onChange={(event) =>
              setPair(event.target.checked ? DEFAULT_PAIR : null)
            }
            className="h-4 w-4 rounded border-gray-300 text-cyan-600 focus:ring-cyan-600"
          />
          <span className="font-bold">Stripe this page</span>
        </label>

        {pair && (
          <>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <div className="text-base">First colour:</div>
                <ColorPickerCombo
                  title=""
                  defaultColor={tailwindToHex(pair[0], brandColors)}
                  onColorChange={(colour) => handleColour(0, colour)}
                />
              </div>
              <div className="flex items-center gap-2">
                <div className="text-base">Second colour:</div>
                <ColorPickerCombo
                  title=""
                  defaultColor={tailwindToHex(pair[1], brandColors)}
                  onColorChange={(colour) => handleColour(1, colour)}
                />
              </div>
            </div>

            <div className="rounded-md border border-gray-200 p-3">
              <p className="text-sm text-gray-700">
                {ownColourIds.length === 0
                  ? 'Every section follows the stripes.'
                  : `${ownColourIds.length} ${ownColourIds.length === 1 ? 'section keeps' : 'sections keep'} a colour of their own and ${ownColourIds.length === 1 ? 'does' : 'do'} not follow the stripes.`}
              </p>
              {sharedWithColour.length > 0 && (
                <div className="mt-2 text-sm text-gray-700">
                  <p className="font-bold">
                    Also on another page. Clearing one of these changes it there
                    too, so they are left out unless ticked:
                  </p>
                  <ul className="mt-2 space-y-1">
                    {sharedWithColour.map((id) => (
                      <li key={id}>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={ticked.includes(id)}
                            onChange={() => toggleTick(id)}
                            className="h-4 w-4 rounded border-gray-300 text-cyan-600 focus:ring-cyan-600"
                          />
                          <span>{paneTitle(id)}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <button
                type="button"
                onClick={handleReset}
                disabled={resettableIds.length === 0}
                className="mt-2 h-9 rounded bg-cyan-700 px-3 text-base text-white shadow-sm transition-colors hover:bg-cyan-800 focus:bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Reset pane colours
              </button>
            </div>

            {lowContrast.length > 0 && (
              <div className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
                <p className="flex items-center gap-2 font-bold">
                  <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0" />
                  Text that may be hard to read on its colour:
                </p>
                <ul className="mt-2 list-disc pl-5">
                  {lowContrast.map((entry) => (
                    <li key={entry.id}>
                      {paneTitle(entry.id)} ({entry.failing.join(', ')})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default StoryFragmentStripingPanel;
