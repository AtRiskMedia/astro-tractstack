import { ulid } from 'ulid';
import {
  createDefaultShell,
  parseAiPane,
} from '@/utils/compositor/aiPaneParser';
import { MAX_BELIEF_VALUE_LENGTH } from '@/utils/api/beliefHelpers';
import type { NodesContext } from '@/stores/nodes';
import type {
  StoryFragmentNode,
  TemplateNode,
  TemplatePane,
} from '@/types/compositorTypes';

// A question put to visitors, and a section for each answer. It is stored as what the
// editor already knows: a belief whose values are the answers, a pane with an Identify As
// widget, and one pane per answer that is held for the visitors who gave it.

export interface VisitorQuestion {
  // The belief's slug.
  slug: string;
  question: string;
  answers: string[];
}

export const MIN_ANSWERS = 2;
export const MAX_ANSWERS = 4;

const ANSWER = /^[a-zA-Z]([a-zA-Z0-9?!]| (?=[a-zA-Z0-9?!]))*$/;

// What is wrong with a question, or ''.
export function questionError(question: string): string {
  const text = question.trim();
  if (!text) return 'Write the question';
  // The widget keeps its settings in one line, between brackets and bars.
  if (/[|()]/.test(text)) return 'The question cannot hold ( ) or |';
  return '';
}

// What is wrong with an answer among the others, or ''.
export function answerError(answer: string, answers: string[]): string {
  const text = answer.trim();
  if (!text) return 'Write this answer';
  if (text.length > MAX_BELIEF_VALUE_LENGTH) {
    return `At most ${MAX_BELIEF_VALUE_LENGTH} characters`;
  }
  if (!ANSWER.test(text)) {
    return 'Start with a letter, then only letters, digits, single spaces, ? and !';
  }
  const same = (other: string) =>
    other.trim().toLowerCase() === text.toLowerCase();
  return answers.filter(same).length > 1 ? 'Two answers are the same' : '';
}

// A slug made from the question: letters only, as a belief's must be, and not one that is
// taken. "Which are you?" gives WhichAreYou, then WhichAreYouB.
export function questionSlug(question: string, taken: string[]): string {
  const base =
    question
      .normalize('NFD')
      .replace(/[^a-zA-Z ]/g, '')
      .split(' ')
      .filter(Boolean)
      .map((word) => word[0].toUpperCase() + word.slice(1).toLowerCase())
      .join('')
      .slice(0, 40) || 'Visitor';
  const used = new Set(taken.map((slug) => slug.toLowerCase()));
  const letter = (n: number): string =>
    n < 26
      ? String.fromCharCode(65 + n)
      : letter(Math.floor(n / 26) - 1) + letter(n % 26);
  let slug = base;
  for (let n = 1; used.has(slug.toLowerCase()); n++) slug = base + letter(n);
  return slug;
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// A plain section of the site's standard look, holding this HTML.
export function plainPane(html: string): TemplatePane {
  return parseAiPane(
    JSON.stringify(createDefaultShell('standard')),
    html,
    'Text Only'
  ).pane as TemplatePane;
}

// The pane that asks: the widget shows the question and a button for each answer.
export function questionPane(asked: VisitorQuestion): TemplatePane {
  const pane = plainPane('');
  const markdownId = pane.markdown!.id;
  const [listId, itemId] = [ulid(), ulid()];
  const params = [asked.slug, asked.answers.join(','), asked.question];
  const nodes: TemplateNode[] = [
    { id: listId, nodeType: 'TagElement', parentId: markdownId, tagName: 'ul' },
    { id: itemId, nodeType: 'TagElement', parentId: listId, tagName: 'li' },
    {
      id: ulid(),
      nodeType: 'TagElement',
      parentId: itemId,
      tagName: 'code',
      copy: `identifyAs(${params.join('|')})`,
      codeHookParams: params,
    },
  ];
  pane.markdown!.nodes = nodes;
  // A list holding a widget is not a list of points.
  const plainList = { mobile: {}, tablet: {}, desktop: {} };
  pane.markdown!.defaultClasses = {
    ...pane.markdown!.defaultClasses,
    ul: plainList,
    li: plainList,
    code: { mobile: { textSIZE: 'xl' }, tablet: {}, desktop: {} },
  };
  return pane;
}

// The panes of a question, in page order: the question, then a section per answer, shown
// only to the visitors who gave it.
export function visitorQuestionPanes(asked: VisitorQuestion): TemplatePane[] {
  return [
    questionPane(asked),
    ...asked.answers.map((answer) => ({
      ...plainPane(
        `<h2>${escapeHtml(answer)}</h2><p>Write here for the people who chose “${escapeHtml(answer)}”. Nobody else sees this section.</p>`
      ),
      heldBeliefs: { [asked.slug]: [answer] },
    })),
  ];
}

// Adds the panes at the foot of the page. One after the other with no wait between them,
// which makes them one step to undo.
export function addVisitorQuestion(
  ctx: NodesContext,
  pageId: string,
  asked: VisitorQuestion
): void {
  const page = ctx.allNodes.get().get(pageId) as StoryFragmentNode | undefined;
  if (!page) return;
  let last = page.paneIds.at(-1) ?? pageId;
  for (const pane of visitorQuestionPanes(asked)) {
    last =
      ctx.addTemplatePane(
        pageId,
        { ...pane, title: '', slug: '' },
        last,
        'after'
      ) ?? last;
  }
}

// The question waits here while the browser goes from the form to the editor.
const WAITING = 'storykeep-visitor-question';

export function leaveQuestionFor(pageSlug: string, asked: VisitorQuestion) {
  sessionStorage.setItem(WAITING, JSON.stringify({ pageSlug, asked }));
}

// Takes the question left for a page, once.
export function takeQuestionFor(pageSlug: string): VisitorQuestion | null {
  try {
    const left = JSON.parse(sessionStorage.getItem(WAITING) || 'null');
    if (left?.pageSlug !== pageSlug) return null;
    sessionStorage.removeItem(WAITING);
    return left.asked;
  } catch {
    return null;
  }
}
