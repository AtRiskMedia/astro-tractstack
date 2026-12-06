// The pure half of the unsaved-work guard (hooks/useUnsavedGuard.ts): which
// link clicks it asks about, and the one registry every guarded component
// shares. No DOM types, so it also runs outside a browser.

export const DEFAULT_UNSAVED_MESSAGE =
  'You have unsaved changes. Are you sure you want to leave?';

// What the guard needs to know about one click on a link.
export interface LinkClickFacts {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  // Another handler already took the click (the editor selecting a link).
  defaultPrevented: boolean;
  // The link's resolved address, or empty when it has none.
  href: string | null;
  target: string;
  hasDownload: boolean;
  // The link carries data-astro-reload.
  isReload: boolean;
  // The page's address now.
  currentHref: string;
}

// True for a click the ClientRouter turns into an in-document navigation: the
// same conditions as its own click listener (astro/components/ClientRouter.astro)
// and the same-page hash case of its router. Every other click is a full page
// load, a new tab or no navigation, and is left to the browser.
export function shouldGuardLinkClick(click: LinkClickFacts): boolean {
  if (click.defaultPrevented) return false;
  if (click.button !== 0) return false;
  if (click.metaKey || click.ctrlKey || click.altKey || click.shiftKey) {
    return false;
  }
  if (!click.href) return false;
  if (click.isReload || click.hasDownload) return false;
  if (click.target && click.target !== '_self') return false;

  let to: URL;
  let from: URL;
  try {
    from = new URL(click.currentHref);
    to = new URL(click.href, click.currentHref);
  } catch {
    return false;
  }
  if (to.origin !== from.origin) return false;
  // A link to a place on this page only scrolls.
  if (to.pathname === from.pathname && to.search === from.search && to.hash) {
    return false;
  }
  return true;
}

interface UnsavedGuardEntry {
  isUnsaved: () => boolean;
  message: () => string | undefined;
}

const guards = new Set<UnsavedGuardEntry>();

// Adds one component's "do I hold unsaved work" getter. Returns the function
// that removes it.
export function registerUnsavedGuard(
  isUnsaved: () => boolean,
  message: () => string | undefined
): () => void {
  const entry: UnsavedGuardEntry = { isUnsaved, message };
  guards.add(entry);
  return () => {
    guards.delete(entry);
  };
}

// The message of the first guard that holds unsaved work now, or null when
// none does. The getters are read here, when the user is leaving.
export function firstUnsavedMessage(): string | null {
  for (const entry of guards) {
    let unsaved: boolean;
    try {
      unsaved = entry.isUnsaved();
    } catch {
      // A getter that cannot answer must not let the work go silently.
      unsaved = true;
    }
    if (unsaved) return entry.message() || DEFAULT_UNSAVED_MESSAGE;
  }
  return null;
}
