import type { NodesContext } from '@/stores/nodes';
import type {
  HtmlAstNode,
  PaneNode,
  StoryFragmentNode,
} from '@/types/compositorTypes';
import { MarkdownGenerator } from '@/utils/compositor/nodesMarkdownGenerator';
import { extractTextFromAst } from '@/utils/compositor/htmlAst';
import { callLLM, type LLMReply } from '@/utils/compositor/aiGeneration';
import { buildPrompt } from '@/utils/compositor/aiPrompts';

// A page's search description and tags, written from the page's own text.

// The most page text sent to the model, counted from the top of the page.
export const PAGE_TEXT_LIMIT = 12000;
export const DESCRIPTION_LIMIT = 155;
export const MAX_TAGS = 5;

export const PAGE_META_SCHEMA = {
  type: 'object',
  properties: {
    description: { type: 'string' },
    topics: { type: 'array', items: { type: 'string' } },
  },
  required: ['description', 'topics'],
  additionalProperties: false,
};

export interface PageMeta {
  description: string;
  topics: string[];
}

// The text of a page, pane by pane in page order: a standard pane as the
// markdown its nodes make, a creative pane as the text of its tree.
export function pageTextOf(ctx: NodesContext, storyFragmentId: string): string {
  const allNodes = ctx.allNodes.get();
  const page = allNodes.get(storyFragmentId) as StoryFragmentNode | undefined;
  if (!page || !Array.isArray(page.paneIds)) return '';

  const generator = new MarkdownGenerator(ctx);
  const parts: string[] = [];

  const collectMarkdown = (nodeId: string) => {
    const node = allNodes.get(nodeId);
    if (!node) return;
    if (node.nodeType === 'Markdown') {
      generator.reset();
      const text = generator.markdownFragmentToMarkdown(nodeId).trim();
      if (text) parts.push(text);
      return;
    }
    ctx.getChildNodeIDs(nodeId).forEach(collectMarkdown);
  };

  for (const paneId of page.paneIds) {
    const pane = allNodes.get(paneId) as PaneNode | undefined;
    if (!pane) continue;
    if (pane.htmlAst?.tree) {
      const text = extractTextFromAst(pane.htmlAst.tree);
      if (text) parts.push(text);
    } else {
      collectMarkdown(paneId);
    }
  }

  return parts.join('\n\n').trim();
}

/**
 * The text of a stored page, for the same writer, from the page payload the
 * backend serves (GET .../storyfragments/slug/:slug/full-payload, or a context
 * page's own payload): no editor is open on the page.
 *
 * Each pane gives its stored markdown body, or the text of its tree when it is
 * a creative pane. The panes are taken in the page's own order: the payload
 * lists them in another (cached panes first). A payload with no page (a
 * context page's) gives its panes as they come.
 */
export function storedPageText(payload: {
  storyfragmentNodes?: { paneIds?: string[] }[];
  paneNodes?: {
    id: string;
    markdownBody?: string;
    htmlAst?: { tree?: HtmlAstNode[] };
  }[];
}): string {
  const panes = payload.paneNodes || [];
  const order = payload.storyfragmentNodes?.[0]?.paneIds;
  const inOrder = Array.isArray(order)
    ? order
        .map((id) => panes.find((pane) => pane.id === id))
        .filter((pane): pane is NonNullable<typeof pane> => !!pane)
    : panes;

  const parts: string[] = [];
  for (const pane of inOrder) {
    const text = pane.htmlAst?.tree
      ? extractTextFromAst(pane.htmlAst.tree)
      : (pane.markdownBody || '').trim();
    if (text) parts.push(text);
  }
  return parts.join('\n\n').trim();
}

// Cuts a description at the last whole word within the limit.
export function fitDescription(
  text: string,
  limit = DESCRIPTION_LIMIT
): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit + 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : clean.slice(0, limit))
    .replace(/[\s,;:.\-–—]+$/, '')
    .trim();
}

// Tidies the model's tags: lower case, no duplicates, at most MAX_TAGS, and a
// tag the site already has in the site's own spelling.
export function fitTopics(topics: unknown, existing: string[]): string[] {
  const bySpelling = new Map(
    existing.map((title) => [title.trim().toLowerCase(), title.trim()])
  );
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(topics) ? topics : []) {
    if (typeof raw !== 'string') continue;
    const key = raw.replace(/\s+/g, ' ').trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(bySpelling.get(key) || key);
    if (result.length === MAX_TAGS) break;
  }
  return result;
}

// Reads the model's reply. Throws when it is not the JSON that was asked for.
export function readPageMeta(reply: string, existing: string[]): PageMeta {
  let parsed: any;
  try {
    parsed = JSON.parse(reply);
  } catch {
    parsed = null;
  }
  const description =
    parsed && typeof parsed.description === 'string'
      ? fitDescription(parsed.description)
      : '';
  if (!description) {
    throw new Error('The description came back empty. Try again.');
  }
  return { description, topics: fitTopics(parsed.topics, existing) };
}

// Writes a page's description and up to five tags from its title and text. One
// call; the model is instructed as an SEO and SEM specialist (prompts.json).
export async function writePageMeta(options: {
  title: string;
  pageText: string;
  existingTags: string[];
  isSandboxMode: boolean;
  // Told of the reply: its model and the tokens it used.
  onReply?: (reply: LLMReply) => void;
}): Promise<PageMeta> {
  const prompt = buildPrompt('pageMetaPrompt', {
    PAGE_TITLE: options.title.trim() || '(untitled)',
    EXISTING_TAGS: options.existingTags.length
      ? options.existingTags.join(', ')
      : '(none yet)',
    PAGE_TEXT: options.pageText.slice(0, PAGE_TEXT_LIMIT),
  });
  const reply = await callLLM({
    system: prompt.system,
    user: prompt.user,
    isSandboxMode: options.isSandboxMode,
    maxTokens: 600,
    schema: PAGE_META_SCHEMA,
    schemaName: 'page_meta',
    onReply: options.onReply,
  });
  return readPageMeta(reply, options.existingTags);
}
