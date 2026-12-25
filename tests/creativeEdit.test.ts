import { describe, expect, it } from 'vitest';
import {
  cleanHtml,
  editedHtmlOf,
  labelOf,
  registerForTree,
  rehydrateEditedChildren,
  removedNotice,
  withLabel,
  withoutLinkGuard,
  withoutStoredLinkGuards,
} from '@/utils/compositor/htmlAst';
import type { HtmlAstNode } from '@/types/compositorTypes';

// A heading that holds a link, as the pane stores it and as the editor's
// preview draws it. The preview puts a click guard on the link; the handle
// pass adds a handle and an outline. Until 2.17.0 leaving the field stored the
// guard's style, and the live page served a link no visitor could click.
const stored: HtmlAstNode = {
  tag: 'h2',
  id: 'ast-h',
  children: [
    { tag: 'text', text: 'Read ' },
    {
      tag: 'a',
      id: 'ast-a',
      attrs: {
        href: '/about',
        'data-callback': '(goto (storyFragment about))',
        'data-external': 'false',
        class: 'underline',
        style: 'color: #E8C8D0;',
      },
      children: [{ tag: 'text', text: 'this page' }],
    },
    { tag: 'text', text: ' now' },
  ],
};

function editorElement(inner: string): HTMLElement {
  const el = document.createElement('h2');
  el.setAttribute('data-ast-id', 'ast-h');
  el.setAttribute('contenteditable', 'true');
  el.innerHTML = inner;
  return el;
}

// The link as the browser holds it in the editor: the guard joined to its own
// style, the colour rewritten by the browser, an outline and a handle from the
// handle pass.
const LINK_IN_EDITOR =
  '<a href="/about" data-callback="(goto (storyFragment about))" data-external="false" class="underline" data-ast-id="ast-a" onclick="return false;" style="color: rgb(232, 200, 208); pointer-events: none; outline: rgb(6, 182, 212) dotted 2px; outline-offset: 2px; position: relative;" data-proxy-positioned="true" data-proxy-prev-position="">this page<div data-proxy-for="ast-a" class="compositor-chrome" style="position: absolute;">✎</div></a>';

describe('saving a text edit in a creative pane', () => {
  it('saves the element without the editor’s own marks', () => {
    const el = editorElement(`Read all of ${LINK_IN_EDITOR} now`);
    const html = editedHtmlOf(el);
    expect(html).not.toContain('pointer-events');
    expect(html).not.toContain('onclick');
    expect(html).not.toContain('data-proxy');
    expect(html).not.toContain('✎');
    expect(html).not.toContain('outline');
    expect(html).not.toContain('position');
    // The element on the page keeps its guard and its handle.
    expect(el.innerHTML).toContain('pointer-events: none');
    expect(el.querySelector('[data-proxy-for]')).not.toBeNull();
  });

  it('keeps a link that was there exactly as the pane holds it', () => {
    const el = editorElement(`Read all of ${LINK_IN_EDITOR} now`);
    const { children, editableElements } = rehydrateEditedChildren(
      editedHtmlOf(el),
      stored
    );
    expect(children).toEqual([
      { tag: 'text', text: 'Read all of ' },
      // Every attribute as stored: the colour as it was written, no guard.
      {
        ...stored.children![1],
        children: [{ tag: 'text', text: 'this page' }],
      },
      { tag: 'text', text: ' now' },
    ]);
    expect(Object.keys(editableElements)).toEqual(['ast-a']);
  });

  it('saves the guard on no link, whatever the preview joined it to', () => {
    for (const inner of [
      '<a href="/a" data-ast-id="x" onclick="return false;" style="pointer-events: none;">A</a>',
      '<a href="/a" data-ast-id="x" onclick="return false;" style="color: red; pointer-events: none;">A</a>',
      // A link pasted from the editor's own page, which is new to this element.
      '<a href="/a" onclick="return false;" style="pointer-events: none;">A</a>',
    ]) {
      const { children } = rehydrateEditedChildren(
        editedHtmlOf(editorElement(inner)),
        { tag: 'h2', id: 'ast-h', children: [] }
      );
      expect(JSON.stringify(children), inner).not.toContain('pointer-events');
      expect(children[0].attrs?.onclick, inner).toBeUndefined();
    }
  });

  it('gives a pasted link an id of its own, and takes over no id from elsewhere', () => {
    const el = editorElement(
      `Read ${LINK_IN_EDITOR} and <a href="/b" data-ast-id="ast-elsewhere">that</a> and <a href="/c" data-ast-id="ast-a">a copy</a> and <a href="/d">new</a>`
    );
    const { children, editableElements } = rehydrateEditedChildren(
      editedHtmlOf(el),
      stored
    );
    const links = children.filter((n) => n.tag === 'a');
    expect(links.length).toBe(4);
    expect(links[0].id).toBe('ast-a');
    const ids = links.map((n) => n.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids).not.toContain('ast-elsewhere');
    for (const id of ids) expect(id).toMatch(/^ast-/);
    // The copy is a link of its own, with what it was pasted with.
    expect(links[2].attrs).toEqual({ href: '/c' });
    expect(Object.keys(editableElements).sort()).toEqual([...ids].sort());
  });

  it('drops the record of a link deleted while typing, and adds a new link’s', () => {
    const before = {
      'ast-a': { astId: 'ast-a', tagName: 'a', href: '/about' },
      'ast-img': { astId: 'ast-img', tagName: 'img', src: '/a.png' },
    };
    const tree: HtmlAstNode[] = [
      {
        tag: 'section',
        children: [
          {
            tag: 'h2',
            id: 'ast-h',
            children: [{ tag: 'a', id: 'ast-new', attrs: { href: '/n' } }],
          },
          { tag: 'img', id: 'ast-img', attrs: { src: '/a.png' } },
        ],
      },
    ];
    expect(
      registerForTree(tree, before, {
        'ast-new': { astId: 'ast-new', tagName: 'a', href: '/n' },
        'rehydrated-x': { astId: 'rehydrated-x', tagName: 'a', href: '/gone' },
      })
    ).toEqual({
      'ast-img': before['ast-img'],
      'ast-new': { astId: 'ast-new', tagName: 'a', href: '/n' },
    });
  });
});

describe('what a text edit removes', () => {
  it('takes a link or button out when all its words were deleted, and says so', () => {
    const holder: HtmlAstNode = {
      tag: 'li',
      id: 'ast-l',
      children: [
        {
          tag: 'a',
          id: 'ast-a',
          attrs: { href: '/a' },
          children: [{ tag: 'text', text: 'Link' }],
        },
        {
          tag: 'button',
          id: 'ast-b',
          attrs: { 'data-callback': '(goto (home))' },
          children: [{ tag: 'text', text: 'Go' }],
        },
        { tag: 'img', id: 'ast-i', attrs: { src: '/a.png', alt: 'A' } },
        {
          tag: 'a',
          id: 'ast-icon',
          attrs: { href: '/b' },
          children: [
            { tag: 'img', id: 'ast-in', attrs: { src: '/b.png', alt: 'B' } },
          ],
        },
      ],
    };
    // The browser leaves an emptied link as an empty element; the image was
    // selected and deleted; the image link holds no words and is kept.
    const { children, editableElements, removed } = rehydrateEditedChildren(
      'Words <a href="/a" data-ast-id="ast-a"></a><button data-ast-id="ast-b">Go</button><a href="/b" data-ast-id="ast-icon"><img src="/b.png" alt="B" data-ast-id="ast-in"></a>',
      holder
    );
    expect(children.map((n) => n.id || n.tag)).toEqual([
      'text',
      'ast-b',
      'ast-icon',
    ]);
    expect(removed.sort()).toEqual(['a', 'img']);
    expect(Object.keys(editableElements).sort()).toEqual([
      'ast-b',
      'ast-icon',
      'ast-in',
    ]);
    expect(removedNotice(removed)).toBe(
      '1 link and 1 image were removed from this text. Undo brings them back.'
    );
  });

  it('says nothing when nothing was removed', () => {
    expect(removedNotice([])).toBe('');
    expect(removedNotice(['button'])).toBe(
      '1 button was removed from this text. Undo brings it back.'
    );
    expect(removedNotice(['a', 'a', 'button', 'img'])).toBe(
      '2 links, 1 button and 1 image were removed from this text. Undo brings them back.'
    );
  });
});

describe('the label of a link or button', () => {
  const tree: HtmlAstNode[] = [
    {
      tag: 'div',
      children: [
        {
          tag: 'a',
          id: 'plain',
          attrs: { href: '/a', class: 'btn' },
          children: [{ tag: 'text', text: 'Book now' }],
        },
        {
          tag: 'a',
          id: 'pieces',
          attrs: { href: '/b' },
          children: [
            { tag: 'text', text: 'Book ' },
            { tag: 'span', children: [{ tag: 'text', text: 'now' }] },
          ],
        },
        {
          tag: 'a',
          id: 'picture',
          attrs: { href: '/c' },
          children: [{ tag: 'img', id: 'i', attrs: { src: '/a.png' } }],
        },
        {
          tag: 'button',
          id: 'button',
          attrs: {},
          children: [{ tag: 'text', text: 'Play' }],
        },
      ],
    },
  ];

  it('is read when the words are one piece of text, and only then', () => {
    expect(labelOf(tree, 'plain')).toBe('Book now');
    expect(labelOf(tree, 'button')).toBe('Play');
    expect(labelOf(tree, 'pieces')).toBeNull();
    expect(labelOf(tree, 'picture')).toBeNull();
    expect(labelOf(tree, 'nobody')).toBeNull();
  });

  it('is replaced in a copy of the tree, and nothing else changes', () => {
    const next = withLabel(tree, 'plain', 'Reserve a time')!;
    expect(labelOf(next, 'plain')).toBe('Reserve a time');
    expect(next[0].children![0].attrs).toEqual({ href: '/a', class: 'btn' });
    expect(next[0].children!.slice(1)).toEqual(tree[0].children!.slice(1));
    expect(labelOf(tree, 'plain')).toBe('Book now');
    // No label to change, or nothing to change it to.
    expect(withLabel(tree, 'pieces', 'X')).toBeNull();
    expect(withLabel(tree, 'plain', '   ')).toBeNull();
  });
});

describe('the click guard a text edit stored before 2.17.0', () => {
  it('is taken out of a style, and nothing else is', () => {
    expect(withoutLinkGuard('pointer-events: none;')).toBe('');
    expect(withoutLinkGuard('color: red; pointer-events: none;')).toBe(
      'color: red;'
    );
    expect(withoutLinkGuard('pointer-events: none; color: red;')).toBe(
      'color: red;'
    );
    expect(withoutLinkGuard('color: red;')).toBe('color: red;');
    expect(withoutLinkGuard('pointer-events: auto;')).toBe(
      'pointer-events: auto;'
    );
  });

  it('is repaired in a stored tree, on links only', () => {
    const tree: HtmlAstNode[] = [
      {
        tag: 'div',
        attrs: { style: 'pointer-events: none;' },
        children: [
          {
            tag: 'a',
            id: 'a1',
            attrs: { href: '/a', style: 'pointer-events: none;' },
          },
          {
            tag: 'a',
            id: 'a2',
            attrs: { href: '/b', style: 'color: red; pointer-events: none;' },
          },
          { tag: 'a', id: 'a3', attrs: { href: '/c', style: 'color: red;' } },
        ],
      },
    ];
    const repaired = withoutStoredLinkGuards(tree);
    expect(repaired[0].attrs).toEqual({ style: 'pointer-events: none;' });
    expect(repaired[0].children!.map((n) => n.attrs)).toEqual([
      { href: '/a' },
      { href: '/b', style: 'color: red;' },
      { href: '/c', style: 'color: red;' },
    ]);
    // The tree that was given is not changed, and a clean tree comes back as it is.
    expect(tree[0].children![0].attrs?.style).toBe('pointer-events: none;');
    expect(withoutStoredLinkGuards(repaired)).toBe(repaired);
  });

  it('is taken off the HTML a model is sent, joined to a style or alone', () => {
    expect(
      cleanHtml(
        '<a href="/a" onclick="return false;" style="pointer-events: none;">A</a><a href="/b" onclick="return false;" style="color: red; pointer-events: none;">B</a>'
      )
    ).toBe('<a href="/a" >A</a><a href="/b" style="color: red;">B</a>');
  });
});
