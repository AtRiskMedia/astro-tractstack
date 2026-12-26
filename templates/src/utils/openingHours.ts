import type { TimeBlock } from '@/types/tractstack';

export const DAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

export const OFFICE_HOURS: TimeBlock = { start: '09:00', end: '17:00' };

// Where a schedule with no hours starts.
export const WORKING_WEEK: Record<string, TimeBlock> = Object.fromEntries(
  DAYS.slice(0, 5).map((day) => [day, OFFICE_HOURS])
);

// What keeps these hours from offering any time, in words, or ''.
export function hoursError(hours: Record<string, TimeBlock>): string {
  const open = DAYS.filter((day) => hours[day]);
  if (open.length === 0) return 'Open at least one day.';
  // Two clock times written HH:MM compare as text.
  const wrong = open.find(
    (day) =>
      !hours[day].start || !hours[day].end || hours[day].end <= hours[day].start
  );
  return wrong
    ? `On ${wrong[0].toUpperCase()}${wrong.slice(1)}, the closing time must be after the opening time.`
    : '';
}
