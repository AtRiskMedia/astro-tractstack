import { useEffect } from 'react';
import {
  resetShopifyCommerceState,
  transactionTraceId,
} from '@/stores/shopify';
import { bookingHelpers } from '@/utils/api/bookingHelpers';

interface CartResetProps {
  // Whether Bookings is on: a hold exists only then.
  bookingsEnabled: boolean;
}

export default function CartReset({ bookingsEnabled }: CartResetProps) {
  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      const traceId = transactionTraceId.get();
      if (traceId && bookingsEnabled) {
        try {
          await bookingHelpers.releaseHold(traceId);
        } catch (err) {
          console.error('Failed to release hold during cart reset:', err);
        }
      }

      if (cancelled) {
        return;
      }

      resetShopifyCommerceState();
      window.location.replace('/cart');
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [bookingsEnabled]);

  return <p className="text-center text-sm text-gray-600">Resetting cart…</p>;
}
