// How long a section is kept at the top while the page above it is still being drawn.
const SETTLE_MS = 4000;

// Takes the page to a section and keeps it there while what is above it loads and
// changes the page's height. The person scrolling, clicking or typing ends it.
export function scrollToSection(id: string): () => void {
  const place = () => {
    const section = document.getElementById(id);
    if (!section) return;
    // The staging banner stays at the top of the window; without it, 0.
    const banner = document.getElementById('staging-banner')?.offsetHeight || 0;
    const top =
      section.getBoundingClientRect().top + window.scrollY - banner - 24;
    // Not smooth: a smooth scroll aims at where the section was when it began.
    window.scrollTo({ top, behavior: 'instant' });
  };
  const grown = new ResizeObserver(place);
  const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  const stop = () => {
    grown.disconnect();
    clearTimeout(timer);
    document.removeEventListener('astro:page-load', place);
    inputs.forEach((name) => window.removeEventListener(name, stop));
  };
  const timer = setTimeout(stop, SETTLE_MS);
  grown.observe(document.body);
  // Astro's router sets the scroll position itself once it has swapped the page.
  document.addEventListener('astro:page-load', place);
  inputs.forEach((name) =>
    window.addEventListener(name, stop, { passive: true })
  );
  place();
  return stop;
}
