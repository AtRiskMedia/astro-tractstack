import type { APIRoute } from '@/types/astro';
import { getCurrentBroadcast } from '@/lib/youtubeLive';
import { getTenantId } from '@/utils/tenantResolver';

export const prerender = false;

// The connected channel's current broadcast, or null, for a site's own
// components to follow from the browser. A visitor-facing route: no session,
// and nothing beyond what a visitor sees on the page.
export const GET: APIRoute = async ({ locals }) => {
  let broadcast = null;
  try {
    broadcast = await getCurrentBroadcast(getTenantId({ locals }));
  } catch (error) {
    console.error('Failed to read the current YouTube broadcast:', error);
  }

  return new Response(JSON.stringify(broadcast), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
};
