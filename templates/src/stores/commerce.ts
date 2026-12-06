import { atom, map, onMount } from 'nanostores';
import { persistentAtom } from '@nanostores/persistent';
import type { FieldDefinition } from '@/types/tractstack';

// The visitor's cart and checkout: shared by Bookings (services) and Store
// (Shopify products). Shopify-only state is in stores/shopify.ts.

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

// The field of the 'product' resource type that binds a product to a service.
// It exists only while there is a 'service' resource type, so whichever of the
// Shopify and Bookings areas is set up second adds it.
export const PRODUCT_SERVICE_BOUND_FIELD: FieldDefinition = {
  type: 'string',
  optional: true,
  belongsToCategory: 'service',
};

export const addQueue = persistentAtom<CartAction[]>(
  'tractstack_commerce_queue',
  [],
  {
    encode: JSON.stringify,
    decode: JSON.parse,
  }
);

export const cartPersistence = persistentAtom<Record<string, CartItemState>>(
  'tractstack_commerce_cart',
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
  'tractstack_commerce_queue_state',
  QUEUE_STATES.READY
);
export const cartState = persistentAtom<CartState>(
  'tractstack_commerce_cart_state',
  CART_STATES.INIT
);

export const transactionTraceId = persistentAtom<string>(
  'tractstack_commerce_trace_id',
  ''
);
// The secret the server returned with the hold of transactionTraceId: releasing or
// confirming that hold needs it. Cleared whenever the trace id is cleared or replaced.
export const transactionHoldSecret = persistentAtom<string>(
  'tractstack_commerce_hold_secret',
  ''
);
export const preferredAppointmentMode = persistentAtom<'IN_PERSON' | 'REMOTE'>(
  'tractstack_commerce_appointment_mode',
  'IN_PERSON'
);

export interface CustomerDetails {
  name: string;
  email: string;
  leadId: string;
}

export const customerDetails = persistentAtom<CustomerDetails>(
  'tractstack_commerce_customer',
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

const COMMERCE_PERSISTENCE_KEYS = [
  'tractstack_commerce_queue',
  'tractstack_commerce_cart',
  'tractstack_commerce_queue_state',
  'tractstack_commerce_cart_state',
  'tractstack_commerce_trace_id',
  'tractstack_commerce_hold_secret',
  'tractstack_commerce_appointment_mode',
  'tractstack_commerce_customer',
] as const;

export function clearCommerceState() {
  addQueue.set([]);
  cartStore.set({});
  cartState.set(CART_STATES.READY);
  queueState.set(QUEUE_STATES.READY);
  transactionTraceId.set('');
  transactionHoldSecret.set('');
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
    COMMERCE_PERSISTENCE_KEYS.forEach((key) => {
      localStorage.removeItem(key);
    });
  }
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
