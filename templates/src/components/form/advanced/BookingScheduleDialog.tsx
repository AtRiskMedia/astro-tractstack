import { useState } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import WeeklyHours from '@/components/form/bookings/WeeklyHours';
import { WORKING_WEEK, hoursError } from '@/utils/openingHours';
import type { BookingSchedule } from '@/utils/api/featuresConfig';
import {
  TIMEZONE_OPTIONS,
  browserTimezone,
  listedTimezones,
} from '@/components/form/bookings/timezones';

interface BookingScheduleDialogProps {
  // What the site has not stored yet; only that is asked for.
  needsTimezone: boolean;
  needsHours: boolean;
  // Stores the schedule and switches Bookings on; rejects with a message to show.
  onEnable: (schedule: BookingSchedule) => Promise<void>;
  onCancel: () => void;
}

// Bookings needs a time zone and at least one open day for a visitor to find a time, so
// switching it on asks for what is not stored. The browser's zone is preselected (one the
// list does not name is offered by its IANA name), and so is a Monday to Friday week.
export default function BookingScheduleDialog({
  needsTimezone,
  needsHours,
  onEnable,
  onCancel,
}: BookingScheduleDialogProps) {
  const detected = browserTimezone();
  const detectedListed = listedTimezones().includes(detected);
  const [timezone, setTimezone] = useState(detected);
  const [businessHours, setBusinessHours] = useState(WORKING_WEEK);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const handleEnable = async () => {
    const problem = needsHours ? hoursError(businessHours) : '';
    setError(problem);
    if (problem) return;
    setIsSaving(true);
    try {
      await onEnable({
        ...(needsTimezone && { timezone }),
        ...(needsHours && { businessHours }),
      });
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
                When can people book you?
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
                  Visitors are offered times inside these hours. You can change
                  them later in Bookings, Schedule.
                </Dialog.Description>
                {error && (
                  <div className="rounded-md border border-rose-200 bg-rose-50 p-4">
                    <div className="text-sm text-rose-700">{error}</div>
                  </div>
                )}
                {needsTimezone && (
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
                )}
                {needsHours && (
                  <WeeklyHours
                    hours={businessHours}
                    onChange={setBusinessHours}
                  />
                )}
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
