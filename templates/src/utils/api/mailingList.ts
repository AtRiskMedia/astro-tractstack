import { goBackendUrl } from '@/utils/goBackend';

// The mailing list. These calls go straight to Go from the browser, as the contact form's
// do, so Go's limiter sees the visitor's own address.

function send(path: string, body: Record<string, unknown>): Promise<Response> {
  const config = (window as any).TRACTSTACK_CONFIG || {};
  return fetch(`${goBackendUrl()}/api/v1/list/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Tenant-ID':
        config.tenantId || import.meta.env.PUBLIC_TENANTID || 'default',
    },
    body: JSON.stringify(body),
  });
}

export interface JoinRequest {
  firstName: string;
  email: string;
  // The trap field: people never see it.
  website: string;
  source: 'list' | 'sandbox';
  page: string;
  // What a sandbox draft was made from.
  note?: string;
}

export async function joinList(
  request: JoinRequest
): Promise<'joined' | 'error' | 'limited'> {
  try {
    const response = await send('join', {
      ...request,
      sessionId: (window as any).TRACTSTACK_CONFIG?.sessionId || '',
    });
    if (response.ok) return 'joined';
    return response.status === 429 ? 'limited' : 'error';
  } catch {
    return 'error';
  }
}

// Answers '' once they have left, or why they have not.
export async function leaveList(token: string): Promise<string> {
  try {
    const response = await send('leave', { token });
    if (response.ok) return '';
    const answer = await response.json().catch(() => ({}));
    return answer.error || 'That did not work. Please try again later.';
  } catch {
    return 'That did not work. Please try again later.';
  }
}
