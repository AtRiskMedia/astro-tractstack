// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { MarkdownGenerator } from '@/utils/compositor/nodesMarkdownGenerator';

// A store just large enough for the writer: nodes by id, children by parent.
function storeOf(nodes: Record<string, any>[]) {
  const all = new Map(nodes.map((node) => [node.id, node]));
  const ctx = {
    allNodes: { get: () => all },
    getChildNodeIDs: (id: string) =>
      nodes.filter((node) => node.parentId === id).map((node) => node.id),
  };
  return new MarkdownGenerator(ctx as any);
}

const el = (id: string, parentId: string, tagName: string) => ({
  id,
  parentId,
  nodeType: 'TagElement',
  tagName,
});
const text = (id: string, parentId: string, copy: string) => ({
  id,
  parentId,
  nodeType: 'TagElement',
  tagName: 'text',
  copy,
});

// The page text a model is shown when it writes a description. Until 2.17.0 a
// bullet list was written as numbers, the count ran on from one list into the
// next, and an h5 lost its heading mark.
describe('the page text written for a model', () => {
  it('writes a bullet list with bullets and a numbered list with numbers', () => {
    const writer = storeOf([
      el('ul', 'root', 'ul'),
      el('u1', 'ul', 'li'),
      text('u1t', 'u1', 'Cut'),
      el('u2', 'ul', 'li'),
      text('u2t', 'u2', 'Colour'),
      el('ol', 'root', 'ol'),
      el('o1', 'ol', 'li'),
      text('o1t', 'o1', 'Book'),
      el('o2', 'ol', 'li'),
      text('o2t', 'o2', 'Arrive'),
      el('ol2', 'root', 'ol'),
      el('p1', 'ol2', 'li'),
      text('p1t', 'p1', 'First again'),
    ]);
    expect(writer.flatNodeToMarkdown('ul')).toBe('- Cut\n- Colour\n\n');
    expect(writer.flatNodeToMarkdown('ol')).toBe('1. Book\n2. Arrive\n\n');
    // Each list counts from one.
    expect(writer.flatNodeToMarkdown('ol2')).toBe('1. First again\n\n');
  });

  it('counts a list inside a list on its own', () => {
    const writer = storeOf([
      el('ol', 'root', 'ol'),
      el('a', 'ol', 'li'),
      text('at', 'a', 'One'),
      el('inner', 'a', 'ul'),
      el('i1', 'inner', 'li'),
      text('i1t', 'i1', 'Inside'),
      el('b', 'ol', 'li'),
      text('bt', 'b', 'Two'),
    ]);
    const written = writer.flatNodeToMarkdown('ol');
    expect(written).toContain('- Inside');
    expect(written).toContain('2. Two');
    expect(written).not.toContain('3.');
  });

  it('gives every heading level its mark', () => {
    const writer = storeOf([
      el('h2', 'root', 'h2'),
      text('h2t', 'h2', 'Two'),
      el('h4', 'root', 'h4'),
      text('h4t', 'h4', 'Four'),
      el('h5', 'root', 'h5'),
      text('h5t', 'h5', 'Five'),
      el('h6', 'root', 'h6'),
      text('h6t', 'h6', 'Six'),
    ]);
    expect(writer.flatNodeToMarkdown('h2')).toBe('## Two\n\n');
    expect(writer.flatNodeToMarkdown('h4')).toBe('#### Four\n\n');
    expect(writer.flatNodeToMarkdown('h5')).toBe('##### Five\n\n');
    expect(writer.flatNodeToMarkdown('h6')).toBe('###### Six\n\n');
  });
});
