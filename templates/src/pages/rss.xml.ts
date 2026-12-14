import type { APIRoute } from '@/types/astro';
import { getBrandConfig } from '@/utils/api/brandConfig';
import { getTenantId } from '@/utils/tenantResolver';
import { rssFeed } from '@/utils/rssFeed';
import { siteLang } from '@/utils/siteLang';

const MAX_TOPICS = 20;

const FEED_HEADERS = {
  'Content-Type': 'application/rss+xml; charset=utf-8',
  'Cache-Control': 'public, max-age=3600',
  'X-Content-Type-Options': 'nosniff',
};

function noFeed(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export const GET: APIRoute = async ({ locals, url }) => {
  const tenantId = getTenantId({ locals });
  const goBackend = import.meta.env.PUBLIC_GO_BACKEND;

  let contentMap: any[];
  let brandConfig;
  try {
    const contentResponse = await fetch(
      `${goBackend}/api/v1/content/full-map`,
      {
        headers: {
          'X-Tenant-ID': tenantId,
        },
      }
    );
    if (!contentResponse.ok) {
      return noFeed(503, 'Feed unavailable');
    }
    const contentData = await contentResponse.json();
    contentMap = contentData.data?.data || [];
    brandConfig = await getBrandConfig(tenantId);
  } catch (error) {
    console.error('Error fetching data for rss feed:', error);
    return noFeed(503, 'Feed unavailable');
  }

  const topics = (url.searchParams.get('topic') || '')
    .split(',')
    .map((topic) => topic.trim())
    .filter(Boolean)
    .slice(0, MAX_TOPICS);

  const xml = rssFeed(brandConfig, contentMap, {
    lang: siteLang(brandConfig),
    topics,
  });
  if (xml === null) {
    return noFeed(404, 'No feed: the Site URL is not set');
  }

  return new Response(xml, { headers: FEED_HEADERS });
};

// The same status and headers as GET, with no body, so HEAD answers 404 when
// there is no feed.
export const HEAD: APIRoute = async (context) => {
  const response = await GET(context);
  return new Response(null, {
    status: response.status,
    headers: response.headers,
  });
};

export const prerender = false;
