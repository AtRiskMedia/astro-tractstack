import {
  llmKindMessage,
  parseLLMErrorCode,
} from '@/utils/compositor/llmErrors';
import { tooFewPoints } from '@/utils/hosted';

// What a person is told when a draft cannot go on.
const READ: Record<string, string> = {
  address: 'That does not look like an address. Check it and try again.',
  unreachable:
    "We couldn't reach that site. Check the address, or paste your words instead.",
  refused:
    'That site turns readers like ours away. Paste your words instead, or answer three questions.',
  empty:
    'We found too little to read there. Paste your words instead, or answer three questions.',
  'custom-url':
    'YouTube cannot look up an address with /c/ in it. Use the @handle, which is on your channel page.',
  'no-channel':
    'Your channel can be read in our sandbox, with nothing to set up. Make your draft there, then bring it here.',
  quota: 'YouTube has answered all it will today. Try again tomorrow.',
  'channel-key': 'YouTube did not answer. Try again in a while.',
};

export const readProblem = (code: string): string =>
  code.startsWith('read:') ? code.slice('read:'.length) : '';

const clock = (at: Date) =>
  at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

// When a day's limit starts again, in the reader's own time.
export function startsAgain(resets: string | undefined, now = new Date()) {
  const at = resets ? new Date(resets) : null;
  if (!at || Number.isNaN(at.getTime())) return 'at midnight';
  if (at.getHours() === 0 && at.getMinutes() === 0) return 'at midnight';
  const today = at.toDateString() === now.toDateString();
  return `at ${clock(at)} ${today ? 'today' : 'tomorrow'}, your time`;
}

export function limitWords(
  which: string,
  resets?: string,
  now = new Date(),
  left?: number,
  need?: number
): string {
  const again = startsAgain(resets, now);
  switch (which) {
    case 'points':
      return tooFewPoints(left, need, resets);
    case 'day':
      return `That's all the first drafts we can make today. Please check back tomorrow! We start fresh ${again}.`;
    case 'visitor':
    case 'address':
      return `You've made today's drafts. Check back tomorrow and you can start another: we start fresh ${again}.`;
    case 'changes':
      return "You've used the changes for this draft. You can still edit everything by hand, or keep it and carry on from there.";
    case 'who':
      return "You've looked for paths twice for this draft. Keep it, and you can go on looking on your own site.";
  }
  return 'That is all for today.';
}

// The words for an error's code; a message that is not a code is shown as it is.
export function pressWords(
  code: string,
  resets?: string,
  left?: number,
  need?: number
): string {
  const problem = readProblem(code);
  if (problem) return READ[problem] || "We couldn't read that.";
  if (code.startsWith('limit:'))
    return limitWords(code.slice(6), resets, new Date(), left, need);
  const llm = parseLLMErrorCode(code);
  if (llm) return llmKindMessage(llm.kind, llm.vendor);
  if (code === 'building') return 'You have a draft under way already.';
  if (code === 'unchecked') return 'Look at your paths first.';
  if (code === 'unfinished') return 'The draft is not finished yet.';
  if (code === 'failed') return 'Something went wrong. Try again.';
  return code;
}
