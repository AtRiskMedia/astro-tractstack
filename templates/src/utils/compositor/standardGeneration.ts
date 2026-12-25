import {
  callLLM,
  fillPrompt,
  generateChecked,
  type LLMReply,
} from '@/utils/compositor/aiGeneration';
import {
  promptRules,
  withFaults,
  type PromptRules,
} from '@/utils/compositor/aiPrompts';
import {
  parseAiCopyHtml,
  parseAiPane,
  SHELL_SCHEMA,
  SHELL_SCHEMA_2COLS,
  type CopyClassMode,
} from '@/utils/compositor/aiPaneParser';

// The two generations a standard pane is made of, each checked by the real
// parser and given one second try when the parser reports faults.

const withRules = (system: string, rules: PromptRules) =>
  [system, promptRules(rules)].filter(Boolean).join('\n\n');

interface GenerationOptions {
  // The role part of the system message; the rules are added here.
  system: string;
  // The request, with its placeholders still in it.
  userTemplate: string;
  values: Record<string, string>;
  isSandboxMode: boolean;
  onSecondTry?: (faultCount: number, faults: string[]) => void;
  // Told of each reply of this generation (see LLMCallOptions.onReply).
  onReply?: (reply: LLMReply) => void;
}

// Asks for a design shell (JSON, held to the shell schema) and returns it as
// text. What the parser would drop from it is the measure of a second try.
export async function generateShell(
  options: GenerationOptions & { grid: boolean; maxTokens?: number }
): Promise<string> {
  const user = fillPrompt(options.userTemplate, options.values);
  const { result } = await generateChecked({
    call: (faults) =>
      callLLM({
        system: withRules(options.system, 'shell'),
        user: withFaults(user, faults),
        isSandboxMode: options.isSandboxMode,
        maxTokens: options.maxTokens,
        schema: options.grid ? SHELL_SCHEMA_2COLS : SHELL_SCHEMA,
        schemaName: 'design_shell',
        onReply: options.onReply,
      }),
    ingest: async (reply) => ({
      result: reply,
      report: parseAiPane(reply, options.grid ? ['', ''] : '', 'shell-check')
        .report,
    }),
    onSecondTry: options.onSecondTry,
  });
  return result;
}

// Asks for the HTML of one text area and returns it as text.
export async function generateCopy(
  options: GenerationOptions & {
    rules: Extract<PromptRules, 'standard' | 'container'>;
    maxTokens?: number;
  }
): Promise<string> {
  const user = fillPrompt(options.userTemplate, options.values);
  const mode: CopyClassMode =
    options.rules === 'container' ? { container: {} } : 'free';
  const { result } = await generateChecked({
    call: (faults) =>
      callLLM({
        system: withRules(options.system, options.rules),
        user: withFaults(user, faults),
        isSandboxMode: options.isSandboxMode,
        maxTokens: options.maxTokens,
        onReply: options.onReply,
      }),
    ingest: async (reply) => ({
      result: reply,
      report: parseAiCopyHtml(reply, 'copy-check', mode).report,
    }),
    onSecondTry: options.onSecondTry,
  });
  return result;
}
