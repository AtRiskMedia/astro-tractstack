// The booking time zones StoryKeep offers, grouped as the Schedule tab and the
// Bookings time zone dialog show them.
export const TIMEZONE_OPTIONS = [
  {
    group: 'North America (Canada & US)',
    zones: [
      { label: 'Pacific Time (Vancouver / BC)', value: 'America/Vancouver' },
      {
        label: 'Pacific Time (Los Angeles / Seattle)',
        value: 'America/Los_Angeles',
      },
      {
        label: 'Mountain Time (Edmonton / Calgary)',
        value: 'America/Edmonton',
      },
      { label: 'Mountain Time (Denver / Salt Lake)', value: 'America/Denver' },
      { label: 'Mountain Time - No DST (Phoenix)', value: 'America/Phoenix' },
      { label: 'Central Time (Winnipeg)', value: 'America/Winnipeg' },
      { label: 'Central Time (Chicago / Dallas)', value: 'America/Chicago' },
      { label: 'Eastern Time (Toronto / Montreal)', value: 'America/Toronto' },
      { label: 'Eastern Time (New York / Miami)', value: 'America/New_York' },
      { label: 'Atlantic Time (Halifax)', value: 'America/Halifax' },
      { label: "Newfoundland Time (St. John's)", value: 'America/St_Johns' },
      { label: 'Alaska Time (Anchorage)', value: 'America/Anchorage' },
      { label: 'Hawaii Time (Honolulu)', value: 'Pacific/Honolulu' },
    ],
  },
  {
    group: 'Latin America',
    zones: [
      { label: 'Mexico City', value: 'America/Mexico_City' },
      { label: 'Bogota / Lima', value: 'America/Bogota' },
      { label: 'São Paulo', value: 'America/Sao_Paulo' },
    ],
  },
  {
    group: 'Europe & Africa',
    zones: [
      { label: 'London / Dublin', value: 'Europe/London' },
      { label: 'Paris / Berlin / Rome', value: 'Europe/Paris' },
      { label: 'Athens / Cairo', value: 'Europe/Athens' },
      { label: 'Lagos', value: 'Africa/Lagos' },
      { label: 'Johannesburg', value: 'Africa/Johannesburg' },
    ],
  },
  {
    group: 'Asia & Oceania',
    zones: [
      { label: 'Dubai', value: 'Asia/Dubai' },
      { label: 'Singapore / HK', value: 'Asia/Singapore' },
      { label: 'Tokyo', value: 'Asia/Tokyo' },
      { label: 'Sydney / Melbourne', value: 'Australia/Sydney' },
      { label: 'Auckland', value: 'Pacific/Auckland' },
    ],
  },
  { label: 'UTC / GMT', value: 'UTC' },
];

/** Every zone value in TIMEZONE_OPTIONS. */
export function listedTimezones(): string[] {
  return TIMEZONE_OPTIONS.flatMap((opt) =>
    opt.zones ? opt.zones.map((z) => z.value) : opt.value ? [opt.value] : []
  );
}

/** The browser's IANA time zone, or UTC when the browser reports none. */
export function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
