import type { NodesContext } from '@/stores/nodes';
import { withAttributes } from '@/utils/press/make';
import type { Suitcase, SuitcasePane, Unpacked } from '@/utils/press/unpack';
import type {
  BaseNode,
  CreativePanePayload,
  PaneNode,
  StoryFragmentNode,
  TemplatePane,
} from '@/types/compositorTypes';

// The way back from the editor: a page as it stands, in the suitcase's own shape. A pane
// nobody touched goes back as it came.

const children = (ctx: NodesContext, id: string): BaseNode[] =>
  ctx
    .getChildNodeIDs(id)
    .map((child) => ctx.allNodes.get().get(child))
    .filter((node): node is BaseNode => !!node);

const below = (ctx: NodesContext, id: string): BaseNode[] =>
  children(ctx, id).flatMap((node) => [node, ...below(ctx, node.id)]);

// A plain pane as a template: itself, with everything in it.
export function templateOf(ctx: NodesContext, pane: PaneNode): TemplatePane {
  const { meta: _meta, metaChanged: _changed, ...own } = pane;
  const template = { ...own } as any;
  for (const node of children(ctx, pane.id)) {
    if (node.nodeType === 'Markdown') {
      template.markdown = { ...node, nodes: below(ctx, node.id) };
    } else if (node.nodeType === 'GridLayoutNode') {
      template.gridLayout = {
        ...node,
        nodes: children(ctx, node.id).map((column) => ({
          ...column,
          nodes: below(ctx, column.id),
        })),
      };
    } else if (node.nodeType === 'BgPane') {
      template.bgPane = node;
    }
  }
  return template;
}

export interface PackedPage {
  title: string;
  panes: SuitcasePane[];
  questions?: Suitcase['questions'];
}

export function packPage(
  ctx: NodesContext,
  pageId: string,
  kit: Suitcase,
  unpacked: Pick<Unpacked, 'pages' | 'from'>
): PackedPage {
  const nodes = ctx.allNodes.get();
  const page = nodes.get(pageId) as StoryFragmentNode;
  const names = new Map(
    kit.pictures.map((picture) => [
      `data:${picture.type};base64,${picture.data}`,
      `picture:${picture.id}`,
    ])
  );
  const addresses = new Map(
    unpacked.pages.map((made, index) => [
      made.home ? '/' : `/${made.slug}`,
      `page:${kit.pages[index].key}`,
    ])
  );
  const used = new Set<string>();
  const keyOf = (wanted: string, index: number) => {
    let key = wanted || `own-${index + 1}`;
    for (let n = 2; used.has(key); n++) key = `${wanted || 'own'}-${n}`;
    used.add(key);
    return key;
  };

  const panes = page.paneIds.flatMap((id, index): SuitcasePane[] => {
    const pane = nodes.get(id) as PaneNode | undefined;
    if (!pane) return [];
    const came = unpacked.from[id];
    const key = keyOf(came?.key || '', index);
    const own = {
      key,
      title: came?.title || pane.title || '',
      ...(pane.meta?.brief ? { brief: pane.meta.brief } : {}),
      ...(pane.meta?.made ? { made: pane.meta.made } : {}),
      // Whom it is for stays with the pane it came with.
      ...(came?.for && { for: came.for }),
    };
    if (pane.htmlAst) {
      let htmlAst = pane.htmlAst as CreativePanePayload;
      htmlAst = withAttributes(htmlAst, 'a', (attrs) => {
        attrs.href = addresses.get(attrs.href) || attrs.href || '';
      });
      htmlAst = withAttributes(htmlAst, 'img', (attrs) => {
        attrs.src = names.get(attrs.src) || attrs.src || '';
      });
      return [{ ...own, kind: 'creative', pane: { htmlAst }, edited: true }];
    }
    if (pane.codeHookTarget) {
      return [
        {
          ...own,
          kind: 'block',
          pane: {
            name: pane.codeHookTarget,
            options: pane.codeHookPayload?.options,
          },
          edited: true,
        },
      ];
    }
    // The question's words and answers belong to the draft, not to the editor.
    if (came?.kind === 'question') return [{ ...came, key }];
    return [
      {
        ...own,
        kind: 'standard',
        pane: {
          ...(came?.pane?.video && {
            video: came.pane.video,
            words: came.pane.words,
          }),
          template: templateOf(ctx, pane),
        },
        edited: true,
      },
    ];
  });
  return {
    title: page.title,
    panes,
    ...(panes.some((pane) => pane.kind === 'question' || pane.for) && {
      questions: kit.questions,
    }),
  };
}
