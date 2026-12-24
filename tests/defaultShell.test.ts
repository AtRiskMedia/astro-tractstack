import { describe, expect, it } from 'vitest';
import {
  createDefaultShell,
  parseAiPane,
} from '@/utils/compositor/aiPaneParser';
import { ingestLost } from '@/utils/compositor/ingestReport';

describe('the default shell', () => {
  it('holds nothing ingest would drop', () => {
    for (const layout of ['standard', 'grid'] as const) {
      const copy = layout === 'grid' ? ['<h2>a</h2>', '<p>b</p>'] : '<p>a</p>';
      const { report } = parseAiPane(
        JSON.stringify(createDefaultShell(layout)),
        copy,
        'Text Only'
      );
      expect(ingestLost(report), layout).toEqual([]);
    }
  });
});

describe('the contrast check of a design', () => {
  const shell = (bgColour: string, defaultClasses: object, parent = '') =>
    JSON.stringify({
      bgColour,
      parentClasses: [{ mobile: parent, tablet: '', desktop: '' }],
      defaultClasses,
    });
  const lowContrast = (json: string) =>
    parseAiPane(json, '<p>a</p>', 'Text Only').report.items.find(
      (item) => item.kind === 'low-contrast'
    );

  it('reports a text colour that is plainly hard to read, by its true shade', () => {
    const found = lowContrast(
      shell('#ffffff', {
        h2: { mobile: 'text-gray-900' },
        p: { mobile: 'text-gray-300' },
        a: { mobile: 'text-cyan-600' },
      })
    );
    expect(found).toMatchObject({ repaired: false, count: 1 });
    expect(found!.detail).toEqual(['p text-gray-300 (1.5 to 1)']);
  });

  it('judges text against its own background, then the nearest layer', () => {
    expect(
      lowContrast(
        shell(
          '#ffffff',
          {
            button: { mobile: 'bg-cyan-700 text-white' },
            p: { mobile: 'text-gray-100' },
          },
          'bg-slate-900 px-6'
        )
      )
    ).toBeUndefined();
  });

  it('does not judge text over a gradient', () => {
    expect(
      lowContrast(
        shell(
          '#ffffff',
          { p: { mobile: 'text-white' } },
          'bg-gradient-to-r from-purple-600 to-indigo-600'
        )
      )
    ).toBeUndefined();
  });
});
