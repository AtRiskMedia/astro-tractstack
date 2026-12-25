import { goBackendUrl } from '@/utils/goBackend';
import type {
  CreativePanePayload,
  TemplatePane,
} from '@/types/compositorTypes';
import { sandboxTokenStore } from '@/stores/storykeep';
import {
  htmlToHtmlAst,
  prepareCreativeHtml,
  restoreLinkActions,
} from '@/utils/compositor/htmlAst';
import { cssNotCarried } from '@/utils/compositor/cssCarry';
import {
  emptyReport,
  mergeReports,
  note,
  type IngestItem,
  type IngestKind,
  type IngestReport,
} from '@/utils/compositor/ingestReport';

export interface CreativeIngest {
  htmlAst: CreativePanePayload;
  // The pane as the live page will serve it, for the review screen.
  previewHtml: string;
  report: IngestReport;
}

const CHECK_KINDS: IngestKind[] = [
  'element-removed',
  'text-not-editable',
  'link-unset',
];

// Reads the report of POST /api/v1/fragments/ast-check. A kind this build does
// not know is left out, never guessed at.
function readCheckReport(raw: any): IngestReport {
  const items: IngestItem[] = [];
  for (const item of Array.isArray(raw?.items) ? raw.items : []) {
    if (!CHECK_KINDS.includes(item?.kind)) continue;
    items.push({
      kind: item.kind,
      repaired: false,
      count: Number(item.count) || 0,
      detail: Array.isArray(item.detail) ? item.detail.map(String) : [],
    });
  }
  return { items };
}

const tenantIdOf = () =>
  (window as any).TRACTSTACK_CONFIG?.tenantId ||
  import.meta.env.PUBLIC_TENANTID ||
  'default';

// Asks the backend to serve a tree the way the live page will and to say what
// in it will be lost or out of the editor's reach. The backend's sanitizer and
// its editable-tag rule are the only ones consulted: no list is kept here.
async function checkTree(
  tree: CreativePanePayload['tree'],
  label: string
): Promise<{
  html: string;
  report: IngestReport;
  // The tree with everything the live page removes taken out. Undefined from a
  // backend older than 2.17.0, which does not send it.
  tree?: CreativePanePayload['tree'];
}> {
  const tenantId = tenantIdOf();
  const body = { id: label, title: label, tree, simulateFrontend: true };
  // Only the /sandbox editor sets a sandbox token; it has no session, so its
  // requests go through the sandbox proxy.
  const sandboxToken = sandboxTokenStore.get();
  const response = sandboxToken
    ? await fetch(`/api/sandbox`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
          'X-Sandbox-Token': sandboxToken,
        },
        credentials: 'include',
        body: JSON.stringify({ action: 'ast-check', payload: body }),
      })
    : await fetch(`${goBackendUrl()}/api/v1/fragments/ast-check`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
        },
        credentials: 'include',
        body: JSON.stringify(body),
      });

  if (!response.ok) {
    throw new Error('Could not check the design. Try again.');
  }
  const data = await response.json();
  return {
    html: typeof data?.html === 'string' ? data.html : '',
    report: readCheckReport(data?.report),
    tree: Array.isArray(data?.tree) ? data.tree : undefined,
  };
}

/**
 * Nodes as the live page serves them: every element and attribute the page
 * removes is taken out. Used after a text edit, where pasted rich text can
 * bring in anything. Answers undefined when the backend cannot be asked or is
 * older than 2.17.0; the caller then keeps what it has.
 */
export async function servedNodes(
  nodes: CreativePanePayload['tree'],
  label = 'text-edit-check'
): Promise<CreativePanePayload['tree'] | undefined> {
  try {
    return (await checkTree(nodes, label)).tree;
  } catch {
    return undefined;
  }
}

// A pane with the tree the live page serves in place of the tree that was
// built, and without the editor's records of elements that are not in it.
function withServedTree(
  htmlAst: CreativePanePayload,
  served: CreativePanePayload['tree'] | undefined
): CreativePanePayload {
  if (!served) return htmlAst;
  const ids = new Set<string>();
  const collect = (nodes: CreativePanePayload['tree']) => {
    for (const node of nodes) {
      if (node.id) ids.add(node.id);
      if (node.children) collect(node.children);
    }
  };
  collect(served);
  const editableElements = Object.fromEntries(
    Object.entries(htmlAst.editableElements || {}).filter(([id]) => ids.has(id))
  );
  return { ...htmlAst, tree: served, editableElements };
}

/**
 * Turns HTML (a model's reply, or a paste) into a creative pane's content:
 * repairs what can be repaired without loss, compiles its styles, builds the
 * tree, and asks the backend what the live page will do with it. The tree that
 * comes back from that check, with every element and attribute the live page
 * removes taken out, is the tree of the pane: a pane stores only what is
 * served. The report still names what was removed. Throws when the styles
 * cannot be compiled or the check cannot be made; nothing is stored in either
 * case.
 */
export async function ingestCreativeHtml(
  html: string,
  userCss: string,
  label = 'creative-check'
): Promise<CreativeIngest> {
  const prepared = prepareCreativeHtml(html);
  const htmlAst = await htmlToHtmlAst(prepared.html, userCss);
  const checked = await checkTree(htmlAst.tree, label);
  return {
    htmlAst: withServedTree(htmlAst, checked.tree),
    previewHtml: checked.html,
    report: mergeReports(prepared.report, checked.report),
  };
}

// Blanks out a stretch of text, keeping its length, so positions still line up.
const blank = (text: string) => ' '.repeat(text.length);

/**
 * Finds the section in a model's reply while the reply is still text.
 *
 * A model sometimes writes a sentence before or after the HTML, though it is
 * told not to. Parsed as HTML, a tag named in that sentence ("no `<svg>`
 * elements") becomes a real element and can swallow the section's root. So the
 * commentary is cut off before anything is parsed.
 *
 * The section is everything from the first top-level <section> or <div> to the
 * end of the last one. Tags inside backticks, comments and <style> blocks are
 * not counted, and an opening tag that is never closed is ignored. <style>
 * blocks written before the section are kept in front of it. When no closed
 * <section> or <div> is found the reply is returned as it came.
 */
export function sectionOfReply(reply: string): {
  html: string;
  dropped: boolean;
} {
  const masked = reply
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, blank)
    .replace(/`[^`\n]*`/g, blank);

  // Every <section> or <div> that is opened and closed, outermost only.
  const open: { tag: string; start: number }[] = [];
  const closed: { start: number; end: number }[] = [];
  const tags = /<(\/?)(section|div)\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = tags.exec(masked))) {
    const tag = match[2].toLowerCase();
    if (!match[1]) {
      open.push({ tag, start: match.index });
      continue;
    }
    for (let i = open.length - 1; i >= 0; i--) {
      if (open[i].tag !== tag) continue;
      const start = open[i].start;
      const end = match.index + match[0].length;
      open.length = i;
      // An element that holds earlier ones replaces them.
      while (closed.length && closed[closed.length - 1].start > start) {
        closed.pop();
      }
      closed.push({ start, end });
      break;
    }
  }
  if (closed.length === 0) return { html: reply, dropped: false };

  const start = closed[0].start;
  const end = closed[closed.length - 1].end;
  const before = reply.slice(0, start);
  const styles = (before.match(/<style\b[^>]*>[\s\S]*?<\/style>/gi) || []).join(
    '\n'
  );
  const outside =
    before
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '') + reply.slice(end);
  // A code fence around the reply is not commentary.
  const dropped = outside.replace(/```[a-z]*/gi, '').trim() !== '';
  return {
    html: (styles ? `${styles}\n` : '') + reply.slice(start, end),
    dropped,
  };
}

/**
 * Ingests a model's reply for a new creative pane: the section is cut out of
 * the reply first, then ingested as pasted HTML is. Commentary that was cut off
 * loses nothing of the pane, so it is recorded as a repair.
 */
export async function ingestCreativeReply(
  reply: string,
  label = 'creative-check'
): Promise<CreativeIngest> {
  const section = sectionOfReply(reply);
  const ingested = await ingestCreativeHtml(section.html, '', label);
  if (!section.dropped) return ingested;
  const cut = emptyReport();
  note(cut, 'commentary-dropped');
  return { ...ingested, report: mergeReports(cut, ingested.report) };
}

// A refined section comes back as HTML, with one <style> block before it when
// the section has CSS that classes cannot say (an animation's keyframes, a
// selector that reaches another element). The block is the pane's own CSS, the
// same thing Paste HTML takes in its second box.
export function splitReplyCss(reply: string): { html: string; css: string } {
  const blocks: string[] = [];
  const html = reply.replace(
    /<style\b[^>]*>([\s\S]*?)<\/style>/gi,
    (_, css: string) => {
      blocks.push(css.trim());
      return '';
    }
  );
  return { html: html.trim(), css: blocks.filter(Boolean).join('\n') };
}

// Ingests the reply to a refine: its HTML, with the CSS it carried. Then it
// compares the pane's CSS before and after, and reports what the pane had that
// classes alone may not carry and the new version does not have.
// The pane as it was, when given, lets a link or button that kept its place
// keep what it does (restoreLinkActions).
export async function ingestRefinedHtml(
  reply: string,
  previousCss: string,
  label = 'creative-check',
  previous?: CreativePanePayload
): Promise<CreativeIngest> {
  const section = sectionOfReply(reply);
  const { html, css } = splitReplyCss(section.html);
  const ingested = await ingestCreativeHtml(html, css, label);
  const links = restoreLinkActions(ingested.htmlAst, previous);
  const extra = emptyReport();
  if (section.dropped) note(extra, 'commentary-dropped');
  for (const what of cssNotCarried(previousCss, ingested.htmlAst.css || '')) {
    note(extra, 'css-dropped', what);
  }
  if (links.lost > 0) note(extra, 'link-action-lost', undefined, links.lost);
  return {
    ...ingested,
    htmlAst: links.payload,
    report: mergeReports(ingested.report, extra),
  };
}

// The pane a creative step hands to the editor.
export function creativeTemplate(
  htmlAst: CreativePanePayload,
  title: string
): TemplatePane {
  return {
    id: '',
    nodeType: 'Pane',
    parentId: '',
    title,
    slug: '',
    isDecorative: false,
    htmlAst,
    markdown: {
      id: '',
      nodeType: 'Markdown',
      parentId: '',
      type: 'markdown',
      markdownId: '',
      defaultClasses: {},
      parentClasses: [],
      nodes: [],
    },
  };
}
