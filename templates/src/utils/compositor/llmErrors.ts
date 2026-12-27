import { accountName, type TextServiceId } from '@/constants/textServices';
import { HOST_EMAIL } from '@/utils/hosted';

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

export type LLMVendor = TextServiceId | '';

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

const VENDORS = ['included', 'claude', 'openai', 'gemini', 'aai'];

// Reads "llm:<kind>:<vendor>", or returns null for any other text.
export function parseLLMErrorCode(
  text: string | undefined | null
): { kind: LLMErrorKind; vendor: LLMVendor } | null {
  const match = /^llm:([a-z]+):([a-z]*)$/.exec((text || '').trim());
  if (!match) return null;
  const kind = (KINDS as string[]).includes(match[1])
    ? (match[1] as LLMErrorKind)
    : 'failed';
  const vendor = VENDORS.includes(match[2]) ? (match[2] as LLMVendor) : '';
  return { kind, vendor };
}

// On a hosted site's points there is no key and no account to look at.
function includedMessage(kind: LLMErrorKind): string {
  switch (kind) {
    case 'credit':
      return "You're out of points. Advanced shows your points.";
    case 'busy':
    case 'failed':
      return "We can't write just now. Try again in a few minutes.";
    case 'key':
      return `Points are not switched on for this site. Write to ${HOST_EMAIL}.`;
  }
  return '';
}

// The words for one kind of failure.
export function llmKindMessage(kind: LLMErrorKind, vendor: LLMVendor): string {
  if (vendor === 'included') {
    const words = includedMessage(kind);
    if (words) return words;
  }
  const name = accountName(vendor);
  switch (kind) {
    case 'truncated':
      return 'The reply was too long for this step, so nothing was used. Ask for less in one pane, or split it into two.';
    case 'refused':
      return 'The model declined this request. Reword it and try again.';
    case 'key':
      return `${name} rejected the API key. Check it under Advanced settings.`;
    case 'credit':
      return `Your ${name} account is out of credit. Add credit there, or choose another service under Advanced settings.`;
    case 'busy':
      return `${name} is busy. Wait a minute and try again.`;
    case 'timeout':
      return 'No reply came back in time. Try again.';
    case 'off':
      return 'Choose what writes your designs and copy, under Advanced settings, to use this.';
    default:
      return `The request to ${name} failed. Try again.`;
  }
}

// Turns an error text from the backend into what the user reads: the words for
// a text-generation code, or the text itself when it is anything else.
export function llmErrorMessage(text: string | undefined | null): string {
  const parsed = parseLLMErrorCode(text);
  if (!parsed) return text || '';
  return llmKindMessage(parsed.kind, parsed.vendor);
}
