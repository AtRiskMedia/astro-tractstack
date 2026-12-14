/**
 * URL checks for values that reach a navigation or a link (audit plan 04).
 * No imports and erasable TypeScript only, so Node can run it directly.
 */

const MAX_LOCAL_PATH_LENGTH = 2048;
const LOCAL_BASE = 'http://local.invalid';
const LOCAL_ORIGIN = new URL(LOCAL_BASE).origin;
const SAFE_HREF_PROTOCOLS = ['http:', 'https:', 'mailto:', 'tel:'];
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;
const PAGE_SLUG = /^[a-z0-9-]+$/;

/**
 * Returns a same-origin path (pathname + search + hash) or the fallback.
 * The value is never decoded: URLSearchParams has decoded it once already.
 */
export function safeLocalPath(value: unknown, fallback = '/'): string {
  if (typeof value !== 'string' || value.length > MAX_LOCAL_PATH_LENGTH) {
    return fallback;
  }
  if (CONTROL_CHARS.test(value) || value.includes('\\')) return fallback;
  if (!value.startsWith('/') || value.startsWith('//')) return fallback;

  let parsed: URL;
  try {
    parsed = new URL(value, LOCAL_BASE);
  } catch {
    return fallback;
  }
  if (parsed.origin !== LOCAL_ORIGIN) return fallback;

  // Normalising can turn '/.//host' into '//host'.
  const result = parsed.pathname + parsed.search + parsed.hash;
  if (result.startsWith('//')) return fallback;
  return result;
}

/**
 * Returns an http, https, mailto or tel URL, a same-origin path, or a
 * fragment; anything else gives the fallback.
 */
export function safeHref(value: unknown, fallback = '#'): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();

  try {
    if (SAFE_HREF_PROTOCOLS.includes(new URL(trimmed).protocol)) {
      return trimmed;
    }
    return fallback;
  } catch {
    // Not an absolute URL: a path or a fragment.
  }

  if (trimmed.startsWith('#')) {
    return CONTROL_CHARS.test(trimmed) ? fallback : trimmed;
  }
  return safeLocalPath(trimmed, fallback);
}

/**
 * True for a page slug (lowercase letters, digits and hyphens), so `/${slug}`
 * is always a path on this site.
 */
export function isPageSlug(value: unknown): value is string {
  return typeof value === 'string' && PAGE_SLUG.test(value);
}
