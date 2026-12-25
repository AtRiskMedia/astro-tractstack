import { goBackendUrl } from '@/utils/goBackend';
import type {
  DomainsJob,
  DomainsLookup,
  DomainsState,
} from '@/types/tractstack';

// The calls of the Domains section and its wizard. Only the main admin of the default
// tenant passes them; on an install where no job could run (a developer copy) every one
// answers "not found".

interface DomainsAnswer<T> {
  // The HTTP status, or 0 when there was no answer at all.
  status: number;
  data?: T;
  error?: string;
}

function goBackend(): string {
  return goBackendUrl().replace(/\/$/, '');
}

// One request, with the body of an answer that is not 2xx kept: a refused job names the
// job that is in the way (409).
async function domainsRequest<T>(
  tenantId: string,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: unknown
): Promise<DomainsAnswer<T>> {
  try {
    const response = await fetch(`${goBackend()}${path}`, {
      method,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-ID': tenantId,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data: any = undefined;
    try {
      data = await response.json();
    } catch {
      data = undefined;
    }
    return {
      status: response.status,
      data: data as T,
      error: response.ok ? undefined : data?.error || `HTTP ${response.status}`,
    };
  } catch (error) {
    return {
      status: 0,
      error: error instanceof Error ? error.message : 'Network error',
    };
  }
}

// The site's names, or null where the section is not offered: not the main admin of the
// default tenant, or an install where no job could run.
export async function getDomainsState(
  tenantId: string
): Promise<DomainsState | null> {
  const answer = await domainsRequest<DomainsState>(
    tenantId,
    'GET',
    '/api/v1/domains'
  );
  if (answer.status !== 200 || !answer.data || !answer.data.domain) {
    return null;
  }
  return answer.data;
}

export async function lookupDomains(
  tenantId: string,
  names: string[]
): Promise<{ lookups: DomainsLookup[]; error?: string }> {
  const answer = await domainsRequest<{ names: DomainsLookup[] }>(
    tenantId,
    'POST',
    '/api/v1/domains/lookup',
    { names }
  );
  if (answer.status !== 200 || !answer.data) {
    return { lookups: [], error: answer.error || 'The lookup failed.' };
  }
  return { lookups: answer.data.names || [] };
}

// Queues a job. busy is the id of the job that is in the way, when one is.
export async function queueDomainsJob(
  tenantId: string,
  action: 'check' | 'set' | 'promote',
  names: string[]
): Promise<{ jobId?: string; busy?: string; error?: string }> {
  const answer = await domainsRequest<{ jobId?: string }>(
    tenantId,
    'POST',
    '/api/v1/domains/jobs',
    { action, names }
  );
  if (answer.status === 200 && answer.data?.jobId) {
    return { jobId: answer.data.jobId };
  }
  // On a multi-tenant install the job in the way may be another tenant's: it is then
  // not named.
  if (answer.status === 409) {
    return { busy: answer.data?.jobId || 'another' };
  }
  return { error: answer.error || 'The job could not be queued.' };
}

// "I don't want it": the domain named when the site was ordered is offered no more.
export async function declineWantedDomain(tenantId: string): Promise<boolean> {
  const answer = await domainsRequest<{ ok?: boolean }>(
    tenantId,
    'DELETE',
    '/api/v1/domains/wanted'
  );
  return answer.status === 200;
}

export async function getDomainsJob(
  tenantId: string,
  jobId: string
): Promise<{ job?: DomainsJob; error?: string }> {
  const answer = await domainsRequest<DomainsJob>(
    tenantId,
    'GET',
    `/api/v1/domains/jobs/${encodeURIComponent(jobId)}`
  );
  if (answer.status !== 200 || !answer.data) {
    return { error: answer.error || 'The job could not be read.' };
  }
  return { job: answer.data };
}
