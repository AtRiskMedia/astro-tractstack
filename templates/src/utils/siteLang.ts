/**
 * The site's one language (brand key SITE_LANG): the lang attribute of public
 * pages and og:locale. No imports and erasable TypeScript only, so Node can run
 * it directly.
 */

export const DEFAULT_SITE_LANG = 'en';

// The form tractstack-go accepts on save: a 2 or 3 letter language, then an
// optional 4 letter script, then an optional region (2 letters or 3 digits).
const SITE_LANG = /^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|[0-9]{3}))?$/;

export function isSiteLang(value: unknown): value is string {
  return typeof value === 'string' && SITE_LANG.test(value);
}

/**
 * The language tag of a brand config, or English when it has none (an older
 * backend, the backend down) or one that is not a language tag.
 */
export function siteLang(
  brand: { SITE_LANG?: unknown } | null | undefined
): string {
  const value = brand?.SITE_LANG;
  const tag = typeof value === 'string' ? value.trim() : '';
  return isSiteLang(tag) ? tag : DEFAULT_SITE_LANG;
}

/**
 * og:locale (language_TERRITORY) for a language tag. A region in the tag is
 * used as written; without one the runtime's language data gives the most
 * likely (en is en_US, pt is pt_BR). Null when no two-letter territory is known.
 */
export function ogLocale(lang: string): string | null {
  if (!isSiteLang(lang)) return null;
  const { language, region } = new Intl.Locale(lang).maximize();
  return region && /^[A-Z]{2}$/.test(region) ? `${language}_${region}` : null;
}
