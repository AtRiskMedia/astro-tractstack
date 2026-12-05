import { ProfileStorage } from '@/utils/profileStorage';

/**
 * The lead codeword reset. These calls go straight to Go from the browser (as the
 * StoryKeep forgot-password page does), so Go's limiter sees the visitor's address.
 */

function backend(): { goBackend: string; tenantId: string } {
  const config = (window as any).TRACTSTACK_CONFIG || {};
  return {
    goBackend:
      config.backendUrl ||
      import.meta.env.PUBLIC_GO_BACKEND ||
      'http://localhost:8080',
    tenantId: config.tenantId || import.meta.env.PUBLIC_TENANTID || 'default',
  };
}

/** Asks for a reset link; the answer is the same whether or not a profile exists. */
export async function requestCodewordReset(email: string): Promise<void> {
  const { goBackend, tenantId } = backend();
  try {
    await fetch(`${goBackend}/api/v1/auth/codeword/forgot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Tenant-ID': tenantId },
      body: JSON.stringify({ email }),
    });
  } catch (error) {
    console.error('Codeword reset request failed:', error);
  }
}

/** Whether a reset link's token is still usable. */
export async function checkCodewordResetToken(token: string): Promise<boolean> {
  const { goBackend, tenantId } = backend();
  try {
    const response = await fetch(
      `${goBackend}/api/v1/auth/codeword/token?token=${encodeURIComponent(token)}`,
      { headers: { 'X-Tenant-ID': tenantId } }
    );
    if (!response.ok) return false;
    const result = await response.json();
    return result?.valid === true;
  } catch {
    return false;
  }
}

/**
 * Sets the new codeword and signs the visitor in: the answer is a codeword sign-in's,
 * stored as the unlock form stores it.
 */
export async function resetCodeword(
  token: string,
  codeword: string
): Promise<{ success: boolean; error?: string; data?: any }> {
  const { goBackend, tenantId } = backend();
  const { sessionId } = ProfileStorage.prepareHandshakeData();
  try {
    const response = await fetch(`${goBackend}/api/v1/auth/codeword/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Tenant-ID': tenantId },
      body: JSON.stringify({ token, codeword, sessionId }),
    });
    const result = await response.json().catch(() => ({}));
    if (response.status === 429) {
      return {
        success: false,
        error: tooManyAttemptsMessage(response.headers.get('Retry-After')),
      };
    }
    if (!response.ok || !result.success) {
      return {
        success: false,
        error: result.error || 'This link is invalid or has expired.',
      };
    }
    ProfileStorage.storeSignIn(result);
    return { success: true, data: result };
  } catch (error) {
    console.error('Codeword reset failed:', error);
    return { success: false, error: 'Network error. Please try again.' };
  }
}

/** The lockout text, from a 429's Retry-After (seconds). */
export function tooManyAttemptsMessage(retryAfter: string | null): string {
  const seconds = Number(retryAfter);
  const minutes =
    Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds / 60) : 1;
  return `Too many attempts. Please try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
}
