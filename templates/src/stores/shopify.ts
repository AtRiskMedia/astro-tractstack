import { atom, map } from 'nanostores';

// Shopify product search for the Store area. The cart and checkout are in
// stores/commerce.ts.

export interface ShopifyVariant {
  id: string;
  title: string;
  price: {
    amount: string;
    currencyCode: string;
  };
  compareAtPrice?: {
    amount: string;
    currencyCode: string;
  };
  sku?: string;
  availableForSale: boolean;
  requiresShipping: boolean;
  selectedOptions: {
    name: string;
    value: string;
  }[];
}

export interface ShopifyOption {
  name: string;
  values: string[];
}

export interface ShopifyImage {
  url: string;
  altText?: string;
}

export interface ShopifyProduct {
  id: string;
  title: string;
  handle: string;
  description: string;
  options: ShopifyOption[];
  images: ShopifyImage[];
  variants: ShopifyVariant[];
}

export interface ShopifyPageInfo {
  hasNextPage: boolean;
  endCursor: string;
}

export const shopifyActiveTabStore = atom<string>('dashboards');

export const shopifyData = atom<{
  products: ShopifyProduct[];
  pageInfo?: ShopifyPageInfo;
  lastFetched: number;
}>({
  products: [],
  lastFetched: 0,
});

export const shopifyStatus = map<{
  isLoading: boolean;
  error: string | null;
}>({
  isLoading: false,
  error: null,
});

let currentAbortController: AbortController | null = null;

export async function fetchShopifyProducts(
  q: string = '',
  cursor: string | null = null
) {
  if (currentAbortController) {
    currentAbortController.abort();
  }
  currentAbortController = new AbortController();
  const signal = currentAbortController.signal;

  shopifyStatus.set({ isLoading: true, error: null });

  try {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (cursor) params.set('cursor', cursor);

    const queryString = params.toString();
    const url = `/api/shopify/getProducts${queryString ? `?${queryString}` : ''}`;

    const response = await fetch(url, { signal });
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Failed to fetch products');
    }

    shopifyData.set({
      products: result.products || [],
      pageInfo: result.pageInfo,
      lastFetched: Date.now(),
    });

    shopifyStatus.set({ isLoading: false, error: null });
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      return;
    }

    console.error('Shopify fetch failed:', error);
    shopifyStatus.set({
      isLoading: false,
      error:
        error instanceof Error ? error.message : 'Failed to fetch products',
    });
  }
}

export function clearShopifySearch() {
  if (currentAbortController) {
    currentAbortController.abort();
  }
  shopifyData.set({
    products: [],
    pageInfo: undefined,
    lastFetched: 0,
  });
  shopifyStatus.set({ isLoading: false, error: null });
}
