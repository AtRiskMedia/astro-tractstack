import { ulid } from 'ulid';
import {
  ingestCreativeReply,
  type CreativeIngest,
} from '@/utils/compositor/creativeIngest';
import { faultCount } from '@/utils/compositor/aiGeneration';
import { buildPrompt, withFaults } from '@/utils/compositor/aiPrompts';
import { ingestFaults, ingestWarnings } from '@/utils/compositor/ingestReport';
import { madeRecorder, madeWithoutModel } from '@/utils/compositor/paneMade';
import { plainPane } from '@/utils/compositor/visitorQuestion';
import { buildFormBlockOptions } from '@/utils/formBlocks';
import { buildListOptions, type ListHook } from '@/constants/listBlocks';
import { isListKind, type PressListKind } from '@/utils/press/api';
import { drawnFaults, treeFaults } from '@/utils/press/checks';
import { escapeHtml, framePage, paneHtml } from '@/utils/press/show';
import type {
  PressBrief,
  PressMade,
  PressPane,
  PressView,
} from '@/utils/press/api';
import type {
  CreativePanePayload,
  HtmlAstNode,
  TemplateNode,
  TemplatePane,
} from '@/types/compositorTypes';

// How a planned section becomes a pane. The words of the prompt are the editor's own; the
// brief is the build's.

export const isDrafted = (pane: PressPane): boolean => pane.kind === 'creative';

// What a section is asked with. faults are what was wrong with its first draft.
export function draftMessages(brief: PressBrief, faults: string[] = []) {
  const prompt = buildPrompt('aiPaneCreativePrompt', {
    TOPIC: brief.topic,
    DESIGN_NOTES: brief.notes,
  });
  return { system: prompt.system, user: withFaults(prompt.user, faults) };
}

// The most of what was asked that a section remembers.
const ASKED = 10;

export const withAsked = (brief: PressBrief, asked: string): PressBrief => ({
  ...brief,
  asked: [asked.slice(0, 300), ...(brief.asked || [])].slice(0, ASKED),
});

// What a change to a section is asked with: the change, and what the section stands on.
export const changeNotes = (brief: PressBrief, change: string): string =>
  `${change}

What this section was made from still holds. Change what was asked for, and break none of this:
${brief.topic}
${brief.notes}`;

function eachNode(tree: HtmlAstNode[], visit: (node: HtmlAstNode) => void) {
  for (const node of tree) {
    visit(node);
    eachNode(node.children || [], visit);
  }
}

// Changes elements of a pane in both places it keeps them: the tree and the record of
// what can be edited.
export function withAttributes(
  pane: CreativePanePayload,
  tag: string,
  change: (attrs: Record<string, string>, index: number) => void
): CreativePanePayload {
  const next = JSON.parse(JSON.stringify(pane)) as CreativePanePayload;
  let index = 0;
  eachNode(next.tree, (node) => {
    if (node.tag !== tag) return;
    const attrs = (node.attrs = node.attrs || {});
    change(attrs, index++);
    const record = node.id ? next.editableElements?.[node.id] : undefined;
    if (!record) return;
    if (tag === 'img') {
      record.src = attrs.src || '';
      record.alt = attrs.alt || '';
      if (!attrs.srcset) delete record.srcSet;
    } else if (tag === 'a') record.href = attrs.href || '';
  });
  return next;
}

// The slug a plan gives a page is the page's key: "/" is home.
export const pageKey = (slug: string): string =>
  slug.replace(/^\/+|\/+$/g, '') || 'home';

// A drafted pane with its real pictures, by name, and its links to the draft's own pages.
export function settled(
  pane: CreativePanePayload,
  pictures: string[]
): CreativePanePayload {
  const pictured = withAttributes(pane, 'img', (attrs, index) => {
    delete attrs.srcset;
    attrs.src = pictures[index] ? `picture:${pictures[index]}` : '';
  });
  // An <img> past the last picture has nothing to show.
  const drop = (nodes: HtmlAstNode[]): HtmlAstNode[] =>
    nodes
      .filter((node) => {
        const empty = node.tag === 'img' && !node.attrs?.src;
        if (empty && node.id) delete pictured.editableElements[node.id];
        return !empty;
      })
      .map((node) => ({
        ...node,
        ...(node.children && { children: drop(node.children) }),
      }));
  pictured.tree = drop(pictured.tree);
  return withAttributes(pictured, 'a', (attrs) => {
    if (/^\/(?!\/)[a-z0-9-]*$/.test(attrs.href || '')) {
      attrs.href = `page:${pageKey(attrs.href)}`;
    }
  });
}

export interface Draft {
  made: PressMade;
  // What the model can put right on a second try.
  faults: string[];
  // How much is wrong, to choose between two drafts.
  weight: number;
}

// Draws a section where nobody sees it, and says what is wrong with how it looks.
async function drawn(
  key: string,
  pane: CreativePanePayload,
  view: Pick<PressView, 'fontCss'>
): Promise<string[]> {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText =
    'position:fixed;left:-9999px;top:0;width:390px;height:800px;border:0;visibility:hidden';
  try {
    const loaded = new Promise<void>((resolve) => {
      frame.onload = () => resolve();
      setTimeout(resolve, 3000);
    });
    frame.srcdoc = framePage(view.fontCss);
    document.body.append(frame);
    await loaded;
    const body = frame.contentDocument?.body;
    if (!body) return [];
    body.innerHTML = paneHtml(key, pane, {});
    return drawnFaults(frame);
  } finally {
    frame.remove();
  }
}

// Makes a pane of the model's reply, and looks at it.
export async function makeDraft(
  pane: PressPane,
  reply: NonNullable<PressPane['reply']>,
  view: Pick<PressView, 'fontCss' | 'phrases'>,
  draw: typeof drawn = drawn
): Promise<Draft> {
  const brief = pane.brief!;
  const ingested: CreativeIngest = await ingestCreativeReply(
    reply.reply,
    `press-${pane.key}`
  );
  const pictures = pane.pictures || [];
  const looked = [
    ...treeFaults(ingested.htmlAst.tree, {
      pictures: pictures.length,
      hrefs: ['#', ...(pane.actions || []).map((action) => action.href)],
      phrases: view.phrases,
    }),
    ...(await draw(pane.key, ingested.htmlAst, view)),
  ];
  const known = new Set((pane.actions || []).map((action) => action.href));
  let htmlAst = settled(ingested.htmlAst, pictures);
  // A link nobody gave it leads nowhere, whatever the second try does.
  htmlAst = withAttributes(htmlAst, 'a', (attrs) => {
    const href = attrs.href || '';
    if (href && !href.startsWith('page:') && !known.has(href)) attrs.href = '#';
  });
  const recorder = madeRecorder('first-draft');
  recorder.add({
    prompt: 'aiPaneCreativePrompt',
    vendor: reply.vendor,
    model: reply.model,
    secondTry: (pane.tries || 1) > 1,
  });
  const lost = ingestFaults(ingested.report);
  return {
    made: {
      brief: brief.key,
      kind: 'creative',
      pane: { htmlAst },
      made: [recorder.record(ingested.report)],
      notes: ingestWarnings(ingested.report),
      edited: false,
    },
    faults: [...lost, ...looked],
    weight: faultCount(ingested.report) + looked.length,
  };
}

// The words of a plain pane on a colour that may be dark.
function onColour(pane: TemplatePane, background: string, dark: boolean) {
  pane.bgColour = background;
  const classes = pane.markdown?.defaultClasses as any;
  for (const [tag, colour] of [
    ['h2', dark ? 'white' : 'gray-900'],
    ['p', dark ? 'gray-100' : 'gray-700'],
    ['code', dark ? 'white' : 'gray-900'],
  ]) {
    classes[tag] = classes[tag] || { mobile: {}, tablet: {}, desktop: {} };
    classes[tag].mobile = { ...classes[tag].mobile, textCOLOR: colour };
  }
  classes.code.mobile.textSIZE = 'xl';
  classes.h2.mobile.fontFACE = 'action';
  return pane;
}

// A plain pane of a draft: words, and one widget under them.
export function widgetPane(
  html: string,
  widget: { copy: string; params: string[] },
  background: string,
  dark: boolean
): TemplatePane {
  const pane = onColour(plainPane(html), background, dark);
  const markdown = pane.markdown!;
  const [list, item] = [ulid(), ulid()];
  const plain = { mobile: {}, tablet: {}, desktop: {} };
  markdown.defaultClasses = {
    ...markdown.defaultClasses,
    ul: { mobile: { mt: '6' }, tablet: {}, desktop: {} },
    li: plain,
  } as any;
  markdown.nodes = [
    ...(markdown.nodes || []),
    {
      id: list,
      nodeType: 'TagElement',
      parentId: markdown.id,
      tagName: 'ul',
    },
    { id: item, nodeType: 'TagElement', parentId: list, tagName: 'li' },
    {
      id: ulid(),
      nodeType: 'TagElement',
      parentId: item,
      tagName: 'code',
      copy: widget.copy,
      codeHookParams: widget.params,
    },
  ] as TemplateNode[];
  return pane;
}

export const listHook = (kind: PressListKind) => `${kind}-list` as ListHook;

// A list pane's options. The items are named by their keys in the draft until it is saved.
export function listOptions(
  pane: Pick<PressPane, 'heading' | 'block'>,
  kind: PressListKind,
  view?: Pick<PressView, 'lists'> | null,
  today = new Date().toISOString().slice(0, 10)
): string {
  const block = pane.block;
  const events = kind === 'events' ? view?.lists?.events || [] : [];
  // A site whose dates have all gone by shows what it did.
  const over =
    events.length > 0 &&
    events.every((event) => event.date && (event.end || event.date) < today);
  return buildListOptions(listHook(kind), {
    title: pane.heading.slice(0, 120),
    layout: block?.layout,
    band: (block?.band || 'light') as any,
    limit: block?.limit || 0,
    slugs: block?.only || [],
    ...(over && { when: 'past' as const }),
  });
}

// A section the product has a block for is made without asking a model.
export function makeFixed(
  pane: PressPane,
  view?: Pick<PressView, 'lists'> | null
): PressMade {
  const words = pane.visibleText || [];
  const made = {
    brief: pane.brief!.key,
    made: [madeWithoutModel('first-draft')],
    edited: false,
  };
  if (pane.kind === 'video') {
    // The widget keeps its settings between bars.
    const title = pane.heading.replace(/[|()]/g, '');
    return {
      ...made,
      kind: 'standard',
      pane: {
        template: widgetPane(
          `<h2>${escapeHtml(pane.heading)}</h2>${words.map((text) => `<p>${escapeHtml(text)}</p>`).join('')}`,
          {
            copy: `youtube(${pane.videoId}|${title})`,
            params: [pane.videoId, title],
          },
          pane.background,
          pane.onDark
        ),
        video: pane.videoId,
        words,
      },
    };
  }
  if (isListKind(pane.kind)) {
    return {
      ...made,
      kind: 'block',
      pane: {
        name: listHook(pane.kind),
        options: listOptions(pane, pane.kind, view),
      },
    };
  }
  return {
    ...made,
    kind: 'block',
    pane: {
      name: pane.kind,
      options: buildFormBlockOptions({
        title: pane.heading.slice(0, 120),
        text: words.join(' ').slice(0, 300),
        button: (pane.actions?.[0]?.label || '').slice(0, 40),
      }),
    },
  };
}
