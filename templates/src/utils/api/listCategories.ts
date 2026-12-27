import { TractStackAPI } from '@/utils/api';
import { getFullBrandConfig } from '@/utils/api/brandConfig';
import { LIST_BLOCKS, type ListHook } from '@/constants/listBlocks';
import type { FieldDefinition } from '@/types/tractstack';

export type CategoryFields = Record<string, FieldDefinition>;

// The categories the site has now.
export async function siteCategories(
  tenantId: string
): Promise<Record<string, CategoryFields>> {
  return (await getFullBrandConfig(tenantId)).KNOWN_RESOURCES || {};
}

// Whether a category can hold everything a block's items have.
export const holdsListFields = (
  hook: ListHook,
  fields: CategoryFields | undefined
): boolean =>
  !!fields &&
  Object.entries(LIST_BLOCKS[hook].fields).every(
    ([name, field]) => fields[name]?.type === field.type
  );

// Makes the categories of these blocks where the site has none by that name, in one save.
// A category that exists is the site's own and is never changed. Returns the categories as
// they then are.
export async function makeListCategories(
  tenantId: string,
  hooks: ListHook[]
): Promise<Record<string, CategoryFields>> {
  const present = await siteCategories(tenantId);
  const missing = hooks.filter((hook) => !present[LIST_BLOCKS[hook].category]);
  if (missing.length === 0) return present;
  const next = { ...present };
  for (const hook of missing) {
    next[LIST_BLOCKS[hook].category] = LIST_BLOCKS[hook].fields;
  }
  // Sent alone, so nothing else of the site's settings is touched.
  const response = await new TractStackAPI(tenantId).put(
    '/api/v1/config/brand',
    { KNOWN_RESOURCES: next }
  );
  if (!response.success) throw new Error(response.error || 'Could not save');
  return next;
}
