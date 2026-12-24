import promptsJson from '@/constants/prompts.json';
import { fillPrompt } from '@/utils/compositor/aiGeneration';

// How the editor's prompts are put together. Each prompt in prompts.json has a
// `system` (the role), an optional `rules` key naming one of the shared rule
// texts, and a `user_template` (the request). The rules go into the system
// message, so they are always sent and a user's edit of a request cannot remove
// them.

export type PromptRules = 'standard' | 'container' | 'shell' | 'creative';

export interface PromptSet {
  rules?: Partial<Record<PromptRules, string>>;
  [key: string]: any;
}

export interface BuiltPrompt {
  system: string;
  user: string;
}

const defaultPrompts = promptsJson as PromptSet;

// One of the shared rule texts.
export function promptRules(
  name: PromptRules,
  prompts: PromptSet = defaultPrompts
): string {
  return prompts.rules?.[name] || '';
}

// The system message of a prompt: its role, then the rules it names.
export function systemOf(
  key: string,
  prompts: PromptSet = defaultPrompts,
  rules?: PromptRules
): string {
  const prompt = prompts[key] || {};
  const ruleText = promptRules(rules || prompt.rules, prompts);
  return [prompt.system || '', ruleText].filter(Boolean).join('\n\n');
}

// Builds the two messages of a prompt from its key and the values of its
// placeholders. `rules` overrides the rule text the prompt names; `template`
// overrides its request (the Master Prompt Template of Creative Design).
export function buildPrompt(
  key: string,
  values: Record<string, string>,
  options: {
    prompts?: PromptSet;
    rules?: PromptRules;
    template?: string;
  } = {}
): BuiltPrompt {
  const prompts = options.prompts || defaultPrompts;
  const prompt = prompts[key];
  if (!prompt) throw new Error(`Unknown prompt: ${key}`);
  return {
    system: systemOf(key, prompts, options.rules),
    user: fillPrompt(options.template ?? prompt.user_template ?? '', values),
  };
}

// The request sent on a second try: the first request, then what was wrong
// with the first draft.
export function withFaults(user: string, faults: string[]): string {
  if (faults.length === 0) return user;
  return `${user}\n\nYour first draft had these problems. Write it again without them:\n${faults.map((fault) => `- ${fault}`).join('\n')}`;
}
