// Turns staging mode on or off, for the banner, Advanced and "Make it yours". The banner
// follows without a load. Refused or failed, it throws the words to show.
export async function switchStaging(on: boolean): Promise<void> {
  const response = await fetch('/api/staging', {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ on }),
  }).catch(() => null);
  if (!response?.ok) {
    throw new Error(
      response?.status === 401 || response?.status === 403
        ? 'Sign in again as an admin.'
        : 'Try again.'
    );
  }
  const banner = document.getElementById('staging-banner');
  banner?.classList.toggle('flex', on);
  banner?.classList.toggle('hidden', !on);
  // The settings panel of an editor sits under the header the banner is in.
  window.dispatchEvent(new Event('resize'));
  document.dispatchEvent(new CustomEvent('tractstack:staging', { detail: on }));
}
