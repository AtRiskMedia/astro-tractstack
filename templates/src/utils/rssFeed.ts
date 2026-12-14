/**
 * RSS 2.0 feed of the site's described pages, newest change first. Every
 * value is XML-escaped and every address is absolute; nothing is built when
 * SITE_URL is not an absolute http(s) URL.
 * No imports and erasable TypeScript only, so Node can run it directly.
 */

export interface RssBrand {
  SITE_URL?: string;
  HOME_SLUG?: string;
  OGTITLE?: string;
  OGAUTHOR?: string;
  OGDESC?: string;
}

export interface RssMapItem {
  type?: string;
  slug?: string;
  title?: string;
  description?: string;
  topics?: string[];
  changed?: string;
}

export interface RssOptions {
  lang: string;
  topics?: string[]; // keep only pages with at least one of these topics
}

export const RSS_PATH = '/rss.xml';
export const RSS_MAX_ITEMS = 50;

const WEB_PROTOCOLS = ['http:', 'https:'];
// Characters XML 1.0 does not allow anywhere, even escaped.
const NOT_XML =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
const XML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function xml(value: string): string {
  return value
    .replace(NOT_XML, '')
    .replace(/[&<>"']/g, (char) => XML_ENTITIES[char]);
}

/** The site address as an absolute http(s) URL, or ''. */
function siteUrl(brand: RssBrand): string {
  const value = text(brand.SITE_URL);
  if (!value) return '';
  try {
    const parsed = new URL(value);
    return WEB_PROTOCOLS.includes(parsed.protocol) ? parsed.href : '';
  } catch {
    return '';
  }
}

/** The feed's title, or null when the site has no feed (no SITE_URL). */
export function rssFeedTitle(brand: RssBrand): string | null {
  const site = siteUrl(brand);
  if (!site) return null;
  return text(brand.OGTITLE) || text(brand.OGAUTHOR) || new URL(site).host;
}

/** The RSS document, or null when SITE_URL is not an absolute http(s) URL. */
export function rssFeed(
  brand: RssBrand,
  items: RssMapItem[],
  options: RssOptions
): string | null {
  const site = siteUrl(brand);
  const title = rssFeedTitle(brand);
  if (!site || !title) return null;

  const homeSlug = text(brand.HOME_SLUG) || 'home';
  const topics = options.topics || [];
  const pages = items
    .map((item) => ({ item, time: new Date(text(item.changed)).getTime() }))
    .filter(
      ({ item, time }) =>
        item.type === 'StoryFragment' &&
        text(item.slug) !== '' &&
        text(item.description) !== '' &&
        !isNaN(time) &&
        (topics.length === 0 ||
          (Array.isArray(item.topics) &&
            item.topics.some((topic) => topics.includes(topic))))
    )
    .sort((a, b) => b.time - a.time)
    .slice(0, RSS_MAX_ITEMS);

  const selfUrl = new URL(RSS_PATH, site);
  if (topics.length > 0) selfUrl.searchParams.set('topic', topics.join(','));

  const entries = pages.map(({ item, time }) => {
    const slug = text(item.slug);
    const link = new URL(slug === homeSlug ? '/' : slug, site).href;
    const categories = (Array.isArray(item.topics) ? item.topics : [])
      .map(text)
      .filter(Boolean)
      .map((topic) => `<category>${xml(topic)}</category>`)
      .join('');
    return (
      `<item><title>${xml(text(item.title) || slug)}</title>` +
      `<link>${xml(link)}</link>` +
      `<guid isPermaLink="true">${xml(link)}</guid>` +
      `<description>${xml(text(item.description))}</description>` +
      `${categories}<pubDate>${new Date(time).toUTCString()}</pubDate></item>`
    );
  });

  const lastBuild =
    pages.length > 0
      ? `<lastBuildDate>${new Date(pages[0].time).toUTCString()}</lastBuildDate>`
      : '';

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>` +
    `<title>${xml(title)}</title>` +
    `<link>${xml(site)}</link>` +
    `<description>${xml(text(brand.OGDESC) || title)}</description>` +
    `<language>${xml(options.lang)}</language>` +
    `<atom:link href="${xml(selfUrl.href)}" rel="self" type="application/rss+xml"/>` +
    `${lastBuild}${entries.join('')}</channel></rss>`
  );
}
