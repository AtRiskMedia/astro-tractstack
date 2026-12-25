import { ulid } from 'ulid';
import type { NodesContext } from '@/stores/nodes';
import type {
  FlatNode,
  MarkdownPaneFragmentNode,
} from '@/types/compositorTypes';
import { segmentsToNodes } from '@/utils/compositor/nodesHelper';
import { parseMarkdownCopy } from '@/utils/compositor/markdownCopy';
import type { ShortcutSegment } from '@/utils/compositor/textShortcuts';

export const hasWidgetChildren = (
  nodeId: string,
  ctx: NodesContext
): boolean => {
  const node = ctx.allNodes.get().get(nodeId) as FlatNode;
  if (!node) return false;

  let hasWidgets = 'tagName' in node && node?.tagName === 'code';
  ctx.getChildNodeIDs(nodeId).forEach((childNodeId) => {
    const hasAny = hasWidgetChildren(childNodeId, ctx);
    if (hasAny) {
      hasWidgets = hasAny;
    }
  });
  return hasWidgets;
};

export const hasImgChildren = (nodeId: string, ctx: NodesContext): boolean => {
  const node = ctx.allNodes.get().get(nodeId) as FlatNode;
  if (!node) return false;

  let hasImgs = 'tagName' in node && node?.tagName === 'img';
  ctx.getChildNodeIDs(nodeId).forEach((childNodeId) => {
    const hasAny = hasImgChildren(childNodeId, ctx);
    if (hasAny) {
      hasImgs = hasAny;
    }
  });
  return hasImgs;
};

export class MarkdownGenerator {
  protected _ctx: NodesContext;
  // The lists being written, innermost last: whether each numbers its items,
  // and how many it has written.
  protected _lists: { ordered: boolean; count: number }[] = [];

  constructor(ctx: NodesContext) {
    this._ctx = ctx;
  }

  reset() {
    this._lists = [];
  }

  markdownFragmentToMarkdown(nodeId: string): string {
    const node = this._ctx.allNodes
      .get()
      .get(nodeId) as MarkdownPaneFragmentNode;
    if (!node || node.nodeType !== 'Markdown') return '';

    // Process children
    const childrenMarkdown = (this._ctx.getChildNodeIDs(nodeId) || [])
      .map((child) => this.flatNodeToMarkdown(child))
      .join('');

    return childrenMarkdown;
  }

  flatNodeToMarkdown(nodeId: string): string {
    const node = this._ctx.allNodes.get().get(nodeId);
    if (!node) return '';

    // Convert the node to Markdown based on typeName
    let type: string = node.nodeType as string;
    if ('tagName' in node) {
      type = node.tagName as string;
    }

    // A list says what its items are written with before they are written: a
    // bullet for ul, a number for ol. Until 2.17.0 every item was numbered, and
    // the count ran on from one list into the next.
    const isList = type === 'ul' || type === 'ol';
    if (isList) this._lists.push({ ordered: type === 'ol', count: 0 });

    const children = this._ctx.getChildNodeIDs(nodeId);
    const childrenMarkdown = (children || [])
      .map((child) => this.flatNodeToMarkdown(child))
      .join('');

    if (isList) this._lists.pop();

    switch (type) {
      case 'h2':
        return `## ${childrenMarkdown}\n\n`;
      case 'h3':
        return `### ${childrenMarkdown}\n\n`;
      case 'h4':
        return `#### ${childrenMarkdown}\n\n`;
      // Neither can be inserted in the editor, but a stored page may hold one.
      case 'h5':
        return `##### ${childrenMarkdown}\n\n`;
      case 'h6':
        return `###### ${childrenMarkdown}\n\n`;
      case 'p':
        return `${childrenMarkdown}\n\n`;
      case 'em':
        return ` *${childrenMarkdown}* `;
      case 'strong':
        return `**${childrenMarkdown}**`;
      case 'a':
        return `[${childrenMarkdown}](${(node as FlatNode)?.href})`;
      case 'code':
        return `* \`${(node as FlatNode)?.copy || ''}\`\n`;
      case 'text':
        return (node as FlatNode)?.copy || ''; // Return the actual text content
      case 'ul':
      case 'ol':
        // A blank line ends the list, so what follows is not read as part of it.
        return `${childrenMarkdown}\n`;
      case 'img':
        return `* ![${(node as FlatNode)?.alt}](${(node as FlatNode)?.fileId})\n\n`;
      case 'li': {
        if (
          hasWidgetChildren(nodeId, this._ctx) ||
          hasImgChildren(nodeId, this._ctx)
        ) {
          return childrenMarkdown;
        }
        const list = this._lists[this._lists.length - 1];
        if (list?.ordered) {
          list.count++;
          return `${list.count}. ${childrenMarkdown}\n`;
        }
        return `- ${childrenMarkdown}\n`;
      }
      default:
        return childrenMarkdown; // Default case for unhandled typeNames
    }
  }

  // The nodes of pasted Markdown copy, each parent before its children.
  markdownToFlatNodes(markdown: string, parentId: string): FlatNode[] {
    const nodes: FlatNode[] = [];
    const createNode = (
      tagName: string,
      parentId: string,
      additionalProps: Partial<FlatNode> = {}
    ): FlatNode => {
      const node: FlatNode = {
        id: ulid(),
        tagName,
        nodeType: 'TagElement',
        parentId,
        ...additionalProps,
      };
      nodes.push(node);
      return node;
    };
    const addInline = (segments: ShortcutSegment[], parentId: string) =>
      nodes.push(...segmentsToNodes(segments, parentId));

    for (const block of parseMarkdownCopy(markdown)) {
      if (block.type === 'heading') {
        addInline(block.segments, createNode(block.tag, parentId).id);
      } else if (block.type === 'paragraph') {
        addInline(block.segments, createNode('p', parentId).id);
      } else {
        const list = createNode(block.ordered ? 'ol' : 'ul', parentId);
        for (const item of block.items) {
          if (item.type === 'image') {
            const liNode = createNode('li', list.id);
            createNode('img', liNode.id, {
              alt: item.alt,
              src: item.src || '/static.jpg',
            });
          } else {
            const liNode = createNode(
              'li',
              list.id,
              block.ordered ? { tagNameCustom: item.headingTag || 'p' } : {}
            );
            addInline(item.segments, liNode.id);
          }
        }
      }
    }
    return nodes;
  }
}
