import { useEffect, useRef } from 'react';
import { revealStart } from '@/utils/compositor/domHelpers';

// For a panel whose view a click swaps (a step, a page of results): the new
// view starts at the panel's top, so that is brought on screen when it is
// not. Put the returned ref on the root of each view; `key` names the view.
// Inside the add-pane panel (data-add-pane), the panel's own top (its Cancel
// row) is what comes on screen.
export function useRevealOnChange<T extends HTMLElement>(key: unknown) {
  const ref = useRef<T>(null);
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    const view = ref.current;
    revealStart(view?.closest<HTMLElement>('[data-add-pane]') || view || null);
  }, [key]);
  return ref;
}
