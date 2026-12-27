import { arrivalOf, type Arrival } from './arrival';

const VERBOSE = false;

/**
 * Calls the backend's /api/v1/auth/visit endpoint to create a new session.
 * This function is decoupled from Astro-specific objects.
 * @param tenantId The tenant ID to use for the backend request.
 * @param arrival Where the visitor came from, when it is known.
 * @returns A promise that resolves to the new session object from the backend.
 */
export async function createBackendSession(
  tenantId: string,
  arrival?: Arrival
): Promise<{ sessionId: string; fingerprintId?: string }> {
  const goBackend = import.meta.env.PUBLIC_GO_BACKEND;

  if (VERBOSE)
    console.log(
      `[session.ts] createBackendSession called for tenant: ${tenantId}`
    );

  try {
    const response = await fetch(`${goBackend}/api/v1/auth/visit`, {
      method: 'POST',
      headers: {
        'X-Tenant-ID': tenantId,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ arrival }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error(
        `Backend session creation failed: ${response.status}`,
        errorBody
      );
      throw new Error(`Backend session creation failed: ${response.status}`);
    }

    const result = await response.json();
    if (VERBOSE)
      console.log(`[session.ts] createBackendSession success:`, result);

    if (!result.sessionId) {
      console.error('Backend did not return a sessionId on warming', result);
      throw new Error('Backend did not return a sessionId');
    }
    // The cookie stores the fingerprint id signed by Go; only a signed cookie
    // restores a session.
    return {
      sessionId: result.sessionId,
      fingerprintId: result.fingerprintToken,
    };
  } catch (error) {
    console.error('Failed to initialize backend session:', error);
    throw error;
  }
}

interface CookieContext {
  url: URL;
  request: Request;
  cookies: {
    get: (name: string) => { value?: string } | undefined;
    set: (name: string, value: string, options?: any) => void;
  };
}

/**
 * The signed visitor id. It only restores the session after a server restart,
 * so it lasts as long as the session cookie. client/app.js keeps both for a
 * visitor who turned on "Remember my preferences".
 */
function setFingerprintCookie(astro: CookieContext, token: string): void {
  astro.cookies.set('tractstack_fingerprint', token, {
    httpOnly: false,
    secure: import.meta.env.PROD,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24, // 24 hours
  });
}

/**
 * Get or create a session ID with proper validation
 * Used by every public page: [...slug].astro and context/[...contextSlug].astro
 */
export async function getOrSetSessionId(
  astro: CookieContext,
  tenantId: string
): Promise<string> {
  // Check if we already have a session ID in the cookie
  let sessionId = astro.cookies.get('tractstack_session_id')?.value;
  const fingerprintId = astro.cookies.get('tractstack_fingerprint')?.value;
  const arrival = arrivalOf(astro.url, astro.request.headers);

  if (VERBOSE)
    console.log(`[session.ts] getOrSetSessionId - Cookies Found:`, {
      sessionId,
      fingerprintId,
    });

  if (sessionId) {
    // Validate session exists in backend before using it; one that a server
    // restart lost comes back as the same visitor
    const fingerprintToken = await validateSessionWithBackend(
      sessionId,
      fingerprintId,
      tenantId,
      // Someone already here: only a campaign's link is a new arrival.
      arrival?.code ? { code: arrival.code } : undefined
    );

    if (VERBOSE)
      console.log(
        `[session.ts] Session Validation Result:`,
        fingerprintToken !== null
      );

    if (fingerprintToken === undefined) {
      // The backend could not answer. The visitor keeps their cookies, and the
      // browser restores the session when it connects.
      return sessionId;
    }

    if (fingerprintToken === null) {
      console.warn(`Session ${sessionId} invalid, creating new session`);
      sessionId = ''; // Force new session creation
    } else if (fingerprintToken && fingerprintToken !== fingerprintId) {
      setFingerprintCookie(astro, fingerprintToken);
    }
  }

  if (!sessionId) {
    if (VERBOSE)
      console.log(`[session.ts] No valid session found. Creating new one...`);

    // Call backend to generate collision-free session ID AND warm session
    const sessionData = await createBackendSession(tenantId, arrival);
    sessionId = sessionData.sessionId;

    // Set cookie with backend-provided session ID
    astro.cookies.set('tractstack_session_id', sessionId, {
      httpOnly: false, // Client needs to read for SSE handshake
      secure: import.meta.env.PROD,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24, // 24 hours
    });

    if (sessionData.fingerprintId) {
      setFingerprintCookie(astro, sessionData.fingerprintId);
    }
    if (VERBOSE)
      console.log(`[session.ts] New Cookies Set:`, {
        sessionId,
        fingerprintId: sessionData.fingerprintId,
      });
  }

  return sessionId;
}

/**
 * Make sure the backend knows a session, restoring it from the signed visitor id
 * after a server restart
 * @returns The session's signed visitor id, null when there is no session, or
 * undefined when the backend could not answer.
 */
async function validateSessionWithBackend(
  sessionId: string,
  fingerprintToken: string | undefined,
  tenantId: string,
  arrival?: Arrival
): Promise<string | null | undefined> {
  const goBackend = import.meta.env.PUBLIC_GO_BACKEND;

  if (VERBOSE)
    console.log(`[session.ts] Validating session with backend...`, {
      sessionId,
    });

  try {
    const response = await fetch(`${goBackend}/api/v1/auth/visit`, {
      method: 'POST',
      headers: {
        'X-Tenant-ID': tenantId,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sessionId, fingerprintToken, arrival }),
    });

    if (!response.ok) {
      if (VERBOSE)
        console.log(
          `[session.ts] Validation returned non-200 status:`,
          response.status
        );
      return response.status >= 500 ? undefined : null;
    }

    const result = await response.json();
    return result.success === true ? result.fingerprintToken || '' : null;
  } catch (error) {
    console.warn('Session validation failed:', error);
    if (VERBOSE) console.log(`[session.ts] Validation network error:`, error);
    return undefined;
  }
}
