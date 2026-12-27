import { describe, expect, it } from 'vitest';
import {
  answerInWords,
  missingAnswers,
  newStep,
  nodeColor,
  nodeLabel,
  NO_ANSWER_COLOR,
  stepIsMissing,
  stepKind,
  STEP_KINDS,
  usualSteps,
  type StepKind,
} from '@/utils/journey';
import { primaryEpinetId } from '@/stores/analytics';
import type { BeliefNode, FullContentMapItem } from '@/types/tractstack';

const persona = {
  id: 'b1',
  title: 'Who are you?',
  slug: 'Persona',
  scale: 'custom',
  customValues: ['Lead', 'Bespoke', 'Agency'],
} as BeliefNode;
const demo = {
  id: 'b2',
  title: 'Want a demo?',
  slug: 'Demo',
  scale: 'yn',
} as BeliefNode;

describe('a step of the journey', () => {
  it('is the kind it was made as', () => {
    for (const kind of Object.keys(STEP_KINDS) as StepKind[]) {
      const step = newStep(kind, [persona, demo]);
      expect(stepKind(step), kind).toBe(kind);
      expect(step.values.length, kind).toBeGreaterThan(0);
    }
  });

  it('starts from who someone is only on a site that asks', () => {
    expect(usualSteps([]).map(stepKind)).toEqual(['arrive', 'open', 'section']);
    expect(usualSteps([demo]).map(stepKind)).toHaveLength(3);
    expect(usualSteps([demo, persona]).map(stepKind)[0]).toBe('who');
  });

  it("tells which of the question's answers it does not count", () => {
    const old = {
      ...newStep('who', [persona]),
      values: ['Developer', 'Marketer', 'Agency'],
    };
    expect(missingAnswers(old, [persona])).toEqual(['Lead', 'Bespoke']);
    expect(missingAnswers(old, [])).toEqual([]);
  });

  it('tells when what it names is gone', () => {
    const map = [{ id: 'p1' }] as FullContentMapItem[];
    const goal = newStep('goal', []);
    expect(stepIsMissing(goal, [], map)).toBe(false);
    expect(stepIsMissing({ ...goal, objectIds: ['p1'] }, [], map)).toBe(false);
    expect(stepIsMissing({ ...goal, objectIds: ['p2'] }, [], map)).toBe(true);
    expect(stepIsMissing(newStep('who', [persona]), [demo], map)).toBe(true);
  });
});

describe('what the chart draws', () => {
  it('is named as its heading leaves to be said', () => {
    const page = 'commitmentAction_StoryFragment_PAGEVIEWED_x';
    expect(nodeLabel({ id: page, name: 'PAGEVIEWED - A - B' })).toBe('A - B');
    expect(
      nodeLabel({ id: 'commitmentAction_Pane_READ_x', name: 'READ - Prices' })
    ).toBe('Read: Prices');
    expect(
      nodeLabel({ id: 'identifyAs_Persona_End-User', name: 'Who - End User' })
    ).toBe('End User');
    expect(
      nodeLabel({ id: 'belief_Demo_BELIEVES_YES', name: 'Demo - BELIEVES_YES' })
    ).toBe('Yes');
    expect(nodeLabel({ id: 'campaign=c1', name: 'A - B' })).toBe('A - B');
  });

  it('has one colour for one answer, wherever it is drawn', () => {
    const step = { id: 'identifyAs_Persona_Agency', name: 'Who - Agency' };
    const split = { id: 'q:Persona=Agency', name: 'Agency' };
    expect(nodeColor(step)).toBe(nodeColor(split));
    const answers = ['Lighting', 'Editing', 'Lead', 'Bespoke', 'Agency'];
    const colors = answers.map((name) =>
      nodeColor({ id: `q:Persona=${name}`, name })
    );
    expect(new Set(colors).size).toBe(answers.length);
  });

  it('is grey when nothing is known', () => {
    for (const id of [
      'identifyAs-Anonymous-Traffic',
      'q:Persona=Anonymous Traffic',
      'commitmentAction-Previously-Entered',
      'campaign=direct',
    ]) {
      expect(nodeColor({ id, name: 'x' }), id).toBe(NO_ANSWER_COLOR);
    }
  });

  it('says a stored verb in words, and an answer as it was written', () => {
    expect(answerInWords('NOT_INTERESTED')).toBe('Not interested');
    expect(answerInWords('BELIEVES_TRUE')).toBe('True');
    expect(answerInWords('I run a seniors group')).toBe(
      'I run a seniors group'
    );
  });
});

it('the journey shown is the promoted one, then the oldest', () => {
  const epinet = (id: string, promoted?: boolean) => ({
    id,
    type: 'Epinet',
    promoted,
  });
  expect(primaryEpinetId([epinet('b'), epinet('a')])).toBe('a');
  expect(primaryEpinetId([epinet('a'), epinet('c', true)])).toBe('c');
  expect(primaryEpinetId([{ id: 'x', type: 'Pane' }])).toBeNull();
});
