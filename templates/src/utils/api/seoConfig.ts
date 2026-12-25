import { TractStackAPI } from '@/utils/api';
import { storedPageText } from '@/utils/compositor/pageMeta';
import type { SeoRow } from '@/utils/seoRows';

/**
 * The narrow save of a row's search and share details. It changes the
 * description, topics and social image, whichever are sent, and the row's
 * changed date, and nothing else.
 *
 * It is not the whole-page save (PUT .../storyfragments/:id/complete), which
 * replaces a page's panes with whatever it is sent: a screen that lists pages
 * must never send that route a page it has not loaded whole.
 */
export async function saveSeo(
  tenantId: string,
  row: Pick<SeoRow, 'id' | 'kind'>,
  update: { description?: string; topics?: string[]; socialImagePath?: string }
): Promise<void> {
  const api = new TractStackAPI(tenantId);
  const endpoint =
    row.kind === 'page'
      ? `/api/v1/nodes/storyfragments/${row.id}/seo`
      : `/api/v1/nodes/panes/${row.id}/seo`;
  // A context page has no topics; the backend refuses them.
  const { topics, ...rest } = update;
  const body = row.kind === 'page' ? update : rest;
  void topics;
  const response = await api.put(endpoint, body);
  if (!response.success) {
    throw new Error(response.error || 'The details could not be saved.');
  }
}

/**
 * Uploads a social image (a PNG data URL, 1200 by 630) and returns the path it
 * is stored at. The row does not point at it until that path is saved through
 * saveSeo.
 */
export async function uploadSocialImage(
  tenantId: string,
  rowId: string,
  data: string
): Promise<string> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post('/api/v1/nodes/images/og', {
    data,
    filename: `${rowId}-generated-${Date.now()}.png`,
  });
  const path = response.data?.path;
  if (!response.success || typeof path !== 'string' || !path) {
    throw new Error(response.error || 'The card could not be uploaded.');
  }
  return path;
}

/**
 * The text of a stored page or context page, for the description writer, from
 * the payload the backend serves. No editor is open on the page.
 */
export async function loadStoredPageText(
  tenantId: string,
  row: Pick<SeoRow, 'kind' | 'slug'>
): Promise<string> {
  const api = new TractStackAPI(tenantId);
  const endpoint =
    row.kind === 'page'
      ? `/api/v1/nodes/storyfragments/slug/${encodeURIComponent(row.slug)}/full-payload`
      : `/api/v1/nodes/panes/slug/${encodeURIComponent(row.slug)}/full-payload`;
  const response = await api.get(endpoint);
  if (!response.success || !response.data) {
    throw new Error(response.error || 'The page could not be read.');
  }
  return storedPageText(response.data);
}
