import { describe, expect, it } from 'vitest';
import prompts from '@/constants/prompts.json';
import {
  ALLOWED_TAGS,
  buildButtonClassLookup,
  buildResponsiveClassLookup,
  parseAiCopyHtml,
  parseAiPane,
} from '@/utils/compositor/aiPaneParser';
import {
  buildPrompt,
  promptRules,
  systemOf,
} from '@/utils/compositor/aiPrompts';
import { ingestLost } from '@/utils/compositor/ingestReport';
import { classesWithCss } from './helpers/tailwind';

// The prompts are pinned to the code that reads their replies: what a prompt
// says is allowed must be what the parser keeps, and every example a prompt
// shows must come through the parser with nothing lost.

const all = prompts as Record<string, any>;
const PROMPT_KEYS = [
  'aiPaneStyleOnlyPrompt',
  'aiPaneShellPrompt',
  'aiPaneCopyPrompt',
  'aiPaneShellPrompt_2cols',
  'aiPaneCopyPrompt_2cols',
  'aiPaneLibraryCopyPrompt',
  'aiPaneLibraryCopyPrompt_2cols',
  'aiPaneCreativePrompt',
  'aiPaneCreativeRefinePrompt',
  'pageMetaPrompt',
];

const placeholders = (text: string) =>
  [
    ...new Set([...text.matchAll(/\{\{([A-Z0-9_]+)\}\}/g)].map((m) => m[1])),
  ].sort();

describe('prompt shape', () => {
  it('keeps the rules out of the request and the placeholders out of the rules', () => {
    for (const key of PROMPT_KEYS) {
      const prompt = all[key];
      expect(prompt.system, key).toBeTruthy();
      expect(placeholders(prompt.system), `${key} system`).toEqual([]);
      expect(prompt.user_template, key).not.toMatch(/CRITICAL RULES/);
    }
    for (const name of [
      'standard',
      'container',
      'shell',
      'creative',
    ] as const) {
      expect(promptRules(name), name).toBeTruthy();
      expect(placeholders(promptRules(name)), name).toEqual([]);
    }
  });

  // A phone link is served since 2.17.0 (the backend's policy takes tel:), and
  // no address with a space in it is served.
  it('tells a model to link a phone number only when the brief gives one', () => {
    const rule = promptRules('creative')
      .split('\n')
      .find((line) => line.startsWith('5. Destinations.'))!;
    expect(rule).toContain('or tel: and a phone number');
    expect(rule).toContain('only when the brief gives the number');
    expect(rule).toContain('with no spaces or brackets');
    expect(rule).toContain('Never make up a phone number');
    // No sample number: in the first measured run a model copied the sample
    // into panes whose brief gave no number.
    expect(rule).not.toMatch(/tel:\+?\d/);
    expect(rule).not.toMatch(/not served|plain text/);
  });

  // Until 2.17.0 two rules were about the editor, not the page: a link had to
  // sit beside text because the editor could not reach one inside it, and a
  // label was final because the editor could not change it. It can do both.
  it('lets a link sit inside text, and no longer calls a label final', () => {
    const rules = promptRules('creative');
    expect(rules).toContain(
      '4. Links, buttons and images may sit inside a heading, a p or an li, or beside them.'
    );
    expect(rules).not.toMatch(/never inside one|Labels are final|as a sibling/);
    // Ten rules, numbered without a gap.
    const numbers = rules
      .split('\n')
      .map((line) => /^(\d+)\. /.exec(line)?.[1])
      .filter(Boolean);
    expect(numbers).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
    ]);
  });

  it('sends each prompt the rules it names, in the system message', () => {
    expect(systemOf('aiPaneCopyPrompt')).toContain(promptRules('standard'));
    expect(systemOf('aiPaneStyleOnlyPrompt')).toContain(
      promptRules('standard')
    );
    expect(systemOf('aiPaneCopyPrompt_2cols')).toContain(
      promptRules('standard')
    );
    expect(systemOf('aiPaneShellPrompt')).toContain(promptRules('shell'));
    expect(systemOf('aiPaneShellPrompt_2cols')).toContain(promptRules('shell'));
    expect(systemOf('aiPaneCreativePrompt')).toContain(promptRules('creative'));
    expect(systemOf('aiPaneCreativeRefinePrompt')).toContain(
      promptRules('creative')
    );
    // Copy poured into a design gets the container rules, never the standard ones.
    for (const key of [
      'aiPaneLibraryCopyPrompt',
      'aiPaneLibraryCopyPrompt_2cols',
    ]) {
      expect(systemOf(key)).toContain(promptRules('container'));
      expect(systemOf(key)).not.toContain(promptRules('standard'));
    }
  });

  // The placeholders each step fills. A placeholder added to a prompt without
  // its step filling it would be sent to the model as "{{NAME}}".
  it('uses exactly the placeholders its step fills', () => {
    const filled: Record<string, string[]> = {
      aiPaneStyleOnlyPrompt: ['COPY_INPUT', 'SHELL_JSON'],
      aiPaneShellPrompt: ['DESIGN_INPUT', 'LAYOUT_TYPE'],
      aiPaneCopyPrompt: [
        'COPY_INPUT',
        'DESIGN_INPUT',
        'LAYOUT_TYPE',
        'SHELL_JSON',
      ],
      aiPaneShellPrompt_2cols: ['COPY_INPUT', 'DESIGN_INPUT'],
      aiPaneCopyPrompt_2cols: [
        'COLUMN_EXAMPLE',
        'COLUMN_PROMPT',
        'COPY_INPUT',
        'DESIGN_INPUT',
        'LAYOUT_TYPE',
        'SHELL_JSON',
      ],
      aiPaneLibraryCopyPrompt: ['COPY_INPUT', 'SHELL_JSON'],
      aiPaneLibraryCopyPrompt_2cols: [
        'COLUMN_EXAMPLE',
        'COLUMN_PROMPT',
        'COPY_INPUT',
        'SHELL_JSON',
      ],
      aiPaneCreativePrompt: ['DESIGN_NOTES', 'TOPIC'],
      aiPaneCreativeRefinePrompt: ['CSS_INPUT', 'DESIGN_NOTES', 'HTML_INPUT'],
      pageMetaPrompt: ['EXISTING_TAGS', 'PAGE_TEXT', 'PAGE_TITLE'],
    };
    for (const key of PROMPT_KEYS) {
      expect(placeholders(all[key].user_template), key).toEqual(filled[key]);
    }
  });

  it('leaves no placeholder in a built prompt', () => {
    const built = buildPrompt('aiPaneCreativePrompt', {
      TOPIC: 'A bakery, $& all',
      DESIGN_NOTES: 'Warm',
    });
    expect(placeholders(built.user)).toEqual([]);
    expect(built.user).toContain('A bakery, $& all');
    expect(built.system.endsWith(promptRules('creative'))).toBe(true);
  });

  it('lets the request be replaced and never the rules', () => {
    const built = buildPrompt(
      'aiPaneCreativePrompt',
      { TOPIC: 'x', DESIGN_NOTES: 'y' },
      { template: 'Just make {{TOPIC}}.' }
    );
    expect(built.user).toBe('Just make x.');
    expect(built.system).toContain(promptRules('creative'));
  });
});

describe('standard rules against the parser', () => {
  it('allows exactly the tags the parser keeps', () => {
    for (const name of ['standard', 'container'] as const) {
      const sentence = /Use only ([^.]+)\./.exec(promptRules(name))![1];
      const tags = sentence.split(/,\s*|\s+and\s+/).filter(Boolean);
      expect(tags.sort(), name).toEqual([...ALLOWED_TAGS].sort());
    }
  });

  it('names as unavailable only classes the parser really refuses', () => {
    const lookup = buildResponsiveClassLookup();
    for (const cls of [
      'font-medium',
      'font-semibold',
      'font-extrabold',
      'bg-white/10',
      'text-[2.5rem]',
      'bg-[#0d1117]',
      'ring-inset',
      'transition',
      'backdrop-blur',
      'sm:mt-4',
      'lg:mt-4',
      '2xl:mt-4',
    ]) {
      expect(promptRules('standard'), cls).toContain(
        cls.replace(/:mt-4$/, ':')
      );
      expect(lookup.has(cls), cls).toBe(false);
    }
  });

  it('names as available only classes the parser really keeps', () => {
    const lookup = buildResponsiveClassLookup();
    for (const cls of [
      'font-normal',
      'font-bold',
      'border-0',
      'border',
      'border-2',
      'border-4',
      'border-8',
      'text-gray-300',
      'bg-indigo-600',
    ]) {
      expect(promptRules('standard'), cls).toContain(cls);
      expect(lookup.has(cls), cls).toBe(true);
    }
  });

  // Until 2.17.0 the rules told a model to write border-1, which is not a
  // Tailwind class and drew nothing. The rule now names the class that works;
  // the old name is still read, as the same value, for a prompt a site saved.
  it('names the 1px border as the class that draws it, and still reads the old name', () => {
    const lookup = buildResponsiveClassLookup();
    for (const name of ['standard', 'container', 'shell'] as const) {
      expect(promptRules(name), name).toContain(
        'Border widths are border (1px), border-2, border-4 and border-8, and border-0 for none.'
      );
      expect(promptRules(name), name).not.toContain('border-1');
    }
    expect(lookup.get('border')).toEqual(lookup.get('border-1'));
    expect(lookup.get('md:border-t')).toMatchObject({
      key: 'borderT_WIDTH',
      value: '1',
      viewport: 'tablet',
    });
  });
});

describe('every example a prompt shows comes through with nothing lost', () => {
  const exampleOf = (key: string) => {
    const template: string = all[key].user_template;
    return template
      .slice(template.indexOf('EXAMPLE') + 1)
      .replace(/^[^\n]*\n/, '');
  };

  it('the copy example', () => {
    const { report } = parseAiCopyHtml(exampleOf('aiPaneCopyPrompt'), 'md');
    expect(ingestLost(report)).toEqual([]);
  });

  it('the two-column examples', () => {
    const presets = all.aiPaneCopyPrompt_2cols.presets;
    for (const preset of Object.values<any>(presets)) {
      for (const side of ['left', 'right']) {
        const { report } = parseAiCopyHtml(preset[side].example, 'md');
        expect(ingestLost(report), side).toEqual([]);
      }
    }
  });

  // An example for copy poured into a design must itself follow the container
  // rule: nothing lost, and no class on a heading or a paragraph.
  it('the library copy examples', () => {
    const examples = [
      exampleOf('aiPaneLibraryCopyPrompt'),
      ...Object.values<any>(all.aiPaneLibraryCopyPrompt_2cols.presets).flatMap(
        (preset) => [preset.left.example, preset.right.example]
      ),
    ];
    for (const example of examples) {
      const { report } = parseAiCopyHtml(example, 'md', { container: {} });
      expect(report.items, example).toEqual([]);
    }
  });

  it('the shell examples', () => {
    const one = parseAiPane(exampleOf('aiPaneShellPrompt'), '', 'test');
    expect(one.report.items).toEqual([]);
    const two = parseAiPane(
      exampleOf('aiPaneShellPrompt_2cols'),
      ['', ''],
      'test'
    );
    expect(two.report.items).toEqual([]);
    expect(two.pane.gridLayout?.nodes?.length).toBe(2);
  });

  it('holds no class for a screen size the site does not have', () => {
    for (const key of PROMPT_KEYS) {
      const classes = [
        ...all[key].user_template.matchAll(/class="([^"]+)"/g),
      ].flatMap((m: RegExpMatchArray) => m[1].split(/\s+/));
      expect(
        classes.filter((c: string) => /^(sm|lg|2xl):/.test(c)),
        key
      ).toEqual([]);
    }
  });

  it('uses only hover classes a button accepts', () => {
    const button = buildButtonClassLookup();
    const html: string =
      exampleOf('aiPaneCopyPrompt') +
      Object.values<any>(all.aiPaneCopyPrompt_2cols.presets)
        .flatMap((p) => [p.left.example, p.right.example])
        .join('');
    const hovers = [...html.matchAll(/hover:([^\s"]+)/g)].map((m) => m[1]);
    expect(hovers.length).toBeGreaterThan(0);
    for (const cls of hovers) expect(button.has(cls), cls).toBe(true);
  });
});

describe('creative rules against the compiler', () => {
  it('names as working only classes that compile, and as dead only ones that do not', async () => {
    const working = [
      'mx-auto',
      'max-w-7xl',
      'px-6',
      'xl:px-8',
      'w-full',
      'text-[2.5rem]',
      'bg-[#0d1117]',
    ];
    for (const cls of working) expect(promptRules('creative')).toContain(cls);
    const compiled = await classesWithCss([
      ...working,
      'sm:px-6',
      'lg:px-6',
      '2xl:px-6',
    ]);
    expect([...compiled].sort()).toEqual([...working].sort());
  });
});

describe('page description and tags', () => {
  it('tells a shell that a default takes no state prefix', () => {
    expect(promptRules('shell')).toContain('no hover:, focus: or group-hover:');
    expect(buildResponsiveClassLookup().has('hover:text-indigo-700')).toBe(
      false
    );
  });

  it('is always written as an SEO and SEM specialist', () => {
    expect(all.pageMetaPrompt.system).toMatch(
      /^You are an SEO and SEM specialist/
    );
    // The model is asked for a little less than the limit the code cuts at.
    expect(all.pageMetaPrompt.system).toContain('at most 150 characters');
    expect(all.pageMetaPrompt.system).toContain('cut off at 155');
    expect(all.pageMetaPrompt.system).toContain('up to five tags');
  });
});
