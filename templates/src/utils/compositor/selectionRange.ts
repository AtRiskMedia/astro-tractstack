/**
 * The range of a word selection made by pressing on one word and moving to
 * another (Add mode, Creative Span). No imports and erasable TypeScript only,
 * so Node can run it directly.
 */

// One word (or a gap between words) of a text node, by character offsets.
export type WordEdges = {
  nodeId: string;
  start: number;
  end: number;
};

export type OrderedRange = {
  startNodeId: string;
  startCharOffset: number;
  endNodeId: string;
  endCharOffset: number;
};

/**
 * Orders the pressed and the hovered word, whichever way the pointer moved,
 * and returns the range from the earlier word's start to the later word's
 * end. `order` is the child list both text nodes sit in.
 */
export function orderSelection(
  order: readonly string[],
  pressed: WordEdges,
  hovered: WordEdges
): OrderedRange {
  const pressedIndex = order.indexOf(pressed.nodeId);
  const hoveredIndex = order.indexOf(hovered.nodeId);
  const pressedFirst =
    pressedIndex !== hoveredIndex
      ? pressedIndex < hoveredIndex
      : pressed.start <= hovered.start;
  const first = pressedFirst ? pressed : hovered;
  const last = pressedFirst ? hovered : pressed;
  return {
    startNodeId: first.nodeId,
    startCharOffset: first.start,
    endNodeId: last.nodeId,
    endCharOffset:
      first.nodeId === last.nodeId ? Math.max(first.end, last.end) : last.end,
  };
}

type TreeNode = { id: string; parentId: string | null; tagName?: string };

export type SelectionContents = {
  // The selected text sits inside a link or button.
  insideLink: boolean;
  // The selection holds a link or button, at any depth.
  containsLink: boolean;
  // The selection holds any element at all (link, button, bold, italic, span).
  containsElement: boolean;
};

const isLink = (node: TreeNode | undefined) =>
  node?.tagName === 'a' || node?.tagName === 'button';

/**
 * What a word selection holds besides text. The selection bar reads it to
 * disable the actions that cannot be completed on this selection.
 */
export function describeSelection(
  allNodes: ReadonlyMap<string, TreeNode>,
  parentNodes: ReadonlyMap<string, readonly string[]>,
  range: {
    lcaNodeId: string | null;
    startNodeId: string | null;
    endNodeId: string | null;
  }
): SelectionContents {
  const contents = {
    insideLink: false,
    containsLink: false,
    containsElement: false,
  };
  if (!range.lcaNodeId || !range.startNodeId || !range.endNodeId) {
    return contents;
  }

  for (
    let node = allNodes.get(range.lcaNodeId);
    node;
    node = node.parentId ? allNodes.get(node.parentId) : undefined
  ) {
    if (isLink(node)) contents.insideLink = true;
  }

  const siblings = parentNodes.get(range.lcaNodeId) || [];
  const selected = siblings.slice(
    siblings.indexOf(range.startNodeId),
    siblings.indexOf(range.endNodeId) + 1
  );
  const visit = (id: string) => {
    const node = allNodes.get(id);
    if (!node || node.tagName === 'text') return;
    contents.containsElement = true;
    if (isLink(node)) contents.containsLink = true;
    (parentNodes.get(id) || []).forEach(visit);
  };
  selected.forEach(visit);
  return contents;
}
