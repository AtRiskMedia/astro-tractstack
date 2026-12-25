// The measurement run. It makes real, paid calls: run it with `pnpm eval` and
// the environment described in eval/README.md, never as part of `pnpm test`.
//
// For each brief of each prompt family it does what the editor does (the
// product's own prompt assembly, call, second try, parser and ingest), then
// records what ingest reported, and optionally has a stronger model grade the
// reply against the family's checklist.
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { it } from 'vitest';
import promptsJson from '@/constants/prompts.json';
import {
  callLLM,
  faultCount,
  fillPrompt,
  generateChecked,
} from '@/utils/compositor/aiGeneration';
import { buildPrompt, withFaults } from '@/utils/compositor/aiPrompts';
import {
  createDefaultShell,
  parseAiCopyHtml,
  parseAiPane,
} from '@/utils/compositor/aiPaneParser';
import {
  generateCopy,
  generateShell,
} from '@/utils/compositor/standardGeneration';
import {
  ingestCreativeHtml,
  ingestCreativeReply,
  ingestRefinedHtml,
} from '@/utils/compositor/creativeIngest';
import { cleanHtml, restoreAssetIdentity } from '@/utils/compositor/htmlAst';
import {
  convertStorageToLiveTemplate,
  convertTemplateToAIShell,
} from '@/utils/compositor/designLibraryHelper';
import {
  DESCRIPTION_LIMIT,
  PAGE_META_SCHEMA,
  readPageMeta,
} from '@/utils/compositor/pageMeta';
import {
  emptyReport,
  ingestWarnings,
  type IngestReport,
} from '@/utils/compositor/ingestReport';
import { compileCreativeCss } from '@/utils/creativeCss';
import { tailwindToHex } from '@/utils/compositor/tailwindColors';
import type { CreativePanePayload, HtmlAstNode } from '@/types/compositorTypes';
import { HOW_TO_GRADE_LIMITS, paneContract } from './paneContract';
import { REFINE_PANES, REFINE_PANE_CSS } from './refinePanes';

// ---------------------------------------------------------------- settings

const env = (name: string, fallback = '') => process.env[name] || fallback;

const MEASURE_DIR = resolve(env('EVAL_MEASURE_DIR'));
const BACKEND = env('EVAL_BACKEND', 'http://127.0.0.1:18080');
const SECRET = env('EVAL_SANDBOX_SECRET');
const LABEL = env('EVAL_LABEL', 'run');
const SET = env('EVAL_SET', 'all'); // tune | held | all
const REPS = Number(env('EVAL_REPS', '1'));
const FAMILIES = env('EVAL_FAMILIES')
  .split(',')
  .map((f) => f.trim())
  .filter(Boolean);
const LIMIT = Number(env('EVAL_LIMIT', '0')); // briefs per family, 0 = all
const JUDGE = env('EVAL_JUDGE', '0') === '1';
const JUDGE_KEY = env('EVAL_JUDGE_KEY');
const BUDGET = Number(env('EVAL_BUDGET', '50'));
const CONCURRENCY = Number(env('EVAL_CONCURRENCY', '6'));
const RECIPE_FILE = resolve(env('EVAL_RECIPE'));
const DESIGN_LIBRARY_FILE = resolve(env('EVAL_DESIGN_LIBRARY'));
const TAILWIND_CONFIG = resolve('templates/tailwind.config.cjs');

const prompts = promptsJson as Record<string, any>;

// List prices, dollars per million tokens (input, output).
const PRICES: Record<string, [number, number]> = {
  'claude-sonnet-5-5': [2, 10],
  'claude-sonnet-4-6': [3, 15],
  'claude-opus-5-5': [4, 20],
};

// ------------------------------------------------------------------ spend

const SPEND_FILE = join(MEASURE_DIR, 'spend.json');

type Spend = {
  total: number;
  runs: Record<string, { generation: number; judge: number; calls: number }>;
};

function readSpend(): Spend {
  if (!existsSync(SPEND_FILE)) return { total: 0, runs: {} };
  return JSON.parse(readFileSync(SPEND_FILE, 'utf-8'));
}

const spend = readSpend();
spend.runs[LABEL] = spend.runs[LABEL] || { generation: 0, judge: 0, calls: 0 };

function charge(
  kind: 'generation' | 'judge',
  model: string,
  input: number,
  output: number
): number {
  const [inPrice, outPrice] = PRICES[model] || PRICES['claude-opus-5-5'];
  const cost = (input * inPrice + output * outPrice) / 1_000_000;
  spend.total += cost;
  spend.runs[LABEL][kind] += cost;
  spend.runs[LABEL].calls += 1;
  writeFileSync(SPEND_FILE, JSON.stringify(spend, null, 2));
  return cost;
}

class BudgetReached extends Error {}

// Refuses the next paid call once the total across every run reaches the limit.
// One dollar is kept back for calls already in flight.
function checkBudget() {
  if (spend.total >= BUDGET - 1) {
    throw new BudgetReached(
      `The spend limit of $${BUDGET} is reached ($${spend.total.toFixed(2)} spent).`
    );
  }
}

// --------------------------------------------- the product's calls, served

type CallLog = {
  vendor: string;
  model: string;
  input: number;
  output: number;
  ms: number;
  cost: number;
  error?: string;
};

// The calls made for each brief. The product's code carries no brief id, so the
// brief being run is held in an async context and the fetch stand-in reads it.
const briefContext = new AsyncLocalStorage<string>();
const withBrief = <T>(key: string, run: () => Promise<T>): Promise<T> =>
  briefContext.run(key, run);
const callLogs = new Map<string, CallLog[]>();
const requests = new Map<string, string[]>();
const SECOND_TRY_MARK = 'Your first draft had these problems.';
const logFor = (briefId: string) => {
  if (!callLogs.has(briefId)) callLogs.set(briefId, []);
  return callLogs.get(briefId)!;
};

const tailwindConfig = new Function(
  'module',
  'exports',
  readFileSync(TAILWIND_CONFIG, 'utf-8') + '; return module.exports;'
)({ exports: {} }, {});

const realFetch = globalThis.fetch;

function backendFetch(path: string, body: string) {
  return realFetch(`${BACKEND}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Tenant-ID': 'default',
      Authorization: `Bearer ${SECRET}`,
    },
    body,
  });
}

// The editor's three requests, answered as the site answers them: the text
// model and the creative check by the backend under test, the style compile by
// the real compile function.
async function productFetch(url: any, init: any = {}): Promise<Response> {
  const target = String(url);
  const briefId = briefContext.getStore() || '';

  if (target.endsWith('/api/css')) {
    const { html, css } = JSON.parse(init.body);
    try {
      const compiled = await compileCreativeCss(html, css, tailwindConfig);
      return new Response(JSON.stringify({ success: true, ...compiled }));
    } catch (error) {
      return new Response(
        JSON.stringify({ success: false, error: String(error) }),
        { status: 500 }
      );
    }
  }

  if (target.endsWith('/api/v1/llm/generate')) {
    checkBudget();
    const started = Date.now();
    const response = await backendFetch('/api/v1/llm/generate', init.body);
    const text = await response.text();
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    const entry: CallLog = {
      vendor: data?.data?.vendor || '',
      model: data?.data?.model || '',
      input: data?.data?.usage?.input || 0,
      output: data?.data?.usage?.output || 0,
      ms: Date.now() - started,
      cost: 0,
    };
    if (!response.ok || !data?.success) entry.error = data?.error || text;
    else
      entry.cost = charge('generation', entry.model, entry.input, entry.output);
    logFor(briefId).push(entry);
    // What was asked, for the grader: each first-draft request, without the rules.
    const asked = JSON.parse(init.body).user as string;
    if (!asked.includes(SECOND_TRY_MARK)) {
      requests.set(briefId, [...(requests.get(briefId) || []), asked]);
    }
    return new Response(text, { status: response.status });
  }

  if (
    target.endsWith('/api/v1/fragments/ast-check') ||
    target.endsWith('/api/v1/fragments/ast-preview')
  ) {
    const path = target.slice(target.indexOf('/api/v1/'));
    const response = await backendFetch(path, init.body);
    return new Response(await response.text(), { status: response.status });
  }

  throw new Error(`The measurement run does not serve ${target}`);
}

// ----------------------------------------------------------------- briefs

type Brief = Record<string, any> & { id: string; held: boolean };

function loadBriefs(family: string): Brief[] {
  const source = family === 'extend_block' ? 'creative' : family;
  const file = join(MEASURE_DIR, 'briefs', `${source}.json`);
  let briefs: Brief[] = JSON.parse(readFileSync(file, 'utf-8')).briefs;
  if (SET === 'tune') briefs = briefs.filter((b) => !b.held);
  if (SET === 'held') briefs = briefs.filter((b) => b.held);
  return LIMIT > 0 ? briefs.slice(0, LIMIT) : briefs;
}

const checklists: Record<string, string[]> = JSON.parse(
  readFileSync(join(MEASURE_DIR, 'briefs', 'checklists.json'), 'utf-8')
);

// The three fixed shells copy is written against, so that copy is measured
// apart from the quality of a generated shell.
const SHELLS: Record<string, string> = {
  default: JSON.stringify(createDefaultShell('standard')),
  dark: JSON.stringify({
    bgColour: '#0f172a',
    parentClasses: [
      { mobile: 'mx-auto max-w-3xl' },
      { mobile: 'px-6 py-24', tablet: 'px-8 py-32' },
    ],
    defaultClasses: {
      h2: {
        mobile: 'text-4xl font-bold tracking-tight text-white',
        tablet: 'text-5xl',
      },
      h3: { mobile: 'text-2xl font-bold text-white mt-8' },
      p: { mobile: 'mt-6 text-lg leading-8 text-gray-300' },
      ul: { mobile: 'mt-6 list-disc list-outside ml-6 text-gray-300' },
      li: { mobile: 'mb-2' },
    },
  }),
  light: JSON.stringify({
    bgColour: '#f8fafc',
    parentClasses: [
      { mobile: 'mx-auto max-w-2xl text-center' },
      { mobile: 'px-6 py-20', tablet: 'px-8 py-28' },
    ],
    defaultClasses: {
      h2: {
        mobile: 'text-3xl font-bold tracking-tight text-gray-900',
        tablet: 'text-5xl',
      },
      h3: { mobile: 'text-xl font-bold text-gray-900 mt-8' },
      p: { mobile: 'mt-6 text-base leading-7 text-gray-600' },
      ul: { mobile: 'mt-6 list-disc list-inside text-gray-600' },
      li: { mobile: 'mb-2' },
    },
  }),
  'default-grid': JSON.stringify(createDefaultShell('grid')),
  'dark-grid': JSON.stringify({
    bgColour: '#0d1117',
    parentClasses: [
      { mobile: 'mx-auto max-w-7xl' },
      { mobile: 'px-6 py-24', tablet: 'px-8 py-32' },
    ],
    defaultClasses: {
      h2: {
        mobile: 'text-4xl font-bold tracking-tight text-white',
        tablet: 'text-6xl',
      },
      h3: { mobile: 'text-xl font-bold text-white' },
      p: { mobile: 'text-lg leading-8 text-gray-300 mt-6' },
    },
    columns: [
      { gridClasses: { mobile: 'text-center', tablet: 'text-left' } },
      {
        gridClasses: {
          mobile: 'flex flex-col items-center mt-12',
          tablet: 'items-start mt-0',
        },
      },
    ],
  }),
};

// The design form, as the steps turn it into a sentence.
function designInput(b: Brief): string {
  let text = `Generate a design using a **${b.harmony.toLowerCase()}** color scheme with a **${b.theme.toLowerCase()}** theme.`;
  if (b.baseColor) text += ` Base the colors around **${b.baseColor}**.`;
  if (b.accentColor) text += ` Use **${b.accentColor}** as an accent color.`;
  if (b.notes) text += ` Refine with these notes: "${b.notes}"`;
  return text;
}

const designLibrary: any[] = JSON.parse(
  readFileSync(DESIGN_LIBRARY_FILE, 'utf-8')
);
const copyEntries = designLibrary.filter(
  (entry) =>
    !entry.locked &&
    !/^Video|Bunny|YouTube/.test(entry.title) &&
    convertStorageToLiveTemplate(entry.template).markdown
);
const entryByTitle = (title: string) =>
  designLibrary.find((entry) => entry.title === title);

const recipe = JSON.parse(readFileSync(RECIPE_FILE, 'utf-8'));
const recipeSection = (id: string) =>
  recipe.sections.find((section: any) => section.id === id);

// ------------------------------------------------------------- one result

type Outcome = {
  // What was produced, as text, for the judge and the record.
  reply: string;
  report: IngestReport;
  // Checks only this family can make, each true when it holds.
  checks?: Record<string, boolean>;
  // Counted and reported, but not part of "clean": things the parser repairs
  // with nothing lost, so the stored pane is the same either way.
  info?: Record<string, boolean>;
};

const SECOND_TRIES = new Map<string, number>();
// What the first draft got wrong, as the model was told it.
const FIRST_FAULTS = new Map<string, string[]>();
function noteSecondTry(id: string, count: number, faults: string[]) {
  SECOND_TRIES.set(id, (SECOND_TRIES.get(id) || 0) + count);
  FIRST_FAULTS.set(id, [...(FIRST_FAULTS.get(id) || []), ...faults]);
}

// Each family does what its step in the editor does.
const RUNNERS: Record<string, (b: Brief) => Promise<Outcome>> = {
  shell: async (b) => {
    const p = prompts.aiPaneShellPrompt;
    const reply = await generateShell({
      system: p.system,
      userTemplate: p.user_template,
      values: { DESIGN_INPUT: designInput(b), LAYOUT_TYPE: 'Text Only' },
      grid: false,
      isSandboxMode: false,
      onSecondTry: (n, faults) => noteSecondTry(b.id, n, faults),
    });
    const parsed = parseAiPane(reply, '', 'eval');
    return {
      reply,
      report: parsed.report,
      checks: shellContrast(
        parsed.pane.bgColour,
        parsed.pane.markdown?.defaultClasses
      ),
    };
  },

  shell_2col: async (b) => {
    const p = prompts.aiPaneShellPrompt_2cols;
    const reply = await generateShell({
      system: p.system,
      userTemplate: p.user_template,
      values: {
        DESIGN_INPUT: designInput(b),
        COPY_INPUT: b.topic,
        LAYOUT_TYPE: 'Text Only',
      },
      grid: true,
      isSandboxMode: false,
      onSecondTry: (n, faults) => noteSecondTry(b.id, n, faults),
    });
    const parsed = parseAiPane(reply, ['', ''], 'eval');
    return {
      reply,
      report: parsed.report,
      checks: {
        // What the model returned, not what the parser made of it: the
        // parser now makes two columns whatever the shell holds.
        'two columns': JSON.parse(reply).columns?.length === 2,
        ...shellContrast(
          parsed.pane.bgColour,
          parsed.pane.gridLayout?.defaultClasses
        ),
      },
    };
  },

  copy: async (b) => {
    const p = prompts.aiPaneCopyPrompt;
    const brief = [fillPrompt(p[b.variant], { TOPIC: b.topic }), b.extra]
      .filter(Boolean)
      .join(' ');
    const reply = await generateCopy({
      system: p.system,
      userTemplate: p.user_template,
      values: {
        COPY_INPUT: brief,
        DESIGN_INPUT: b.designInput,
        LAYOUT_TYPE: 'Text Only',
        SHELL_JSON: SHELLS[b.shell],
      },
      rules: 'standard',
      isSandboxMode: false,
      onSecondTry: (n, faults) => noteSecondTry(b.id, n, faults),
    });
    return {
      reply,
      report: parseAiPane(SHELLS[b.shell], reply, 'eval').report,
    };
  },

  copy_2col: async (b) => {
    const p = prompts.aiPaneCopyPrompt_2cols;
    const preset = p.presets.heroDefault;
    const columns: string[] = [];
    for (const side of ['left', 'right'] as const) {
      columns.push(
        await generateCopy({
          system: p.system,
          userTemplate: p.user_template,
          values: {
            SHELL_JSON: SHELLS[b.shell],
            COPY_INPUT: [
              fillPrompt(preset.default, { TOPIC: b.topic }),
              b.extra,
            ]
              .filter(Boolean)
              .join(' '),
            COLUMN_PROMPT: preset[side].prompt,
            DESIGN_INPUT: b.designInput,
            LAYOUT_TYPE: 'Text Only',
            COLUMN_EXAMPLE: preset[side].example,
          },
          rules: 'standard',
          isSandboxMode: false,
          onSecondTry: (n, faults) => noteSecondTry(b.id, n, faults),
        })
      );
    }
    return {
      reply: `<!-- left column -->\n${columns[0]}\n<!-- right column -->\n${columns[1]}`,
      report: parseAiPane(SHELLS[b.shell], columns, 'eval').report,
    };
  },

  style: async (b) => {
    const p = prompts.aiPaneStyleOnlyPrompt;
    const reply = await generateCopy({
      system: p.system,
      userTemplate: p.user_template,
      values: { SHELL_JSON: SHELLS[b.shell], COPY_INPUT: b.markdown },
      rules: 'standard',
      isSandboxMode: false,
      onSecondTry: (n, faults) => noteSecondTry(b.id, n, faults),
    });
    return {
      reply,
      report: parseAiPane(SHELLS[b.shell], reply, 'eval').report,
      checks: {
        'every word of the Markdown is there, in order': wordsKept(
          b.markdown,
          reply
        ),
      },
    };
  },

  creative: async (b) => {
    const prompt = buildPrompt('aiPaneCreativePrompt', {
      TOPIC: b.topic,
      DESIGN_NOTES: b.designNotes,
    });
    let reply = '';
    const { report } = await generateChecked({
      call: async (faults) => {
        reply = await callLLM({
          system: prompt.system,
          user: withFaults(prompt.user, faults),
          isSandboxMode: false,
          maxTokens: 20000,
        });
        return reply;
      },
      ingest: async (text) => {
        const ingested = await ingestCreativeReply(text, 'eval');
        return { result: text, report: ingested.report };
      },
      onSecondTry: (n, faults) => noteSecondTry(b.id, n, faults),
    }).then((checked) => {
      reply = checked.result;
      return checked;
    });
    return { reply, report };
  },

  // The Extend guide's "Creative pane HTML" block, given to the model as its
  // only instructions, the way a site owner's own agent would have it. Run with
  // EVAL_FAMILIES=extend_block; it uses the creative briefs.
  extend_block: async (b) => {
    let reply = '';
    // Loaded here, not at the top: the guide reads the rule texts, which the
    // prompts of before the rewrite do not have.
    const { creativePaneBlock } =
      await import('@/components/storykeep/extend/extendGuideContent');
    const ingested = await (async () => {
      reply = await callLLM({
        system: creativePaneBlock.context,
        user: `Write the section.\n\nContent: ${b.topic}\nDesign: ${b.designNotes}`,
        isSandboxMode: false,
        maxTokens: 20000,
      });
      return ingestCreativeReply(reply, 'eval-extend');
    })();
    return { reply, report: ingested.report };
  },

  refine: async (b) => {
    const previous = await refinePane(b.pane);
    const built = buildPrompt('aiPaneCreativeRefinePrompt', {
      DESIGN_NOTES: b.request,
      CSS_INPUT: previous.payload.css,
      HTML_INPUT: cleanHtml(previous.editorHtml),
    });
    const { result, report } = await generateChecked({
      call: (faults) =>
        callLLM({
          system: built.system,
          user: withFaults(built.user, faults),
          isSandboxMode: false,
          maxTokens: 20000,
        }),
      ingest: async (text) => {
        const ingested = await ingestRefinedHtml(
          text,
          previous.payload.css,
          'eval-refine',
          previous.payload
        );
        return { result: { text, ingested }, report: ingested.report };
      },
      onSecondTry: (n, faults) => noteSecondTry(b.id, n, faults),
    });
    const restored = restoreAssetIdentity(
      result.ingested.htmlAst,
      previous.payload
    );
    const idsBefore = astIds(previous.payload.tree);
    const idsAfter = new Set(astIds(restored.tree));
    const kept = idsBefore.filter((id) => idsAfter.has(id)).length;
    const images = Object.values(previous.payload.editableElements).filter(
      (meta) => meta.tagName === 'img' && meta.fileId
    );
    const imagesKept = images.filter((meta) => idsAfter.has(meta.astId));
    return {
      reply: result.text,
      report,
      checks: {
        'at least 80% of the ids were kept':
          idsBefore.length === 0 || kept / idsBefore.length >= 0.8,
        'no hashed class names': !/\bt8k-[0-9a-f]+/.test(result.text),
        // Only a pane that came with keyframes or a pseudo-element can lose them.
        'CSS that classes cannot say was kept':
          (!previous.payload.css.includes('@keyframes') ||
            restored.css.includes('@keyframes')) &&
          (!previous.payload.css.includes('::before') ||
            restored.css.includes('::before')),
        'every image that kept its place kept its file': imagesKept.every(
          (meta) =>
            restored.editableElements[meta.astId]?.fileId === meta.fileId ||
            restored.editableElements[meta.astId]?.src !== meta.src
        ),
      },
    };
  },

  library_copy: async (b) => {
    const entry = copyEntries[b.entryIndex % copyEntries.length];
    const live = convertStorageToLiveTemplate(entry.template);
    const shell = convertTemplateToAIShell(live);
    // The step uses the library prompt. A prompt set from before it existed
    // (the "before" run) used the copy prompt for this, as the step then did.
    const own = prompts.aiPaneLibraryCopyPrompt;
    const p = own || prompts.aiPaneCopyPrompt;
    const brief = fillPrompt(prompts.aiPaneCopyPrompt[b.variant], {
      TOPIC: b.topic,
    });
    const reply = await generateCopy({
      system: p.system,
      userTemplate: p.user_template,
      values: own
        ? { COPY_INPUT: brief, SHELL_JSON: shell }
        : {
            COPY_INPUT: brief,
            DESIGN_INPUT: "N/A - Use the provided Shell JSON's design.",
            LAYOUT_TYPE: 'Text Only',
            SHELL_JSON: shell,
          },
      rules: 'container',
      isSandboxMode: false,
      maxTokens: 2000,
      onSecondTry: (n, faults) => noteSecondTry(b.id, n, faults),
    });
    return containerOutcome(reply);
  },

  recipe_intro: async (b) => {
    const section = recipeSection('intro');
    const reply = await callLLM({
      system: section.prompt.system,
      user: fillPrompt(section.prompt.user_template, {
        SHELL_JSON: convertTemplateToAIShell(
          convertStorageToLiveTemplate(entryByTitle('Video intro').template)
        ),
        VIDEO_TITLE: b.videoTitle,
        TRANSCRIPT: b.transcript,
      }),
      isSandboxMode: false,
      maxTokens: 2000,
    });
    const outcome = containerOutcome(reply);
    outcome.checks = {
      ...outcome.checks,
      'one h2 then only paragraphs':
        /^\s*<h2[\s>][\s\S]*?<\/h2>(\s*<p[\s>][\s\S]*?<\/p>)+\s*$/.test(reply),
    };
    return outcome;
  },

  recipe_moment: async (b) => {
    const section = recipeSection('moments');
    const reply = await callLLM({
      system: section.prompt.system,
      user: fillPrompt(section.prompt.user_template, {
        SHELL_JSON: convertTemplateToAIShell(
          convertStorageToLiveTemplate(entryByTitle('Video moment').template)
        ),
        VIDEO_TITLE: b.videoTitle,
        MOMENT_INDEX: String(b.momentIndex),
        MOMENT_COUNT: String(b.momentCount),
        RANGE_TEXT: b.rangeText,
        HEADLINES: b.headlines,
        ANECDOTES: b.anecdotes,
        QUOTES: b.quotes,
      }),
      isSandboxMode: false,
      maxTokens: 2000,
    });
    const outcome = containerOutcome(reply);
    const text = reply.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    outcome.checks = {
      ...outcome.checks,
      'one h3 then only paragraphs':
        /^\s*<h3[\s>][\s\S]*?<\/h3>(\s*<p[\s>][\s\S]*?<\/p>)+\s*$/.test(reply),
      'every quote is word for word': String(b.quotes || '')
        .split('\n')
        .filter(Boolean)
        .every((quote: string) =>
          plainQuotes(text).includes(plainQuotes(quote))
        ),
    };
    return outcome;
  },

  page_meta: async (b) => {
    const prompt = buildPrompt('pageMetaPrompt', {
      PAGE_TITLE: b.title,
      EXISTING_TAGS: b.existingTags.length
        ? b.existingTags.join(', ')
        : '(none yet)',
      PAGE_TEXT: b.pageText,
    });
    const reply = await callLLM({
      system: prompt.system,
      user: prompt.user,
      isSandboxMode: false,
      maxTokens: 600,
      schema: PAGE_META_SCHEMA,
      schemaName: 'page_meta',
    });
    const raw = JSON.parse(reply);
    const meta = readPageMeta(reply, b.existingTags);
    return {
      reply: JSON.stringify(meta),
      report: emptyReport(),
      checks: {
        'the description fits without being cut':
          String(raw.description || '').trim().length <= DESCRIPTION_LIMIT,
        'at most five tags': (raw.topics || []).length <= 5,
      },
    };
  },
};

const plainQuotes = (text: string) =>
  text
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;|[\u2018\u2019]/g, "'")
    .replace(/&quot;|[\u201C\u201D\u00AB\u00BB]/g, '"')
    .replace(/\s+/g, ' ');

// The words of a piece of text, lower case, punctuation dropped.
const wordsOf = (text: string) =>
  plainQuotes(text)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

// Whether every word of the user's Markdown is in the reply, in order. An image
// cannot be stored in a standard pane, so its alt text is left out; the words of
// a table, a blockquote and raw HTML must all be there.
function wordsKept(markdown: string, replyHtml: string): boolean {
  const source = wordsOf(
    markdown
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, ' ')
      .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, ' ')
      .replace(/^\s*\d+\.\s/gm, ' ')
  );
  const reply = wordsOf(
    replyHtml.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')
  );
  let at = 0;
  for (const word of source) {
    at = reply.indexOf(word, at);
    if (at < 0) return false;
    at += 1;
  }
  return true;
}

function luminance(colour: string): number | null {
  const hex = /^#[0-9a-f]{3}$/i.test(colour)
    ? '#' + [...colour.slice(1)].map((c) => c + c).join('')
    : colour;
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return null;
  const channel = (i: number) => {
    const v = parseInt(match[1].slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

// WCAG contrast of each default text colour of a shell against its background:
// 4.5 to 1 for body text, 3 to 1 for headings. A tag with no colour of its own,
// or a colour that is not in the palette, is not judged.
function shellContrast(
  bgColour: string | undefined,
  defaults: Record<string, any> | undefined
): Record<string, boolean> {
  const bg = luminance(bgColour || '');
  if (bg === null || !defaults) return {};
  let ok = true;
  for (const [tag, classes] of Object.entries(defaults)) {
    const colour = classes?.mobile?.textCOLOR;
    if (!colour) continue;
    const fg = luminance(tailwindToHex(colour, null) || '');
    if (fg === null) continue;
    const ratio = (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05);
    if (ratio < (/^h[2-4]$/.test(tag) ? 3 : 4.5)) ok = false;
  }
  return { 'default text colours contrast with the background (WCAG AA)': ok };
}

// Copy poured into a design: read the way the product reads it, with the
// classes the model put on headings and paragraphs counted against the reply
// even though the parser removes them.
function containerOutcome(reply: string): Outcome {
  const { report } = parseAiCopyHtml(reply, 'eval', { container: {} });
  const blockClasses =
    report.items.find((item) => item.kind === 'block-classes-removed')?.count ||
    0;
  return {
    reply,
    report,
    info: { 'no classes on headings or paragraphs': blockClasses === 0 },
  };
}

const astIds = (nodes: HtmlAstNode[]): string[] =>
  nodes.flatMap((node) => [
    ...(node.id && node.tag !== 'text' ? [node.id] : []),
    ...astIds(node.children || []),
  ]);

// A fixed pane as it stands in the editor before a refine: its stored content,
// with upload identities on its images, and the HTML the editor shows.
const refineCache = new Map<
  string,
  Promise<{ payload: CreativePanePayload; editorHtml: string }>
>();
function refinePane(name: string) {
  if (!refineCache.has(name)) {
    refineCache.set(
      name,
      (async () => {
        const ingested = await ingestCreativeHtml(
          REFINE_PANES[name],
          REFINE_PANE_CSS[name] || '',
          name
        );
        const payload = ingested.htmlAst;
        let n = 0;
        const stamp = (nodes: HtmlAstNode[]) => {
          for (const node of nodes) {
            if (node.tag === 'img' && node.id) {
              n += 1;
              const fileId = `FILE${n}`;
              const src = `/media/images/eval-${n}.webp`;
              node.attrs = { ...node.attrs, src, 'data-file-id': fileId };
              payload.editableElements[node.id] = {
                ...payload.editableElements[node.id],
                src,
                fileId,
              };
            }
            stamp(node.children || []);
          }
        };
        stamp(payload.tree);
        const response = await backendFetch(
          '/api/v1/fragments/ast-preview',
          JSON.stringify({
            id: name,
            title: name,
            tree: payload.tree,
            simulateFrontend: false,
          })
        );
        if (!response.ok) {
          throw new Error(`ast-preview failed: ${response.status}`);
        }
        return { payload, editorHtml: await response.text() };
      })()
    );
  }
  return refineCache.get(name)!;
}

// ------------------------------------------------------------------ judge

// This is a Node process: jsdom is loaded only so the product's parser has a
// DOM, which makes the SDK take it for a browser. The grader also needs the real
// fetch, because the global one is the stand-in for the editor's requests.
const judgeClient = JUDGE
  ? new Anthropic({
      apiKey: JUDGE_KEY,
      dangerouslyAllowBrowser: true,
      fetch: realFetch,
    })
  : null;
const JUDGE_MODEL = 'claude-opus-5-5';

type Verdict = { line: number; pass: boolean; reason: string };

async function judge(
  family: string,
  brief: Brief,
  outcome: Outcome,
  asked: string[]
): Promise<Verdict[]> {
  const checklist = checklists[family];
  const contract = paneContract(family);
  checkBudget();
  const request = asked
    .map(
      (text, index) =>
        (asked.length > 1 ? `--- request ${index + 1} ---\n` : '') + text
    )
    .join('\n\n');
  const response = await judgeClient!.messages.create({
    model: JUDGE_MODEL,
    max_tokens: 6000,
    // Thinking cannot be turned off on this model; low effort is enough for a
    // short checklist. A decline is not rerouted to another model: it is
    // recorded as a failed grading.
    output_config: {
      effort: 'low',
      format: {
        type: 'json_schema',
        schema: {
          type: 'object',
          properties: {
            answers: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  line: { type: 'integer' },
                  pass: { type: 'boolean' },
                  reason: { type: 'string' },
                },
                required: ['line', 'pass', 'reason'],
                additionalProperties: false,
              },
            },
          },
          required: ['answers'],
          additionalProperties: false,
        },
      },
    },
    system:
      'You grade one piece of output from a website builder against a checklist. Answer every line of the checklist with pass true or false and one sentence of reason. Judge only what the line asks. Be strict: when a line is not clearly met, it does not pass. When a line says to answer yes in some case and that case holds, it passes. You are not told how the output was produced.',
    messages: [
      {
        role: 'user',
        content: `KIND OF OUTPUT: ${family}

THE REQUEST, AS IT WAS SENT:
${request}

WHAT A GOOD OUTCOME IS, WHERE THE REQUEST CANNOT BE MET AS ASKED:
${brief.expected || '(no note for this request)'}

${
  contract
    ? `WHAT THIS KIND OF OUTPUT CAN HOLD. These are fixed limits of the site, not choices of the output:
${contract}

${HOW_TO_GRADE_LIMITS}

`
    : ''
}THE OUTPUT:
${outcome.reply}

WHAT THE SITE'S PARSER REPORTED IT COULD NOT KEEP:
${ingestWarnings(outcome.report).join('\n') || '(nothing)'}

CHECKLIST:
${checklist.map((line, index) => `${index + 1}. ${line}`).join('\n')}`,
      },
    ],
  } as any);
  charge(
    'judge',
    JUDGE_MODEL,
    response.usage.input_tokens,
    response.usage.output_tokens
  );
  if (response.stop_reason !== 'end_turn') {
    throw new Error(`the grader stopped with ${response.stop_reason}`);
  }
  const text = response.content
    .filter((block: any) => block.type === 'text')
    .map((block: any) => block.text)
    .join('');
  return JSON.parse(text).answers;
}

// -------------------------------------------------------------------- run

type Row = {
  family: string;
  brief: string;
  held: boolean;
  rep: number;
  error?: string;
  // Nothing the model could have avoided was lost, and every family check held.
  clean: boolean;
  faults: number;
  lost: string[];
  checks: Record<string, boolean>;
  info: Record<string, boolean>;
  secondTry: boolean;
  firstDraftFaults: number;
  // What the first draft got wrong, when there was a second try.
  firstDraftLost: string[];
  calls: CallLog[];
  outputTokens: number;
  maxOutputTokens: number;
  ms: number;
  judged?: Verdict[];
  judgePass?: boolean;
  judgeError?: string;
  // Each first-draft request, without the rules: what the grader was shown.
  asked?: string[];
  reply: string;
};

async function runOne(family: string, brief: Brief, rep: number): Promise<Row> {
  const key = `${family}/${brief.id}/${rep}`;
  const row: Row = {
    family,
    brief: brief.id,
    held: brief.held,
    rep,
    clean: false,
    faults: 0,
    lost: [],
    checks: {},
    info: {},
    secondTry: false,
    firstDraftFaults: 0,
    firstDraftLost: [],
    calls: [],
    outputTokens: 0,
    maxOutputTokens: 0,
    ms: 0,
    reply: '',
  };
  const started = Date.now();
  let outcome: Outcome | null = null;
  try {
    outcome = await withBrief(key, () =>
      RUNNERS[family]({ ...brief, id: key })
    );
    row.reply = outcome.reply;
    row.faults = faultCount(outcome.report);
    row.lost = ingestWarnings(outcome.report);
    row.checks = outcome.checks || {};
    row.info = outcome.info || {};
    row.clean = row.faults === 0 && Object.values(row.checks).every(Boolean);
  } catch (error) {
    if (error instanceof BudgetReached) throw error;
    row.error = error instanceof Error ? error.message : String(error);
  }
  row.ms = Date.now() - started;
  row.calls = callLogs.get(key) || [];
  row.outputTokens = row.calls.reduce((sum, call) => sum + call.output, 0);
  row.maxOutputTokens = Math.max(0, ...row.calls.map((call) => call.output));
  row.secondTry = SECOND_TRIES.has(key);
  row.firstDraftFaults = SECOND_TRIES.get(key) ?? row.faults;
  row.firstDraftLost = FIRST_FAULTS.get(key) || [];
  row.asked = requests.get(key) || [];

  if (JUDGE && outcome) {
    try {
      row.judged = await judge(family, brief, outcome, requests.get(key) || []);
      row.judgePass =
        row.judged.length === checklists[family].length &&
        row.judged.every((answer) => answer.pass);
    } catch (error) {
      if (error instanceof BudgetReached) throw error;
      row.judgeError = error instanceof Error ? error.message : String(error);
    }
  }
  return row;
}

globalThis.fetch = productFetch as typeof fetch;

async function pool<T, R>(
  items: T[],
  size: number,
  work: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  let stopped: unknown = null;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length && !stopped) {
        const index = next++;
        try {
          results[index] = await work(items[index]);
        } catch (error) {
          stopped = error;
        }
      }
    })
  );
  if (stopped) throw stopped;
  return results;
}

const pct = (part: number, whole: number) =>
  whole === 0 ? '-' : `${Math.round((100 * part) / whole)}%`;

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

const checksHold = (row: Row) => Object.values(row.checks).every(Boolean);
const firstDraftClean = (row: Row) =>
  !row.error && row.firstDraftFaults === 0 && checksHold(row);

function summarise(rows: Row[]): string {
  const families = [...new Set(rows.map((row) => row.family))];
  const lines = [
    `# Run "${LABEL}"`,
    '',
    `Set: ${SET}. Runs of each brief: ${REPS}. Graded by ${JUDGE ? JUDGE_MODEL : 'code only'}.`,
    `Prompts: ${process.env.EVAL_PROMPTS || "the repository's"}. Recipe: ${RECIPE_FILE}.`,
    '',
    '- **First draft clean** is the headline: on the first reply, before any second try, the parser lost nothing the model could have avoided and every code check of the family held.',
    '- **Clean after the second try** is the same for what the editor would actually use.',
    '- **Faults per reply** is the mean number of things lost in the first draft.',
    '- **Checklist, all lines** is the share of replies that passed every line the grader was asked; the per-line rates are below.',
    '- With this many replies, a difference between two runs of less than about 30 points in one family is no difference shown. The "All families" row pools every reply and can show about 10 to 15 points.',
    '',
    '| Family | Replies | Failed calls | First draft clean | Faults per reply | Second tries | Clean after the second try | Checklist, all lines | Largest reply (tokens) | 95th pct seconds |',
    '|---|---|---|---|---|---|---|---|---|---|',
  ];
  const line = (name: string, of: Row[]) => {
    const ok = of.filter((row) => !row.error);
    const judged = ok.filter((row) => row.judgePass !== undefined);
    const faults = ok.length
      ? (
          ok.reduce((sum, row) => sum + row.firstDraftFaults, 0) / ok.length
        ).toFixed(2)
      : '-';
    const checklist = judged.length
      ? pct(judged.filter((row) => row.judgePass).length, judged.length)
      : '-';
    const largest = Math.max(0, ...of.map((row) => row.maxOutputTokens));
    const seconds = (
      percentile(
        of.flatMap((row) => row.calls.map((call) => call.ms)),
        0.95
      ) / 1000
    ).toFixed(1);
    return [
      '',
      name,
      of.length,
      of.length - ok.length,
      pct(of.filter(firstDraftClean).length, of.length),
      faults,
      ok.filter((row) => row.secondTry).length,
      pct(ok.filter((row) => row.clean).length, of.length),
      checklist,
      largest,
      seconds,
      '',
    ]
      .join(' | ')
      .trim();
  };
  for (const family of families) {
    lines.push(
      line(
        family,
        rows.filter((row) => row.family === family)
      )
    );
  }
  lines.push(line('**All families**', rows));

  lines.push('', '## What was lost in the reply that was used, by family', '');
  for (const family of families) {
    const counts = new Map<string, number>();
    const add = (key: string) => counts.set(key, (counts.get(key) || 0) + 1);
    const of = rows.filter((r) => r.family === family);
    for (const row of of) {
      for (const lost of row.lost) {
        add(lost.replace(/^\d+ /, '').replace(/:.*$/, ''));
      }
      for (const [name, held] of Object.entries(row.checks)) {
        if (!held) add(`check failed: ${name}`);
      }
      if (row.error) add(`error: ${row.error}`);
    }
    lines.push(`**${family}**`);
    if (counts.size === 0) lines.push('- nothing');
    for (const [kind, count] of [...counts].sort((a, b) => b[1] - a[1])) {
      lines.push(`- ${count} of ${of.length}: ${kind}`);
    }
    const infoNames = [...new Set(of.flatMap((row) => Object.keys(row.info)))];
    for (const name of infoNames) {
      const held = of.filter((row) => row.info[name]).length;
      const graded = of.filter((row) => !row.error).length;
      lines.push(
        `- counted, not part of "clean" (the parser repairs it with nothing lost): ${name}: ${held} of ${graded}`
      );
    }
    lines.push('');
  }

  lines.push('## What first drafts got wrong, where a second try was made', '');
  for (const family of families) {
    const counts = new Map<string, number>();
    for (const row of rows.filter((r) => r.family === family)) {
      for (const fault of new Set(row.firstDraftLost)) {
        const kind = fault.replace(/:.*$/, '');
        counts.set(kind, (counts.get(kind) || 0) + 1);
      }
    }
    if (counts.size === 0) continue;
    lines.push(`**${family}**`);
    for (const [kind, count] of [...counts].sort((a, b) => b[1] - a[1])) {
      lines.push(`- ${count} replies: ${kind}`);
    }
    lines.push('');
  }

  if (JUDGE) {
    lines.push('## Checklist, line by line', '');
    for (const family of families) {
      const of = rows.filter(
        (r) => r.family === family && r.judged !== undefined
      );
      lines.push(`**${family}** (${of.length} graded)`);
      checklists[family].forEach((text, index) => {
        const passed = of.filter((row) =>
          row.judged!.some((answer) => answer.line === index + 1 && answer.pass)
        ).length;
        lines.push(`- ${pct(passed, of.length)} line ${index + 1}: ${text}`);
      });
      const failed = rows.filter(
        (r) => r.family === family && r.judgeError
      ).length;
      if (failed) lines.push(`- ${failed} could not be graded`);
      lines.push('');
    }
  }

  const run = spend.runs[LABEL];
  lines.push(
    `Spend in this run: $${(run.generation + run.judge).toFixed(2)} (generation $${run.generation.toFixed(2)}, grading $${run.judge.toFixed(2)}). Total across all runs: $${spend.total.toFixed(2)} of $${BUDGET}.`
  );
  return lines.join('\n') + '\n';
}

it(`measurement run ${LABEL}`, async () => {
  if (!SECRET) throw new Error('EVAL_SANDBOX_SECRET is not set');
  if (JUDGE && !JUDGE_KEY) throw new Error('EVAL_JUDGE_KEY is not set');
  const families = FAMILIES.length
    ? FAMILIES
    : Object.keys(RUNNERS).filter((family) => family !== 'extend_block');
  const jobs = families.flatMap((family) =>
    loadBriefs(family).flatMap((brief) =>
      Array.from({ length: REPS }, (_, rep) => ({ family, brief, rep }))
    )
  );

  const outDir = join(MEASURE_DIR, 'runs', LABEL);
  mkdirSync(outDir, { recursive: true });
  const rows: Row[] = [];
  let stopped = '';
  try {
    await pool(jobs, CONCURRENCY, async (job) => {
      const row = await runOne(job.family, job.brief, job.rep);
      rows.push(row);
      writeFileSync(
        join(outDir, 'results.jsonl'),
        rows.map((r) => JSON.stringify(r)).join('\n') + '\n'
      );
    });
  } catch (error) {
    if (!(error instanceof BudgetReached)) throw error;
    stopped = error.message;
  }
  rows.sort(
    (a, b) =>
      a.family.localeCompare(b.family) ||
      a.brief.localeCompare(b.brief) ||
      a.rep - b.rep
  );
  writeFileSync(
    join(outDir, 'results.jsonl'),
    rows.map((r) => JSON.stringify(r)).join('\n') + '\n'
  );
  const summary =
    summarise(rows) + (stopped ? `\n**Stopped early:** ${stopped}\n` : '');
  writeFileSync(join(outDir, 'summary.md'), summary);
  console.log(summary);
});
