import { useEffect } from 'react';
import {
  clearCommerceState,
  transactionHoldSecret,
  transactionTraceId,
} from '@/stores/commerce';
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
          await bookingHelpers.releaseHold(
            traceId,
            transactionHoldSecret.get()
          );
        } catch (err) {
          console.error('Failed to release hold during cart reset:', err);
        }
      }

      if (cancelled) {
        return;
      }

      clearCommerceState();
      window.location.replace('/cart');
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [bookingsEnabled]);

  return <p className="text-center text-sm text-gray-600">Resetting cart…</p>;
}
