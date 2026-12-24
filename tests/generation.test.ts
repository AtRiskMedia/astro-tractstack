import { describe, expect, it, vi } from 'vitest';
import {
  faultCount,
  fillPrompt,
  generateChecked,
} from '@/utils/compositor/aiGeneration';
import { withFaults } from '@/utils/compositor/aiPrompts';
import {
  emptyReport,
  ingestFaults,
  ingestLost,
  ingestWarnings,
  mergeReports,
  note,
  type IngestReport,
} from '@/utils/compositor/ingestReport';
import {
  llmErrorMessage,
  llmKindMessage,
  parseLLMErrorCode,
} from '@/utils/compositor/llmErrors';

const reportOf = (build: (report: IngestReport) => void) => {
  const report = emptyReport();
  build(report);
  return report;
};

describe('fillPrompt', () => {
  it('fills every occurrence and leaves unknown placeholders alone', () => {
    expect(
      fillPrompt('{{A}} and {{A}} then {{B}} and {{lower}}', { A: 'x' })
    ).toBe('x and x then {{B}} and {{lower}}');
  });

  it("inserts a user's text as it is, replacement patterns included", () => {
    const text = "Costs $& more, $1 each, $$ total, $` and $'";
    expect(fillPrompt('Brief: "{{TOPIC}}"', { TOPIC: text })).toBe(
      `Brief: "${text}"`
    );
  });

  it('does not fill a placeholder that arrives inside a value', () => {
    expect(fillPrompt('{{A}} {{B}}', { A: '{{B}}', B: 'b' })).toBe('{{B}} b');
  });
});

describe('ingest report', () => {
  it('separates repairs from losses', () => {
    const report = reportOf((r) => {
      note(r, 'text-wrapped');
      note(r, 'class-dropped', 'font-semibold');
      note(r, 'class-dropped', 'font-semibold');
      note(r, 'class-dropped', 'lg:px-8');
    });
    expect(ingestLost(report).map((i) => i.kind)).toEqual(['class-dropped']);
    expect(ingestLost(report)[0]).toMatchObject({
      count: 3,
      detail: ['font-semibold', 'lg:px-8'],
    });
  });

  it('merges reports, adding counts and keeping each name once', () => {
    const merged = mergeReports(
      reportOf((r) => note(r, 'class-dropped', 'a')),
      reportOf((r) => {
        note(r, 'class-dropped', 'a');
        note(r, 'class-dropped', 'b');
        note(r, 'bg-colour');
      })
    );
    expect(merged.items).toEqual([
      { kind: 'class-dropped', repaired: false, count: 3, detail: ['a', 'b'] },
      { kind: 'bg-colour', repaired: false, count: 1, detail: [] },
    ]);
  });

  it('says what was lost in plain words', () => {
    const report = reportOf((r) => {
      for (const cls of ['font-semibold', 'bg-white/10', 'border', 'lg:x']) {
        note(r, 'class-dropped', cls);
      }
      note(r, 'tag-dropped', 'img');
      note(r, 'bg-colour');
      note(r, 'link-not-configurable', undefined, 2);
      note(r, 'text-not-editable');
      note(r, 'link-unset');
      note(r, 'element-removed', 'form');
      note(r, 'element-removed', 'iframe');
      note(r, 'dead-breakpoint', 'sm:px-4');
      note(r, 'text-wrapped');
    });
    expect(ingestWarnings(report)).toEqual([
      '4 styles were not used because TractStack has no such class: font-semibold, bg-white/10, border, lg:x',
      'An image was left out. Add images in the editor.',
      'The background colour could not be read, so the pane is white.',
      "2 links or buttons sit inside a heading or list item. Their destination can't be set in the editor.",
      "Some text is not in a heading, paragraph or list item. It can't be edited later.",
      '1 link has no destination yet. Set it in the editor.',
      "A form was removed. Creative panes can't hold forms.",
      "An embedded frame was removed. Creative panes can't hold <iframe>.",
      "1 style uses a screen size TractStack doesn't have, so it does nothing: sm:px-4",
    ]);
  });

  it('names at most ten classes', () => {
    const report = reportOf((r) => {
      for (let i = 0; i < 13; i++) note(r, 'class-dropped', `c${i}`);
    });
    expect(ingestWarnings(report)[0]).toMatch(/c9 and 3 more$/);
  });

  it('gives the model faults it can act on, and not an unset link', () => {
    const report = reportOf((r) => {
      note(r, 'class-dropped', 'font-semibold');
      note(r, 'link-unset');
      note(r, 'text-wrapped');
    });
    expect(ingestFaults(report)).toEqual([
      'Do not use these classes, they are not available: font-semibold',
    ]);
    expect(faultCount(report)).toBe(1);
  });
});

describe('generateChecked', () => {
  const clean = emptyReport();
  const faulty = (count: number) =>
    reportOf((r) => {
      for (let i = 0; i < count; i++) note(r, 'class-dropped', `c${i}`);
    });

  const run = async (reports: IngestReport[], failSecond = false) => {
    const calls: string[][] = [];
    const onSecondTry = vi.fn();
    const outcome = await generateChecked({
      call: async (faults) => {
        calls.push(faults);
        if (failSecond && calls.length === 2) throw new Error('network');
        return `reply ${calls.length}`;
      },
      ingest: async (reply) => ({
        result: reply,
        report: reports[Number(reply.slice(-1)) - 1],
      }),
      onSecondTry,
    });
    return { outcome, calls, onSecondTry };
  };

  it('makes one call when nothing was lost', async () => {
    const { outcome, calls, onSecondTry } = await run([clean]);
    expect(outcome).toMatchObject({ result: 'reply 1', calls: 1 });
    expect(calls).toEqual([[]]);
    expect(onSecondTry).not.toHaveBeenCalled();
  });

  it('asks once more with the faults and keeps the better draft', async () => {
    const { outcome, calls, onSecondTry } = await run([faulty(3), faulty(1)]);
    expect(outcome).toMatchObject({ result: 'reply 2', calls: 2 });
    expect(calls[1]).toEqual([
      'Do not use these classes, they are not available: c0 c1 c2',
    ]);
    expect(onSecondTry).toHaveBeenCalledWith(3, [
      'Do not use these classes, they are not available: c0 c1 c2',
    ]);
  });

  it('keeps the first draft on a tie or when the second is worse', async () => {
    expect((await run([faulty(2), faulty(2)])).outcome.result).toBe('reply 1');
    expect((await run([faulty(2), faulty(5)])).outcome.result).toBe('reply 1');
  });

  it('keeps the first draft when the second try fails', async () => {
    const { outcome, calls } = await run([faulty(2), clean], true);
    expect(outcome).toMatchObject({ result: 'reply 1', calls: 2 });
    expect(calls.length).toBe(2);
  });

  it('never makes a third call', async () => {
    const { calls } = await run([faulty(4), faulty(3), clean]);
    expect(calls.length).toBe(2);
  });

  it('does not retry for a link that only needs a destination', async () => {
    const unset = reportOf((r) => note(r, 'link-unset', undefined, 3));
    expect((await run([unset])).calls.length).toBe(1);
  });
});

describe('second-try request', () => {
  it('appends the faults to the first request', () => {
    expect(withFaults('Write it.', [])).toBe('Write it.');
    expect(withFaults('Write it.', ['No a.', 'No b.'])).toBe(
      'Write it.\n\nYour first draft had these problems. Write it again without them:\n- No a.\n- No b.'
    );
  });
});

describe('text-generation errors', () => {
  it('reads the code the backend sends', () => {
    expect(parseLLMErrorCode('llm:truncated:claude')).toEqual({
      kind: 'truncated',
      vendor: 'claude',
    });
    expect(parseLLMErrorCode('llm:off:')).toEqual({ kind: 'off', vendor: '' });
    expect(parseLLMErrorCode('llm:somethingnew:aai')).toEqual({
      kind: 'failed',
      vendor: 'aai',
    });
    expect(parseLLMErrorCode('Bunny library lookup failed')).toBeNull();
  });

  it('has the words of every kind', () => {
    expect(llmErrorMessage('llm:truncated:claude')).toBe(
      'The reply was too long for this step, so nothing was used. Ask for less in one pane, or split it into two.'
    );
    expect(llmErrorMessage('llm:refused:aai')).toBe(
      'The model declined this request. Reword it and try again.'
    );
    expect(llmErrorMessage('llm:key:claude')).toBe(
      'Claude rejected the API key. Check it under Advanced settings.'
    );
    expect(llmErrorMessage('llm:busy:aai')).toBe(
      'AssemblyAI is busy. Wait a minute and try again.'
    );
    expect(llmErrorMessage('llm:timeout:claude')).toBe(
      'No reply came back in time. Try again.'
    );
    expect(llmErrorMessage('llm:off:')).toBe(
      'Add a Claude or AssemblyAI key under Advanced settings to use this.'
    );
    expect(llmErrorMessage('llm:failed:claude')).toBe(
      'The request to Claude failed. Try again.'
    );
  });

  it('offers AssemblyAI as the way out of no credit only when its key is set', () => {
    expect(llmKindMessage('credit', 'claude', true)).toBe(
      'Your Claude account is out of credit. Add credit with Claude, or remove the Claude key under Advanced settings to use AssemblyAI.'
    );
    expect(llmKindMessage('credit', 'claude', false)).toBe(
      'Your Claude account is out of credit. Add credit with Claude.'
    );
  });

  it('leaves any other error text as it is', () => {
    expect(llmErrorMessage('Video not found.')).toBe('Video not found.');
  });
});
