import { TractStackAPI, apiErrorMessage } from '../api';

export interface Redirect {
  fromSlug: string;
  toSlug: string;
  createdAt: string;
}

/**
 * List all redirects
 */
export async function getRedirects(tenantId: string): Promise<Redirect[]> {
  const api = new TractStackAPI(tenantId);
  const response = await api.get('/api/v1/admin/redirects');
  if (!response.success) {
    throw new Error(apiErrorMessage(response, 'Failed to load redirects'));
  }
  return (response.data.redirects || []) as Redirect[];
}

/**
 * Add a redirect from an old slug to a live page
 */
export async function addRedirect(
  tenantId: string,
  fromSlug: string,
  toSlug: string
): Promise<void> {
  const api = new TractStackAPI(tenantId);
  const response = await api.post('/api/v1/admin/redirects', {
    fromSlug,
    toSlug,
  });
  if (!response.success) {
    throw new Error(apiErrorMessage(response, 'Failed to add redirect'));
  }
}

/**
 * Delete a redirect by its old slug
 */
export async function deleteRedirect(
  tenantId: string,
  fromSlug: string
): Promise<void> {
  const api = new TractStackAPI(tenantId);
  const response = await api.request(
    `/api/v1/admin/redirects/${encodeURIComponent(fromSlug)}`,
    { method: 'DELETE' }
  );
  if (!response.success) {
    throw new Error(apiErrorMessage(response, 'Failed to delete redirect'));
  }
}
