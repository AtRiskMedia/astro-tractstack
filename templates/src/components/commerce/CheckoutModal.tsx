import {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
  type FormEvent,
} from 'react';
import { ulid } from 'ulid';
import { useStore } from '@nanostores/react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import {
  cartState,
  cartStore,
  customerDetails,
  setCustomerDetails,
  CART_STATES,
  preferredAppointmentMode,
  transactionHoldSecret,
  transactionTraceId,
  isShopifyHandoff,
} from '@/stores/commerce';
import { bookingHelpers } from '@/utils/api/bookingHelpers';
import {
  deriveAppointmentConstraints,
  pickInitialAppointmentMode,
  type AppointmentMode,
} from '@/components/commerce/appointmentMode';
import { NativeBookingCalendar } from './NativeBookingCalendar';
import { ProfileStorage } from '@/utils/profileStorage';
import {
  requestCodewordReset,
  tooManyAttemptsMessage,
} from '@/utils/api/codewordReset';
import {
  buildShopifyCheckoutLines,
  getServiceLinkedProduct,
  getServiceVariantIdFromCanonicalProduct,
  getSharedFeeChargeLineSummary,
  hasGidBackedCheckout,
  isSharedFeeService,
  parsePrimaryShopifyProductData,
} from '@/components/shopify/shopifyHelpers';
import {
  isCartItemOffered,
  type CommerceFeatures,
} from '@/components/commerce/commerceHelpers';
import type { ResourceNode } from '@/types/compositorTypes';

type CheckoutState =
  | 'IDENTITY_EMAIL'
  | 'IDENTITY_NEW_USER'
  | 'IDENTITY_FORGOT'
  | 'BOOKING'
  | 'SUMMARY'
  | 'PROCESSING'
  | 'SUCCESS';

interface CheckoutModalProps {
  // The longest appointment a cart may add up to; 0 means no limit.
  maxLength: number;
  allowRemote?: boolean;
  remoteOnly?: boolean;
  resources?: ResourceNode[];
  features: CommerceFeatures;
  // Resend is connected, so a forgotten codeword can be reset by email.
  hasResend?: boolean;
}

// The sign-in and sign-up steps, before a lead is known.
const isIdentityState = (state: CheckoutState) =>
  state === 'IDENTITY_EMAIL' ||
  state === 'IDENTITY_NEW_USER' ||
  state === 'IDENTITY_FORGOT';

export default function CheckoutModal({
  maxLength,
  allowRemote = false,
  remoteOnly = false,
  resources = [],
  features,
  hasResend = false,
}: CheckoutModalProps) {
  const $globalCartState = useStore(cartState);
  const $cartItems = useStore(cartStore);
  const $customer = useStore(customerDetails);

  const [internalState, setInternalState] =
    useState<CheckoutState>('IDENTITY_EMAIL');

  const [email, setEmail] = useState(() => {
    const profile = ProfileStorage.getProfileData();
    if (ProfileStorage.isProfileUnlocked() && profile.email)
      return profile.email;
    return $customer.email || '';
  });

  const [name, setName] = useState('');
  const [codeword, setCodeword] = useState('');
  const [shopTimeZone, setShopTimeZone] = useState<string | undefined>(
    undefined
  );
  const [selectedSlot, setSelectedSlot] = useState<{
    start: Date;
    end: Date;
  } | null>(null);
  const [appointmentMode, setAppointmentMode] = useState<AppointmentMode>(() =>
    pickInitialAppointmentMode(
      deriveAppointmentConstraints(cartStore.get(), resources, {
        allowRemote,
        remoteOnly,
      }),
      preferredAppointmentMode.get()
    )
  );
  const appointmentModeRef = useRef<AppointmentMode>(
    pickInitialAppointmentMode(
      deriveAppointmentConstraints(cartStore.get(), resources, {
        allowRemote,
        remoteOnly,
      }),
      preferredAppointmentMode.get()
    )
  );
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  // A lead id is used only with the lead's profile token: without one (expired,
  // cleared, another browser's data) the visitor signs in again.
  useEffect(() => {
    if (
      customerDetails.get().leadId &&
      !localStorage.getItem('tractstack_profile_token')
    ) {
      setCustomerDetails({ leadId: '' });
    }
  }, []);

  // Checkout opens only on a cart the site can sell whole: the booking step
  // needs Bookings and the payment step needs Store, and an item is offered
  // only while every feature it needs is on. The cart page says which item
  // holds it back.
  const cartOffered = useMemo(
    () =>
      Object.values($cartItems).every((item) =>
        isCartItemOffered(item, resources, features)
      ),
    [$cartItems, resources, features.store, features.bookings]
  );
  const isOpen =
    cartOffered &&
    ($globalCartState === CART_STATES.CHECKOUT ||
      $globalCartState === CART_STATES.BOOKING ||
      $globalCartState === CART_STATES.SHOPIFY_HANDOFF);

  const enrichedCart = useMemo(() => {
    return Object.values($cartItems).map((item: any) => {
      const resource = resources.find((r) => r.id === item.resourceId);
      const productResources = resources.filter(
        (r) => r.categorySlug === 'product'
      );
      const priceSource =
        resource?.categorySlug === 'service'
          ? getServiceLinkedProduct(resource, resources) || resource
          : resource;
      const productData = parsePrimaryShopifyProductData(priceSource) || {};
      const fallbackVariantId =
        resource?.categorySlug === 'service'
          ? getServiceVariantIdFromCanonicalProduct(resource, resources)
          : undefined;
      const resolvedVariantId = item.variantId || fallbackVariantId;
      const variant = (productData?.variants || []).find(
        (v: any) => v.id === resolvedVariantId
      );
      const sharedFeeService =
        resource?.categorySlug === 'service' &&
        isSharedFeeService(resource, productResources);
      const resolvedTitle =
        resource?.categorySlug === 'service'
          ? resource.title
          : productData?.title || resource?.title || 'Loading...';
      return {
        ...item,
        title: resolvedTitle,
        price: variant?.price?.amount || '0.00',
        currencyCode: variant?.price?.currencyCode || 'USD',
        sharedFeeService,
        resourceNode: resource,
        resource: {
          id: item.resourceId,
          needsBooking:
            resource?.categorySlug === 'service' ||
            resource?.optionsPayload?.needsBooking ||
            !!item.boundResourceId,
          duration: resource?.optionsPayload?.bookingLengthMinutes || 0,
        },
      };
    });
  }, [$cartItems, resources]);

  const needsBooking = useMemo(
    () => enrichedCart.some((item) => item.resource?.needsBooking),
    [enrichedCart]
  );
  const checkoutLines = useMemo(
    () => buildShopifyCheckoutLines($cartItems, resources),
    [$cartItems, resources]
  );
  const sharedFeeChargeLine = useMemo(
    () => getSharedFeeChargeLineSummary($cartItems, resources),
    [$cartItems, resources]
  );
  const needsPayment = useMemo(
    () =>
      hasGidBackedCheckout($cartItems, resources) || checkoutLines.length > 0,
    [$cartItems, resources, checkoutLines]
  );
  const totalDuration = useMemo(() => {
    const rawMinutes = enrichedCart.reduce(
      (acc, item) =>
        acc + (item.resource?.duration || 0) * (item.quantity || 1),
      0
    );
    const snapped = Math.ceil(rawMinutes / 15) * 15;
    return maxLength > 0 ? Math.min(snapped, maxLength) : snapped;
  }, [enrichedCart]);

  const appointmentConstraints = useMemo(
    () =>
      deriveAppointmentConstraints($cartItems, resources, {
        allowRemote,
        remoteOnly,
      }),
    [$cartItems, resources, allowRemote, remoteOnly]
  );

  const { effectiveRemoteOnly, inPersonAvailable } = appointmentConstraints;

  const remoteAvailable =
    appointmentConstraints.effectiveRemoteOnly ||
    (needsBooking &&
      appointmentConstraints.effectiveAllowRemote &&
      appointmentConstraints.serviceResources.length > 0 &&
      appointmentConstraints.allServicesAllowRemote);

  const applyAppointmentMode = useCallback((nextMode: AppointmentMode) => {
    appointmentModeRef.current = nextMode;
    setAppointmentMode((currentMode) =>
      currentMode === nextMode ? currentMode : nextMode
    );
    preferredAppointmentMode.set(nextMode);
  }, []);

  useEffect(() => {
    if (selectedSlot) {
      return;
    }
    if (effectiveRemoteOnly) {
      applyAppointmentMode('REMOTE');
      return;
    }
    if (!remoteAvailable && appointmentMode === 'REMOTE') {
      applyAppointmentMode('IN_PERSON');
    }
  }, [
    effectiveRemoteOnly,
    remoteAvailable,
    appointmentMode,
    selectedSlot,
    applyAppointmentMode,
  ]);

  useEffect(() => {
    const profile = ProfileStorage.getProfileData();
    if (ProfileStorage.isProfileUnlocked() && profile.email) {
      setEmail(profile.email);
    } else if ($customer.email) {
      setEmail($customer.email);
    }
  }, [ProfileStorage.isProfileUnlocked(), $customer.email]);

  useEffect(() => {
    if (needsBooking) {
      return;
    }
    if (selectedSlot) {
      setSelectedSlot(null);
    }
    if (shopTimeZone) {
      setShopTimeZone(undefined);
    }
    if (internalState === 'BOOKING') {
      setInternalState('SUMMARY');
    }
  }, [needsBooking, selectedSlot, shopTimeZone, internalState]);

  useEffect(() => {
    if (
      $globalCartState !== CART_STATES.CHECKOUT ||
      internalState === 'SUCCESS' ||
      internalState === 'PROCESSING'
    )
      return;

    if ($customer.leadId) {
      if (isIdentityState(internalState)) {
        if (!transactionTraceId.get()) {
          transactionTraceId.set(ulid());
          transactionHoldSecret.set('');
        }
        setInternalState(needsBooking ? 'BOOKING' : 'SUMMARY');
      }
    } else {
      if (!isIdentityState(internalState)) {
        setInternalState('IDENTITY_EMAIL');
      }
    }
  }, [$globalCartState, needsBooking, $customer.leadId, internalState]);

  useEffect(() => {
    if (!isOpen || selectedSlot) {
      return;
    }

    if (!isIdentityState(internalState)) {
      return;
    }

    if (effectiveRemoteOnly) {
      applyAppointmentMode('REMOTE');
      return;
    }

    const next = pickInitialAppointmentMode(
      appointmentConstraints,
      preferredAppointmentMode.get()
    );
    applyAppointmentMode(next);
  }, [
    isOpen,
    selectedSlot,
    internalState,
    appointmentConstraints,
    applyAppointmentMode,
  ]);

  const handleClose = async () => {
    const redirect = internalState === 'SUCCESS';
    const currentTraceId = transactionTraceId.get();
    // A hold exists only while Bookings is on.
    if (
      currentTraceId &&
      features.bookings &&
      internalState !== 'SUCCESS' &&
      !isShopifyHandoff.get()
    ) {
      try {
        await bookingHelpers.releaseHold(
          currentTraceId,
          transactionHoldSecret.get()
        );
      } catch (err) {
        console.error('Failed to release hold on close', err);
      }
    }
    transactionTraceId.set('');
    transactionHoldSecret.set('');
    cartState.set(CART_STATES.READY);
    setInternalState('IDENTITY_EMAIL');
    setResetSent(false);
    setSelectedSlot(null);
    setShopTimeZone(undefined);
    setError(null);
    if (redirect) window.location.href = `/`;
  };

  // A returning lead signs in with email and codeword; only then does the checkout know
  // the lead (and hold the profile token a booking hold needs).
  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInternalState('PROCESSING');
    try {
      const handshake = ProfileStorage.prepareHandshakeData();
      const response = await fetch('/api/auth/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          codeword,
          sessionId: handshake.sessionId,
          isUpdate: true,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 429) {
        setError(tooManyAttemptsMessage(response.headers.get('Retry-After')));
        setInternalState('IDENTITY_EMAIL');
        return;
      }
      if (!response.ok || !data.success || !data.profile?.LeadID) {
        setError('Email or codeword not recognised.');
        setInternalState('IDENTITY_EMAIL');
        return;
      }
      ProfileStorage.storeSignIn(data);
      ProfileStorage.storeLastEmail(data.profile.Email);
      if (!transactionTraceId.get()) {
        transactionTraceId.set(ulid());
        transactionHoldSecret.set('');
      }
      setCustomerDetails({
        ...$customer,
        email: data.profile.Email,
        name: data.profile.Firstname,
        leadId: data.profile.LeadID,
      });
      setCodeword('');
      setInternalState(needsBooking ? 'BOOKING' : 'SUMMARY');
    } catch (err) {
      setError('Failed to sign in.');
      setInternalState('IDENTITY_EMAIL');
    }
  };

  const handleForgot = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    await requestCodewordReset(email.trim());
    setResetSent(true);
  };

  const handleCreateLead = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInternalState('PROCESSING');
    try {
      const handshake = ProfileStorage.prepareHandshakeData();
      const response = await fetch('/api/auth/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          firstName: name,
          codeword,
          // Buying is not asking to be written to; booking emails are sent all the same.
          contactPersona: 'none',
          source: 'checkout',
          shortBio: '',
          sessionId: handshake.sessionId,
          consent: '1',
          isUpdate: false,
        }),
      });
      const data = await response.json();
      if (response.ok && data.profile?.LeadID) {
        ProfileStorage.storeProfileToken(data.token);
        ProfileStorage.setProfileData(data.profile);
        ProfileStorage.storeEncryptedCredentials(
          data.encryptedEmail,
          data.encryptedCode
        );
        ProfileStorage.storeConsent('1');

        if (!transactionTraceId.get()) {
          transactionTraceId.set(ulid());
          transactionHoldSecret.set('');
        }
        setCustomerDetails({
          ...$customer,
          email: data.profile.Email,
          name: data.profile.Firstname,
          leadId: data.profile.LeadID,
        });
        setInternalState(needsBooking ? 'BOOKING' : 'SUMMARY');
      } else if (response.status === 409) {
        setError(
          'This email already has a profile. Sign in with your codeword.'
        );
        setCodeword('');
        setInternalState('IDENTITY_EMAIL');
      } else {
        setError(data.error || 'Registration failed.');
        setInternalState('IDENTITY_NEW_USER');
      }
    } catch (err) {
      setError('Error during registration.');
      setInternalState('IDENTITY_NEW_USER');
    }
  };

  const handleSlotSelection = async (
    start: Date,
    end: Date,
    timeZone: string
  ) => {
    setSelectedSlot({ start, end });
    setShopTimeZone(timeZone);
    setError(null);
    setInternalState('PROCESSING');
    const cartResourceIds = enrichedCart.map((item) => item.resourceId);
    try {
      const response: any = await bookingHelpers.holdSlot(
        transactionTraceId.get(),
        start.toISOString(),
        cartResourceIds,
        appointmentModeRef.current
      );
      if (response?.httpStatus === 401 || response?.httpStatus === 403) {
        // The profile token is missing, expired or not this lead's: sign in again.
        setCustomerDetails({ leadId: '' });
        setSelectedSlot(null);
        setError('Please sign in again to hold this time.');
        setInternalState('IDENTITY_EMAIL');
      } else if (
        response &&
        (response.success || response.status === 'PENDING')
      ) {
        // The server's times: its length comes from the booked services. The
        // secret is what releasing or confirming this hold needs.
        transactionHoldSecret.set(response.holdSecret || '');
        setSelectedSlot({
          start: new Date(response.startTime),
          end: new Date(response.endTime),
        });
        setInternalState('SUMMARY');
      } else {
        setError(response?.error || 'Slot no longer available.');
        setInternalState('BOOKING');
      }
    } catch (err) {
      setError('Error securing appointment.');
      setInternalState('BOOKING');
    }
  };

  const handleCancelBooking = async () => {
    const currentTraceId = transactionTraceId.get();
    if (currentTraceId) {
      setError(null);
      setInternalState('PROCESSING');
      try {
        const released = await bookingHelpers.releaseHold(
          currentTraceId,
          transactionHoldSecret.get()
        );
        // 409: the hold went to Shopify checkout and is no longer this cart's.
        if (released.httpStatus === 409) {
          transactionTraceId.set('');
        }
        transactionHoldSecret.set('');
        setSelectedSlot(null);
        setInternalState('BOOKING');
      } catch (err) {
        console.error('Failed to release hold', err);
        setError('Failed to cancel the hold. Please try again.');
        setInternalState('SUMMARY');
      }
    } else {
      setSelectedSlot(null);
      setInternalState('BOOKING');
    }
  };

  const handleFinalCheckout = async () => {
    // A free booking is confirmed here; there is a hold to confirm only when
    // the cart has a booking in it.
    if (!needsPayment && needsBooking) {
      setError(null);
      setInternalState('PROCESSING');
      try {
        const response: any = await bookingHelpers.confirmBooking(
          transactionTraceId.get(),
          transactionHoldSecret.get()
        );
        if (response && response.success) {
          cartStore.set({});
          setSelectedSlot(null);
          setShopTimeZone(undefined);
          setInternalState('SUCCESS');
        } else {
          setError(response?.error || 'Failed to confirm booking.');
          setInternalState('SUMMARY');
        }
      } catch (err) {
        setError('Error confirming booking.');
        setInternalState('SUMMARY');
      }
      return;
    }

    setError(null);
    setInternalState('PROCESSING');
    try {
      const lines = buildShopifyCheckoutLines(cartStore.get(), resources);
      if (lines.length === 0) {
        throw new Error('No checkout lines available.');
      }
      // The server writes the bookingId and leadId attributes itself, from the hold's
      // secret and the profile token.
      const profileToken = localStorage.getItem('tractstack_profile_token');
      const response = await fetch('/api/shopify/createCart', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(profileToken && { Authorization: `Bearer ${profileToken}` }),
        },
        body: JSON.stringify({
          lines,
          email: $customer.email,
          ...(needsBooking && {
            traceId: transactionTraceId.get(),
            holdSecret: transactionHoldSecret.get(),
          }),
          attributes: [
            ...(needsBooking && selectedSlot
              ? [
                  {
                    key: 'Appointment Date',
                    value: selectedSlot.start.toLocaleDateString('en-US', {
                      timeZone: shopTimeZone,
                    }),
                  },
                  {
                    key: 'Appointment Time',
                    value: selectedSlot.start.toLocaleTimeString('en-US', {
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: shopTimeZone,
                    }),
                  },
                  {
                    key: 'Appointment Mode',
                    value:
                      appointmentMode === 'REMOTE' ? 'Remote' : 'In Person',
                  },
                ]
              : []),
          ],
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Checkout failed');

      if (result.checkoutUrl) {
        isShopifyHandoff.set(true);
        cartStore.set({});
        cartState.set(CART_STATES.READY);
        setSelectedSlot(null);
        setShopTimeZone(undefined);
        window.location.href = result.checkoutUrl;
      } else {
        throw new Error('No checkout URL');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to reach checkout.'
      );
      setInternalState('SUMMARY');
    }
  };

  if (!isOpen) return null;

  return (
    <Portal>
      <Dialog.Root open={isOpen} onOpenChange={(e) => !e.open && handleClose()}>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black bg-opacity-75 backdrop-blur-sm" />
        <Dialog.Positioner className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <Dialog.Content className="max-h-full w-full max-w-lg overflow-y-auto rounded-lg bg-white shadow-xl">
            <div className="flex items-center justify-between border-b p-6">
              <Dialog.Title className="text-xl font-bold text-gray-900">
                Checkout
              </Dialog.Title>
              <button
                onClick={handleClose}
                className="text-gray-400 hover:text-gray-600 focus:outline-none"
              >
                ✕
              </button>
            </div>
            <div className="p-8">
              {error && (
                <div className="mb-6 rounded-md border border-red-100 bg-red-50 p-4 text-sm text-red-700">
                  {error}
                </div>
              )}
              {internalState === 'IDENTITY_EMAIL' && (
                <div className="space-y-6">
                  <form onSubmit={handleSignIn} className="space-y-6">
                    <div>
                      <label className="block text-sm font-bold text-gray-700">
                        Email Address
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:ring-1 focus:ring-black"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-gray-700">
                        Codeword
                      </label>
                      <input
                        type="password"
                        required
                        value={codeword}
                        onChange={(e) => setCodeword(e.target.value)}
                        className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:ring-1 focus:ring-black"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full rounded-md bg-black px-4 py-2 text-sm font-bold text-white hover:bg-gray-800"
                    >
                      Continue
                    </button>
                  </form>
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setCodeword('');
                        setInternalState('IDENTITY_NEW_USER');
                      }}
                      className="text-sm underline"
                    >
                      Create a profile
                    </button>
                    {hasResend && (
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setResetSent(false);
                          setInternalState('IDENTITY_FORGOT');
                        }}
                        className="text-sm underline"
                      >
                        Forgot your codeword?
                      </button>
                    )}
                  </div>
                </div>
              )}
              {internalState === 'IDENTITY_FORGOT' && (
                <div className="space-y-6">
                  {resetSent ? (
                    <p className="text-sm text-gray-700">
                      If a profile exists for that email, a reset link has been
                      sent. Open it to choose a new codeword.
                    </p>
                  ) : (
                    <form onSubmit={handleForgot} className="space-y-6">
                      <div>
                        <label className="block text-sm font-bold text-gray-700">
                          Email Address
                        </label>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:ring-1 focus:ring-black"
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full rounded-md bg-black px-4 py-2 text-sm font-bold text-white hover:bg-gray-800"
                      >
                        Send reset link
                      </button>
                    </form>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setResetSent(false);
                      setInternalState('IDENTITY_EMAIL');
                    }}
                    className="text-sm underline"
                  >
                    Back to sign in
                  </button>
                </div>
              )}
              {internalState === 'IDENTITY_NEW_USER' && (
                <form onSubmit={handleCreateLead} className="space-y-6">
                  <div className="space-y-1">
                    <label className="block text-sm font-bold text-gray-700">
                      Email:
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="block w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:ring-1 focus:ring-black"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-sm font-bold text-gray-700">
                      Your name:
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="block w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:ring-1 focus:ring-black"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-sm font-bold text-gray-700">
                      Codeword to protect your account:
                    </label>
                    <input
                      type="password"
                      required
                      value={codeword}
                      onChange={(e) => setCodeword(e.target.value)}
                      className="block w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:ring-1 focus:ring-black"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-md bg-black px-4 py-2 text-sm font-bold text-white hover:bg-gray-800"
                  >
                    Create Profile & Continue
                  </button>
                </form>
              )}
              {internalState === 'BOOKING' && (
                <div className="space-y-6">
                  {needsBooking && (inPersonAvailable || remoteAvailable) && (
                    <div className="rounded-xl border border-gray-200 bg-white p-4">
                      <p className="text-xs font-bold uppercase tracking-wide text-gray-500">
                        Appointment Mode
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {inPersonAvailable && (
                          <button
                            type="button"
                            onClick={() => {
                              applyAppointmentMode('IN_PERSON');
                            }}
                            className={`rounded-md px-3 py-2 text-sm font-bold ${
                              appointmentMode === 'IN_PERSON'
                                ? 'bg-black text-white'
                                : 'border border-gray-300 bg-white text-gray-700'
                            }`}
                          >
                            In Person
                          </button>
                        )}
                        {remoteAvailable && (
                          <button
                            type="button"
                            onClick={() => {
                              applyAppointmentMode('REMOTE');
                            }}
                            className={`rounded-md px-3 py-2 text-sm font-bold ${
                              appointmentMode === 'REMOTE'
                                ? 'bg-black text-white'
                                : 'border border-gray-300 bg-white text-gray-700'
                            }`}
                          >
                            Remote
                          </button>
                        )}
                      </div>
                      {effectiveRemoteOnly && (
                        <p className="mt-2 text-xs font-bold text-gray-500">
                          Remote mode is required by shop or service settings.
                        </p>
                      )}
                    </div>
                  )}
                  <NativeBookingCalendar
                    totalDurationMinutes={totalDuration}
                    onSlotSelected={handleSlotSelection}
                  />
                </div>
              )}
              {internalState === 'SUMMARY' && (
                <div className="space-y-6">
                  {needsBooking && (
                    <div className="rounded-xl border border-gray-200 bg-white p-4">
                      <p className="text-xs font-bold uppercase tracking-wide text-gray-500">
                        Appointment Mode
                      </p>
                      <p className="mt-3 text-sm font-bold text-gray-900">
                        {appointmentMode === 'REMOTE' ? 'Remote' : 'In Person'}
                      </p>
                      {effectiveRemoteOnly && (
                        <p className="mt-2 text-xs font-bold text-gray-500">
                          Remote mode is required by shop or service settings.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="rounded-xl border border-gray-200 bg-gray-50 p-6">
                    <h3 className="mb-4 font-bold text-gray-900">
                      Order Summary
                    </h3>
                    {enrichedCart.map((item, idx) => {
                      if (item.sharedFeeService) {
                        return (
                          <div
                            key={idx}
                            className="flex justify-between text-sm text-gray-700"
                          >
                            <span>
                              {item.resourceNode?.title || item.title}
                            </span>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={idx}
                          className="flex justify-between text-sm text-gray-700"
                        >
                          <span>{item.title}</span>
                          <span className="font-bold">
                            $
                            {(
                              parseFloat(item.price) * (item.quantity || 1)
                            ).toFixed(2)}
                            {item.currencyCode ? ` ${item.currencyCode}` : ''}
                          </span>
                        </div>
                      );
                    })}
                    {sharedFeeChargeLine && (
                      <div className="mt-2 flex justify-between border-t border-gray-200 pt-2 text-sm text-gray-700">
                        <div>
                          <span className="font-bold">
                            {sharedFeeChargeLine.title}
                          </span>
                          {sharedFeeChargeLine.description && (
                            <p className="text-xs text-gray-500">
                              {sharedFeeChargeLine.description}
                            </p>
                          )}
                        </div>
                        <span className="font-bold">
                          ${parseFloat(sharedFeeChargeLine.amount).toFixed(2)}{' '}
                          {sharedFeeChargeLine.currencyCode}
                        </span>
                      </div>
                    )}
                    {needsBooking && selectedSlot && (
                      <div className="mt-6 border-t border-gray-200 pt-6">
                        <p className="text-xs font-bold uppercase text-gray-500">
                          Appointment
                        </p>
                        <p className="mt-1 text-xs font-bold uppercase tracking-wide text-gray-500">
                          {appointmentMode === 'REMOTE'
                            ? 'Remote'
                            : 'In Person'}
                        </p>
                        <p className="mt-1 text-sm font-bold text-gray-900">
                          {selectedSlot.start.toLocaleDateString('en-US', {
                            timeZone: shopTimeZone,
                          })}{' '}
                          at{' '}
                          {selectedSlot.start.toLocaleTimeString('en-US', {
                            hour: '2-digit',
                            minute: '2-digit',
                            timeZone: shopTimeZone,
                          })}
                        </p>
                        {shopTimeZone &&
                          shopTimeZone !==
                            Intl.DateTimeFormat().resolvedOptions()
                              .timeZone && (
                            <p className="mt-1 text-xs font-bold text-gray-500">
                              (
                              {selectedSlot.start.toLocaleTimeString('en-US', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}{' '}
                              local)
                            </p>
                          )}
                      </div>
                    )}
                  </div>

                  {needsBooking && (
                    <div className="mb-4 rounded-md bg-amber-50 p-3 text-center text-xs font-bold text-amber-800">
                      Your appointment time is held while you complete checkout.
                    </div>
                  )}
                  <div className="flex gap-3">
                    {needsBooking && (
                      <button
                        onClick={handleCancelBooking}
                        className="w-1/3 rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-bold text-gray-700 hover:bg-gray-50"
                      >
                        Go Back
                      </button>
                    )}
                    <button
                      onClick={handleFinalCheckout}
                      className="flex-1 rounded-md bg-black px-4 py-2 text-sm font-bold text-white hover:bg-gray-800"
                    >
                      {needsPayment ? 'Complete Payment' : 'Complete Booking'}
                    </button>
                  </div>
                </div>
              )}
              {internalState === 'SUCCESS' && (
                <div className="py-10 text-center">
                  <h3 className="text-2xl font-bold text-gray-900">
                    Confirmed!
                  </h3>
                  <p className="mt-3 text-sm text-gray-600">
                    Confirmation sent to {email}.
                  </p>
                  <button
                    onClick={handleClose}
                    className="mt-10 w-full rounded-md bg-gray-200 px-4 py-2 text-sm font-bold text-gray-800 hover:bg-gray-300"
                  >
                    Return to Site
                  </button>
                </div>
              )}
              {internalState === 'PROCESSING' && (
                <div className="flex flex-col items-center py-20">
                  <div className="h-12 w-12 animate-spin rounded-full border-4 border-gray-200 border-t-black"></div>
                  <p className="mt-6 animate-pulse text-sm font-bold text-gray-500">
                    Syncing...
                  </p>
                </div>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Dialog.Root>
    </Portal>
  );
}
