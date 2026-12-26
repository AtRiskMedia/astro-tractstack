import { describe, expect, it } from 'vitest';
import { NodesContext } from '@/stores/nodes';
import { validateBeliefNode } from '@/utils/api/beliefHelpers';
import {
  addVisitorQuestion,
  answerError,
  leaveQuestionFor,
  questionError,
  questionSlug,
  takeQuestionFor,
  visitorQuestionPanes,
} from '@/utils/compositor/visitorQuestion';
import { transformLivePaneForSave } from '@/utils/etl/index';
import type { StoryFragmentNode } from '@/types/compositorTypes';

const asked = {
  slug: 'WhichAreYou',
  question: 'Which are you?',
  answers: ['New here', 'Regular'],
};

describe('the words of a visitor question', () => {
  it('refuses what cannot be stored, and says so', () => {
    expect(questionError('Which are you?')).toBe('');
    expect(questionError('  ')).not.toBe('');
    expect(questionError('This (or that)?')).not.toBe('');
    expect(answerError("I'm new", [])).not.toBe('');
    expect(answerError('New  here', [])).not.toBe('');
    expect(answerError('Regular', ['Regular', 'regular'])).toContain('same');
    expect(answerError('New here', ['New here', 'Regular'])).toBe('');
  });

  it('takes the same answers as the belief form', () => {
    for (const value of [
      'New here',
      'Yes!',
      '2nd time',
      "I'm new",
      'a  b',
      'Really?',
      'x',
      'été',
    ]) {
      const belief = validateBeliefNode({
        id: '',
        title: 'T',
        slug: 'Slug',
        scale: 'custom',
        customValues: [value],
      });
      expect(answerError(value, [value]) === '', value).toBe(
        !belief.customValues
      );
    }
  });

  it('makes a slug of letters that is free', () => {
    expect(questionSlug('Which are you?', [])).toBe('WhichAreYou');
    expect(
      questionSlug('Which are you?', ['whichareyou', 'WhichAreYouB'])
    ).toBe('WhichAreYouC');
    expect(questionSlug('Êtes-vous 1 ou 2 ?', [])).toMatch(/^[a-zA-Z]+$/);
    expect(questionSlug('???', [])).toBe('Visitor');
  });
});

describe('the panes of a visitor question', () => {
  it('agree with each other: the widget offers the answers the panes are held for', () => {
    for (const answers of [asked.answers, ['A', 'B', 'C', 'D']]) {
      const [question, ...sections] = visitorQuestionPanes({
        ...asked,
        answers,
      });
      const widget = question.markdown!.nodes!.find(
        (node) => node.tagName === 'code'
      )!;
      expect(widget.codeHookParams).toEqual([
        'WhichAreYou',
        answers.join(','),
        'Which are you?',
      ]);
      expect(widget.copy).toBe(
        `identifyAs(WhichAreYou|${answers.join(',')}|Which are you?)`
      );
      expect(sections.map((pane) => pane.heldBeliefs)).toEqual(
        answers.map((answer) => ({ WhichAreYou: [answer] }))
      );
      expect(question.heldBeliefs).toBeUndefined();
    }
  });

  it('are added at the foot of the page, saved with their rule, and undone at once', () => {
    const ctx = new NodesContext();
    ctx.addNode({
      id: 'sf',
      nodeType: 'StoryFragment',
      parentId: null,
      title: 'Home',
      slug: 'home',
      paneIds: [],
    } as never);
    const page = () => ctx.allNodes.get().get('sf') as StoryFragmentNode;
    const steps = () => ctx.history.history.get().length;
    const before = steps();
    addVisitorQuestion(ctx, 'sf', asked);
    expect(page().paneIds).toHaveLength(3);
    expect(steps() - before).toBe(1);
    const saved = page().paneIds.map((id) =>
      transformLivePaneForSave(ctx, id, false)
    );
    expect(saved.map((pane) => pane.optionsPayload.heldBeliefs)).toEqual([
      {},
      { WhichAreYou: ['New here'] },
      { WhichAreYou: ['Regular'] },
    ]);
    expect(new Set(saved.map((pane) => pane.slug)).size).toBe(3);
    ctx.history.undo();
    expect(page().paneIds).toEqual([]);
  });

  it('wait for their own page, and are taken once', () => {
    leaveQuestionFor('home', asked);
    expect(takeQuestionFor('other')).toBeNull();
    expect(takeQuestionFor('home')).toEqual(asked);
    expect(takeQuestionFor('home')).toBeNull();
  });
});
