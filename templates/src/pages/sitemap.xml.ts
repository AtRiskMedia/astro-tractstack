import type { APIRoute } from '@/types/astro';
import { stagingMode } from '@/stores/backend';
import { getBrandConfig } from '@/utils/api/brandConfig';
import { getTenantId } from '@/utils/tenantResolver';

// Helper functions for date formatting
function dateToUnixTimestamp(dateString: string | undefined | null): number {
  if (!dateString) {
    return 0;
  }
  const timestamp = new Date(dateString).getTime();
  // Return 0 if the date string is invalid
  return isNaN(timestamp) ? 0 : timestamp;
}

function formatDateToYYYYMMDD(
  dateString: string | undefined | null
): string | null {
  if (!dateString) {
    return null;
  }
  const date = new Date(dateString);
  // Check if the date is valid
  if (isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString().split('T')[0];
}

const XML_TOP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`;
const XML_BOTTOM = `</urlset>`;

// In staging mode nothing is kept: once it is off, the pages are back at the next call.
const sitemapHeaders = (staging: boolean) => ({
  'Content-Type': 'application/xml; charset=utf-8',
  'Cache-Control': staging ? 'no-store' : 'public, max-age=3600',
  'X-Content-Type-Options': 'nosniff',
});

export const GET: APIRoute = async ({ locals }) => {
  const tenantId = getTenantId({ locals });

  const goBackend = import.meta.env.PUBLIC_GO_BACKEND;

  let contentMap: any[] = [];
  let brandConfig = null;

  try {
    // The brand config says whether staging mode is on
    brandConfig = await getBrandConfig(tenantId);
  } catch (error) {
    console.error('Error fetching brand config for sitemap:', error);
  }

  if (stagingMode(tenantId)) {
    return new Response(`${XML_TOP}${XML_BOTTOM}`, {
      headers: sitemapHeaders(true),
    });
  }

  try {
    // Fetch content map
    const contentResponse = await fetch(
      `${goBackend}/api/v1/content/full-map`,
      {
        headers: {
          'X-Tenant-ID': tenantId,
        },
      }
    );

    if (contentResponse.ok) {
      const contentData = await contentResponse.json();
      contentMap = contentData.data?.data || [];
    }
  } catch (error) {
    console.error('Error fetching data for sitemap:', error);
    // Continue with empty data rather than failing
  }

  const siteUrl = brandConfig?.SITE_URL || 'https://example.com';
  const homeSlug = brandConfig?.HOME_SLUG || 'home';

  const entries = contentMap
    .map((c: any) => {
      // Use a single date, fallback to created, check for validity
      const formatted = formatDateToYYYYMMDD(c.changed || c.created);

      // If we have no valid date or no slug, skip this entry.
      if (!formatted || !c.slug) {
        return null;
      }

      if (c.type === 'StoryFragment') {
        const thisPriority = c.slug === homeSlug ? '1.0' : '0.8';
        const thisUrl =
          c.slug === homeSlug
            ? new URL('/', siteUrl).href
            : new URL(c.slug, siteUrl).href;

        const thisChanged = dateToUnixTimestamp(c.changed);
        const thisCreated = dateToUnixTimestamp(c.created);

        const daysDelta = (thisChanged - thisCreated) / (1000 * 60 * 60 * 24);

        const thisFreq =
          daysDelta < 3
            ? 'daily'
            : daysDelta < 10
              ? 'weekly'
              : daysDelta < 90
                ? 'monthly'
                : 'yearly';
        return `<url><loc>${thisUrl}</loc><lastmod>${formatted}</lastmod><changefreq>${thisFreq}</changefreq><priority>${thisPriority}</priority></url>`;
      }

      if (c.type === 'Pane' && c.isContext) {
        const thisUrl = new URL(`context/${c.slug}`, siteUrl).href;

        const thisChanged = dateToUnixTimestamp(c.changed);
        const thisCreated = dateToUnixTimestamp(c.created);

        const daysDelta = (thisChanged - thisCreated) / (1000 * 60 * 60 * 24);

        const thisFreq =
          daysDelta < 3
            ? 'daily'
            : daysDelta < 10
              ? 'weekly'
              : daysDelta < 90
                ? 'monthly'
                : 'yearly';
        return `<url><loc>${thisUrl}</loc><lastmod>${formatted}</lastmod><changefreq>${thisFreq}</changefreq><priority>0.4</priority></url>`;
      }

      // Return null for any other types we don't care about
      return null;
    })
    .filter((n) => n); // This filter removes all the null entries

  const xmlBody = entries.join('');
  const xml = `${XML_TOP}${xmlBody}${XML_BOTTOM}`;

  return new Response(xml, {
    headers: sitemapHeaders(false),
  });
};

export const HEAD: APIRoute = async ({ locals }) => {
  const tenantId = getTenantId({ locals });
  await getBrandConfig(tenantId).catch(() => null);
  // For HEAD requests, return the same headers but no body
  return new Response(null, {
    headers: sitemapHeaders(stagingMode(tenantId)),
  });
};

export const prerender = false;
