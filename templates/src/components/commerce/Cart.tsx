import { useState, useEffect, useMemo } from 'react';
import { ulid } from 'ulid';
import { useStore } from '@nanostores/react';
import {
  addQueue,
  cartStore,
  cartState,
  CART_STATES,
  isShopifyHandoff,
  preferredAppointmentMode,
  transactionHoldSecret,
  transactionTraceId,
  type CartItemState,
} from '@/stores/commerce';
import { getShopifyImage } from '@/utils/helpers';
import { deriveAppointmentConstraints } from '@/components/commerce/appointmentMode';
import {
  getServiceLinkedProduct,
  getServiceVariantIdFromCanonicalProduct,
  getSharedFeeChargeLineSummary,
  isSharedFeeService,
  parsePrimaryShopifyProductData,
} from '@/components/shopify/shopifyHelpers';
import {
  isCartItemOffered,
  type CommerceFeatures,
} from '@/components/commerce/commerceHelpers';
import type { ResourceNode } from '@/types/compositorTypes';

interface CartProps {
  resources: ResourceNode[];
  allowRemote?: boolean;
  remoteOnly?: boolean;
  features: CommerceFeatures;
}

const getCleanVariantTitle = (variant: any) => {
  if (variant?.selectedOptions) {
    const filtered = variant.selectedOptions
      .filter(
        (o: any) =>
          o.name !== 'Mode' && o.name !== 'Title' && o.value !== 'Default Title'
      )
      .map((o: any) => o.value)
      .join(' / ');

    return filtered === 'Default Title' ? '' : filtered;
  }

  const title = variant?.title || '';
  return title === 'Default Title' ? '' : title;
};

const getCategoryPriority = (categorySlug?: string): number => {
  if (categorySlug === 'product') return 0;
  if (categorySlug === 'service') return 1;
  return 2;
};

export default function Cart({
  resources = [],
  allowRemote = false,
  remoteOnly = false,
  features,
}: CartProps) {
  const cart = useStore(cartStore);
  const isHandoff = useStore(isShopifyHandoff);
  const appointmentMode = useStore(preferredAppointmentMode);
  const [pickupEnabled, setPickupEnabled] = useState(false);

  const cartValues = Object.values(cart);
  // An item saved in the cart before a feature it needs was switched off cannot
  // be sold; it is shown as not available and holds checkout back.
  const hasUnavailableItem = cartValues.some(
    (item) => !isCartItemOffered(item, resources, features)
  );

  const boundServiceIds = new Set(
    cartValues
      .map((item) => item.boundResourceId)
      .filter((id) => !!id) as string[]
  );

  const displayableItems = cartValues.filter(
    (item) => !boundServiceIds.has(item.resourceId)
  );

  const groupedItems = displayableItems.reduce(
    (acc, item) => {
      if (!acc[item.resourceId]) {
        acc[item.resourceId] = [];
      }
      acc[item.resourceId].push(item);
      return acc;
    },
    {} as Record<string, CartItemState[]>
  );
  const orderedResourceIds = useMemo(() => {
    const firstSeenIndex = new Map<string, number>();
    displayableItems.forEach((item, index) => {
      if (!firstSeenIndex.has(item.resourceId)) {
        firstSeenIndex.set(item.resourceId, index);
      }
    });

    return Object.keys(groupedItems).sort((a, b) => {
      const categoryA = resources.find((r) => r.id === a)?.categorySlug;
      const categoryB = resources.find((r) => r.id === b)?.categorySlug;
      const priorityA = getCategoryPriority(categoryA);
      const priorityB = getCategoryPriority(categoryB);
      if (priorityA !== priorityB) {
        return priorityA - priorityB;
      }
      return (
        (firstSeenIndex.get(a) ?? Number.MAX_SAFE_INTEGER) -
        (firstSeenIndex.get(b) ?? Number.MAX_SAFE_INTEGER)
      );
    });
  }, [displayableItems, groupedItems, resources]);

  const hasService = cartValues.some((item) => {
    const resource = resources.find((r) => r.id === item.resourceId);
    return !!resource?.optionsPayload?.bookingLengthMinutes;
  });

  const appointmentConstraints = useMemo(
    () =>
      deriveAppointmentConstraints(cart, resources, {
        allowRemote,
        remoteOnly,
      }),
    [cart, resources, allowRemote, remoteOnly]
  );
  const { effectiveRemoteOnly, remoteAvailable, inPersonAvailable, canRemote } =
    appointmentConstraints;

  const hasPhysicalProductWithPickup = cartValues.some(
    (item) =>
      item.variantIdPickup && item.variantIdPickup !== item.variantIdShipped
  );

  const canPickup =
    hasService && hasPhysicalProductWithPickup && appointmentMode !== 'REMOTE';

  useEffect(() => {
    if (effectiveRemoteOnly) {
      preferredAppointmentMode.set('REMOTE');
      return;
    }
    if (!canRemote && preferredAppointmentMode.get() === 'REMOTE') {
      preferredAppointmentMode.set('IN_PERSON');
    }
  }, [effectiveRemoteOnly, canRemote]);

  useEffect(() => {
    if (canPickup) {
      setPickupEnabled(true);
    } else {
      setPickupEnabled(false);
    }
  }, [canPickup]);

  const isPickupMode = canPickup && pickupEnabled;
  const productResources = resources.filter(
    (r) => r.categorySlug === 'product'
  );
  const sharedFeeChargeLine = getSharedFeeChargeLineSummary(cart, resources);

  const dispatchAction = (item: CartItemState, action: 'add' | 'remove') => {
    addQueue.set([
      ...addQueue.get(),
      {
        resourceId: item.resourceId,
        action,
        variantId: item.variantId,
        variantIdShipped: item.variantIdShipped,
        variantIdPickup: item.variantIdPickup,
        boundResourceId: item.boundResourceId,
        suppressModal: action === 'add' ? true : undefined,
      },
    ]);
  };

  if (isHandoff) {
    return (
      <div
        className="fixed inset-0 flex flex-col items-center justify-center bg-black bg-opacity-75 backdrop-blur-md"
        style={{ zIndex: 9005 }}
      >
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-gray-200 border-t-white"></div>
        <h3 className="mt-4 text-lg font-bold text-white">
          Finalizing Handoff...
        </h3>
        <p className="mt-2 text-sm text-gray-300">
          Redirecting to Shopify secured payment
        </p>
      </div>
    );
  }

  if (cartValues.length === 0) {
    return (
      <div className="relative">
        <div className="rounded-lg border bg-gray-50 p-8 text-center">
          <h2 className="text-xl font-bold">Your cart is empty</h2>
          <p className="mt-2 text-gray-600">Add some items to get started.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg bg-white shadow">
      <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
        <h2 className="text-xl font-bold text-gray-800">Shopping Cart</h2>
        <div className="flex items-center gap-4">
          {hasService && remoteAvailable && inPersonAvailable && (
            <div className="flex flex-col items-end gap-1">
              <p className="text-xs font-bold uppercase tracking-wide text-gray-500">
                Appointment Mode
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => preferredAppointmentMode.set('IN_PERSON')}
                  className={`rounded-md px-3 py-2 text-sm font-bold ${
                    appointmentMode === 'IN_PERSON'
                      ? 'bg-black text-white'
                      : 'border border-gray-300 bg-white text-gray-700'
                  }`}
                >
                  In Person
                </button>
                <button
                  type="button"
                  onClick={() => preferredAppointmentMode.set('REMOTE')}
                  className={`rounded-md px-3 py-2 text-sm font-bold ${
                    appointmentMode === 'REMOTE'
                      ? 'bg-black text-white'
                      : 'border border-gray-300 bg-white text-gray-700'
                  }`}
                >
                  Remote
                </button>
              </div>
            </div>
          )}
          {hasService && effectiveRemoteOnly && (
            <p className="text-sm font-bold text-gray-900">
              Appointment: Remote
            </p>
          )}
          {canPickup && (
            <label className="flex items-center space-x-2 text-sm font-bold text-gray-900">
              <input
                type="checkbox"
                checked={pickupEnabled}
                onChange={(e) => setPickupEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-black focus:ring-black"
              />
              <span>Pick up at Store</span>
            </label>
          )}
        </div>
      </div>

      <ul className="divide-y divide-gray-200">
        {orderedResourceIds.map((resourceId) => {
          const items = groupedItems[resourceId];
          const resource = resources.find((r) => r.id === resourceId);
          if (!resource || items.length === 0) return null;

          if (
            items.some((item) => !isCartItemOffered(item, resources, features))
          ) {
            return (
              <li key={resourceId} className="p-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-gray-900">
                      {resource.title}
                    </h3>
                    <span className="inline-flex items-center rounded bg-red-50 px-2 py-0.5 text-xs font-bold text-red-700">
                      Not available
                    </span>
                  </div>
                  <button
                    onClick={() =>
                      addQueue.set([
                        ...addQueue.get(),
                        ...items.flatMap((item) =>
                          Array.from({ length: item.quantity }, () => ({
                            resourceId: item.resourceId,
                            action: 'remove' as const,
                            variantId: item.variantId,
                            variantIdShipped: item.variantIdShipped,
                            variantIdPickup: item.variantIdPickup,
                            boundResourceId: item.boundResourceId,
                          }))
                        ),
                      ])
                    }
                    className="ml-4 rounded-md border border-gray-300 px-3 py-1 text-sm font-bold text-gray-600 hover:bg-gray-100"
                  >
                    Remove
                  </button>
                </div>
              </li>
            );
          }

          const isService = !!resource.optionsPayload?.bookingLengthMinutes;
          const sharedFeeService = isSharedFeeService(
            resource,
            productResources
          );
          const serviceDuration = resource.optionsPayload?.bookingLengthMinutes;

          const firstItem = items[0];
          const boundServiceId = firstItem.boundResourceId;
          const boundServiceResource = boundServiceId
            ? resources.find((r) => r.id === boundServiceId)
            : null;

          const activeVariantIdFirst = isPickupMode
            ? firstItem.variantIdPickup
            : firstItem.variantIdShipped;
          const fallbackServiceVariantId = isService
            ? getServiceVariantIdFromCanonicalProduct(resource, resources)
            : undefined;
          const displayIdFirst =
            firstItem.variantId ||
            activeVariantIdFirst ||
            firstItem.variantIdPickup ||
            fallbackServiceVariantId;

          const { src, srcSet } = getShopifyImage(
            resource,
            '600',
            displayIdFirst
          );

          const priceResource = isService
            ? getServiceLinkedProduct(resource, resources) || resource
            : resource;

          const productData =
            parsePrimaryShopifyProductData(priceResource) || {};
          const variants = productData?.variants || [];

          return (
            <li key={resourceId} className="p-6">
              <div className="flex items-start">
                {!isService && (
                  <div className="h-16 w-16 flex-shrink-0 overflow-hidden rounded-md border border-gray-200">
                    <img
                      src={src}
                      srcSet={srcSet}
                      alt={resource.title}
                      className="aspect-square h-full w-full object-cover object-center"
                      loading="lazy"
                    />
                  </div>
                )}
                <div className={`${isService ? '' : 'ml-4'} flex-1`}>
                  <div className="flex justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-gray-900">
                          {resource.title}
                        </h3>
                        {isService && (
                          <span className="inline-flex items-center rounded-sm bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700">
                            {serviceDuration} mins
                          </span>
                        )}
                      </div>

                      {boundServiceResource && (
                        <div className="mt-2 flex items-center gap-2 rounded-md bg-blue-50 px-3 py-2">
                          <span className="inline-block h-2 w-2 rounded-full bg-blue-500"></span>
                          <div>
                            <p className="text-sm font-bold text-blue-900">
                              Includes Booking: {boundServiceResource.title}
                            </p>
                            <p className="text-xs text-blue-700">
                              Duration:{' '}
                              {boundServiceResource.optionsPayload
                                ?.bookingLengthMinutes || 0}{' '}
                              mins
                            </p>
                          </div>
                        </div>
                      )}
                      <p className="mt-1 text-sm text-gray-500">
                        {resource.oneliner}
                      </p>
                    </div>
                    {isService && sharedFeeService && (
                      <button
                        onClick={() =>
                          addQueue.set([
                            ...addQueue.get(),
                            {
                              resourceId: firstItem.resourceId,
                              action: 'remove',
                              variantId: firstItem.variantId,
                            },
                          ])
                        }
                        className="ml-4 rounded-md border border-gray-300 px-3 py-1 text-sm font-bold text-gray-600 hover:bg-gray-100"
                      >
                        Remove
                      </button>
                    )}
                  </div>

                  {!(isService && sharedFeeService) && (
                    <div className="mt-4 space-y-4 border-t border-gray-100 pt-4">
                      {items.map((item, idx) => {
                        const activeVariantId = isPickupMode
                          ? item.variantIdPickup
                          : item.variantIdShipped;

                        const displayId =
                          item.variantId ||
                          activeVariantId ||
                          item.variantIdPickup ||
                          fallbackServiceVariantId;

                        let price = '0.00';
                        let currency = 'USD';
                        let variantTitle = '';

                        const variant = variants.find(
                          (v: any) => v.id === displayId
                        );

                        if (variant) {
                          price = variant.price?.amount || '0.00';
                          currency = variant.price?.currencyCode || 'USD';
                          variantTitle = getCleanVariantTitle(variant);
                        }

                        return (
                          <div
                            key={`${item.resourceId}_${displayId}_${idx}`}
                            className="flex items-center justify-between"
                          >
                            <div className="flex items-center gap-2">
                              {variantTitle && (
                                <div className="text-sm font-bold text-gray-700">
                                  <span>{variantTitle}</span>
                                </div>
                              )}
                              {isPickupMode &&
                                !isService &&
                                (item.variantIdPickup &&
                                item.variantIdPickup !==
                                  item.variantIdShipped ? (
                                  <span className="inline-flex items-center rounded bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-800">
                                    Store Pickup
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center rounded bg-red-50 px-2 py-0.5 text-xs font-bold text-red-700">
                                    Not available for pickup
                                  </span>
                                ))}
                            </div>

                            <div className="flex items-center">
                              <div className="mr-6 text-right">
                                <p className="text-sm font-bold text-gray-900">
                                  {isService && sharedFeeService
                                    ? ''
                                    : price && parseFloat(price) > 0
                                      ? `${(parseFloat(price) * item.quantity).toFixed(2)} ${currency}`
                                      : 'No Charge'}
                                </p>
                              </div>

                              {isService ? (
                                <button
                                  onClick={() =>
                                    addQueue.set([
                                      ...addQueue.get(),
                                      {
                                        resourceId: item.resourceId,
                                        action: 'remove',
                                        variantId: item.variantId,
                                      },
                                    ])
                                  }
                                  className="rounded-md border border-gray-300 px-3 py-1 text-sm font-bold text-gray-600 hover:bg-gray-100"
                                >
                                  Remove
                                </button>
                              ) : (
                                <div className="flex items-center rounded-md border border-gray-300">
                                  <button
                                    onClick={() =>
                                      dispatchAction(item, 'remove')
                                    }
                                    className="px-3 py-1 text-gray-600 hover:bg-gray-100"
                                  >
                                    -
                                  </button>
                                  <span className="border-l border-r border-gray-300 px-3 py-1 text-gray-900">
                                    {item.quantity}
                                  </span>
                                  <button
                                    onClick={() => dispatchAction(item, 'add')}
                                    className="px-3 py-1 text-gray-600 hover:bg-gray-100"
                                  >
                                    +
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {sharedFeeChargeLine && (
        <div className="border-t border-gray-200 bg-white px-6 py-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-gray-900">
                {sharedFeeChargeLine.title}
              </p>
              {sharedFeeChargeLine.description && (
                <p className="text-xs text-gray-500">
                  {sharedFeeChargeLine.description}
                </p>
              )}
            </div>
            <p className="text-sm font-bold text-gray-900">
              {parseFloat(sharedFeeChargeLine.amount) > 0
                ? `${parseFloat(sharedFeeChargeLine.amount).toFixed(2)} ${sharedFeeChargeLine.currencyCode}`
                : 'No Charge'}
            </p>
          </div>
        </div>
      )}

      <div className="rounded-b-lg border-t border-gray-200 bg-gray-50 px-6 py-6">
        <div className="flex items-center justify-end gap-4">
          {hasUnavailableItem && (
            <p className="text-sm font-bold text-red-700">
              Remove the items marked Not available to continue.
            </p>
          )}
          <button
            disabled={hasUnavailableItem}
            className="rounded-lg bg-black px-6 py-3 font-bold text-white transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => {
              const currentCart = cartStore.get();
              const sanitizedCart = { ...currentCart };

              Object.keys(sanitizedCart).forEach((key) => {
                const item = { ...sanitizedCart[key] };

                if (
                  item.variantId &&
                  !item.variantIdShipped &&
                  !item.variantIdPickup
                ) {
                  sanitizedCart[key] = item;
                  return;
                }

                if (isPickupMode && item.variantIdPickup) {
                  item.variantId = item.variantIdPickup;
                } else if (!isPickupMode && item.variantIdShipped) {
                  item.variantId = item.variantIdShipped;
                }

                sanitizedCart[key] = item;
              });

              cartStore.set(sanitizedCart);
              transactionTraceId.set(ulid());
              transactionHoldSecret.set('');

              cartState.set(CART_STATES.CHECKOUT);
            }}
          >
            Proceed to Checkout
          </button>
        </div>
      </div>
    </div>
  );
}
