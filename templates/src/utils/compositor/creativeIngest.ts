import type {
  CreativePanePayload,
  TemplatePane,
} from '@/types/compositorTypes';
import { sandboxTokenStore } from '@/stores/storykeep';
import { htmlToHtmlAst, prepareCreativeHtml } from '@/utils/compositor/htmlAst';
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
  'link-not-configurable',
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
): Promise<{ html: string; report: IngestReport }> {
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
    : await fetch(
        `${import.meta.env.PUBLIC_GO_BACKEND}/api/v1/fragments/ast-check`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Tenant-ID': tenantId,
          },
          credentials: 'include',
          body: JSON.stringify(body),
        }
      );

  if (!response.ok) {
    throw new Error('Could not check the design. Try again.');
  }
  const data = await response.json();
  return {
    html: typeof data?.html === 'string' ? data.html : '',
    report: readCheckReport(data?.report),
  };
}

/**
 * Turns HTML (a model's reply, or a paste) into a creative pane's content:
 * repairs what can be repaired without loss, compiles its styles, builds the
 * tree, and asks the backend what the live page will do with it. Throws when
 * the styles cannot be compiled or the check cannot be made; nothing is stored
 * in either case.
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
    htmlAst,
    previewHtml: checked.html,
    report: mergeReports(prepared.report, checked.report),
  };
}

// A refined section comes back as HTML, with one <style> block before it when
// the section has CSS that classes cannot say (an animation's keyframes, a
// selector that reaches another element). The block is the pane's own CSS, the
// same thing Direct Inject takes in its second box.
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
export async function ingestRefinedHtml(
  reply: string,
  previousCss: string,
  label = 'creative-check'
): Promise<CreativeIngest> {
  const { html, css } = splitReplyCss(reply);
  const ingested = await ingestCreativeHtml(html, css, label);
  const dropped = emptyReport();
  for (const what of cssNotCarried(previousCss, ingested.htmlAst.css || '')) {
    note(dropped, 'css-dropped', what);
  }
  return { ...ingested, report: mergeReports(ingested.report, dropped) };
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
