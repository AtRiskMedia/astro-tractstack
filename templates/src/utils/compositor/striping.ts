import { computeBreakColours } from '@/utils/compositor/breakColours';

// The page meta key of striping. Present means striping is on.
export const STRIPING_META_KEY = 'striping';

// The two colours of a striped page, in order.
export type StripePair = [string, string];

// What the striping rule needs to know about one pane of a page.
export interface StripePaneInput {
  id: string;
  // A pane whose background node is a visual break.
  isBreak?: boolean;
  // The pane's own stored bgColour, when it has one.
  ownColour?: string;
  // A break's shape, without its collection.
  breakVariant?: string;
}

// What striping gives one pane. A pane's own colour, and a break's own fill,
// are drawn over these, so they show only where the pane has none.
export interface PaneStripe {
  // The background the pane's place gives it.
  background: string;
  // A break's shape colour.
  fill?: string;
}

// Reads the value of the `striping` meta key: {colours: [first, second]}.
// Anything else is no striping.
export function parseStriping(value: unknown): StripePair | null {
  if (!value || typeof value !== 'object') return null;
  const colours = (value as { colours?: unknown }).colours;
  if (!Array.isArray(colours) || colours.length !== 2) return null;
  const [first, second] = colours;
  if (typeof first !== 'string' || typeof second !== 'string') return null;
  if (!first || !second) return null;
  return [first, second];
}

// The one rule of striping: what each pane of a page shows, from the page's
// panes in order and its two colours.
//
// Every pane that is not a break takes the colours in turn by its place among
// such panes, starting with the first colour. A pane with its own colour
// still takes up its place, so giving or clearing one pane's colour changes
// no other pane. A break takes its colours from the nearest pane above it and
// the nearest pane below it that are not breaks, each at the colour it
// shows; a missing neighbour counts as white, as for any break.
//
// With no pair nothing is striped and the result is empty.
export function computeStriping(
  panes: StripePaneInput[],
  pair: StripePair | null | undefined
): Record<string, PaneStripe> {
  const result: Record<string, PaneStripe> = {};
  if (!pair) return result;

  // The colour each pane that is not a break shows.
  const shown: (string | undefined)[] = [];
  let place = 0;
  panes.forEach((pane, index) => {
    if (pane.isBreak) return;
    const stripe = pair[place % 2];
    place += 1;
    result[pane.id] = { background: stripe };
    shown[index] = pane.ownColour || stripe;
  });

  panes.forEach((pane, index) => {
    if (!pane.isBreak) return;
    let above: string | undefined;
    for (let i = index - 1; i >= 0 && above === undefined; i--) {
      if (!panes[i].isBreak) above = shown[i];
    }
    let below: string | undefined;
    for (let i = index + 1; i < panes.length && below === undefined; i++) {
      if (!panes[i].isBreak) below = shown[i];
    }
    const { bgColour, svgFill } = computeBreakColours(
      above,
      below,
      pane.breakVariant || ''
    );
    result[pane.id] = { background: bgColour, fill: svgFill };
  });

  return result;
}
