import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanHtml,
  htmlToHtmlAst,
  prepareCreativeHtml,
  restoreAssetIdentity,
  restoreLinkActions,
  serializeAstToHtml,
} from '@/utils/compositor/htmlAst';
import {
  ingestCreativeHtml,
  ingestCreativeReply,
  ingestRefinedHtml,
  sectionOfReply,
  splitReplyCss,
} from '@/utils/compositor/creativeIngest';
import {
  ingestLost,
  type IngestKind,
  type IngestReport,
} from '@/utils/compositor/ingestReport';
import { lispLexer } from '@/utils/actions/lispLexer';
import { preParseAction } from '@/utils/actions/preParse_Action';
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
    // Each piece gets a paragraph of its own: the bare text, and the marked-up
    // words beside it, whose paragraph goes inside the em so the em keeps its
    // place. They sit in one line as they did.
    expect(html).toBe(
      '<div class="card"><p class="inline">Open daily </p><em><p class="inline">from 7</p></em><h3>Hours</h3></div>'
    );
    expect(item(report, 'text-made-editable')?.count).toBe(2);
  });

  // Before 2.17.0 neighbouring elements were gathered into one paragraph, and
  // lines that a column or a grid kept apart ran together.
  it('never gathers sibling elements into one paragraph', () => {
    const stacked = prepareCreativeHtml(
      '<div class="flex flex-col gap-2"><span class="text-sm">Suite 330</span><span class="text-sm">Prince George</span><p>(KPMG)</p></div>'
    );
    expect(stacked.html).toBe(
      '<div class="flex flex-col gap-2"><p class="text-sm inline">Suite 330</p><p class="text-sm inline">Prince George</p><p>(KPMG)</p></div>'
    );
    expect(item(stacked.report, 'text-made-editable')?.count).toBe(2);

    const marked = prepareCreativeHtml(
      '<div class="grid"><strong>Name</strong><small>Role</small><p>Bio</p></div>'
    );
    expect(marked.html).toBe(
      '<div class="grid"><strong><p class="inline">Name</p></strong><small><p class="inline">Role</p></small><p>Bio</p></div>'
    );

    // Bare text on either side of an element stays on its own side.
    const split = prepareCreativeHtml(
      '<div>Price: <span class="font-bold">$10</span> per month<h3>Plan</h3></div>'
    );
    expect(split.html).toBe(
      '<div><p class="inline">Price: </p><p class="font-bold inline">$10</p><p class="inline"> per month</p><h3>Plan</h3></div>'
    );
    // No element is moved: each paste's children are still children of the
    // same parent, and no paragraph sits inside another.
    for (const [result, children] of [
      [stacked, 3],
      [marked, 3],
      [split, 4],
    ] as const) {
      const doc = new DOMParser().parseFromString(result.html, 'text/html');
      expect(doc.body.querySelectorAll('p p, p > div').length).toBe(0);
      expect(doc.body.firstElementChild!.children.length).toBe(children);
    }
  });

  // Until 2.17.0 a paragraph that held a link was made a div, because the
  // editor could not reach a link inside text. It can now.
  it('leaves a paragraph that holds a link as it is', () => {
    const kept =
      '<p class="mt-6 text-lg">Read <a href="/guide" class="underline">the guide</a> first.</p>';
    expect(prepareCreativeHtml(kept)).toEqual({
      html: kept,
      report: { items: [] },
    });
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

describe('what the tree stores', () => {
  const treeOf = async (html: string) => {
    stubFetch();
    return (await htmlToHtmlAst(html, '')).tree;
  };

  it('keeps type and value only where the page serves them', async () => {
    const tree = await treeOf(
      '<div type="a" value="b" placeholder="c"><button type="submit" value="x" placeholder="p">Go</button><ol type="a"><li type="i" value="3" placeholder="p">One</li></ol><ul type="disc"><li>Two</li></ul></div>'
    );
    const attrs = (tag: string) => {
      const { class: _class, ...rest } =
        find(tree, (n) => n.tag === tag)!.attrs || {};
      return rest;
    };
    expect(attrs('div')).toEqual({});
    expect(attrs('button')).toEqual({});
    expect(attrs('ol')).toEqual({ type: 'a' });
    expect(attrs('li')).toEqual({ type: 'i', value: '3' });
    expect(attrs('ul')).toEqual({ type: 'disc' });
  });

  it('keeps an ARIA attribute the page serves and no other', async () => {
    const tree = await treeOf(
      '<div aria-label="Menu" aria-hidden="true" aria-foo="x" aria-labeledby="y"><p>T</p></div>'
    );
    expect(Object.keys(tree[0].attrs || {}).sort()).toEqual([
      'aria-hidden',
      'aria-label',
    ]);
  });

  it('keeps an icon’s attributes on svg and path only', async () => {
    const tree = await treeOf(
      '<div viewBox="0 0 1 1" d="M0 0"><svg viewBox="0 0 24 24" fill="none" width="24"><path d="M0 0h24" fill="currentColor" stroke="red"></path></svg></div>'
    );
    expect(tree[0].attrs).toEqual({});
    expect(find(tree, (n) => n.tag === 'svg')!.attrs).toEqual({
      viewBox: '0 0 24 24',
      fill: 'none',
    });
    expect(find(tree, (n) => n.tag === 'path')!.attrs).toEqual({
      d: 'M0 0h24',
      fill: 'currentColor',
    });
  });

  it('takes the spaces and brackets out of a phone number’s address', () => {
    const { html } = prepareCreativeHtml(
      '<div><a href="tel:+1 (416) 555-0100">Call</a><a href=" TEL:555 0100 ">Call</a><a href="/a b">Path</a></div>'
    );
    expect(html).toBe(
      '<div><a href="tel:+1416555-0100">Call</a><a href="TEL:5550100">Call</a><a href="/a b">Path</a></div>'
    );
  });
  it('gives the link panel an address its action can carry', () => {
    const { html } = prepareCreativeHtml(
      '<div><a href="tel:+1 (416) 555-0100">Call</a></div>'
    );
    const href = /href="([^"]+)"/.exec(html)![1];
    expect(
      preParseAction(
        lispLexer(`(goto (url ${href}))`),
        'slug',
        false,
        {} as any
      )
    ).toBe(href);
  });
});

describe('ingestCreativeHtml', () => {
  // The backend answers with the tree as the live page serves it; that tree is
  // the pane's. Here the answer leaves out a form, one image's address and a
  // Word tag, as the real check does.
  it('stores the tree the check sends back, and forgets what is not in it', async () => {
    stubFetch();
    const built = await htmlToHtmlAst(
      '<section><form><label>Name</label><a href="/gone">In the form</a></form><img src="x:y" alt="Bad"><img src="/a.png" alt="Good"><a href="#">Unset</a></section>',
      ''
    );
    // As built, the editor has a record of all four: the link in the form, the
    // two images and the unset link.
    expect(Object.keys(built.editableElements).length).toBe(4);
    vi.unstubAllGlobals();
    // Ids are made when the tree is built, so the answer is made from the tree
    // that was sent.
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: any) => {
        const body = JSON.parse(init.body);
        if (String(url).includes('/api/css')) {
          return new Response(JSON.stringify(COMPILED), { status: 200 });
        }
        const sent = body.tree[0];
        const [, sentBad, sentGood, sentUnset] = sent.children;
        return new Response(
          JSON.stringify({
            html: '<section>served</section>',
            report: {
              items: [
                {
                  kind: 'element-removed',
                  count: 2,
                  detail: ['form', 'label'],
                },
              ],
            },
            tree: [
              {
                ...sent,
                children: [
                  { tag: 'text', text: 'Name' },
                  { ...sentBad, attrs: { alt: 'Bad' } },
                  sentGood,
                  sentUnset,
                ],
              },
            ],
          }),
          { status: 200 }
        );
      })
    );
    const result = await ingestCreativeHtml(
      '<section><form><label>Name</label><a href="/gone">In the form</a></form><img src="x:y" alt="Bad"><img src="/a.png" alt="Good"><a href="#">Unset</a></section>',
      ''
    );
    const kids = result.htmlAst.tree[0].children!;
    expect(kids.map((n) => n.tag)).toEqual(['text', 'img', 'img', 'a']);
    expect(kids[1].attrs).toEqual({ alt: 'Bad' });
    expect(kids[2].attrs).toMatchObject({ src: '/a.png', alt: 'Good' });
    expect(kids[3].attrs).toMatchObject({ href: '#' });
    // The link that went with the form has no record left; the others do.
    expect(Object.keys(result.htmlAst.editableElements).sort()).toEqual(
      [kids[1].id, kids[2].id, kids[3].id].sort()
    );
    expect(ingestLost(result.report)).toEqual([
      {
        kind: 'element-removed',
        repaired: false,
        count: 2,
        detail: ['form', 'label'],
      },
    ]);
  });

  it('keeps the tree it built when the backend sends none (before 2.17.0)', async () => {
    stubFetch({ html: '', report: { items: [] } });
    const result = await ingestCreativeHtml(
      '<section><form><p>Name</p></form></section>',
      ''
    );
    expect(find(result.htmlAst.tree, (n) => n.tag === 'form')).toBeDefined();
  });

  it('repairs, builds the tree, asks the backend, and merges the reports', async () => {
    const calls = stubFetch({
      html: '<div>served</div>',
      report: {
        items: [
          // A backend older than 2.17.0 still sends this kind. It is no
          // longer a fault, and is left out like any kind this build does not
          // know.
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
      ['dead-breakpoint', false, 1],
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

// A model is told to reply with the section only, and sometimes writes a
// sentence first. These are the shapes of the replies of the 2026-12-24 run,
// with the site's own words taken out.
describe('sectionOfReply', () => {
  const section =
    '<section class="w-full" style="background-color: #FFFCFA;"><div class="mx-auto"><h2>Title</h2><p>Copy</p></div></section>';

  it('leaves a reply that is only the section as it is', () => {
    expect(sectionOfReply(section)).toEqual({ html: section, dropped: false });
    expect(sectionOfReply(`\n${section}\n`).dropped).toBe(false);
  });

  it('cuts off commentary that names a tag, before anything is parsed', () => {
    for (const note of [
      'The current section contains no `<svg>` elements at all, so there are no empty icons to redraw. I am returning the section as it was.',
      'I found no <svg> elements in this section. The only thing that looks like an icon slot is the dot.',
    ]) {
      const got = sectionOfReply(`${note}\n\n${section}`);
      expect(got).toEqual({ html: section, dropped: true });
      // Parsed whole, the same reply loses its root: the svg swallows it.
      const whole = new DOMParser().parseFromString(
        `${note}\n\n${section}`,
        'text/html'
      );
      expect(whole.body.firstElementChild?.tagName.toLowerCase()).toBe('svg');
      const cut = new DOMParser().parseFromString(got.html, 'text/html');
      expect(cut.body.children.length).toBe(1);
      expect(cut.body.firstElementChild?.tagName).toBe('SECTION');
    }
  });

  it('cuts off commentary after the section, and a code fence around it', () => {
    expect(
      sectionOfReply(`${section}\n\nLet me know if you want changes.`)
    ).toEqual({ html: section, dropped: true });
    // A fence is not commentary.
    expect(sectionOfReply('```html\n' + section + '\n```')).toEqual({
      html: section,
      dropped: false,
    });
    expect(
      sectionOfReply('Here you go:\n```html\n' + section + '\n```\nDone.')
    ).toEqual({ html: section, dropped: true });
  });

  it('keeps a style block written before the section', () => {
    const style =
      '<style>@keyframes glow { from { opacity: 0 } } .badge { animation: glow 2s }</style>';
    expect(sectionOfReply(`${style}\n${section}`)).toEqual({
      html: `${style}\n${section}`,
      dropped: false,
    });
    expect(sectionOfReply(`A note.\n${style}\n${section}`)).toEqual({
      html: `${style}\n${section}`,
      dropped: true,
    });
    // A selector or a brace inside the style block is not a tag.
    const tricky = '<style>.a > div { top: 0 }</style>';
    expect(sectionOfReply(`${tricky}${section}`).html).toBe(
      `${tricky}\n${section}`
    );
  });

  it('keeps every top-level section, and what lies between them', () => {
    const two = `${section}\n<div class="w-full"><p>Second</p></div>`;
    expect(sectionOfReply(two)).toEqual({ html: two, dropped: false });
    expect(sectionOfReply(`Note.\n${two}\nBye.`)).toEqual({
      html: two,
      dropped: true,
    });
  });

  it('is not misled by a tag that is named and never closed', () => {
    const got = sectionOfReply(`There is no <div> wrapper here.\n${section}`);
    expect(got).toEqual({ html: section, dropped: true });
    const inner = '<div class="w-full"><section><p>Inner</p></section></div>';
    expect(sectionOfReply(`No \`<div>\` here. ${inner}`)).toEqual({
      html: inner,
      dropped: true,
    });
  });

  it('returns the reply as it came when it finds no section', () => {
    for (const reply of [
      'just words',
      '<p>one paragraph</p>',
      '<section><p>never closed',
    ]) {
      expect(sectionOfReply(reply)).toEqual({ html: reply, dropped: false });
    }
  });
});

describe('ingestCreativeReply', () => {
  it('ingests the section and records the commentary as a repair', async () => {
    const calls = stubFetch();
    const result = await ingestCreativeReply(
      'There are no `<svg>` elements here.\n\n<section class="w-full"><h2>T</h2></section>'
    );
    const compile = calls.find((c) => c.url.includes('/api/css'))!;
    expect(compile.body.html).toBe(
      '<section class="w-full"><h2>T</h2></section>'
    );
    expect(result.htmlAst.tree.map((n) => n.tag)).toEqual(['section']);
    expect(item(result.report, 'commentary-dropped')).toMatchObject({
      repaired: true,
      count: 1,
    });
    // A repair is not shown and does not ask for a second try.
    expect(ingestLost(result.report)).toEqual([]);
  });
});

describe('restoreLinkActions', () => {
  const pane = (
    tree: HtmlAstNode[],
    editableElements = {}
  ): CreativePanePayload => ({
    css: '',
    viewportCss: { xs: '', md: '', xl: '' },
    tree,
    editableElements,
  });
  const link = (id: string, attrs: Record<string, string>): HtmlAstNode => ({
    tag: 'a',
    id,
    attrs,
    children: [{ tag: 'text', text: 'Go' }],
  });
  const previous = pane(
    [
      link('a1', {
        href: '/about',
        'data-callback': '(goto (storyFragment about))',
        'data-external': 'false',
      }),
      link('a2', { href: 'https://example.com', 'data-external': 'true' }),
      {
        tag: 'button',
        id: 'b1',
        attrs: { 'data-callback': '(goto (home))' },
        children: [],
      },
    ],
    {
      a1: {
        astId: 'a1',
        tagName: 'a',
        href: '/about',
        buttonPayload: {
          callbackPayload: '(goto (storyFragment about))',
          isExternalUrl: false,
        },
      },
    }
  );

  it('gives a link that kept its place and its address the action it had', () => {
    const refined = pane(
      [
        link('a1', { href: '/about' }),
        link('a2', { href: 'https://example.com' }),
        { tag: 'button', id: 'b1', attrs: {}, children: [] },
      ],
      {
        a1: {
          astId: 'a1',
          tagName: 'a',
          href: '/about',
          buttonPayload: { callbackPayload: '', isExternalUrl: false },
        },
      }
    );
    const { payload, lost } = restoreLinkActions(refined, previous);
    expect(lost).toBe(0);
    expect(payload.tree[0].attrs).toEqual({
      href: '/about',
      'data-callback': '(goto (storyFragment about))',
      'data-external': 'false',
    });
    expect(payload.tree[1].attrs).toEqual({
      href: 'https://example.com',
      'data-external': 'true',
    });
    expect(payload.tree[2].attrs).toEqual({ 'data-callback': '(goto (home))' });
    expect(payload.editableElements.a1.buttonPayload?.callbackPayload).toBe(
      '(goto (storyFragment about))'
    );
    // The reply's own tree is not changed in place.
    expect(refined.tree[0].attrs).toEqual({ href: '/about' });
  });

  it('puts nothing back on a link whose address the reply changed', () => {
    const refined = pane([link('a1', { href: '/contact' })]);
    expect(restoreLinkActions(refined, previous).payload.tree[0].attrs).toEqual(
      { href: '/contact' }
    );
  });

  it('keeps what the reply set itself', () => {
    const refined = pane([
      link('a1', { href: '/about', 'data-callback': '(goto (home))' }),
    ]);
    expect(
      restoreLinkActions(refined, previous).payload.tree[0].attrs?.[
        'data-callback'
      ]
    ).toBe('(goto (home))');
  });

  it('counts a link or button with an action that is not in the reply', () => {
    const refined = pane([link('new', { href: '/about' })]);
    // a1 and b1 had an action; a2 only opened a new tab.
    expect(restoreLinkActions(refined, previous).lost).toBe(2);
  });

  it('does nothing without a previous pane', () => {
    const refined = pane([link('a1', { href: '/about' })]);
    expect(restoreLinkActions(refined, undefined)).toEqual({
      payload: refined,
      lost: 0,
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

  it('cuts commentary off a refine, and tells of an action that is gone', async () => {
    stubFetch({ html: '', report: { items: [] } }, previousCss);
    const previous: CreativePanePayload = {
      css: previousCss,
      viewportCss: { xs: '', md: '', xl: '' },
      tree: [
        {
          tag: 'a',
          id: 'ast-keep',
          attrs: { href: '/a', 'data-callback': '(goto (home))' },
          children: [],
        },
        {
          tag: 'a',
          id: 'ast-gone',
          attrs: { href: '/b', 'data-callback': '(goto (home))' },
          children: [],
        },
      ],
      editableElements: {},
    };
    const result = await ingestRefinedHtml(
      'The section has no `<svg>` elements.\n<section><a href="/a" data-ast-id="ast-keep">A</a></section>',
      previousCss,
      'label',
      previous
    );
    expect(result.htmlAst.tree.map((n) => n.tag)).toEqual(['section']);
    const kept = find(result.htmlAst.tree, (n) => n.id === 'ast-keep')!;
    expect(kept.attrs?.['data-callback']).toBe('(goto (home))');
    expect(item(result.report, 'commentary-dropped')?.repaired).toBe(true);
    expect(ingestLost(result.report)).toEqual([
      { kind: 'link-action-lost', repaired: false, count: 1, detail: [] },
    ]);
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
