import type { FullContentMapItem, BeliefNode } from '@/types/tractstack';

// The site's one journey (an epinet, in the code): its steps in plain words, and how the
// chart names and colours what it draws.

export interface EpinetStep {
  gateType: 'identifyAs' | 'belief' | 'commitmentAction' | 'conversionAction';
  title: string;
  values: string[];
  objectType?: string;
  objectIds?: string[];
  beliefSlug?: string;
}

export interface Epinet {
  id: string;
  title: string;
  promoted: boolean;
  steps: EpinetStep[];
}

export type StepKind =
  | 'who'
  | 'answer'
  | 'arrive'
  | 'open'
  | 'section'
  | 'goal'
  | 'goal-click';

export const STEP_KINDS: Record<StepKind, string> = {
  who: 'Someone says who they are',
  answer: 'Someone answers a question',
  arrive: 'Someone arrives for the first time',
  open: 'Someone opens a page',
  section: 'Someone reads, clicks or watches a section',
  goal: 'The goal: a page is opened',
  'goal-click': 'The goal: a section is clicked',
};

export const SECTION_VERBS = ['READ', 'GLOSSED', 'CLICKED', 'WATCHED'];

export function stepKind(step: EpinetStep): StepKind {
  if (step.gateType === 'identifyAs') return 'who';
  if (step.gateType === 'belief') return 'answer';
  if (step.gateType === 'conversionAction') {
    return step.objectType === 'Pane' ? 'goal-click' : 'goal';
  }
  if (step.objectType === 'Pane') return 'section';
  return step.values.includes('ENTERED') ? 'arrive' : 'open';
}

export function newStep(kind: StepKind, questions: BeliefNode[]): EpinetStep {
  const page = (values: string[], title: string): EpinetStep => ({
    gateType: 'commitmentAction',
    title,
    objectType: 'StoryFragment',
    values,
  });
  switch (kind) {
    case 'who':
    case 'answer': {
      const question = questions.find(
        (item) => (item.scale === 'custom') === (kind === 'who')
      );
      return {
        gateType: kind === 'who' ? 'identifyAs' : 'belief',
        title: kind === 'who' ? 'Who they are' : question?.title || 'Answered',
        objectType: 'Belief',
        beliefSlug: question?.slug || '',
        values: question ? answersOf(question) : [],
      };
    }
    case 'arrive':
      return page(['ENTERED'], 'Entered Site');
    case 'open':
      return page(['PAGEVIEWED'], 'Experienced Site');
    case 'section':
      return {
        ...page(SECTION_VERBS, 'Experienced Content'),
        objectType: 'Pane',
      };
    case 'goal':
      return {
        ...page(['PAGEVIEWED'], 'Goal'),
        gateType: 'conversionAction',
      };
    case 'goal-click':
      return {
        ...page(['CLICKED'], 'Goal'),
        gateType: 'conversionAction',
        objectType: 'Pane',
      };
  }
}

const SCALE_ANSWERS: Record<string, string[]> = {
  yn: ['BELIEVES_YES', 'BELIEVES_NO'],
  tf: ['BELIEVES_TRUE', 'BELIEVES_FALSE'],
  agreement: ['AGREES', 'DISAGREES'],
  interest: ['INTERESTED', 'NOT_INTERESTED'],
  likert: [
    'STRONGLY_AGREES',
    'AGREES',
    'NEITHER_AGREES_NOR_DISAGREES',
    'DISAGREES',
    'STRONGLY_DISAGREES',
  ],
};

// The answers a question can have, as they are stored.
export const answersOf = (question: BeliefNode): string[] =>
  question.scale === 'custom'
    ? question.customValues || []
    : SCALE_ANSWERS[question.scale] || [];

// An answer as it is read: a question's own words as they are, a verb in words.
export function answerInWords(value: string): string {
  if (!/^[A-Z_]+$/.test(value)) return value;
  const words = value
    .replace(/^BELIEVES_/, '')
    .replace(/_/g, ' ')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// The answers visitors can give that a step does not count: they would be drawn as no
// answer at all.
export function missingAnswers(
  step: EpinetStep,
  questions: BeliefNode[]
): string[] {
  const question = questions.find((item) => item.slug === step.beliefSlug);
  return question
    ? answersOf(question).filter((answer) => !step.values.includes(answer))
    : [];
}

// What a step names that is no longer there.
export function stepIsMissing(
  step: EpinetStep,
  questions: BeliefNode[],
  contentMap: FullContentMapItem[]
): boolean {
  if (step.gateType === 'identifyAs' || step.gateType === 'belief') {
    return !questions.some((item) => item.slug === step.beliefSlug);
  }
  return (step.objectIds || []).some(
    (id) => !contentMap.some((item) => item.id === id)
  );
}

// The steps every site starts with, after the question it asks, if it asks one.
export function usualSteps(questions: BeliefNode[]): EpinetStep[] {
  const steps = (['arrive', 'open', 'section'] as const).map((kind) =>
    newStep(kind, questions)
  );
  return questions.some((question) => question.scale === 'custom')
    ? [newStep('who', questions), ...steps]
    : steps;
}

const VERB_WORDS: Record<string, string> = {
  READ: 'Read',
  GLOSSED: 'Glossed',
  CLICKED: 'Clicked',
  WATCHED: 'Watched',
};

// How the chart names a node. Its column's heading says what kind of thing it is, so a
// page is its title, and a section its title after what was done there.
export function nodeLabel(node: { id: string; name: string }): string {
  const [gate, object, verb] = node.id.split('_');
  if (gate === 'commitmentAction' || gate === 'conversionAction') {
    const title = node.name.startsWith(`${verb} - `)
      ? node.name.slice(verb.length + 3)
      : node.name;
    return object === 'Pane' && VERB_WORDS[verb]
      ? `${VERB_WORDS[verb]}: ${title}`
      : title;
  }
  if (gate === 'identifyAs' || gate === 'belief') {
    return answerInWords(node.name.slice(node.name.lastIndexOf(' - ') + 3));
  }
  return node.name;
}

export const NO_ANSWER_COLOR = '#9ca3af';

// A node keeps its colour whatever else is drawn. The same answer has one colour in the
// epinet's own step and in a split; no answer, and unknown, are grey.
export function nodeColor(node: { id: string; name: string }): string {
  if (/Anonymous|Previously|=direct$|=other$/.test(node.id)) {
    return NO_ANSWER_COLOR;
  }
  const key = /^(identifyAs_|belief_|q:)/.test(node.id)
    ? nodeLabel(node).toLowerCase()
    : node.id;
  // FNV-1a, whose last bits differ for names that differ by a letter.
  let hash = 2166136261;
  for (const letter of key) {
    hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619) >>> 0;
  }
  return `hsl(${hash % 360} 70% ${42 + ((hash >>> 9) % 3) * 8}%)`;
}
