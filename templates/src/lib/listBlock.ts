import {
  NEWS_LIST_HOOK,
  parseListOptions,
  type ListHook,
} from '@/constants/listBlocks';
import { resolveCodeHookFullContentMap } from '@/lib/codeHookHelper';
import { getCodeHookResources } from '@/lib/resources';
import { getBrandConfig } from '@/utils/api/brandConfig';
import { siteLang } from '@/utils/siteLang';
import type { ListPage } from '@/utils/listBlocks';

// What a list block needs to be drawn on the server. Only published pages are in the
// content map a visitor is given, so a draft of an article is not listed.
export async function resolveListBlock(
  hook: ListHook,
  tenantId: string,
  options: string
) {
  const { category } = parseListOptions(hook, options);
  const [items, articles, brand] = await Promise.all([
    getCodeHookResources(tenantId, [category]),
    hook === NEWS_LIST_HOOK
      ? (resolveCodeHookFullContentMap(tenantId) as Promise<ListPage[]>)
      : [],
    getBrandConfig(tenantId).catch(() => null),
  ]);
  return {
    hook,
    options,
    items,
    articles,
    now: Math.floor(Date.now() / 1000),
    lang: siteLang(brand),
  };
}
