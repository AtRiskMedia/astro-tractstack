import { getCartItemKey as baseGetCartItemKey } from '@/stores/commerce';
import type { CartItemState, CartKeyParams } from '@/stores/commerce';
import type { ResourceNode } from '@/types/compositorTypes';
import {
  getProductByGid,
  isSharedFeeService,
} from '@/components/shopify/shopifyHelpers';

// Which of the two features that sell through the cart are on for the site.
export type CommerceFeatures = {
  store: boolean;
  bookings: boolean;
};

/**
 * Whether the site can sell a resource right now: every feature it needs is on.
 * A product, and a service linked to a Shopify product, are paid for through
 * Store. A service, and a product that comes with a booking, are booked through
 * Bookings. A Shopify product the sync marked unavailable or deleted is not
 * offered, nor a resource sold through it: the product row with the resource's
 * gid (for a product, its own row), or a product whose serviceBound is the
 * resource. A product without the mark is offered.
 */
export function isResourceOffered(
  resource: ResourceNode,
  resources: ResourceNode[],
  features: CommerceFeatures
): boolean {
  const gid = resource.optionsPayload?.gid;
  const needsStore =
    resource.categorySlug === 'product' || (typeof gid === 'string' && !!gid);
  const serviceBound = resource.optionsPayload?.serviceBound;
  const needsBookings =
    resource.categorySlug === 'service' ||
    !!resource.optionsPayload?.needsBooking ||
    (typeof serviceBound === 'string' &&
      !!serviceBound &&
      resources.some(
        (r) => r.categorySlug === 'service' && r.slug === serviceBound
      ));
  if ((needsStore && !features.store) || (needsBookings && !features.bookings))
    return false;
  const withdrawn = (product: ResourceNode | undefined) =>
    product?.optionsPayload?.shopifyStatus === 'unavailable' ||
    product?.optionsPayload?.shopifyStatus === 'deleted';
  if (typeof gid === 'string' && withdrawn(getProductByGid(resources, gid)))
    return false;
  return !resources.some(
    (r) =>
      r.categorySlug === 'product' &&
      r.optionsPayload?.serviceBound === resource.slug &&
      withdrawn(r)
  );
}

/** The same for an item already in a visitor's cart. */
export function isCartItemOffered(
  item: CartItemState,
  resources: ResourceNode[],
  features: CommerceFeatures
): boolean {
  // An item whose resource is gone is not shown and not sold, as before.
  const resource = resources.find((r) => r.id === item.resourceId);
  if (!resource) return true;
  if (item.boundResourceId && !features.bookings) return false;
  return isResourceOffered(resource, resources, features);
}

export function calculateCartDuration(
  cart: Record<string, CartItemState>,
  resources: ResourceNode[]
): number {
  return Object.values(cart).reduce((total, item) => {
    const resource = resources.find((r) => r.id === item.resourceId);
    const duration = Number(
      resource?.optionsPayload?.bookingLengthMinutes || 0
    );
    return total + (isNaN(duration) ? 0 : duration * item.quantity);
  }, 0);
}

export function getCartItemKey(
  params: CartKeyParams,
  resource?: ResourceNode,
  resources: ResourceNode[] = []
): string {
  if (resource && isSharedFeeService(resource, resources)) {
    return params.resourceId;
  }
  return baseGetCartItemKey(params);
}

export function getCartIconCount(
  cart: Record<string, CartItemState>,
  resources: ResourceNode[]
): number {
  const cartValues = Object.values(cart);
  const boundServiceIds = new Set(
    cartValues.map((item) => item.boundResourceId).filter(Boolean)
  );
  let sharedFeeAdded = false;

  return cartValues
    .filter((item) => !boundServiceIds.has(item.resourceId))
    .reduce((total, item) => {
      const resource = resources.find((r) => r.id === item.resourceId);
      if (isSharedFeeService(resource, resources)) {
        if (sharedFeeAdded) return total;
        sharedFeeAdded = true;
        return total + 1;
      }
      return total + item.quantity;
    }, 0);
}
