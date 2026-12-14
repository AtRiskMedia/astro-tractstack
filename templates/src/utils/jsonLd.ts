/**
 * schema.org JSON-LD for a public page: WebSite, WebPage and, when the brand
 * config names one, Organization. Every value comes from the brand config or
 * the page; every address in the result is an absolute http(s) URL.
 * No imports and erasable TypeScript only, so Node can run it directly.
 */

export interface JsonLdBrand {
  SITE_URL?: string;
  OGTITLE?: string;
  OGAUTHOR?: string;
  OGDESC?: string;
  OGLOGO?: string;
  LOGO?: string;
  SOCIALS?: string; // "platform|url" or "platform|url|title", comma separated
}

export interface JsonLdPage {
  url: string; // the page's canonical address
  title?: string;
  description?: string;
  image?: string;
}

const WEB_PROTOCOLS = ['http:', 'https:'];
// Written as \uXXXX so the text can never close its script element.
const SCRIPT_UNSAFE = /[<>&\u2028\u2029]/g;

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Returns an absolute http(s) URL, resolved against base when given, or ''. */
function webUrl(value: unknown, base?: string): string {
  const trimmed = text(value);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed, base);
    return WEB_PROTOCOLS.includes(parsed.protocol) ? parsed.href : '';
  } catch {
    return '';
  }
}

function withoutEmpty(node: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(node).filter(
      ([, value]) =>
        value !== '' &&
        value !== null &&
        !(Array.isArray(value) && value.length === 0)
    )
  );
}

/**
 * Returns the text of a `<script type="application/ld+json">` element, or
 * null when SITE_URL or the page address is not an absolute http(s) URL.
 */
export function pageJsonLd(
  brand: JsonLdBrand,
  page: JsonLdPage
): string | null {
  const site = webUrl(brand.SITE_URL);
  const pageUrl = webUrl(page.url);
  if (!site || !pageUrl) return null;

  const siteName = text(brand.OGTITLE) || text(brand.OGAUTHOR);
  const organizationName = text(brand.OGAUTHOR) || text(brand.OGTITLE);
  const websiteId = `${site}#website`;
  const organizationId = `${site}#organization`;

  const graph = [
    withoutEmpty({
      '@type': 'WebSite',
      '@id': websiteId,
      url: site,
      name: siteName,
      description: text(brand.OGDESC),
      publisher: organizationName ? { '@id': organizationId } : null,
    }),
    withoutEmpty({
      '@type': 'WebPage',
      '@id': `${pageUrl}#webpage`,
      url: pageUrl,
      name: text(page.title),
      description: text(page.description),
      image: webUrl(page.image, site),
      isPartOf: { '@id': websiteId },
    }),
  ];

  if (organizationName) {
    graph.push(
      withoutEmpty({
        '@type': 'Organization',
        '@id': organizationId,
        name: organizationName,
        url: site,
        logo: webUrl(brand.OGLOGO, site) || webUrl(brand.LOGO, site),
        sameAs: text(brand.SOCIALS)
          .split(',')
          .map((entry) => webUrl(entry.split('|')[1]))
          .filter(Boolean),
      })
    );
  }

  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': graph,
  }).replace(
    SCRIPT_UNSAFE,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
}
