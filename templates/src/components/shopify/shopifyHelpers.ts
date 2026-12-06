// Shopify payment for the cart: products, deposits and checkout lines. The rules
// shared with Bookings are in components/commerce/commerceHelpers.ts.
import type { CartItemState } from '@/stores/commerce';
import type { ResourceNode } from '@/types/compositorTypes';

const SERVICES_ATTR_LIMIT = 255;

type CheckoutLineAttribute = { key: string; value: string };

export type ShopifyCheckoutLine = {
  merchandiseId: string;
  quantity: number;
  attributes?: CheckoutLineAttribute[];
};

export type DepositSummary = {
  title: string;
  amount: string;
  currencyCode: string;
  variantId: string;
};

export type SharedFeeChargeLineSummary = DepositSummary & {
  servicesCount: number;
  description?: string;
};

export function getProductByGid(
  resources: ResourceNode[],
  gid?: string
): ResourceNode | undefined {
  if (!gid) return undefined;
  return resources.find(
    (r) => r.categorySlug === 'product' && r.optionsPayload?.gid === gid
  );
}

export function getServiceLinkedProduct(
  service: ResourceNode,
  resources: ResourceNode[]
): ResourceNode | undefined {
  const gid =
    typeof service.optionsPayload?.gid === 'string'
      ? service.optionsPayload.gid
      : undefined;
  return getProductByGid(resources, gid);
}

export function parsePrimaryShopifyProductData(
  resource?: ResourceNode
): any | null {
  if (!resource?.optionsPayload?.shopifyData) {
    return null;
  }
  try {
    const parsed = JSON.parse(resource.optionsPayload.shopifyData);
    return parsed.products?.[0] || parsed;
  } catch {
    return null;
  }
}

function extractVariantForResource(resource?: ResourceNode): any | null {
  const parsed = parsePrimaryShopifyProductData(resource);
  if (!parsed) return null;
  const variants = parsed.variants || [];
  return variants[0] || null;
}

export function parseDepositFromProductResource(
  product?: ResourceNode
): DepositSummary | null {
  if (!product) return null;
  const parsed = parsePrimaryShopifyProductData(product);
  const variant = extractVariantForResource(product);
  const variantId = variant?.id;
  if (!variantId) return null;
  return {
    title: parsed?.title || product.title,
    amount: variant?.price?.amount || '0.00',
    currencyCode: variant?.price?.currencyCode || 'USD',
    variantId,
  };
}

export function isSharedFeeService(
  service: ResourceNode | undefined,
  resources: ResourceNode[]
): boolean {
  if (!service || service.categorySlug !== 'service') return false;
  const product = getServiceLinkedProduct(service, resources);
  return product?.optionsPayload?.sharedServiceFee === true;
}

export function getServiceVariantIdFromCanonicalProduct(
  service: ResourceNode | undefined,
  resources: ResourceNode[]
): string | undefined {
  if (!service || service.categorySlug !== 'service') {
    return undefined;
  }
  const product = getServiceLinkedProduct(service, resources);
  const variant = extractVariantForResource(product);
  return typeof variant?.id === 'string' ? variant.id : undefined;
}

export function collectServiceGids(services: ResourceNode[]): Set<string> {
  const gids = new Set<string>();
  services.forEach((service) => {
    if (typeof service.optionsPayload?.gid === 'string') {
      gids.add(service.optionsPayload.gid);
    }
  });
  return gids;
}

function formatServicesAttribute(
  services: ResourceNode[]
): CheckoutLineAttribute {
  const titles = services.map((s) => s.title);
  const joined = titles.join(', ');
  if (joined.length <= SERVICES_ATTR_LIMIT) {
    return { key: 'Services', value: joined };
  }
  return { key: 'Services', value: `${services.length} services` };
}

export function getSharedFeeChargeLineSummary(
  cart: Record<string, CartItemState>,
  resources: ResourceNode[]
): SharedFeeChargeLineSummary | null {
  const serviceIds = new Set(
    Object.values(cart).map((item) => item.resourceId)
  );
  const sharedServices = resources.filter(
    (r) => serviceIds.has(r.id) && isSharedFeeService(r, resources)
  );
  if (sharedServices.length === 0) {
    return null;
  }
  const canonicalProduct = getServiceLinkedProduct(
    sharedServices[0],
    resources
  );
  const deposit = parseDepositFromProductResource(canonicalProduct);
  const canonicalProductData = parsePrimaryShopifyProductData(canonicalProduct);
  const description =
    typeof canonicalProductData?.description === 'string' &&
    canonicalProductData.description.trim().length > 0
      ? canonicalProductData.description
      : undefined;
  if (!deposit) {
    return null;
  }
  return {
    ...deposit,
    servicesCount: sharedServices.length,
    description,
  };
}

export function buildShopifyCheckoutLines(
  cart: Record<string, CartItemState>,
  resources: ResourceNode[]
): ShopifyCheckoutLine[] {
  const lines: ShopifyCheckoutLine[] = [];
  const cartItems = Object.values(cart);
  const sharedFeeServices: ResourceNode[] = [];
  const sharedFeeServiceIds = new Set<string>();

  cartItems.forEach((item) => {
    const resource = resources.find((r) => r.id === item.resourceId);
    if (isSharedFeeService(resource, resources) && resource) {
      sharedFeeServices.push(resource);
      sharedFeeServiceIds.add(resource.id);
    }
  });

  if (sharedFeeServices.length > 0) {
    const canonicalProduct = getServiceLinkedProduct(
      sharedFeeServices[0],
      resources
    );
    const deposit = parseDepositFromProductResource(canonicalProduct);
    if (deposit?.variantId) {
      lines.push({
        merchandiseId: deposit.variantId,
        quantity: 1,
        attributes: [formatServicesAttribute(sharedFeeServices)],
      });
    }
  }

  cartItems.forEach((item) => {
    const resource = resources.find((r) => r.id === item.resourceId);
    if (!resource) return;
    if (sharedFeeServiceIds.has(resource.id)) return;
    const nonSharedServiceVariant =
      resource.categorySlug === 'service'
        ? getServiceVariantIdFromCanonicalProduct(resource, resources)
        : undefined;
    const merchandiseId = item.variantId || nonSharedServiceVariant;
    if (!merchandiseId) return;
    lines.push({
      merchandiseId,
      quantity: item.quantity || 1,
    });
  });

  return lines;
}

export function hasGidBackedCheckout(
  cart: Record<string, CartItemState>,
  resources: ResourceNode[]
): boolean {
  const cartItems = Object.values(cart);
  return cartItems.some((item) => {
    const resource = resources.find((r) => r.id === item.resourceId);
    if (!resource) return false;
    return (
      typeof resource.optionsPayload?.gid === 'string' &&
      !!resource.optionsPayload.gid
    );
  });
}
