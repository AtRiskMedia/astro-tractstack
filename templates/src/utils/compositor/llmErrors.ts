// A failed text-generation call comes back from the backend as a code,
// "llm:<kind>:<vendor>", never as display text. This file holds the words.

export type LLMErrorKind =
  | 'truncated'
  | 'refused'
  | 'key'
  | 'credit'
  | 'busy'
  | 'timeout'
  | 'off'
  | 'failed';

export type LLMVendor = 'claude' | 'aai' | '';

const KINDS: LLMErrorKind[] = [
  'truncated',
  'refused',
  'key',
  'credit',
  'busy',
  'timeout',
  'off',
  'failed',
];

export const vendorName = (vendor: LLMVendor): string =>
  vendor === 'claude'
    ? 'Claude'
    : vendor === 'aai'
      ? 'AssemblyAI'
      : 'the text service';

// Reads "llm:<kind>:<vendor>", or returns null for any other text.
export function parseLLMErrorCode(
  text: string | undefined | null
): { kind: LLMErrorKind; vendor: LLMVendor } | null {
  const match = /^llm:([a-z]+):([a-z]*)$/.exec((text || '').trim());
  if (!match) return null;
  const kind = (KINDS as string[]).includes(match[1])
    ? (match[1] as LLMErrorKind)
    : 'failed';
  const vendor = match[2] === 'claude' || match[2] === 'aai' ? match[2] : '';
  return { kind, vendor };
}

// The words for one kind of failure. hasAssemblyAI says an AssemblyAI key is
// stored, which is when removing the Claude key is a way out of "no credit".
export function llmKindMessage(
  kind: LLMErrorKind,
  vendor: LLMVendor,
  hasAssemblyAI = false
): string {
  const name = vendorName(vendor);
  switch (kind) {
    case 'truncated':
      return 'The reply was too long for this step, so nothing was used. Ask for less in one pane, or split it into two.';
    case 'refused':
      return 'The model declined this request. Reword it and try again.';
    case 'key':
      return `${name} rejected the API key. Check it under Advanced settings.`;
    case 'credit':
      return vendor === 'claude' && hasAssemblyAI
        ? 'Your Claude account is out of credit. Add credit with Claude, or remove the Claude key under Advanced settings to use AssemblyAI.'
        : `Your ${name} account is out of credit. Add credit with ${name}.`;
    case 'busy':
      return `${name} is busy. Wait a minute and try again.`;
    case 'timeout':
      return 'No reply came back in time. Try again.';
    case 'off':
      return 'Add a Claude or AssemblyAI key under Advanced settings to use this.';
    default:
      return `The request to ${name} failed. Try again.`;
  }
}

// Turns an error text from the backend into what the user reads: the words for
// a text-generation code, or the text itself when it is anything else.
export function llmErrorMessage(
  text: string | undefined | null,
  hasAssemblyAI = false
): string {
  const parsed = parseLLMErrorCode(text);
  if (!parsed) return text || '';
  return llmKindMessage(parsed.kind, parsed.vendor, hasAssemblyAI);
}
