import { customerDetails } from '@/stores/commerce';

export const bookingHelpers = {
  /**
   * Asks backend for availability slots
   */
  getAvailability: async (start: string, end: string) => {
    const query = new URLSearchParams({
      start,
      end,
    });
    const response = await fetch(
      `/api/booking/availability?${query.toString()}`
    );
    return await response.json();
  },

  /**
   * Places a temporary hold on a specific slot for the manifest of services and pickup products.
   * The lead's profile token proves the leadId; httpStatus is 401 or 403 when it is
   * missing, expired or another lead's. The server sets the end from the booked services
   * and returns startTime and endTime.
   */
  holdSlot: async (
    traceId: string,
    startTime: string,
    resourceIds: string[],
    appointmentMode: 'IN_PERSON' | 'REMOTE'
  ) => {
    const details = customerDetails.get();
    const profileToken = localStorage.getItem('tractstack_profile_token');

    const response = await fetch('/api/booking/hold', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(profileToken && { Authorization: `Bearer ${profileToken}` }),
      },
      body: JSON.stringify({
        traceId,
        leadId: details.leadId,
        resourceIds,
        startTime,
        appointmentMode,
      }),
    });
    const data = await response.json();
    return { ...data, httpStatus: response.status };
  },

  /**
   * Releases a temporary hold, typically used when a user abandons checkout. The hold's
   * secret, returned by holdSlot, proves the caller made it. httpStatus is 409 when the
   * hold went to Shopify checkout: it now belongs to the checkout, so the caller drops
   * its trace id and secret without an error.
   */
  releaseHold: async (traceId: string, holdSecret: string) => {
    const response = await fetch('/api/booking/release', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ traceId, holdSecret }),
    });
    const data = await response.json();
    return { ...data, httpStatus: response.status };
  },

  /**
   * Confirms a pending hold, finalizing the booking for free services. The hold's
   * secret proves the caller made it.
   */
  confirmBooking: async (traceId: string, holdSecret: string) => {
    const response = await fetch('/api/booking/confirm', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ traceId, holdSecret }),
    });
    return await response.json();
  },

  /**
   * Retrieves a paginated list of all bookings for the administrative dashboard.
   */
  listBookings: async (
    limit: number = 50,
    offset: number = 0,
    status: string = 'ALL'
  ) => {
    const query = new URLSearchParams({
      limit: limit.toString(),
      offset: offset.toString(),
      status,
    });
    const response = await fetch(`/api/booking/list?${query.toString()}`);
    return await response.json();
  },

  /**
   * Retrieves aggregated booking volume and conversion statistics.
   */
  getMetrics: async () => {
    const response = await fetch('/api/booking/metrics');
    return await response.json();
  },

  /**
   * Manually cancels an existing booking from the administrative dashboard.
   */
  cancelBooking: async (traceId: string) => {
    const response = await fetch('/api/booking/cancel', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ traceId }),
    });
    return await response.json();
  },
};
