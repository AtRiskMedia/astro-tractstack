import { ulid } from 'ulid';
import {
  TemplateBeliefNode,
  TemplateBunnyNode,
  TemplateDisclosureNode,
  TemplateH2Node,
  TemplateH3Node,
  TemplateH4Node,
  TemplateIdentifyAsNode,
  TemplateImgNode,
  TemplatePNode,
  TemplateToggleNode,
  TemplateYoutubeNode,
} from './TemplateNodes';
import { getCtx, NodesContext } from '@/stores/nodes';
import { settingsPanelStore } from '@/stores/storykeep';
import { PatchOp } from '@/stores/nodesHistory';
import { cloneDeep } from '@/utils/helpers';
import { isPaneNode, isGridLayoutNode } from './typeGuards';
import { processClassesForViewports } from '@/utils/compositor/reduceNodesClassNames';
import { safeHref } from '@/utils/safeUrl';
import {
  applyShortcuts,
  type ShortcutSegment,
  type TypedShortcut,
} from '@/utils/compositor/textShortcuts';
import type {
  BaseNode,
  FlatNode,
  ViewportKey,
  StoryFragmentNode,
  TemplateNode,
  ToolAddMode,
  MarkdownPaneFragmentNode,
  GridLayoutNode,
  PaneNode,
} from '@/types/compositorTypes';

export const getTemplateNode = (value: ToolAddMode): TemplateNode => {
  let templateNode: TemplateNode;
  switch (value) {
    case 'h2':
      templateNode = cloneDeep(TemplateH2Node);
      break;
    case 'h3':
      templateNode = cloneDeep(TemplateH3Node);
      break;
    case 'h4':
      templateNode = cloneDeep(TemplateH4Node);
      break;
    case 'img':
      templateNode = cloneDeep(TemplateImgNode);
      break;
    case 'toggle':
      templateNode = cloneDeep(TemplateToggleNode);
      break;
    case 'yt':
      templateNode = cloneDeep(TemplateYoutubeNode);
      break;
    case 'belief':
      templateNode = cloneDeep(TemplateBeliefNode);
      break;
    case 'bunny':
      templateNode = cloneDeep(TemplateBunnyNode);
      break;
    case 'identify':
      templateNode = cloneDeep(TemplateIdentifyAsNode);
      break;
    case 'interactiveDisclosure':
      templateNode = cloneDeep(TemplateDisclosureNode);
      break;
    case 'p':
    default:
      templateNode = cloneDeep(TemplatePNode);
      break;
  }
  return templateNode;
};

export const canEditText = (
  node: BaseNode | FlatNode,
  ctx: NodesContext
): boolean => {
  if (!node || node.nodeType !== 'TagElement') return false;

  const flatNode = node as FlatNode;
  const tagName = flatNode.tagName;

  // 1. Explicitly forbid structural containers
  if (tagName === 'ul' || tagName === 'ol') {
    return false;
  }

  // 2. Surgical LI check:
  // Only allow text editing if it is a standard text list item.
  if (tagName === 'li') {
    const childIds = ctx.getChildNodeIDs(node.id);

    // If it contains an image or code widget, it is NOT a text editor.
    const hasComplexContent = childIds.some((id) => {
      const child = ctx.allNodes.get().get(id) as FlatNode;
      return child && ['img', 'code'].includes(child.tagName);
    });

    return !hasComplexContent;
  }

  // 3. Allowed text-editing tags
  const editableTags = [
    'p',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'a',
    'button',
    'span',
  ];

  return editableTags.includes(tagName);
};

// Marks the caret in a sanitised copy of an editing block (a private-use
// character that no text holds).
const CARET_MARK = '\uE000';

/**
 * The HTML of an editing block without the editor's own elements. Everything
 * the editor draws inside a block must carry one of these markers, or it is
 * saved as page content:
 * - `data-attr="exclude"` or the class `compositor-chrome`: the element is removed;
 * - the class `compositor-wrapper` or `data-node-overlay`: the element is
 *   replaced by its children.
 * With a caret, the copy holds CARET_MARK at that position.
 */
export function sanitizeEditableHtml(
  element: HTMLElement,
  caret?: { node: Node; offset: number }
): string {
  const copy = element.cloneNode(true) as HTMLElement;
  if (caret && caret.node.nodeType === Node.TEXT_NODE) {
    // The same child indices lead to the same node in the copy.
    const path: number[] = [];
    for (
      let node: Node = caret.node;
      node !== element;
      node = node.parentNode!
    ) {
      if (!node.parentNode) return copy.innerHTML;
      path.unshift(
        Array.prototype.indexOf.call(node.parentNode.childNodes, node)
      );
    }
    const target = path.reduce<Node>(
      (node, index) => node.childNodes[index],
      copy
    );
    (target as Text).insertData(caret.offset, CARET_MARK);
  }
  copy
    .querySelectorAll('.compositor-chrome, [data-attr="exclude"]')
    .forEach((el) => el.remove());
  copy
    .querySelectorAll('.compositor-wrapper, [data-node-overlay]')
    .forEach((el) => el.replaceWith(...Array.from(el.childNodes)));
  return copy.innerHTML;
}

// Parses sanitised block HTML. A line break becomes one space, and text
// nodes that touch are joined.
function parseEditableHtml(html: string): HTMLElement {
  const doc = new DOMParser().parseFromString(
    `<div>${html}</div>`,
    'text/html'
  );
  const root = doc.body.firstElementChild as HTMLElement;
  root.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
  root.normalize();
  return root;
}

// A DOM text node's text as it is saved: no zero-width spaces, and plain
// spaces for the non-breaking ones the browser and the editor put in.
const savedText = (node: Node): string =>
  (node.textContent || '').replace(/\u200B/g, '').replace(/\u00A0/g, ' ');

// The saved text of every text node of the parsed block, in reading order.
function collectTextRuns(element: Node, runs: string[] = []): string[] {
  element.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = savedText(child);
      if (text) runs.push(text);
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      collectTextRuns(child, runs);
    }
  });
  return runs;
}

/**
 * The text nodes an editing block would be saved with, and where the caret
 * sits among them. Read while the user types, to notice a shortcut being
 * closed.
 */
export function editableTextRunsAtCaret(
  element: HTMLElement,
  caret: { node: Node; offset: number }
): { runs: string[]; caretRun: number; caretOffset: number } | null {
  const marked = collectTextRuns(
    parseEditableHtml(sanitizeEditableHtml(element, caret))
  );
  const caretRun = marked.findIndex((run) => run.includes(CARET_MARK));
  if (caretRun === -1) return null;
  const caretOffset = marked[caretRun].indexOf(CARET_MARK);
  const runs = marked.map((run) => run.replace(CARET_MARK, ''));
  return { runs, caretRun, caretOffset };
}

const newTextNode = (copy: string, parentId: string): FlatNode =>
  ({
    id: ulid(),
    nodeType: 'TagElement',
    tagName: 'text',
    parentId,
    copy,
  }) as FlatNode;

// The nodes of one text's segments: text, bold, italic and links.
export function segmentsToNodes(
  segments: ShortcutSegment[],
  parentId: string
): FlatNode[] {
  return segments.flatMap((segment) => {
    if (segment.type === 'text') return [newTextNode(segment.copy, parentId)];
    const node = {
      id: ulid(),
      nodeType: 'TagElement',
      tagName: segment.type === 'link' ? 'a' : segment.type,
      parentId,
    } as FlatNode;
    if (segment.type === 'link') {
      node.href = safeHref(segment.href);
      return [node, newTextNode(segment.copy, node.id)];
    }
    return [node, ...segmentsToNodes(segment.children, node.id)];
  });
}

// `segments` holds one entry per non-empty text node, in reading order.
function extractNodesFromDOM(
  element: HTMLElement,
  parentId: string,
  segments: ShortcutSegment[][]
): FlatNode[] {
  const results: FlatNode[] = [];

  Array.from(element.childNodes).forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      if (savedText(child)) {
        results.push(...segmentsToNodes(segments.shift() || [], parentId));
      }
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const elem = child as HTMLElement;
      const tagName =
        elem.getAttribute('data-tag') || elem.tagName.toLowerCase();

      const originalId = elem.getAttribute('data-node-id');
      const nodeId = originalId || ulid();

      const node: FlatNode = {
        id: nodeId,
        nodeType: 'TagElement',
        tagName,
        parentId,
      } as FlatNode;

      if (tagName === 'a') {
        node.href = elem.getAttribute('href') || '#';
      }

      if (tagName === 'img') {
        node.src = elem.getAttribute('src') || '';
        node.alt = elem.getAttribute('alt') || '';
      }

      results.push(node);
      results.push(...extractNodesFromDOM(elem, nodeId, segments));
    }
  });

  return results;
}

export function findLinkDestinationInHtml(html: string): string | null {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const linkElement = doc.querySelector('a');
  return linkElement ? linkElement.getAttribute('href') : null;
}

// A new array without the id; an id that is not there removes nothing.
export function removeFromArray(arr: readonly string[], id: string): string[] {
  return arr.filter((item) => item !== id);
}

// A new array with the id at the index, clamped to the list. An id that is
// already there is moved, never doubled.
export function insertAt(
  arr: readonly string[],
  id: string,
  index: number
): string[] {
  const result = removeFromArray(arr, id);
  result.splice(Math.max(0, Math.min(index, result.length)), 0, id);
  return result;
}

// Takes a node out of one parent's list and puts it into another's (or the
// same one's) at the index. Every list, and the node when its parent changes,
// is replaced by a changed copy: nothing that was live is changed in place.
export function placeNodeInContext(
  ctx: NodesContext,
  nodeId: string,
  fromParentId: string,
  toParentId: string,
  index: number
) {
  const parentNodes = new Map(ctx.parentNodes.get());
  const fromList = parentNodes.get(fromParentId);
  if (fromList) {
    parentNodes.set(fromParentId, removeFromArray(fromList, nodeId));
  }
  parentNodes.set(
    toParentId,
    insertAt(parentNodes.get(toParentId) || [], nodeId, index)
  );
  ctx.parentNodes.set(parentNodes);

  const node = ctx.allNodes.get().get(nodeId);
  if (node && node.parentId !== toParentId) {
    const allNodes = new Map(ctx.allNodes.get());
    allNodes.set(nodeId, { ...node, parentId: toParentId });
    ctx.allNodes.set(allNodes);
  }
}

export function createEmptyStorykeep(id: string) {
  return {
    id,
    nodeType: 'StoryFragment',
    tractStackId: 'temp',
    parentId: null,
    paneIds: [],
    changed: undefined,
    slug: 'temp',
    title: 'temp',
    impressions: [],
    created: undefined,
    menuId: undefined,
    socialImagePath: undefined,
    tailwindBgColour: undefined,
  } as StoryFragmentNode;
}

/**
 * Turns the sanitised HTML of an editing block into its child nodes. Elements
 * keep their ids and get their settings back from the original nodes; text is
 * kept as typed, except for the shortcuts the user typed in this edit.
 * @param html The block's HTML from sanitizeEditableHtml
 * @param parentId The block's ID
 * @param originalNodes The block's links, buttons and spans before the edit
 * @param onInsertSignal Called for each new link, button or image
 * @param typedShortcuts The shortcuts the user closed while typing
 * @returns Array of parsed FlatNode objects
 */
export function processRichTextToNodes(
  html: string,
  parentId: string,
  originalNodes: FlatNode[] = [],
  onInsertSignal?: (tagName: string, nodeId: string) => void,
  typedShortcuts: readonly TypedShortcut[] = []
): FlatNode[] {
  const root = parseEditableHtml(html);
  const parsedNodes = extractNodesFromDOM(
    root,
    parentId,
    applyShortcuts(collectTextRuns(root), typedShortcuts)
  );

  if (parsedNodes.length === 0) return [];

  // Create a map for O(1) identity lookup
  const originalNodesMap = new Map(originalNodes.map((n) => [n.id, n]));

  parsedNodes.forEach((node) => {
    if (['a', 'button', 'span', 'img'].includes(node.tagName)) {
      const matchingOriginalNode = originalNodesMap.get(node.id);

      if (matchingOriginalNode) {
        // Re-hydrate the node with its payloads
        if (['a', 'button'].includes(node.tagName)) {
          if (matchingOriginalNode.href) node.href = matchingOriginalNode.href;
          node.buttonPayload = matchingOriginalNode.buttonPayload;
        } else if (node.tagName === 'span') {
          node.elementCss = matchingOriginalNode.elementCss;
          node.overrideClasses = matchingOriginalNode.overrideClasses;
          node.wordCarouselPayload = matchingOriginalNode.wordCarouselPayload;
        } else if (node.tagName === 'img') {
          // Keep original src/alt if the DOM didn't change them
          if (matchingOriginalNode.src) node.src = matchingOriginalNode.src;
          if (matchingOriginalNode.alt) node.alt = matchingOriginalNode.alt;
        }
      } else if (onInsertSignal) {
        // Truly a new node (e.g. from a paste)
        onInsertSignal(node.tagName, node.id);
      }
    }
  });

  return parsedNodes;
}

/**
 * Finds a matching node from a list of original nodes based on tag-specific criteria.
 * @param newNode The newly parsed node to match
 * @param originalNodes Array of original nodes to search through
 * @returns Matching FlatNode or undefined if no match found
 */
export function findMatchingNode(
  newNode: FlatNode,
  originalNodes: FlatNode[]
): FlatNode | undefined {
  switch (newNode.tagName) {
    case 'a': {
      if (!newNode.href) {
        break;
      }

      const hrefMatch = originalNodes.find(
        (node) => node.tagName === 'a' && node.href === newNode.href
      );
      if (hrefMatch) {
        return hrefMatch;
      }

      const partialMatch = originalNodes.find((node) => {
        if (node.tagName !== 'a' || !node.href || !newNode.href) {
          return false;
        }
        try {
          const origDomain = new URL(node.href).hostname;
          const newDomain = new URL(newNode.href).hostname;
          return origDomain === newDomain;
        } catch {
          return false;
        }
      });
      if (partialMatch) {
        return partialMatch;
      }

      break;
    }

    case 'button':
    case 'span': {
      const newText = getNodeText(newNode);
      const matches = originalNodes.filter(
        (node) => node.tagName === newNode.tagName
      );

      for (const match of matches) {
        const matchText = getNodeText(match);
        if (
          matchText.includes(newText) ||
          newText.includes(matchText) ||
          calculateSimilarity(matchText, newText) > 0.7
        ) {
          return match;
        }
      }

      if (
        matches.length === 1 &&
        originalNodes.filter((n) => n.tagName === newNode.tagName).length === 1
      ) {
        return matches[0];
      }

      break;
    }
  }

  return undefined;
}

/**
 * Retrieves the text content of a node, recursively including child nodes.
 * @param node The node to extract text from
 * @param ctx Optional NodesContext for accessing child nodes
 * @returns The combined text content
 */
export function getNodeText(node: FlatNode, ctx?: NodesContext): string {
  const context = ctx || getCtx();
  if (node.copy) return node.copy;

  const childIds = context.getChildNodeIDs(node.id);
  if (childIds.length === 0) return '';

  return childIds
    .map((id) => {
      const childNode = context.allNodes.get().get(id) as FlatNode;
      return childNode ? getNodeText(childNode, context) : '';
    })
    .join(' ')
    .trim();
}

/**
 * Calculates the similarity between two strings (0 to 1, where 1 is identical).
 * @param a First string
 * @param b Second string
 * @returns Similarity score
 */
export function calculateSimilarity(a: string, b: string): number {
  if (a === b) return 1.0;
  if (a.length === 0 || b.length === 0) return 0.0;

  const aChars = new Set(a.toLowerCase());
  const bChars = new Set(b.toLowerCase());
  const intersection = new Set([...aChars].filter((x) => bChars.has(x)));
  const union = new Set([...aChars, ...bChars]);

  return intersection.size / union.size;
}

export function extractClassesFromNodes(dirtyNodes: BaseNode[]): string[] {
  const uniqueClasses = new Set<string>();

  dirtyNodes.forEach((node) => {
    if ('parentCss' in node && Array.isArray(node.parentCss)) {
      node.parentCss.forEach((classString: string) => {
        classString.split(' ').forEach((className: string) => {
          if (className.trim()) uniqueClasses.add(className.trim());
        });
      });
    } else if ('parentCss' in node && typeof node.parentCss === `string`) {
      node.parentCss.split(' ').forEach((className: string) => {
        if (className.trim()) uniqueClasses.add(className.trim());
      });
    }

    // Extract from elementCss strings (like legacy getTailwindWhitelist)
    if ('elementCss' in node && typeof node.elementCss === 'string') {
      node.elementCss.split(' ').forEach((className: string) => {
        if (className.trim()) uniqueClasses.add(className.trim());
      });
    }

    // Extract from gridCss arrays
    if ('gridCss' in node && typeof node.gridCss === 'string') {
      node.gridCss.split(' ').forEach((className: string) => {
        if (className.trim()) uniqueClasses.add(className.trim());
      });
    }
  });

  return Array.from(uniqueClasses);
}

// The grid actions write the maps themselves, so they mark the pane changed
// here: that is what makes Save appear. Undo restores the pane as it was.
function markPaneChanged(allNodes: Map<string, BaseNode>, paneId: string) {
  const paneNode = allNodes.get(paneId);
  if (paneNode) allNodes.set(paneId, { ...paneNode, isChanged: true });
}

export function revertFromGrid(gridLayoutId: string) {
  const ctx = getCtx();

  const gridLayoutNode = ctx.allNodes.get().get(gridLayoutId) as GridLayoutNode;
  if (!gridLayoutNode || !gridLayoutNode.parentId) return;

  const paneNode = ctx.allNodes.get().get(gridLayoutNode.parentId) as PaneNode;
  if (!paneNode || !isPaneNode(paneNode)) return;

  const childIds = [...(ctx.parentNodes.get().get(gridLayoutId) || [])];
  const droppedColumnIds = childIds.slice(1);

  // Reverting keeps column 1 only: ask before blocks are removed with the rest.
  const blockCount = droppedColumnIds.reduce(
    (count, columnId) => count + ctx.getChildNodeIDs(columnId).length,
    0
  );
  if (
    blockCount > 0 &&
    !window.confirm(
      `Revert to a single column? This removes ${blockCount} block(s) from the other columns.`
    )
  ) {
    return;
  }

  const paneSnapshot = ctx.snapshotPane(paneNode.id);

  const redoLogic = () => {
    const newAllNodes = new Map(ctx.allNodes.get());
    const newParentNodes = new Map(ctx.parentNodes.get());

    if (childIds.length === 0) {
      const paneChildren = [...(newParentNodes.get(paneNode.id) || [])];
      const gridIndex = paneChildren.indexOf(gridLayoutId);
      if (gridIndex > -1) {
        paneChildren.splice(gridIndex, 1);
      }
      newParentNodes.set(paneNode.id, paneChildren);
      newAllNodes.delete(gridLayoutId);
      newParentNodes.delete(gridLayoutId);
    } else {
      const markdownNodeToKeepId = childIds[0];
      const markdownNodeToKeep = cloneDeep(
        newAllNodes.get(markdownNodeToKeepId)
      ) as MarkdownPaneFragmentNode;

      markdownNodeToKeep.parentId = paneNode.id;
      markdownNodeToKeep.parentClasses = gridLayoutNode.parentClasses || [];
      markdownNodeToKeep.defaultClasses = gridLayoutNode.defaultClasses || {};
      newAllNodes.set(markdownNodeToKeepId, markdownNodeToKeep);

      const paneChildren = [...(newParentNodes.get(paneNode.id) || [])];
      const gridIndex = paneChildren.indexOf(gridLayoutId);
      if (gridIndex > -1) {
        paneChildren.splice(gridIndex, 1, markdownNodeToKeepId);
      }
      newParentNodes.set(paneNode.id, paneChildren);

      // The dropped columns go with everything below them.
      const nodesToDeleteIds = [gridLayoutId];
      const collect = (id: string) => {
        nodesToDeleteIds.push(id);
        (newParentNodes.get(id) || []).forEach(collect);
      };
      droppedColumnIds.forEach(collect);
      nodesToDeleteIds.forEach((id) => {
        newAllNodes.delete(id);
        newParentNodes.delete(id);
      });
    }

    markPaneChanged(newAllNodes, paneNode.id);

    ctx.allNodes.set(newAllNodes);
    ctx.parentNodes.set(newParentNodes);
    ctx.notifyNode('root');
    settingsPanelStore.set(null);
  };

  const undoLogic = () => {
    ctx.restorePane(paneSnapshot);
    ctx.notifyNode('root');
  };

  ctx.history.addPatch({
    op: PatchOp.REPLACE,
    undo: undoLogic,
    redo: redoLogic,
  });

  redoLogic();
}

export function convertToGrid(markdownNodeId: string) {
  const ctx = getCtx();

  const markdownNode = ctx.allNodes
    .get()
    .get(markdownNodeId) as MarkdownPaneFragmentNode;
  if (!markdownNode || !markdownNode.parentId) return;

  const paneNode = ctx.allNodes.get().get(markdownNode.parentId) as PaneNode & {
    markdownId?: string;
    markdownBody?: string;
  };
  if (!paneNode || !isPaneNode(paneNode)) return;

  const paneSnapshot = ctx.snapshotPane(paneNode.id);
  // Made once: a redo must build the same nodes later steps refer to.
  const gridLayoutId = ulid();
  const newColumnNodeId = ulid();

  const redoLogic = () => {
    const newAllNodes = new Map(ctx.allNodes.get());
    const newParentNodes = new Map(ctx.parentNodes.get());

    const newGridLayoutNode: GridLayoutNode = {
      id: gridLayoutId,
      parentId: paneNode.id,
      nodeType: 'GridLayoutNode',
      type: 'grid-layout',
      parentClasses: markdownNode.parentClasses || [],
      defaultClasses: markdownNode.defaultClasses || {},
      gridColumns: { mobile: 1, tablet: 2, desktop: 2 },
    };

    const updatedMarkdownNode = cloneDeep(markdownNode);
    updatedMarkdownNode.parentId = gridLayoutId;
    updatedMarkdownNode.parentClasses = [];
    updatedMarkdownNode.parentCss = [];
    updatedMarkdownNode.defaultClasses = {};

    // Create a new, truly empty MarkdownNode for the second column.
    const newColumnNode: MarkdownPaneFragmentNode = {
      id: newColumnNodeId,
      parentId: gridLayoutId,
      nodeType: 'Markdown',
      type: 'markdown',
      markdownId: ulid(),
      defaultClasses: {},
      parentClasses: [],
    };

    newAllNodes.set(gridLayoutId, newGridLayoutNode);
    newAllNodes.set(markdownNodeId, updatedMarkdownNode);
    markPaneChanged(newAllNodes, paneNode.id);
    newAllNodes.set(newColumnNodeId, newColumnNode);

    const paneChildren = [...(newParentNodes.get(paneNode.id) || [])];
    const mdIndex = paneChildren.indexOf(markdownNodeId);
    if (mdIndex > -1) {
      paneChildren.splice(mdIndex, 1, gridLayoutId);
    }
    newParentNodes.set(paneNode.id, paneChildren);
    newParentNodes.set(gridLayoutId, [markdownNodeId, newColumnNodeId]);
    newParentNodes.set(newColumnNodeId, []); // Set children to an empty array

    ctx.allNodes.set(newAllNodes);
    ctx.parentNodes.set(newParentNodes);
    ctx.notifyNode('root');
    settingsPanelStore.set(null);
  };

  const undoLogic = () => {
    ctx.restorePane(paneSnapshot);
    ctx.notifyNode('root');
  };

  ctx.history.addPatch({
    op: PatchOp.REPLACE,
    undo: undoLogic,
    redo: redoLogic,
  });

  redoLogic();
}

export function addColumn(gridLayoutId: string) {
  const ctx = getCtx();

  const gridLayoutNode = ctx.allNodes.get().get(gridLayoutId);
  if (!gridLayoutNode) return;

  const paneId = ctx.getClosestNodeTypeFromId(gridLayoutId, 'Pane');
  const paneSnapshot = ctx.snapshotPane(paneId);
  const newMarkdownNodeId = ulid();

  const redoLogic = () => {
    const newAllNodes = new Map(ctx.allNodes.get());
    const newParentNodes = new Map(ctx.parentNodes.get());

    const newColumnNode: MarkdownPaneFragmentNode = {
      id: newMarkdownNodeId,
      parentId: gridLayoutId,
      nodeType: 'Markdown',
      type: 'markdown',
      markdownId: ulid(),
      defaultClasses: {},
      parentClasses: [],
      gridClasses: { mobile: {}, tablet: {}, desktop: {} },
    };

    newAllNodes.set(newMarkdownNodeId, newColumnNode);

    const gridChildren = [...(newParentNodes.get(gridLayoutId) || [])];
    gridChildren.push(newMarkdownNodeId);
    newParentNodes.set(gridLayoutId, gridChildren);
    newParentNodes.set(newMarkdownNodeId, []); // Set children to an empty array

    const updatedGridLayoutNode = cloneDeep(gridLayoutNode);
    newAllNodes.set(gridLayoutId, updatedGridLayoutNode);
    markPaneChanged(newAllNodes, paneId);

    ctx.allNodes.set(newAllNodes);
    ctx.parentNodes.set(newParentNodes);
    ctx.notifyNode('root');
  };

  const undoLogic = () => {
    ctx.restorePane(paneSnapshot);
    ctx.notifyNode('root');
  };

  ctx.history.addPatch({
    op: PatchOp.ADD,
    undo: undoLogic,
    redo: redoLogic,
  });

  redoLogic();
}

// Any widget's name, known or not: one that was removed is still found, so the
// editor can say so and the author can delete it.
const anyHook = /^([A-Za-z]+)\((.*)\)$/;

export function parseCodeHook(node: BaseNode | FlatNode) {
  if ('codeHookParams' in node && Array.isArray(node.codeHookParams)) {
    const hookMatch = node.copy?.match(anyHook);

    if (!hookMatch) return null;

    return {
      hook: hookMatch[1],
      value1: node.codeHookParams[0] || null,
      value2: node.codeHookParams[1] || null,
      value3: node.codeHookParams[2] || '',
    };
  }

  // Legacy/Children check fallback
  if ('children' in node && Array.isArray((node as any).children)) {
    const firstChild = (node as any).children[0];
    if (!firstChild?.value) return null;

    const regexpValues = /((?:[^\\|]+|\\\|?)+)/g;
    const hookMatch = firstChild.value.match(anyHook);

    if (!hookMatch) return null;

    const hook = hookMatch[1];
    const hookValuesRaw = hookMatch[2].match(regexpValues);

    return {
      hook,
      value1: hookValuesRaw?.[0] || null,
      value2: hookValuesRaw?.[1] || null,
      value3: hookValuesRaw?.[2] || '',
    };
  }

  return null;
}

export const isAddressableNode = (
  node: BaseNode | FlatNode,
  ctx?: NodesContext
): boolean => {
  if (!node || node.nodeType !== 'TagElement') {
    return false;
  }

  const flatNode = node as FlatNode;
  const tagName = flatNode.tagName;

  if (tagName === 'ul' || tagName === 'ol') {
    return false;
  }

  // Handle LI: Only addressable if it is a text-item.
  // If it contains an img or code widget, it is a transparent container.
  if (tagName === 'li') {
    if (!ctx) return false;

    const childIds = ctx.getChildNodeIDs(node.id);
    const hasComplexContent = childIds.some((id) => {
      const child = ctx.allNodes.get().get(id) as FlatNode;
      return child && ['img', 'code'].includes(child.tagName);
    });

    return !hasComplexContent;
  }

  const addressableTags = [
    'p',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'img',
    'a',
    'button',
    'code',
  ];

  return addressableTags.includes(tagName);
};

export const isTopLevelBlockNode = (
  node: BaseNode | FlatNode,
  ctx: NodesContext
): boolean => {
  if (!node.parentId) return false;
  const parent = ctx.allNodes.get().get(node.parentId);
  if (!parent) return false;

  return parent.nodeType === 'Markdown' || isGridLayoutNode(parent);
};

export const getNodeDisplayMode = (
  node: BaseNode | FlatNode,
  viewport: ViewportKey,
  ctx: NodesContext
): boolean => {
  const flatNode = node as FlatNode;
  const tagName = flatNode.tagName || '';

  // 1. Check Overrides (Highest Priority)
  // If the user manually added a class, we respect it immediately.
  if (flatNode.overrideClasses) {
    const [_, mobile, tablet, desktop] = processClassesForViewports(
      { mobile: {}, tablet: {}, desktop: {} },
      flatNode.overrideClasses,
      1
    );
    const active =
      viewport === 'mobile'
        ? mobile[0]
        : viewport === 'tablet'
          ? tablet[0]
          : desktop[0];

    // If explicit inline, force inline
    if (active.includes('inline-block') || active.includes('inline-'))
      return true;

    // If explicit layout (flex, grid, block), force NOT inline (let the class work)
    if (
      active.includes('block') ||
      active.includes('flex') ||
      active.includes('grid')
    )
      return false;
  }

  // 2. PARENT CONTEXT CHECK
  // If the parent is a layout container (Flex/Grid), this node is an Item.
  // It should NOT be forced to inline-block. It should default to block (div).
  if (node.parentId) {
    const parent = ctx.allNodes.get().get(node.parentId) as any;
    if (parent) {
      // Check Parent's Extracted Classes (defaults + overrides)
      const extracted = extractClassesFromNodes([parent]).join(' ');

      // Also check Parent's Explicit Overrides directly for current viewport
      let parentActiveOverrides = '';
      if (parent.overrideClasses) {
        const [_, pMob, pTab, pDesk] = processClassesForViewports(
          { mobile: {}, tablet: {}, desktop: {} },
          parent.overrideClasses,
          1
        );
        parentActiveOverrides =
          viewport === 'mobile'
            ? pMob[0]
            : viewport === 'tablet'
              ? pTab[0]
              : pDesk[0];
      }

      const combinedParentClasses = `${extracted} ${parentActiveOverrides}`;

      // If parent is Flex or Grid, we are an Item. Return FALSE to avoid inline-block.
      if (
        combinedParentClasses.includes('flex') ||
        combinedParentClasses.includes('grid') ||
        combinedParentClasses.includes('gap-')
      ) {
        return false;
      }
    }
  }

  // 3. Check Default Classes (Theme Defaults)
  const markdownParentId = ctx.getClosestNodeTypeFromId(node.id, 'Markdown');
  if (markdownParentId) {
    const styleSourceNode = ctx.allNodes.get().get(markdownParentId) as any;
    const styles = styleSourceNode?.defaultClasses?.[tagName];
    if (styles) {
      const defaultClassStr = Object.values(styles.mobile || {})
        .flat()
        .join(' ');

      if (defaultClassStr.includes('inline')) {
        return true;
      }
    }
  }

  // 4. Tag Default (Lowest Priority)
  // Standard HTML behavior
  const inlineTags = ['a', 'span', 'img', 'button', 'strong', 'em'];
  if (inlineTags.includes(tagName)) {
    // Exception: Top level blocks (direct children of Markdown roots) usually stack
    if (isTopLevelBlockNode(node, ctx)) {
      return false;
    }
    return true;
  }

  // Default to Block (False)
  return false;
};
