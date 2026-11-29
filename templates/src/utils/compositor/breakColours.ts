import { tailwindToHex } from '@/utils/compositor/tailwindColors';
import { SvgBreaks } from '@/constants/shapes';

export interface BreakColours {
  // The break pane's own background.
  bgColour: string;
  // The fill of the break's shape.
  svgFill: string;
}

// The colours of a visual break, from the backgrounds of the panes above and
// below it. A pane with no background counts as white. A flipped shape swaps
// the two; when both neighbours share a colour the shape is drawn in black.
export function computeBreakColours(
  aboveColour: string | undefined | null,
  belowColour: string | undefined | null,
  variant: string
): BreakColours {
  const above = aboveColour || 'white';
  const below = belowColour || 'white';
  const isFlipped = SvgBreaks[`kCz${variant}`]?.flipped || false;
  return {
    bgColour: tailwindToHex(isFlipped ? above : below, null),
    svgFill: tailwindToHex(
      isFlipped ? below : above === below ? 'black' : above,
      null
    ),
  };
}
