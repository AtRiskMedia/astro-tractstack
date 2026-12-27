import type { PaneNode } from '@/types/compositorTypes';
import type { LLMReply } from '@/utils/compositor/aiGeneration';
import type { PressBrief } from '@/utils/press/api';
import { ingestLost, type IngestReport } from '@/utils/compositor/ingestReport';

// The installed astro-tractstack version, set by the integration at build time
// (index.ts). It is the version whose prompts ran: prompts.json is copied into
// each site from the installed package.
declare const __TRACTSTACK_RELEASE__: string | undefined;

/**
 * What made a pane: one record for each time an editor step wrote it.
 *
 * It says which step, which model answered each generation the step ran, which
 * release's prompts were used, when, and what the ingest report listed as lost.
 * It does not hold the user's own words: a brief can name anything, and the
 * record says what made the pane, not what was asked.
 *
 * The record is kept beside the pane (the backend's pane_meta table, key
 * "made") and is sent only to a signed-in admin or editor.
 */
export type MadeStep =
  | 'standard-design'
  | 'library-copy'
  | 'creative-design'
  | 're-style'
  | 're-color'
  | 'rewrite-from-moment'
  | 'video-page'
  | 'paste-html'
  | 'first-draft'
  | 'change-section';

export interface MadeCall {
  // The prompt's key in prompts.json, or the recipe section's name.
  prompt: string;
  // As the backend's reply names them.
  vendor: string;
  model: string;
  // Whether the generation was asked a second time.
  secondTry: boolean;
}

export interface MadeRecord {
  step: MadeStep;
  // One entry for each generation the step ran. Empty when no model was asked.
  calls: MadeCall[];
  release: string;
  // ISO time of the accept.
  when: string;
  // The kinds the ingest report listed as lost, with their counts.
  lost: { kind: string; count: number }[];
}

export interface PaneMeta {
  made?: MadeRecord[];
  // What a section of a first draft was made from, for changing it by the same rules.
  brief?: PressBrief;
}

// A pane keeps this many records, newest first.
export const MADE_HISTORY = 10;

export const STEP_NAMES: Record<MadeStep, string> = {
  'standard-design': 'Standard Design',
  'library-copy': 'Design Library',
  'creative-design': 'Creative Design',
  're-style': 'Re-Style',
  're-color': 'Re-Color',
  'rewrite-from-moment': 'Rewrite from the moment',
  'video-page': 'Video page',
  'paste-html': 'Paste HTML',
  'first-draft': 'First draft',
  'change-section': 'Change this section',
};

export const release = (): string =>
  typeof __TRACTSTACK_RELEASE__ === 'string' ? __TRACTSTACK_RELEASE__ : '';

/**
 * Gathers what a step's generations were answered by, while the step runs.
 *
 * generation(prompt) gives a callback for callLLM's onReply. Each generation
 * (one generateChecked) gets its own: its first reply sets the vendor and
 * model, and a second reply marks the second try. record() is called when the
 * user accepts the pane.
 */
export function madeRecorder(step: MadeStep) {
  const calls: MadeCall[] = [];
  return {
    generation(prompt: string): (reply: LLMReply) => void {
      let call: MadeCall | null = null;
      return (reply) => {
        if (!call) {
          call = {
            prompt,
            vendor: reply.vendor,
            model: reply.model,
            secondTry: false,
          };
          calls.push(call);
        } else {
          call.vendor = reply.vendor;
          call.model = reply.model;
          call.secondTry = true;
        }
      };
    },
    // For a generation that did not go through callLLM (a recipe section run
    // by the backend).
    add(call: MadeCall) {
      calls.push({ ...call });
    },
    record(report?: IngestReport, when: Date = new Date()): MadeRecord {
      return {
        step,
        calls: calls.map((call) => ({ ...call })),
        release: release(),
        when: when.toISOString(),
        lost: report
          ? ingestLost(report).map((item) => ({
              kind: item.kind,
              count: item.count,
            }))
          : [],
      };
    },
  };
}

// A record for a step that asked no model.
export const madeWithoutModel = (
  step: MadeStep,
  report?: IngestReport
): MadeRecord => madeRecorder(step).record(report);

/**
 * A pane (or the template a step hands over) with a record put at the front of
 * its history, and "made" marked as changed so the pane's next save stores it.
 */
export function withMade<T extends Partial<PaneNode>>(
  pane: T,
  record: MadeRecord
): T {
  const made = [record, ...(pane.meta?.made || [])].slice(0, MADE_HISTORY);
  return {
    ...pane,
    meta: { ...(pane.meta || {}), made },
    metaChanged: Array.from(new Set([...(pane.metaChanged || []), 'made'])),
  };
}

// The models of a record, each once, in the order they answered.
const modelsOf = (record: MadeRecord): string[] =>
  Array.from(new Set(record.calls.map((call) => call.model).filter(Boolean)));

/**
 * One line for the pane's settings panel:
 * "Creative Design · claude-sonnet-5-5 · 24 Dec 2026".
 * A step that asked no model has no model in its line.
 */
export function madeLine(record: MadeRecord): string {
  const date = new Date(record.when);
  const day = Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      });
  return [
    STEP_NAMES[record.step] || record.step,
    modelsOf(record).join(', '),
    day,
  ]
    .filter(Boolean)
    .join(' · ');
}

// The records of a pane as they came from the backend, with anything that is
// not a record left out: the store holds JSON it did not write.
export function madeOf(pane: { meta?: unknown } | undefined): MadeRecord[] {
  const made = (pane?.meta as PaneMeta | undefined)?.made;
  if (!Array.isArray(made)) return [];
  return made.filter(
    (r): r is MadeRecord =>
      !!r &&
      typeof r === 'object' &&
      typeof r.step === 'string' &&
      typeof r.when === 'string' &&
      Array.isArray(r.calls)
  );
}
