export function smoothScrollToPane(
  thisPane: HTMLElement,
  offset: number = 20,
  updateInterval: number = 50
): NodeJS.Timeout | undefined {
  const timeout = setTimeout(() => {
    setTimeout(() => {
      const viewportHeight = window.innerHeight;
      const viewportTop = window.scrollY;
      const viewportBottom = viewportTop + viewportHeight;
      const paneTop = thisPane.offsetTop;
      const PROXIMITY_THRESHOLD = viewportHeight;

      if (Math.abs(paneTop - viewportBottom) < PROXIMITY_THRESHOLD) {
        thisPane.classList.add('animate-fadeInUp');

        window.scrollTo({
          top: paneTop - offset,
          behavior: 'smooth',
        });
      }
    }, 0);
  }, updateInterval);

  return timeout;
}

export function dispatchEvent(event: CustomEvent) {
  document.dispatchEvent(event);
}

export function dispatchUpdateVideoEvent(startTime: string, videoId?: string) {
  const event = new CustomEvent('updateVideo', {
    detail: { startTime, videoId },
  });
  dispatchEvent(event);
}

// Brings an element on screen after a click changed what the editor shows: its
// start when that is above the visible area (or under the fixed editor
// header), otherwise as much of it as fits without hiding its start. Does
// nothing when the element is already in view. Works inside a scrolling dialog.
export function revealStart(el: HTMLElement | null | undefined) {
  if (!el || !el.isConnected) return;
  const gap = 8;
  let scroller: HTMLElement | null = el.parentElement;
  while (scroller && scroller !== document.body) {
    const overflowY = getComputedStyle(scroller).overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      scroller.scrollHeight > scroller.clientHeight
    )
      break;
    scroller = scroller.parentElement;
  }
  if (scroller === document.body) scroller = null;

  const rect = el.getBoundingClientRect();
  let visibleTop: number;
  let visibleBottom: number;
  if (scroller) {
    const box = scroller.getBoundingClientRect();
    visibleTop = box.top + gap;
    visibleBottom = box.bottom;
  } else {
    const header = document.getElementById('storykeepHeader');
    visibleTop = (header?.offsetHeight || 0) + gap;
    visibleBottom = window.innerHeight;
  }

  let delta = 0;
  if (rect.top < visibleTop) delta = rect.top - visibleTop;
  else if (rect.bottom > visibleBottom)
    delta = Math.min(rect.bottom - visibleBottom, rect.top - visibleTop);
  if (Math.abs(delta) < 1) return;

  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'auto'
    : 'smooth';
  (scroller || window).scrollBy({ top: delta, behavior });
}

// The same, once the editor has redrawn after the click. `find` is asked then,
// because the click may have replaced the element.
export function revealAfterRender(find: () => HTMLElement | null | undefined) {
  setTimeout(() => revealStart(find()), 50);
}
