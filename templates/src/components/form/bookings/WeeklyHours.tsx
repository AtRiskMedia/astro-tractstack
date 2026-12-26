import { DAYS, OFFICE_HOURS } from '@/utils/openingHours';
import type { TimeBlock } from '@/types/tractstack';

interface WeeklyHoursProps {
  hours: Record<string, TimeBlock>;
  onChange: (hours: Record<string, TimeBlock>) => void;
}

// A switch for each day of the week, and the hours of each open day.
export default function WeeklyHours({ hours, onChange }: WeeklyHoursProps) {
  const updateHours = (day: string, field: keyof TimeBlock, value: string) =>
    onChange({
      ...hours,
      [day]: { ...(hours[day] ?? OFFICE_HOURS), [field]: value },
    });

  const toggleDay = (day: string) => {
    const updated = { ...hours };
    if (updated[day]) {
      delete updated[day];
    } else {
      updated[day] = OFFICE_HOURS;
    }
    onChange(updated);
  };

  return (
    <div className="space-y-6">
      {DAYS.map((day) => (
        <div
          key={day}
          className="flex flex-wrap items-center gap-4 md:flex-nowrap"
        >
          <div className="w-24 text-sm font-bold capitalize text-gray-900 md:w-32">
            {day}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={!!hours[day]}
            aria-label={`Open on ${day}`}
            onClick={() => toggleDay(day)}
            className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-cyan-700 focus:ring-offset-2 ${hours[day] ? 'bg-cyan-600' : 'bg-gray-200'}`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${hours[day] ? 'translate-x-5' : 'translate-x-0'}`}
            />
          </button>
          {hours[day] && (
            <div className="flex items-center space-x-3">
              <input
                type="time"
                aria-label={`Opens on ${day}`}
                value={hours[day].start}
                onChange={(e) => updateHours(day, 'start', e.target.value)}
                className="rounded-md border-gray-300 px-2 shadow-sm focus:border-cyan-700 focus:ring-cyan-700 md:text-sm"
              />
              <span className="text-xs font-bold text-gray-400">TO</span>
              <input
                type="time"
                aria-label={`Closes on ${day}`}
                value={hours[day].end}
                onChange={(e) => updateHours(day, 'end', e.target.value)}
                className="rounded-md border-gray-300 px-2 shadow-sm focus:border-cyan-700 focus:ring-cyan-700 md:text-sm"
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
