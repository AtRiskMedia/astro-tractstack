import { atom, map, onMount } from 'nanostores';
import { persistentAtom } from '@nanostores/persistent';
import type { FieldDefinition } from '@/types/tractstack';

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

export const modalState = atom<{
  isOpen: boolean;
  type: 'success' | 'restriction';
  title: string;
  message: string;
  restrictionReason?: 'maxDuration' | 'incompatibleRemote';
}>({
  isOpen: false,
  type: 'success',
  title: '',
  message: '',
});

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

export type CartActionType = 'add' | 'remove';

export interface CartAction {
  resourceId: string;
  gid?: string;
  variantId?: string;
  variantIdShipped?: string;
  variantIdPickup?: string;
  boundResourceId?: string;
  action: CartActionType;
  suppressModal?: boolean;
}

export interface CartItemState {
  resourceId: string;
  quantity: number;
  variantId?: string;
  gid?: string;
  variantIdShipped?: string;
  variantIdPickup?: string;
  boundResourceId?: string;
}

export const QUEUE_STATES = {
  READY: 'READY',
  ADDING: 'ADDING',
  HAS_REQUIREMENTS: 'HAS_REQUIREMENTS',
} as const;

export type QueueState = (typeof QUEUE_STATES)[keyof typeof QUEUE_STATES];

export const CART_STATES = {
  INIT: 'INIT',
  READY: 'READY',
  LOADED: 'LOADED',
  CHECKOUT: 'CHECKOUT',
  BOOKING: 'BOOKING',
  SHOPIFY_HANDOFF: 'SHOPIFY_HANDOFF',
} as const;

export type CartState = (typeof CART_STATES)[keyof typeof CART_STATES];

export const isShopifyHandoff = atom<boolean>(false);
export const shopifyActiveTabStore = atom<string>('dashboards');
export const bookingsActiveTabStore = atom<string>('dashboards');

// The field of the 'product' resource type that binds a product to a service.
// It exists only while there is a 'service' resource type, so whichever of the
// Shopify and Bookings areas is set up second adds it.
export const PRODUCT_SERVICE_BOUND_FIELD: FieldDefinition = {
  type: 'string',
  optional: true,
  belongsToCategory: 'service',
};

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

export const addQueue = persistentAtom<CartAction[]>(
  'tractstack_shopify_queue',
  [],
  {
    encode: JSON.stringify,
    decode: JSON.parse,
  }
);

export const cartPersistence = persistentAtom<Record<string, CartItemState>>(
  'tractstack_shopify_cart',
  {},
  {
    encode: JSON.stringify,
    decode: JSON.parse,
  }
);

export const cartStore = map<Record<string, CartItemState>>(
  cartPersistence.get()
);

onMount(cartStore, () => {
  cartStore.set(cartPersistence.get());

  const unbind = cartStore.listen((value) => {
    cartPersistence.set(value);
  });

  return () => unbind();
});

export const queueState = persistentAtom<QueueState>(
  'tractstack_shopify_queue_state',
  QUEUE_STATES.READY
);
export const cartState = persistentAtom<CartState>(
  'tractstack_shopify_cart_state',
  CART_STATES.INIT
);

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

export const transactionTraceId = persistentAtom<string>(
  'tractstack_shopify_trace_id',
  ''
);
export const preferredAppointmentMode = persistentAtom<'IN_PERSON' | 'REMOTE'>(
  'tractstack_shopify_appointment_mode',
  'IN_PERSON'
);

export interface CustomerDetails {
  name: string;
  email: string;
  leadId: string;
}

export const customerDetails = persistentAtom<CustomerDetails>(
  'tractstack_shopify_customer',
  {
    name: '',
    email: '',
    leadId: '',
  },
  {
    encode: JSON.stringify,
    decode: JSON.parse,
  }
);

export function setCustomerDetails(details: Partial<CustomerDetails>) {
  customerDetails.set({
    ...customerDetails.get(),
    ...details,
  });
}

const SHOPIFY_PERSISTENCE_KEYS = [
  'tractstack_shopify_queue',
  'tractstack_shopify_cart',
  'tractstack_shopify_queue_state',
  'tractstack_shopify_cart_state',
  'tractstack_shopify_trace_id',
  'tractstack_shopify_appointment_mode',
  'tractstack_shopify_customer',
] as const;

export function resetShopifyCommerceState() {
  addQueue.set([]);
  cartStore.set({});
  cartState.set(CART_STATES.READY);
  queueState.set(QUEUE_STATES.READY);
  transactionTraceId.set('');
  preferredAppointmentMode.set('IN_PERSON');
  customerDetails.set({
    name: '',
    email: '',
    leadId: '',
  });
  modalState.set({
    isOpen: false,
    type: 'success',
    title: '',
    message: '',
    restrictionReason: undefined,
  });

  if (typeof localStorage !== 'undefined') {
    SHOPIFY_PERSISTENCE_KEYS.forEach((key) => {
      localStorage.removeItem(key);
    });
  }
}

export function clearCommerceState() {
  resetShopifyCommerceState();
}

export interface CartKeyParams {
  resourceId: string;
  variantId?: string;
  variantIdShipped?: string;
  variantIdPickup?: string;
}

export function getCartItemKey(params: CartKeyParams): string {
  if (params.variantId) {
    return params.variantId;
  }
  return `${params.resourceId}_${params.variantIdShipped || 'null'}_${
    params.variantIdPickup || 'null'
  }`;
}
