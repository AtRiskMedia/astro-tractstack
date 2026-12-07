/**
 * Reads the Markdown copy a user pastes into "Provide Copy (Markdown)". Both
 * ways of adding it to a pane build from these blocks, so the same paste gives
 * the same headings, lists and inline formatting everywhere.
 * Erasable TypeScript and no DOM, so Node can run it directly.
 */
import { convertShortcuts, type ShortcutSegment } from './textShortcuts';

export type PaneHeadingTag = 'h2' | 'h3' | 'h4';

export type MarkdownCopyItem =
  | {
      type: 'text';
      // A numbered item written as a heading (`1. ### Title`), else a paragraph.
      headingTag?: PaneHeadingTag;
      segments: ShortcutSegment[];
    }
  | { type: 'image'; alt: string; src: string };

export type MarkdownCopyBlock =
  | { type: 'heading'; tag: PaneHeadingTag; segments: ShortcutSegment[] }
  | { type: 'paragraph'; segments: ShortcutSegment[] }
  | { type: 'list'; ordered: boolean; items: MarkdownCopyItem[] };

const PANE_HEADING_TAGS: PaneHeadingTag[] = ['h2', 'h3', 'h4'];

// A pane's headings are h2 to h4: the page title is the page's one h1, and the
// editor offers nothing below h4. Level 1 becomes h2; levels 5 and 6 become h4.
export function paneHeadingTag(level: number): PaneHeadingTag {
  return PANE_HEADING_TAGS[Math.min(4, Math.max(2, level)) - 2];
}

const ORDERED_ITEM = /^\d+\.\s+(?:(#{1,6})\s+)?(.*)$/;
const IMAGE_ITEM = /^\* !\[(.*?)\]\((.*?)\)$/;
const BULLET_ITEM = /^[-*+]\s+(.*)$/;
const HEADING = /^(#{1,6})\s+(.*)$/;

export function parseMarkdownCopy(markdown: string): MarkdownCopyBlock[] {
  const blocks: MarkdownCopyBlock[] = [];
  // The list that the next item joins; one blank line does not end it, two do.
  let openList: { ordered: boolean; items: MarkdownCopyItem[] } | null = null;
  const addItem = (ordered: boolean, item: MarkdownCopyItem) => {
    if (!openList || openList.ordered !== ordered) {
      openList = { ordered, items: [] };
      blocks.push({ type: 'list', ...openList });
    }
    openList.items.push(item);
  };

  const lines = markdown.split(/\r?\n/).map((line) => line.trim());
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) {
      if (i + 1 < lines.length && !lines[i + 1]) {
        openList = null;
        i++;
      }
      continue;
    }

    let match: RegExpExecArray | null;
    if ((match = ORDERED_ITEM.exec(line))) {
      addItem(true, {
        type: 'text',
        ...(match[1] && { headingTag: paneHeadingTag(match[1].length) }),
        segments: convertShortcuts(match[2]),
      });
    } else if ((match = IMAGE_ITEM.exec(line))) {
      addItem(false, { type: 'image', alt: match[1], src: match[2] });
    } else if ((match = BULLET_ITEM.exec(line))) {
      addItem(false, { type: 'text', segments: convertShortcuts(match[1]) });
    } else if ((match = HEADING.exec(line))) {
      openList = null;
      blocks.push({
        type: 'heading',
        tag: paneHeadingTag(match[1].length),
        segments: convertShortcuts(match[2]),
      });
    } else {
      openList = null;
      blocks.push({ type: 'paragraph', segments: convertShortcuts(line) });
    }
  }
  return blocks;
}

const escapeHtmlText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeHtmlAttribute = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

const segmentsToHtml = (segments: ShortcutSegment[]): string =>
  segments
    .map((segment) => {
      if (segment.type === 'text') return escapeHtmlText(segment.copy);
      if (segment.type === 'link')
        return `<a href="${escapeHtmlAttribute(segment.href)}">${escapeHtmlText(segment.copy)}</a>`;
      return `<${segment.type}>${segmentsToHtml(segment.children)}</${segment.type}>`;
    })
    .join('');

/**
 * The pasted copy as HTML, for the pane steps that style it through the AI copy
 * reader. An image bullet is a Design Library feature; here it stays as typed.
 */
export function markdownCopyToHtml(markdown: string): string {
  return parseMarkdownCopy(markdown)
    .map((block) => {
      if (block.type === 'heading')
        return `<${block.tag}>${segmentsToHtml(block.segments)}</${block.tag}>`;
      if (block.type === 'paragraph')
        return `<p>${segmentsToHtml(block.segments)}</p>`;
      const tag = block.ordered ? 'ol' : 'ul';
      const items = block.items
        .map((item) =>
          item.type === 'image'
            ? `<li>${escapeHtmlText(`![${item.alt}](${item.src})`)}</li>`
            : `<li>${segmentsToHtml(item.segments)}</li>`
        )
        .join('');
      return `<${tag}>${items}</${tag}>`;
    })
    .join('');
}
