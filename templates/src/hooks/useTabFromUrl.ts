import { useEffect } from 'react';
import type { WritableAtom } from 'nanostores';

// Opens the tab a link names (?tab=services), once. The name is then taken out of the
// address, so a reload keeps the tab the person went on to.
export function useTabFromUrl(store: WritableAtom<string>, tabIds: string[]) {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (!tab) return;
    if (tabIds.includes(tab)) store.set(tab);
    params.delete('tab');
    const query = params.toString();
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
    );
  }, []);
}
