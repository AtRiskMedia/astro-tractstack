import { useState } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import {
  TIMEZONE_OPTIONS,
  browserTimezone,
  listedTimezones,
} from '@/components/form/bookings/timezones';

interface BookingTimezoneDialogProps {
  // Stores the chosen zone and switches Bookings on; rejects with a message to show.
  onEnable: (timezone: string) => Promise<void>;
  onCancel: () => void;
}

// Bookings works only with a booking time zone, so switching it on asks for one. The
// browser's zone is preselected; one the list does not name is offered by its IANA name.
export default function BookingTimezoneDialog({
  onEnable,
  onCancel,
}: BookingTimezoneDialogProps) {
  const detected = browserTimezone();
  const detectedListed = listedTimezones().includes(detected);
  const [timezone, setTimezone] = useState(detected);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const handleEnable = async () => {
    setError('');
    setIsSaving(true);
    try {
      await onEnable(timezone);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to enable bookings'
      );
      setIsSaving(false);
    }
  };

  return (
    <Dialog.Root
      open={true}
      modal={true}
      preventScroll={true}
      closeOnEscape={false}
      closeOnInteractOutside={false}
    >
      <Portal>
        <Dialog.Backdrop
          className="fixed inset-0 bg-black bg-opacity-80"
          style={{ zIndex: 9005 }}
        />
        <Dialog.Positioner
          className="fixed inset-0 flex flex-col"
          style={{ zIndex: 9006 }}
        >
          <Dialog.Content className="flex h-full w-full flex-col overflow-hidden bg-white">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-4 py-3">
              <Dialog.Title className="truncate text-lg font-bold text-gray-900">
                Choose your booking time zone
              </Dialog.Title>
              <button
                type="button"
                onClick={onCancel}
                disabled={isSaving}
                className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <div className="mx-auto max-w-xl space-y-4">
                <Dialog.Description className="text-sm text-gray-600">
                  Appointments are offered in this time zone. You can change it
                  later in Bookings, Schedule.
                </Dialog.Description>
                {error && (
                  <div className="rounded-md border border-rose-200 bg-rose-50 p-4">
                    <div className="text-sm text-rose-700">{error}</div>
                  </div>
                )}
                <div>
                  <label
                    htmlFor="booking-timezone"
                    className="block text-sm font-bold text-gray-700"
                  >
                    Time zone
                  </label>
                  <select
                    id="booking-timezone"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="mt-2 block w-full rounded-md border-gray-300 bg-white px-2 py-3 focus:border-cyan-700 focus:ring-cyan-700 md:text-sm"
                  >
                    {!detectedListed && (
                      <option value={detected}>{detected}</option>
                    )}
                    {TIMEZONE_OPTIONS.map((opt) =>
                      opt.group ? (
                        <optgroup key={opt.group} label={opt.group}>
                          {opt.zones.map((z) => (
                            <option key={z.value} value={z.value}>
                              {z.label}
                            </option>
                          ))}
                        </optgroup>
                      ) : (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handleEnable}
                  disabled={isSaving}
                  className="rounded-md bg-myblue px-3 py-1.5 text-sm font-bold text-white shadow-sm hover:bg-myorange disabled:opacity-50"
                >
                  {isSaving ? 'Enabling...' : 'Enable Bookings'}
                </button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
