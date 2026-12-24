import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanHtml,
  htmlToHtmlAst,
  prepareCreativeHtml,
  restoreAssetIdentity,
  serializeAstToHtml,
} from '@/utils/compositor/htmlAst';
import {
  ingestCreativeHtml,
  ingestRefinedHtml,
  splitReplyCss,
} from '@/utils/compositor/creativeIngest';
import {
  ingestLost,
  type IngestKind,
  type IngestReport,
} from '@/utils/compositor/ingestReport';
import type { CreativePanePayload, HtmlAstNode } from '@/types/compositorTypes';

const item = (report: IngestReport, kind: IngestKind) =>
  report.items.find((i) => i.kind === kind);

const COMPILED = {
  success: true,
  css: '.t8k-1{color:red}',
  viewportCss: { xs: '', md: '', xl: '' },
  classMap: { 'text-red-500': 't8k-1' },
  ruleMap: { 't8k-1': '.t8k-1{color:red}' },
};

// Answers /api/css and /api/v1/fragments/ast-check as the site would.
function stubFetch(
  check: object = { html: '<div></div>', report: { items: [] } },
  // The CSS the compile answers with, when a test needs to say.
  compiledCss?: string
) {
  const calls: { url: string; body: any }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: any) => {
      calls.push({ url: String(url), body: JSON.parse(init.body) });
      const compiled =
        compiledCss === undefined
          ? COMPILED
          : { ...COMPILED, css: compiledCss };
      const body = String(url).includes('/api/css') ? compiled : check;
      return new Response(JSON.stringify(body), { status: 200 });
    })
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

const find = (
  nodes: HtmlAstNode[],
  test: (n: HtmlAstNode) => boolean
): HtmlAstNode | undefined => {
  for (const node of nodes) {
    if (test(node)) return node;
    const inner = find(node.children || [], test);
    if (inner) return inner;
  }
  return undefined;
};

describe('prepareCreativeHtml', () => {
  it('turns layout wrappers into div and keeps their classes', () => {
    const { html, report } = prepareCreativeHtml(
      '<section><header class="bg-black py-8"><nav id="n"><h2>Menu</h2></nav></header><main><p>Body</p></main><footer><p>End</p></footer></section>'
    );
    expect(html).toBe(
      '<section><div class="bg-black py-8"><div id="n"><h2>Menu</h2></div></div><div><p>Body</p></div><div><p>End</p></div></section>'
    );
    expect(item(report, 'wrapper-renamed')).toMatchObject({
      repaired: true,
      count: 4,
      detail: ['header', 'nav', 'main', 'footer'],
    });
    expect(ingestLost(report)).toEqual([]);
  });

  it('turns h1 into h2, because the page title is the h1', () => {
    const { html, report } = prepareCreativeHtml(
      '<div><h1 class="text-6xl" data-ast-id="ast-1">Big</h1></div>'
    );
    expect(html).toBe(
      '<div><h2 class="text-6xl" data-ast-id="ast-1">Big</h2></div>'
    );
    expect(item(report, 'h1-renamed')).toMatchObject({ repaired: true });
  });

  it('removes video-button settings that are not JSON, and says so', () => {
    const { html, report } = prepareCreativeHtml(
      `<button data-bunny-payload="{not json">Play</button><button data-bunny-payload='{"id":"v1"}'>Play</button>`
    );
    expect(html).not.toContain('not json');
    expect(html).toContain('&quot;v1&quot;');
    expect(item(report, 'payload-dropped')).toMatchObject({
      repaired: false,
      count: 1,
    });
  });

  it('counts classes for screen sizes the site does not have', () => {
    const { html, report } = prepareCreativeHtml(
      '<div class="p-4 sm:p-6 lg:grid-cols-3 md:p-8"><p class="2xl:text-xl sm:p-6">a</p></div>'
    );
    expect(html).toContain('sm:p-6');
    expect(item(report, 'dead-breakpoint')).toEqual({
      kind: 'dead-breakpoint',
      repaired: false,
      count: 4,
      detail: ['sm:p-6', 'lg:grid-cols-3', '2xl:text-xl'],
    });
  });

  it('keeps an inline icon and carries its outline in classes', () => {
    const { html, report } = prepareCreativeHtml(
      '<div class="flex"><svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" d="M1 1h2"></path></svg><p>Fast</p></div>'
    );
    expect(html).toBe(
      '<div class="flex"><svg class="h-6 w-6 [stroke:currentColor] [stroke-width:1.5]" viewBox="0 0 24 24" fill="none"><path d="M1 1h2" class="[stroke-linecap:round]"></path></svg><p>Fast</p></div>'
    );
    expect(item(report, 'svg-restyled')).toMatchObject({
      repaired: true,
      count: 3,
    });
    expect(ingestLost(report)).toEqual([]);
  });

  it('stores an icon with what the sanitizer keeps of it, and no more', async () => {
    const calls = stubFetch({ html: '', report: { items: [] } });
    await ingestCreativeHtml(
      '<div><svg viewBox="0 0 24 24" fill="currentColor" onclick="x()" width="24"><path d="M1 1h2" fill="#f59e0b" transform="scale(2)"></path></svg><p d="M0" fill="red">Fast</p></div>',
      ''
    );
    const tree = calls.find((c) => c.url.includes('ast-check'))!.body.tree;
    const svg = find(tree, (n: HtmlAstNode) => n.tag === 'svg')!;
    expect(svg.attrs).toEqual({ viewBox: '0 0 24 24', fill: 'currentColor' });
    expect(svg.children![0].attrs).toEqual({ d: 'M1 1h2', fill: '#f59e0b' });
    const p = find(tree, (n: HtmlAstNode) => n.tag === 'p')!;
    expect(p.attrs?.d).toBeUndefined();
    expect(p.attrs?.fill).toBeUndefined();
  });

  it('turns a div or span that holds only words into a paragraph', () => {
    const { html, report } = prepareCreativeHtml(
      '<section><div class="text-sm text-gray-500">Since <strong>2012</strong></div><div class="flex"><span class="rounded-full px-3">New</span><h3>Title</h3></div><span class="block text-xs">Fine print</span></section>'
    );
    expect(html).toBe(
      '<section><p class="text-sm text-gray-500">Since <strong>2012</strong></p><div class="flex"><p class="rounded-full px-3 inline">New</p><h3>Title</h3></div><p class="block text-xs">Fine print</p></section>'
    );
    expect(item(report, 'text-made-editable')).toMatchObject({
      repaired: true,
      count: 3,
    });
    expect(ingestLost(report)).toEqual([]);
  });

  it('wraps words that share a parent with other elements', () => {
    const { html, report } = prepareCreativeHtml(
      '<div class="card">Open daily <em>from 7</em><h3>Hours</h3></div>'
    );
    expect(html).toBe(
      '<div class="card"><p class="inline">Open daily <em>from 7</em></p><h3>Hours</h3></div>'
    );
    expect(item(report, 'text-made-editable')?.count).toBe(1);
  });

  it('frees a link from a paragraph and keeps the line as it was', () => {
    const { html, report } = prepareCreativeHtml(
      '<p class="mt-6 text-lg">Read <a href="/guide" class="underline">the guide</a> first.</p>'
    );
    expect(html).toBe(
      '<div class="mt-6 text-lg"><p class="inline">Read </p><a href="/guide" class="underline">the guide</a><p class="inline"> first.</p></div>'
    );
    expect(item(report, 'link-freed')).toMatchObject({
      repaired: true,
      count: 1,
    });
    expect(ingestLost(report)).toEqual([]);
  });

  it('leaves a label, a heading and a list item as they are', () => {
    const kept =
      '<div><a href="/a">Label <span>here</span></a><button>Go</button><h3><a href="/b">Title</a></h3><ul><li><a href="/c">Item</a></li></ul></div>';
    expect(prepareCreativeHtml(kept)).toEqual({
      html: kept,
      report: { items: [] },
    });
  });

  it('leaves clean HTML alone and reports nothing', () => {
    const clean =
      '<section class="w-full"><div class="mx-auto"><h2>Title</h2><p>Copy</p></div></section>';
    expect(prepareCreativeHtml(clean)).toEqual({
      html: clean,
      report: { items: [] },
    });
  });
});

describe('creative tree builder', () => {
  it('gives ids to editable text and to assets, and keeps only stored attributes', async () => {
    stubFetch();
    const payload = await htmlToHtmlAst(
      '<div class="text-red-500" onclick="x()" tabindex="1"><h2>T</h2><span>loose</span><a href="/a" aria-label="go">L</a><img src="/static.jpg" alt="An image" loading="lazy"></div>',
      ''
    );
    const div = payload.tree[0];
    expect(div.attrs).toEqual({ class: 't8k-1' });
    expect(div.id).toBeUndefined();
    const h2 = find(payload.tree, (n) => n.tag === 'h2')!;
    const a = find(payload.tree, (n) => n.tag === 'a')!;
    const img = find(payload.tree, (n) => n.tag === 'img')!;
    expect(h2.id).toMatch(/^ast-/);
    expect(a.attrs).toEqual({ href: '/a', 'aria-label': 'go' });
    expect(img.attrs).toEqual({ src: '/static.jpg', alt: 'An image' });
    expect(Object.keys(payload.editableElements).sort()).toEqual(
      [a.id, img.id].sort()
    );
  });

  it('throws, and stores nothing, when the styles cannot be compiled', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"success":false,"error":"bad"}'))
    );
    await expect(htmlToHtmlAst('<p>a</p>', '')).rejects.toThrow(
      'Could not compile the styles: bad'
    );
  });

  it('does not throw on video-button settings that are not JSON', async () => {
    stubFetch();
    const payload = await htmlToHtmlAst(
      '<button data-bunny-payload="{nope">Play</button>',
      ''
    );
    const button = find(payload.tree, (n) => n.tag === 'button')!;
    expect(
      payload.editableElements[button.id!].buttonPayload?.bunnyPayload
    ).toBeUndefined();
  });

  it('escapes text and attribute values when a tree is written back as HTML', () => {
    expect(
      serializeAstToHtml([
        {
          tag: 'p',
          id: 'ast-1',
          attrs: { title: 'a "b" & c' },
          children: [{ tag: 'text', text: '1 < 2 & 3 > 2' }],
        },
      ])
    ).toBe(
      '<p data-ast-id="ast-1" title="a &quot;b&quot; &amp; c">1 &lt; 2 &amp; 3 &gt; 2</p>'
    );
  });
});

describe('ingestCreativeHtml', () => {
  it('repairs, builds the tree, asks the backend, and merges the reports', async () => {
    const calls = stubFetch({
      html: '<div>served</div>',
      report: {
        items: [
          { kind: 'link-not-configurable', count: 2, detail: [] },
          { kind: 'element-removed', count: 1, detail: ['form'] },
          { kind: 'a-kind-from-the-future', count: 9, detail: [] },
        ],
      },
    });
    const result = await ingestCreativeHtml(
      '<header class="lg:p-4"><h1>T</h1><p>See <a href="#">this</a></p></header>',
      ''
    );
    expect(result.previewHtml).toBe('<div>served</div>');
    // The check is asked about the repaired tree, as the live page will serve it.
    const check = calls.find((c) => c.url.includes('ast-check'))!;
    expect(check.body.simulateFrontend).toBe(true);
    expect(check.body.tree[0].tag).toBe('div');
    expect(
      find(check.body.tree, (n: HtmlAstNode) => n.tag === 'h1')
    ).toBeUndefined();

    expect(
      result.report.items.map((i) => [i.kind, i.repaired, i.count])
    ).toEqual([
      ['wrapper-renamed', true, 1],
      ['h1-renamed', true, 1],
      ['link-freed', true, 1],
      ['text-made-editable', true, 1],
      ['dead-breakpoint', false, 1],
      ['link-not-configurable', false, 2],
      ['element-removed', false, 1],
    ]);
  });
});

describe('refine: what the model is shown, and what is given back', () => {
  it('shows the model no upload identity and no image data', () => {
    expect(
      cleanHtml(
        '<img data-ast-id="ast-1" data-file-id="F1" src="data:image/png;base64,AAAA" contenteditable="true">'
      )
    ).toBe('<img data-ast-id="ast-1" src="/static.jpg" >');
  });

  const previous: CreativePanePayload = {
    css: '',
    viewportCss: { xs: '', md: '', xl: '' },
    tree: [
      {
        tag: 'div',
        children: [
          {
            tag: 'img',
            id: 'ast-up',
            attrs: {
              src: '/media/images/a.webp',
              srcset: '/media/images/a_600.webp 600w',
              'data-file-id': 'F1',
              alt: 'A',
            },
          },
          {
            tag: 'img',
            id: 'ast-new',
            attrs: { src: 'data:image/png;base64,AAAA', alt: 'B' },
          },
          {
            tag: 'img',
            id: 'ast-swap',
            attrs: { src: '/media/images/c.webp', 'data-file-id': 'F3' },
          },
        ],
      },
    ],
    editableElements: {
      'ast-up': {
        astId: 'ast-up',
        tagName: 'img',
        src: '/media/images/a.webp',
        srcSet: '/media/images/a_600.webp 600w',
        fileId: 'F1',
      },
      'ast-new': {
        astId: 'ast-new',
        tagName: 'img',
        src: 'data:image/png;base64,AAAA',
        base64Data: 'data:image/png;base64,AAAA',
      },
      'ast-swap': {
        astId: 'ast-swap',
        tagName: 'img',
        src: '/media/images/c.webp',
        fileId: 'F3',
      },
    },
  };

  // What comes back from a refine: the upload identities are gone, the unsaved
  // image is the placeholder, and one image was deliberately changed.
  const refined: CreativePanePayload = {
    css: '',
    viewportCss: { xs: '', md: '', xl: '' },
    tree: [
      {
        tag: 'section',
        children: [
          {
            tag: 'img',
            id: 'ast-up',
            attrs: { src: '/media/images/a.webp', alt: 'A better alt' },
          },
          {
            tag: 'img',
            id: 'ast-new',
            attrs: { src: '/static.jpg', alt: 'B' },
          },
          {
            tag: 'img',
            id: 'ast-swap',
            attrs: { src: 'https://example.com/other.jpg' },
          },
          { tag: 'img', id: 'ast-added', attrs: { src: '/static.jpg' } },
        ],
      },
    ],
    editableElements: {
      'ast-up': {
        astId: 'ast-up',
        tagName: 'img',
        src: '/media/images/a.webp',
      },
      'ast-new': { astId: 'ast-new', tagName: 'img', src: '/static.jpg' },
      'ast-swap': {
        astId: 'ast-swap',
        tagName: 'img',
        src: 'https://example.com/other.jpg',
      },
      'ast-added': { astId: 'ast-added', tagName: 'img', src: '/static.jpg' },
    },
  };

  it('gives an image that kept its place the identity it had', () => {
    const result = restoreAssetIdentity(refined, previous);
    const node = (id: string) => find(result.tree, (n) => n.id === id)!;

    // An uploaded image: file identity and srcset are back; the new alt stays.
    expect(node('ast-up').attrs).toEqual({
      src: '/media/images/a.webp',
      srcset: '/media/images/a_600.webp 600w',
      'data-file-id': 'F1',
      alt: 'A better alt',
    });
    expect(result.editableElements['ast-up'].fileId).toBe('F1');

    // An image not yet saved: its data is back in place of the placeholder.
    expect(node('ast-new').attrs?.src).toBe('data:image/png;base64,AAAA');
    expect(result.editableElements['ast-new'].base64Data).toBe(
      'data:image/png;base64,AAAA'
    );

    // An image the reply changed keeps the reply's source and gets no old identity.
    expect(node('ast-swap').attrs).toEqual({
      src: 'https://example.com/other.jpg',
    });
    expect(result.editableElements['ast-swap'].fileId).toBeUndefined();

    // An image the reply added is left as it is.
    expect(node('ast-added').attrs).toEqual({ src: '/static.jpg' });
    // The input is not changed.
    expect(
      find(refined.tree, (n) => n.id === 'ast-up')!.attrs
    ).not.toHaveProperty('data-file-id');
  });

  it('does nothing without a previous pane', () => {
    expect(restoreAssetIdentity(refined, undefined)).toBe(refined);
  });
});

describe('splitReplyCss', () => {
  it('takes a style block out of a reply as the pane’s own CSS', () => {
    expect(
      splitReplyCss(
        '<style>\n@keyframes glow { from { opacity: 0 } }\n.badge { animation: glow 2s; }\n</style>\n<section class="w-full"><p class="badge">New</p></section>'
      )
    ).toEqual({
      html: '<section class="w-full"><p class="badge">New</p></section>',
      css: '@keyframes glow { from { opacity: 0 } }\n.badge { animation: glow 2s; }',
    });
  });

  it('leaves a reply with no style block as it is', () => {
    expect(splitReplyCss('<section><p>a</p></section>')).toEqual({
      html: '<section><p>a</p></section>',
      css: '',
    });
  });
});

describe('ingestRefinedHtml', () => {
  const previousCss =
    '.t8k-1 { padding: 1rem } @keyframes glow { from { opacity: 0 } } .t8k-2 { animation: glow 2s }';

  it('sends the style block of the reply to the compile as the pane’s own CSS', async () => {
    const calls = stubFetch(
      { html: '', report: { items: [] } },
      '@keyframes glow { from { opacity: 0 } } .t8k-9 { animation: glow 2s }'
    );
    const result = await ingestRefinedHtml(
      '<style>@keyframes glow { from { opacity: 0 } } .badge { animation: glow 2s }</style><section><p class="badge">New</p></section>',
      previousCss
    );
    const compile = calls.find((c) => c.url.includes('/api/css'))!;
    expect(compile.body.css).toContain('@keyframes glow');
    expect(compile.body.html).not.toContain('<style');
    expect(ingestLost(result.report)).toEqual([]);
  });

  it('reports what the pane’s CSS had and the new version does not', async () => {
    stubFetch({ html: '', report: { items: [] } }, '.t8k-9 { padding: 2rem }');
    const result = await ingestRefinedHtml(
      '<section><p>New</p></section>',
      previousCss
    );
    expect(ingestLost(result.report)).toEqual([
      {
        kind: 'css-dropped',
        repaired: false,
        count: 1,
        detail: ['the animation glow (@keyframes glow)'],
      },
    ]);
  });
});
