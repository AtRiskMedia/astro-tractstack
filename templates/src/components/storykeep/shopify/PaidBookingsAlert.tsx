interface PaidBookingsAlertProps {
  // The Advanced page is for admins, so only they get the link to it.
  isAdmin: boolean;
}

// Shown in the Bookings area while Store is off: bookings are taken, without
// payment.
export default function PaidBookingsAlert({ isAdmin }: PaidBookingsAlertProps) {
  return (
    <div className="rounded-md bg-blue-50 p-3 text-xs text-blue-800">
      To take payment for bookings, enable Store. Store needs Shopify.
      {isAdmin && (
        <>
          {' '}
          <a
            href="/storykeep/advanced#capabilities-panel"
            className="font-bold underline"
          >
            Open Capabilities
          </a>
        </>
      )}
    </div>
  );
}
