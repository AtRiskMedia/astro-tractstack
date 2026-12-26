import { useState } from 'react';
import type { BrandConfigState, TimeBlock } from '@/types/tractstack';
import type { FormStateReturn } from '@/hooks/useFormState';
import { TIMEZONE_OPTIONS } from '@/components/form/bookings/timezones';
import WeeklyHours from '@/components/form/bookings/WeeklyHours';

interface SchedulingSectionProps {
  formState: FormStateReturn<BrandConfigState>;
}

function getUtcFromWallTime(wallTimeIso: string, timeZone: string): string {
  const [datePart, timePart] = wallTimeIso.split('T');
  const [year, month, day] = datePart.split('-').map(Number);
  const [hour, minute] = timePart.split(':').map(Number);

  const pad = (n: number) => n.toString().padStart(2, '0');
  const pseudoUtc = new Date(
    `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:00Z`
  );

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(pseudoUtc);
  const getPart = (type: string) => parts.find((p) => p.type === type)?.value;

  const tzDate = new Date(
    `${getPart('year')}-${getPart('month')}-${getPart('day')}T${getPart('hour')}:${getPart('minute')}:00Z`
  );
  const diff = pseudoUtc.getTime() - tzDate.getTime();

  return new Date(pseudoUtc.getTime() + diff).toISOString();
}

export default function SchedulingSection({
  formState,
}: SchedulingSectionProps) {
  const { state, updateField } = formState;
  const config = state.scheduling;
  const [newBlock, setNewBlock] = useState<TimeBlock>({ start: '', end: '' });

  const addUnavailableBlock = () => {
    if (!newBlock.start || !newBlock.end) return;

    const startUtc = getUtcFromWallTime(newBlock.start, config.timezone);
    const endUtc = getUtcFromWallTime(newBlock.end, config.timezone);

    const updated = [
      ...config.unavailableHours,
      { start: startUtc, end: endUtc },
    ];
    updateField('scheduling', { ...config, unavailableHours: updated });
    setNewBlock({ start: '', end: '' });
  };

  const removeUnavailableBlock = (index: number) => {
    const updated = config.unavailableHours.filter((_, i) => i !== index);
    updateField('scheduling', { ...config, unavailableHours: updated });
  };

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
      <h3 className="mb-6 text-xl font-extrabold text-gray-900">Schedule</h3>
      <div className="space-y-10 divide-y divide-gray-100">
        <div className="pt-2">
          <div className="grid grid-cols-1 gap-x-6 gap-y-8 md:grid-cols-6 xl:grid-cols-12">
            <div className="md:col-span-3 xl:col-span-4">
              <label className="block text-xs font-black uppercase tracking-widest text-gray-500">
                Timezone
              </label>
              <select
                value={config.timezone}
                onChange={(e) =>
                  updateField('scheduling', {
                    ...config,
                    timezone: e.target.value,
                  })
                }
                className="mt-2 block w-full rounded-md border-gray-300 bg-white px-2 py-3 focus:border-cyan-700 focus:ring-cyan-700 md:text-sm"
              >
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
              <p className="mt-1 text-xs font-bold uppercase text-gray-400">
                Stored: {config.timezone}
              </p>
            </div>
            <div className="md:col-span-3 xl:col-span-4">
              <label className="block text-xs font-black uppercase tracking-widest text-gray-500">
                Buffer Gap (Minutes)
              </label>
              <input
                type="number"
                value={config.bufferGapsMinutes}
                onChange={(e) =>
                  updateField('scheduling', {
                    ...config,
                    bufferGapsMinutes: parseInt(e.target.value) || 0,
                  })
                }
                className="mt-2 block w-full rounded-md border-gray-300 px-2 py-3 focus:border-cyan-700 focus:ring-cyan-700 md:text-sm"
              />
            </div>
            <div className="md:col-span-3 xl:col-span-4">
              <label className="block text-xs font-black uppercase tracking-widest text-gray-500">
                Max Duration (Minutes)
              </label>
              <input
                type="number"
                value={config.maxLengthMinutes}
                onChange={(e) =>
                  updateField('scheduling', {
                    ...config,
                    maxLengthMinutes: parseInt(e.target.value) || 0,
                  })
                }
                className="mt-2 block w-full rounded-md border-gray-300 px-2 py-3 focus:border-cyan-700 focus:ring-cyan-700 md:text-sm"
              />
            </div>
            <div className="md:col-span-3 xl:col-span-4">
              <label className="block text-xs font-black uppercase tracking-widest text-gray-500">
                Allow Remote Booking
              </label>
              <label className="mt-2 flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={config.remoteOnly ? true : config.allowRemote}
                  disabled={config.remoteOnly}
                  onChange={(e) =>
                    updateField('scheduling', {
                      ...config,
                      allowRemote: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-gray-300 text-cyan-700 focus:ring-cyan-700 disabled:opacity-50"
                />
                <span className="text-sm font-bold text-gray-700">
                  Enable remote option in checkout
                </span>
              </label>
            </div>
            <div className="md:col-span-3 xl:col-span-4">
              <label className="block text-xs font-black uppercase tracking-widest text-gray-500">
                Remote Only
              </label>
              <label className="mt-2 flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={config.remoteOnly}
                  onChange={(e) =>
                    updateField('scheduling', {
                      ...config,
                      remoteOnly: e.target.checked,
                      allowRemote: e.target.checked ? true : config.allowRemote,
                    })
                  }
                  className="h-4 w-4 rounded border-gray-300 text-cyan-700 focus:ring-cyan-700"
                />
                <span className="text-sm font-bold text-gray-700">
                  Force all bookings to remote
                </span>
              </label>
            </div>
          </div>
        </div>

        <div className="pt-10">
          <h4 className="text-sm font-black uppercase tracking-widest text-gray-400">
            Weekly Business Hours
          </h4>
          <div className="mt-6 space-y-6">
            <WeeklyHours
              hours={config.businessHours}
              onChange={(businessHours) =>
                updateField('scheduling', { ...config, businessHours })
              }
            />
          </div>
        </div>

        <div className="pt-10">
          <h4 className="text-sm font-black uppercase tracking-widest text-gray-400">
            Blackout Dates
          </h4>
          <div className="mt-6 space-y-6">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3 xl:grid-cols-4">
              <input
                type="datetime-local"
                value={newBlock.start}
                onChange={(e) =>
                  setNewBlock({ ...newBlock, start: e.target.value })
                }
                className="rounded-md border-gray-300 px-2 py-3 focus:border-cyan-700 focus:ring-cyan-700 md:text-sm"
              />
              <input
                type="datetime-local"
                value={newBlock.end}
                onChange={(e) =>
                  setNewBlock({ ...newBlock, end: e.target.value })
                }
                className="rounded-md border-gray-300 px-2 py-3 focus:border-cyan-700 focus:ring-cyan-700 md:text-sm"
              />
              <button
                type="button"
                onClick={addUnavailableBlock}
                className="inline-flex justify-center rounded-md border border-transparent bg-cyan-600 px-6 py-3 text-sm font-black uppercase tracking-widest text-white shadow-sm hover:bg-cyan-500 md:col-span-1"
              >
                Add Blackout
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {config.unavailableHours.map((block: TimeBlock, idx: number) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-lg border border-gray-100 bg-gray-50 p-4 shadow-sm"
                >
                  <div className="flex flex-col">
                    <span className="text-xs font-black uppercase text-gray-400">
                      Closed Period
                    </span>
                    <span className="text-xs font-bold text-gray-700">
                      {new Date(block.start).toLocaleString('en-US', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                        timeZone: config.timezone,
                      })}{' '}
                      —{' '}
                      {new Date(block.end).toLocaleString('en-US', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                        timeZone: config.timezone,
                      })}
                    </span>
                  </div>
                  <button
                    onClick={() => removeUnavailableBlock(idx)}
                    className="ml-4 rounded-full p-1 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600"
                  >
                    <svg
                      className="h-5 w-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
