// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  MADE_HISTORY,
  madeLine,
  madeOf,
  madeRecorder,
  madeWithoutModel,
  withMade,
  type MadeRecord,
} from '@/utils/compositor/paneMade';
import { formatForSave } from '@/utils/etl/loader';
import { emptyReport, note } from '@/utils/compositor/ingestReport';
import type { LLMReply } from '@/utils/compositor/aiGeneration';
import type { PaneNode } from '@/types/compositorTypes';

const reply = (model: string, vendor = 'claude'): LLMReply => ({
  text: 'x',
  vendor,
  model,
  inputTokens: 1,
  outputTokens: 1,
  elapsedMs: 1,
});

const pane = (extra: Partial<PaneNode> = {}): PaneNode =>
  ({
    id: 'p1',
    nodeType: 'Pane',
    parentId: 'sf',
    title: 'A pane',
    slug: 'a-pane',
    isDecorative: false,
    ...extra,
  }) as PaneNode;

// A pane made by an editor step keeps a record of what made it: the step, the
// model that answered each generation, the release, the time, and what the
// ingest report listed as lost. Never the user's own words.
describe('the record of what made a pane', () => {
  it('holds one call for each generation, with its model and whether it was asked twice', () => {
    const made = madeRecorder('standard-design');
    // A standard design: one shell generation, then one copy generation that
    // needed a second try, answered by another model the second time.
    made.generation('aiPaneShellPrompt')(reply('claude-sonnet-5-5'));
    const copy = made.generation('aiPaneCopyPrompt');
    copy(reply('claude-sonnet-5-5'));
    copy(reply('claude-opus-5-5'));

    const report = emptyReport();
    note(report, 'class-dropped', 'font-semibold');
    note(report, 'class-dropped', 'bg-white/10');
    note(report, 'text-wrapped');
    const record = made.record(report, new Date('2026-12-25T10:00:00Z'));

    expect(record).toEqual({
      step: 'standard-design',
      calls: [
        {
          prompt: 'aiPaneShellPrompt',
          vendor: 'claude',
          model: 'claude-sonnet-5-5',
          secondTry: false,
        },
        {
          prompt: 'aiPaneCopyPrompt',
          vendor: 'claude',
          model: 'claude-opus-5-5',
          secondTry: true,
        },
      ],
      release: '',
      when: '2026-12-25T10:00:00.000Z',
      // The kinds and counts, not the sentences; a repair is not a loss.
      lost: [{ kind: 'class-dropped', count: 2 }],
    });
    // Nothing a user typed can be in it: it has no field for it.
    expect(Object.keys(record).sort()).toEqual([
      'calls',
      'lost',
      'release',
      'step',
      'when',
    ]);
  });

  it('is written with no calls by a step that asked no model', () => {
    const record = madeWithoutModel('paste-html');
    expect(record.step).toBe('paste-html');
    expect(record.calls).toEqual([]);
    expect(record.lost).toEqual([]);
  });

  it('goes to the front of the pane’s history, which stops at ten', () => {
    let current = pane();
    for (let i = 0; i < 13; i++) {
      current = withMade(current, {
        step: 're-style',
        calls: [],
        release: '',
        when: `2026-12-${String(i + 1).padStart(2, '0')}T00:00:00.000Z`,
        lost: [],
      });
    }
    const made = madeOf(current);
    expect(made.length).toBe(MADE_HISTORY);
    expect(made[0].when).toBe('2026-12-13T00:00:00.000Z');
    expect(made[9].when).toBe('2026-12-04T00:00:00.000Z');
    expect(current.metaChanged).toEqual(['made']);
    // The pane given is not changed.
    expect(pane().meta).toBeUndefined();
  });

  it('is sent with the pane’s save only when it changed, beside the options and never in them', () => {
    const record: MadeRecord = madeWithoutModel('paste-html');
    const options = { nodes: [] } as any;

    const changed = formatForSave(withMade(pane(), record), options);
    expect(changed.meta).toEqual({ made: [record] });
    expect(JSON.stringify(changed.optionsPayload)).not.toContain('paste-html');

    // Loaded with a record and saved for another reason: the record is not
    // sent, and the backend keeps what it has.
    const untouched = formatForSave(
      pane({ meta: { made: [record] } }),
      options
    );
    expect('meta' in untouched).toBe(false);

    // A key marked as changed that is no longer there is sent as null, which
    // deletes it.
    const removed = formatForSave(pane({ metaChanged: ['made'] }), options);
    expect(removed.meta).toEqual({ made: null });
  });

  it('reads as one line: the step, the model, the day', () => {
    const record: MadeRecord = {
      step: 'creative-design',
      calls: [
        {
          prompt: 'aiPaneCreativePrompt',
          vendor: 'claude',
          model: 'claude-sonnet-5-5',
          secondTry: true,
        },
      ],
      release: '2.17.0',
      when: '2026-12-24T23:30:00.000Z',
      lost: [],
    };
    expect(madeLine(record)).toBe(
      'Creative Design · claude-sonnet-5-5 · 24 Dec 2026'
    );
    expect(madeLine({ ...record, step: 'paste-html', calls: [] })).toBe(
      'Paste HTML · 24 Dec 2026'
    );
    expect(
      madeLine({
        ...record,
        step: 'standard-design',
        calls: [
          { prompt: 'a', vendor: 'claude', model: 'm1', secondTry: false },
          { prompt: 'b', vendor: 'claude', model: 'm1', secondTry: false },
          { prompt: 'c', vendor: 'claude', model: 'm2', secondTry: false },
        ],
      })
    ).toBe('Standard Design · m1, m2 · 24 Dec 2026');
  });

  it('reads only records from what the backend sent', () => {
    expect(madeOf(undefined)).toEqual([]);
    expect(madeOf({ meta: { made: 'not a list' } })).toEqual([]);
    expect(
      madeOf({
        meta: {
          made: [
            null,
            3,
            { step: 're-style' },
            { step: 're-style', when: 'x', calls: [] },
          ],
        },
      })
    ).toEqual([{ step: 're-style', when: 'x', calls: [] }]);
  });
});
