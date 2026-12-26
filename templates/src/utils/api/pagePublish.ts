import { TractStackAPI } from '../api';
import type { MenuNode } from '@/types/tractstack';

// Publishes a page, or makes it a draft again. It writes nothing else of the page.
export async function setPagePublished(
  tenantId: string,
  pageId: string,
  published: boolean
): Promise<void> {
  const response = await new TractStackAPI(tenantId).put(
    `/api/v1/nodes/storyfragments/${pageId}/published`,
    { published }
  );
  if (!response.success) {
    throw new Error(response.error || 'The server did not answer');
  }
}

// The menus with a link to a page: unpublishing it leaves them leading nowhere.
export function menusLinkingTo(menus: MenuNode[], slug: string): MenuNode[] {
  // A link is written (goto (storyFragment <slug>)), with a pane after it at times.
  const link = new RegExp(
    `\\(storyFragment(?:Pane)?\\s+"?${slug.replace(/[^a-zA-Z0-9-]/g, '\\$&')}(?=["\\s)])`
  );
  return menus.filter((menu) =>
    (menu.optionsPayload || []).some((item) => link.test(item.actionLisp || ''))
  );
}

export async function getMenus(tenantId: string): Promise<MenuNode[]> {
  const api = new TractStackAPI(tenantId);
  const ids = await api.get<{ menuIds?: string[] }>('/api/v1/nodes/menus');
  if (!ids.data?.menuIds?.length) return [];
  const response = await api.post<{ menus?: MenuNode[] }>(
    '/api/v1/nodes/menus',
    { menuIds: ids.data.menuIds }
  );
  return response.data?.menus || [];
}
