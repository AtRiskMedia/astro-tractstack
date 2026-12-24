import { describe, expect, it } from 'vitest';
import {
  isPaneColour,
  parseAiCopyHtml,
  parseAiPane,
  SHELL_SCHEMA,
  SHELL_SCHEMA_2COLS,
} from '@/utils/compositor/aiPaneParser';
import {
  ingestLost,
  type IngestKind,
  type IngestReport,
} from '@/utils/compositor/ingestReport';

const SHELL = {
  bgColour: '#050710',
  parentClasses: [{ mobile: 'mx-auto max-w-2xl', tablet: 'max-w-4xl' }],
  defaultClasses: {
    h2: { mobile: 'text-4xl font-bold text-white', tablet: 'text-6xl' },
    p: { mobile: 'text-lg text-gray-300 mt-6' },
  },
};
const shell = (change: object = {}) => JSON.stringify({ ...SHELL, ...change });

const copy = (html: string, mode?: Parameters<typeof parseAiCopyHtml>[2]) =>
  parseAiCopyHtml(html, 'md', mode);
const tags = (html: string) => copy(html).nodes.map((n) => n.tagName);
const item = (report: IngestReport, kind: IngestKind) =>
  report.items.find((i) => i.kind === kind);

describe('standard copy: tags', () => {
  it('moves every heading into h2 to h4', () => {
    expect(
      tags('<h1>a</h1><h2>b</h2><h5>c</h5><h6>d</h6>').filter(
        (t) => t !== 'text'
      )
    ).toEqual(['h2', 'h2', 'h4', 'h4']);
  });

  it('keeps ordered lists', () => {
    expect(tags('<ol><li>a</li></ol>')).toEqual(['ol', 'li', 'text']);
  });

  it('keeps a safe link target and replaces an unsafe one', () => {
    const { nodes } = copy(
      '<p><a href="/about">a</a><a href="javascript:x()">b</a></p>'
    );
    expect(nodes.filter((n) => n.tagName === 'a').map((n) => n.href)).toEqual([
      '/about',
      '#',
    ]);
  });

  it('stores a top-level button as a link inside a paragraph', () => {
    const { nodes, report } = copy(
      '<button class="bg-indigo-600 hover:bg-indigo-500">Go</button>'
    );
    expect(nodes[0].tagName).toBe('p');
    expect(nodes[0].parentId).toBe('md');
    expect(nodes[1].tagName).toBe('a');
    expect(nodes[1].parentId).toBe(nodes[0].id);
    expect(nodes[1].buttonPayload?.buttonClasses).toEqual({
      bgCOLOR: ['indigo-600'],
    });
    expect(nodes[1].buttonPayload?.buttonHoverClasses).toEqual({
      bgCOLOR: ['indigo-500'],
    });
    expect(ingestLost(report)).toEqual([]);
  });

  it('puts loose text and inline tags in a paragraph, and says so', () => {
    const { nodes, report } = copy(
      'Loose <strong>words</strong> here<h2>Title</h2>after <em>it</em>'
    );
    const top = nodes.filter((n) => n.parentId === 'md').map((n) => n.tagName);
    expect(top).toEqual(['p', 'h2', 'p']);
    // Nothing but blocks sits directly under the pane.
    expect(nodes.some((n) => n.parentId === 'md' && n.tagName === 'text')).toBe(
      false
    );
    const firstParagraph = nodes[0].id;
    expect(
      nodes.filter((n) => n.parentId === firstParagraph).map((n) => n.tagName)
    ).toEqual(['text', 'strong', 'text']);
    expect(item(report, 'text-wrapped')).toMatchObject({
      repaired: true,
      count: 2,
    });
    expect(ingestLost(report)).toEqual([]);
  });

  it('unwraps a div and keeps its text in a paragraph', () => {
    const { nodes, report } = copy('<div>Text in a div</div><p>Next</p>');
    expect(
      nodes.filter((n) => n.parentId === 'md').map((n) => n.tagName)
    ).toEqual(['p', 'p']);
    expect(item(report, 'tag-unwrapped')).toMatchObject({
      repaired: true,
      detail: ['div'],
    });
    expect(ingestLost(report)).toEqual([]);
  });

  it('drops what a standard pane cannot hold, and names it', () => {
    const { nodes, report } = copy(
      '<p>a</p><img src="/x.jpg" alt="x"><style>p{color:red}</style><svg><text>t</text></svg>'
    );
    expect(nodes.map((n) => n.tagName)).toEqual(['p', 'text']);
    expect(item(report, 'tag-dropped')).toMatchObject({
      repaired: false,
      count: 3,
      detail: ['img', 'style', 'svg'],
    });
  });

  it('keeps the text of a table or form and reports the loss', () => {
    const { nodes, report } = copy('<table><tr><td>Cell</td></tr></table>');
    expect(nodes.map((n) => n.tagName)).toEqual(['p', 'text']);
    expect(item(report, 'tag-dropped')?.detail).toEqual(['table']);
  });

  it('does not report a line break', () => {
    expect(copy('<p>a<br>b</p>').report.items).toEqual([]);
  });
});

describe('standard copy: classes', () => {
  it('reports each class outside the vocabulary once, with the count', () => {
    const { nodes, report } = copy(
      '<p class="mt-6 font-semibold lg:text-xl">a</p><p class="font-semibold bg-white/10">b</p>'
    );
    expect(nodes[0].overrideClasses).toEqual({ mobile: { mt: '6' } });
    expect(item(report, 'class-dropped')).toEqual({
      kind: 'class-dropped',
      repaired: false,
      count: 4,
      detail: ['font-semibold', 'lg:text-xl', 'bg-white/10'],
    });
  });

  it('reports a breakpoint on a button', () => {
    const { report } = copy(
      '<button class="bg-indigo-600 md:px-8">Go</button>'
    );
    expect(item(report, 'class-dropped')?.detail).toEqual(['md:px-8']);
  });

  it('keeps every class when the reply styles the pane', () => {
    const { nodes } = copy('<p class="mt-8">a</p>');
    expect(nodes[0].overrideClasses).toEqual({ mobile: { mt: '8' } });
  });

  it('keeps only span classes when a design is the container', () => {
    const { nodes, report } = copy(
      '<h2 class="text-4xl">A <span class="text-cyan-600">b</span></h2><p class="mt-8">c</p>',
      { container: {} }
    );
    const byTag = (tag: string) => nodes.find((n) => n.tagName === tag);
    expect(byTag('h2')?.overrideClasses).toBeUndefined();
    expect(byTag('p')?.overrideClasses).toBeUndefined();
    expect(byTag('span')?.overrideClasses).toEqual({
      mobile: { textCOLOR: 'cyan-600' },
    });
    expect(item(report, 'block-classes-removed')).toMatchObject({
      repaired: true,
      count: 2,
    });
    expect(ingestLost(report)).toEqual([]);
  });
});

describe('standard pane: shell', () => {
  it('builds a single-column pane and folds repeated classes into defaults', () => {
    const { pane, report } = parseAiPane(
      shell(),
      '<h2>Hi</h2><p class="mt-8">a</p><p class="mt-8">b</p><p class="mt-2">c</p>',
      'Text Only'
    );
    expect(pane.bgColour).toBe('#050710');
    expect(pane.markdown?.defaultClasses?.h2?.tablet).toEqual({
      textSIZE: '6xl',
    });
    // The commonest margin became the default; only the odd one out overrides.
    expect(pane.markdown?.defaultClasses?.p?.mobile?.mt).toBe('8');
    const paragraphs = pane.markdown!.nodes!.filter((n) => n.tagName === 'p');
    expect(paragraphs.map((n) => n.overrideClasses)).toEqual([
      undefined,
      undefined,
      { mobile: { mt: '2' } },
    ]);
    expect(report.items).toEqual([]);
  });

  it('builds a two-column pane and reconciles it too', () => {
    const { pane } = parseAiPane(
      shell({
        columns: [
          { gridClasses: { mobile: 'text-center', tablet: 'text-left' } },
          { gridClasses: { mobile: 'mt-12', tablet: 'mt-0' } },
        ],
      }),
      ['<p class="text-lg">a</p>', '<p class="text-lg">b</p>'],
      'Text Only'
    );
    expect(pane.gridLayout?.nodes?.length).toBe(2);
    expect(pane.gridLayout?.gridColumns).toEqual({
      mobile: 1,
      tablet: 2,
      desktop: 2,
    });
    // text-lg is the shell's own default for p, so neither column overrides it.
    for (const column of pane.gridLayout!.nodes!) {
      expect(column.nodes![0].overrideClasses).toBeUndefined();
    }
    expect(pane.gridLayout!.nodes![1].gridClasses?.tablet).toEqual({ mt: '0' });
  });

  it('reads a prefix the model wrote inside a tablet or desktop string once', () => {
    const { pane, report } = parseAiPane(
      shell({
        parentClasses: [
          { mobile: 'px-6', tablet: 'md:px-8', desktop: 'xl:px-12' },
        ],
      }),
      '<p>a</p>',
      'Text Only'
    );
    expect(pane.markdown?.parentClasses?.[0]).toEqual({
      mobile: { px: '6' },
      tablet: { px: '8' },
      desktop: { px: '12' },
    });
    expect(item(report, 'shell-prefix')).toMatchObject({
      repaired: true,
      count: 2,
    });
    expect(ingestLost(report)).toEqual([]);
  });

  it('drops a class written for another viewport than its string', () => {
    const { pane, report } = parseAiPane(
      shell({ parentClasses: [{ mobile: 'md:px-8', tablet: 'xl:px-12' }] }),
      '<p>a</p>',
      'Text Only'
    );
    expect(pane.markdown?.parentClasses?.[0]).toEqual({
      mobile: {},
      tablet: {},
      desktop: {},
    });
    expect(item(report, 'class-dropped')?.detail).toEqual([
      'md:px-8',
      'xl:px-12',
    ]);
  });

  it('gives one worded error for a shell that is not JSON', () => {
    for (const bad of ['Here is your design: {', '[]', 'null', '"text"']) {
      expect(() => parseAiPane(bad, '<p>a</p>', 'Text Only')).toThrow(
        'The design came back in a form that could not be read. Try again.'
      );
    }
  });

  it('treats a misshapen part of a shell as empty and never throws', () => {
    const { pane, report } = parseAiPane(
      JSON.stringify({
        bgColour: '#000',
        parentClasses: 'px-6',
        defaultClasses: { h2: 'text-4xl', p: { mobile: 'text-lg' } },
        columns: [{}, { gridClasses: { mobile: 'mt-12' } }],
      }),
      ['<p>a</p>', '<p>b</p>'],
      'Text Only'
    );
    expect(pane.gridLayout?.parentClasses).toEqual([]);
    expect(pane.gridLayout?.defaultClasses?.h2).toBeUndefined();
    expect(pane.gridLayout?.nodes?.[0].gridClasses).toEqual({
      mobile: {},
      tablet: {},
      desktop: {},
    });
    expect(item(report, 'shell-shape')).toMatchObject({
      repaired: true,
      detail: ['parentClasses', 'defaultClasses.h2', 'columns'],
    });
  });

  it('replaces a background that is not a colour with white, and says so', () => {
    const { pane, report } = parseAiPane(
      shell({ bgColour: 'red; position: fixed' }),
      '<p>a</p>',
      'Text Only'
    );
    expect(pane.bgColour).toBe('#ffffff');
    expect(item(report, 'bg-colour')).toMatchObject({ repaired: false });
  });

  it('makes two columns for two pieces of copy, whatever the shell says', () => {
    for (const columns of [
      undefined,
      [],
      [{ gridClasses: { mobile: 'mt-12' } }],
      [
        { gridClasses: { mobile: 'mt-1' } },
        { gridClasses: { mobile: 'mt-2' } },
        { gridClasses: { mobile: 'mt-3' } },
      ],
    ]) {
      const { pane, report } = parseAiPane(
        shell(columns === undefined ? {} : { columns }),
        ['<p>a</p>', '<p>b</p>'],
        'Text Only'
      );
      expect(pane.gridLayout?.nodes?.length).toBe(2);
      expect(item(report, 'shell-shape')).toMatchObject({
        repaired: true,
        detail: ['columns'],
      });
      expect(ingestLost(report)).toEqual([]);
    }
  });
});

describe('pane colour', () => {
  it('accepts the forms the editor and the design library store', () => {
    for (const colour of [
      '#fff',
      '#ffff',
      '#0d1117',
      '#0d1117cc',
      'rgb(0, 0, 0)',
      'rgba(0,0,0,0.5)',
      'hsl(210 40% 96% / 0.5)',
      'var(--brand-1)',
      'white',
      'transparent',
    ]) {
      expect(isPaneColour(colour), colour).toBe(true);
    }
  });

  it('refuses anything that is more than a colour', () => {
    for (const colour of [
      '',
      'red; position: fixed',
      '#12',
      'url(x)',
      'rgb(0,0,0); color: red',
      'expression(alert(1))',
      'var(--a); b',
      null,
      undefined,
      7,
    ]) {
      expect(isPaneColour(colour), String(colour)).toBe(false);
    }
  });
});

// Counts the fields of a schema that are not required, wherever they are.
function optionalFields(schema: any): number {
  if (!schema || typeof schema !== 'object') return 0;
  let count = 0;
  if (schema.properties) {
    const required: string[] = schema.required || [];
    for (const [name, child] of Object.entries(schema.properties)) {
      if (!required.includes(name)) count += 1;
      count += optionalFields(child);
    }
  }
  if (schema.items) count += optionalFields(schema.items);
  return count;
}

describe('shell schema', () => {
  // Claude refuses a schema with more than 24 optional fields (the two-column
  // shell was refused with 26, found on the first real call).
  it('stays within the optional-field limit of structured outputs', () => {
    expect(optionalFields(SHELL_SCHEMA)).toBeLessThanOrEqual(24);
    expect(optionalFields(SHELL_SCHEMA_2COLS)).toBeLessThanOrEqual(24);
    expect(optionalFields(SHELL_SCHEMA_2COLS)).toBe(6);
  });

  // The schema is the shape the model's reply is held to; these are the fields
  // readShell reads.
  it('names the fields the parser reads', () => {
    expect(SHELL_SCHEMA.required).toEqual([
      'bgColour',
      'parentClasses',
      'defaultClasses',
    ]);
    expect(SHELL_SCHEMA_2COLS.required).toContain('columns');
    expect(SHELL_SCHEMA.additionalProperties).toBe(false);
  });
});
