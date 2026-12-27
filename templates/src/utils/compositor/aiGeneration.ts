import { TractStackAPI } from '@/utils/api';
import { sandboxTokenStore } from '@/stores/storykeep';
import { PressError, press, sandboxBuildStore } from '@/utils/press/api';
import { pressWords } from '@/utils/press/words';
import {
  ingestFaults,
  type IngestReport,
} from '@/utils/compositor/ingestReport';
import {
  llmKindMessage,
  parseLLMErrorCode,
  type LLMErrorKind,
  type LLMVendor,
} from '@/utils/compositor/llmErrors';

export interface LLMCallOptions {
  // The rules and the role. Sent as the system message.
  system: string;
  // The request. Sent as the user message.
  user: string;
  isSandboxMode: boolean;
  maxTokens?: number;
  // A JSON schema the reply must match. The reply is then JSON text.
  schema?: object;
  schemaName?: string;
  // Told of each reply: which vendor and model answered. A step uses it to
  // record what made a pane (paneMade.ts), since callLLM returns only the text.
  onReply?: (reply: LLMReply) => void;
}

export interface LLMReply {
  text: string;
  vendor: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  elapsedMs: number;
}

// A text-generation call that gave no usable reply. Its message is ready to
// show; kind and vendor say what happened.
export class LLMCallError extends Error {
  kind: LLMErrorKind;
  vendor: LLMVendor;
  constructor(kind: LLMErrorKind, vendor: LLMVendor) {
    super(llmKindMessage(kind, vendor));
    this.name = 'LLMCallError';
    this.kind = kind;
    this.vendor = vendor;
  }
}

// Fills {{NAME}} placeholders. Every occurrence of a name is replaced, and the
// value is inserted as it is: String.replace with a string would read "$&" or
// "$1" in a user's text as a pattern. A placeholder with no value is left alone.
export function fillPrompt(
  template: string,
  values: Record<string, string>
): string {
  return template.replace(/\{\{([A-Z0-9_]+)\}\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? values[name] : whole
  );
}

const DEFAULT_MAX_TOKENS = 5000;

const tenantIdOf = () =>
  (window as any).TRACTSTACK_CONFIG?.tenantId ||
  import.meta.env.PUBLIC_TENANTID ||
  'default';

function throwForError(error: string | undefined, fallback: string): never {
  const parsed = parseLLMErrorCode(error);
  if (parsed) throw new LLMCallError(parsed.kind, parsed.vendor);
  throw new Error(error || fallback);
}

// Sends one system and one user message to the site's text model and returns
// the finished reply with its vendor, model and token counts. A reply that was
// cut off or declined never comes back: it throws an LLMCallError.
export async function callLLMDetailed({
  system,
  user,
  isSandboxMode,
  maxTokens = DEFAULT_MAX_TOKENS,
  schema,
  schemaName,
}: LLMCallOptions): Promise<LLMReply> {
  const tenantId = tenantIdOf();
  const requestBody: Record<string, unknown> = {
    system,
    user,
    max_tokens: maxTokens,
  };
  if (schema) {
    requestBody.schema = schema;
    if (schemaName) requestBody.schema_name = schemaName;
  }

  let data: any;

  if (isSandboxMode && sandboxBuildStore.get() && !schema) {
    // In the sandbox a draft is open: the call is one of its changes.
    try {
      data = (
        await press('change', { id: sandboxBuildStore.get() }, { system, user })
      ).data;
    } catch (error) {
      if (!(error instanceof PressError)) throw error;
      throwForError(
        error.code.startsWith('llm:') ? error.code : pressWords(error.code),
        'Generation failed.'
      );
    }
  } else if (isSandboxMode) {
    const token = sandboxTokenStore.get();
    const response = await fetch(`/api/sandbox`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-ID': tenantId,
        'X-Sandbox-Token': token || '',
      },
      credentials: 'include',
      body: JSON.stringify({ action: 'llm', payload: requestBody }),
    });
    const json = await response.json().catch(() => null);
    if (!response.ok || !json?.success) {
      throwForError(
        json?.error,
        `Sandbox generation failed (${response.status})`
      );
    }
    data = json.data;
  } else {
    const api = new TractStackAPI(tenantId);
    const response = await api.post('/api/v1/llm/generate', requestBody);
    if (!response.success) {
      throwForError(response.error, 'Generation failed.');
    }
    data = response.data;
  }

  if (typeof data?.response !== 'string' || !data.response) {
    throw new Error('Generation returned no reply.');
  }

  return {
    text: data.response,
    vendor: data.vendor || '',
    model: data.model || '',
    inputTokens: data.usage?.input || 0,
    outputTokens: data.usage?.output || 0,
    elapsedMs: data.elapsed_ms || 0,
  };
}

// callLLMDetailed, for callers that only want the text.
export async function callLLM(options: LLMCallOptions): Promise<string> {
  const reply = await callLLMDetailed(options);
  options.onReply?.(reply);
  return reply.text;
}

// What counts against a reply when two drafts are compared: everything that was
// lost and that the model could have avoided. A link with no destination yet is
// not one: the site owner sets it.
export function faultCount(report: IngestReport): number {
  return report.items
    .filter(
      (item) =>
        !item.repaired &&
        item.kind !== 'link-unset' &&
        item.kind !== 'payload-dropped'
    )
    .reduce((sum, item) => sum + item.count, 0);
}

export interface CheckedResult<T> {
  result: T;
  report: IngestReport;
  // How many calls were made: 1, or 2 when a second try ran.
  calls: number;
  // What the first draft's report was, when a second try ran.
  firstReport?: IngestReport;
}

/**
 * One generation with at most one second try. `call` makes the request (given
 * the first draft's faults on the second try) and `ingest` turns the reply into
 * a result and a report.
 *
 * When the first draft has faults the model could have avoided, it is asked
 * once more with the list of them, and the draft with fewer faults is kept (the
 * first on a tie). A second try can never make things worse: if it fails for
 * any reason, the first draft stands. There is never a third call.
 */
export async function generateChecked<T>(options: {
  call: (faults: string[]) => Promise<string>;
  ingest: (reply: string) => Promise<{ result: T; report: IngestReport }>;
  // Told when a second try starts: how many faults the first draft had, and
  // the faults as the model is told them.
  onSecondTry?: (faultCount: number, faults: string[]) => void;
  secondTry?: boolean;
}): Promise<CheckedResult<T>> {
  const first = await options.ingest(await options.call([]));
  const firstFaults = faultCount(first.report);
  const faults = ingestFaults(first.report);
  if (options.secondTry === false || firstFaults === 0 || faults.length === 0) {
    return { ...first, calls: 1 };
  }

  options.onSecondTry?.(firstFaults, faults);
  try {
    const second = await options.ingest(await options.call(faults));
    if (faultCount(second.report) < firstFaults) {
      return { ...second, calls: 2, firstReport: first.report };
    }
  } catch (error) {
    console.warn('The second try failed; the first draft is kept.', error);
  }
  return { ...first, calls: 2, firstReport: first.report };
}
