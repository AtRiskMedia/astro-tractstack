// Connecting Google Calendar or YouTube leaves the site for Google, which returns to
// Advanced. This remembers, for this browser tab, that Your StoryKeep was left for it.
const KEY = 'storykeep-setup-left-for';

export type LeftFor = 'calendar' | 'youtube';

// null: it was left from Advanced itself.
export function noteLeaving(leftFor: LeftFor | null): void {
  if (leftFor) sessionStorage.setItem(KEY, leftFor);
  else sessionStorage.removeItem(KEY);
}

export const leftFromSetup = (): boolean =>
  sessionStorage.getItem(KEY) !== null;

// What Your StoryKeep was left for, once, and how it went: null when it was not.
export function takeSetupReturn(
  search: string
): { leftFor: LeftFor; connected: boolean } | null {
  const leftFor = sessionStorage.getItem(KEY) as LeftFor | null;
  const params = new URLSearchParams(search);
  const status = params.get('youtube') || params.get('google');
  if (!leftFor || !status) return null;
  sessionStorage.removeItem(KEY);
  return { leftFor, connected: status === 'connected' };
}
