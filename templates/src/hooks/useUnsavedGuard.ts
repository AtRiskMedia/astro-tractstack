import { useEffect, useRef } from 'react';
import {
  firstUnsavedMessage,
  registerUnsavedGuard,
  shouldGuardLinkClick,
} from '@/utils/unsavedGuard';

// How long a confirmed leave stays confirmed when no page swap follows it.
const LEAVE_CONFIRMED_MS = 2000;

// Set when the user has just agreed to leave, so the navigation that follows
// is not asked about a second time.
let leaveConfirmed = false;
let leaveConfirmedTimer: ReturnType<typeof setTimeout> | undefined;
let listening = false;

function markLeaveConfirmed() {
  leaveConfirmed = true;
  if (leaveConfirmedTimer) clearTimeout(leaveConfirmedTimer);
  leaveConfirmedTimer = setTimeout(() => {
    leaveConfirmed = false;
  }, LEAVE_CONFIRMED_MS);
}

function clearLeaveConfirmed() {
  leaveConfirmed = false;
  if (leaveConfirmedTimer) clearTimeout(leaveConfirmedTimer);
  leaveConfirmedTimer = undefined;
}

// Reload, tab close, a typed address and every full page load: the browser
// shows its own dialog.
function handleBeforeUnload(event: BeforeUnloadEvent) {
  if (leaveConfirmed || firstUnsavedMessage() === null) return;
  event.preventDefault();
  event.returnValue = '';
}

// A link the ClientRouter would follow inside the document. This listener is
// on the root element, so it runs after every handler on the page itself (a
// click the editor already took is skipped) and before the ClientRouter's
// listener on the document, which leaves a prevented click alone.
function handleLinkClick(event: MouseEvent) {
  let node: EventTarget | null = event.target;
  if (event.composed) node = event.composedPath()[0] || node;
  if (!(node instanceof Element)) return;
  const link = node.closest('a, area');
  if (
    !(link instanceof HTMLAnchorElement) &&
    !(link instanceof SVGAElement) &&
    !(link instanceof HTMLAreaElement)
  ) {
    return;
  }
  const href = link instanceof SVGAElement ? link.href.baseVal : link.href;
  const target =
    link instanceof SVGAElement ? link.target.baseVal : link.target;
  const guarded = shouldGuardLinkClick({
    button: event.button,
    metaKey: event.metaKey,
    ctrlKey: event.ctrlKey,
    altKey: event.altKey,
    shiftKey: event.shiftKey,
    defaultPrevented: event.defaultPrevented,
    href,
    target,
    hasDownload: link.hasAttribute('download'),
    isReload: link.dataset.astroReload !== undefined,
    currentHref: window.location.href,
  });
  if (!guarded) return;

  const message = firstUnsavedMessage();
  if (message === null) return;
  if (window.confirm(message)) {
    markLeaveConfirmed();
  } else {
    event.preventDefault();
  }
}

// A navigation that did not start from a link: navigate(), Back and Forward.
// Preventing it does not keep the page: the router then loads the address in
// full, and the browser's own dialog (handleBeforeUnload) asks.
function handleBeforePreparation(event: Event) {
  if (leaveConfirmed || firstUnsavedMessage() === null) return;
  event.preventDefault();
}

function ensureListeners() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('beforeunload', handleBeforeUnload);
  document.documentElement.addEventListener('click', handleLinkClick);
  document.addEventListener(
    'astro:before-preparation',
    handleBeforePreparation
  );
  document.addEventListener('astro:after-swap', clearLeaveConfirmed);
}

// For a button that navigates by itself: asks when anything guarded holds
// unsaved work, and returns whether to go on.
export function confirmLeave(message?: string): boolean {
  const unsavedMessage = firstUnsavedMessage();
  if (unsavedMessage === null) return true;
  if (!window.confirm(message || unsavedMessage)) return false;
  markLeaveConfirmed();
  return true;
}

// Asks before the page is left while isUnsaved() is true: on reload, tab
// close, Back and links. isUnsaved is a getter, read when the user leaves, so
// it must read refs or stores, never a value captured at render.
export function useUnsavedGuard(isUnsaved: () => boolean, message?: string) {
  const isUnsavedRef = useRef(isUnsaved);
  isUnsavedRef.current = isUnsaved;
  const messageRef = useRef(message);
  messageRef.current = message;

  useEffect(() => {
    ensureListeners();
    return registerUnsavedGuard(
      () => isUnsavedRef.current(),
      () => messageRef.current
    );
  }, []);
}
