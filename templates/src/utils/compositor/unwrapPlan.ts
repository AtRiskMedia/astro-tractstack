/**
 * What "Remove formatting" does to the tree, computed without touching it.
 * Only type imports, so Node can run it directly.
 */
import type { BaseNode, FlatNode } from '@/types/compositorTypes';

export type UnwrapPlan = {
  // The wrapper's parent and its new child list.
  parentId: string;
  children: string[];
  // Changed copies to write: lifted children and merged text nodes.
  set: FlatNode[];
  // Ids that go: the wrapper, and each text node merged into its left neighbour.
  remove: string[];
};

const isText = (node: BaseNode | undefined): node is FlatNode =>
  !!node &&
  node.nodeType === 'TagElement' &&
  (node as FlatNode).tagName === 'text';

/**
 * Lifts every child of the wrapper, unchanged, into the wrapper's parent at
 * the wrapper's position. Text nodes that end up next to each other are
 * merged: the left one keeps its id and takes the text, the right one goes.
 * No id is made here, so a second run gives the same result.
 */
export function unwrapPlan(
  allNodes: ReadonlyMap<string, BaseNode>,
  parentNodes: ReadonlyMap<string, readonly string[]>,
  nodeId: string
): UnwrapPlan | null {
  const wrapper = allNodes.get(nodeId);
  if (!wrapper || !wrapper.parentId) return null;
  const parentId = wrapper.parentId;
  const siblings = parentNodes.get(parentId) || [];
  const index = siblings.indexOf(nodeId);
  if (index === -1) return null;

  const lifted = parentNodes.get(nodeId) || [];
  const changed = new Map<string, FlatNode>();
  for (const id of lifted) {
    const child = allNodes.get(id);
    if (child) changed.set(id, { ...(child as FlatNode), parentId });
  }
  const current = (id: string) => changed.get(id) || allNodes.get(id);

  const merged = [
    ...siblings.slice(0, index),
    ...lifted,
    ...siblings.slice(index + 1),
  ];
  const remove = [nodeId];
  // Only the lifted children and their two new neighbours can have become
  // adjacent text nodes.
  let at = Math.max(index - 1, 0);
  let last = Math.min(index + lifted.length, merged.length - 1);
  while (at < last) {
    const left = current(merged[at]);
    const right = current(merged[at + 1]);
    if (isText(left) && isText(right)) {
      changed.set(left.id, {
        ...left,
        copy: (left.copy || '') + (right.copy || ''),
      });
      changed.delete(right.id);
      remove.push(right.id);
      merged.splice(at + 1, 1);
      last--;
    } else {
      at++;
    }
  }

  return { parentId, children: merged, set: [...changed.values()], remove };
}
