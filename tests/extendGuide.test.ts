// @vitest-environment node
import { describe, expect, it } from 'vitest';
import prompts from '@/constants/prompts.json';
import {
  baseBlock,
  buildingBlocks,
  creativePaneBlock,
  guideIntro,
  publishBlock,
} from '@/components/storykeep/extend/extendGuideContent';
import { compileCreativePane } from './helpers/tailwind';

const blocks = [baseBlock, ...buildingBlocks, creativePaneBlock, publishBlock];

describe('Extend guide', () => {
  it('has each block once', () => {
    const ids = blocks.map((block) => block.id);
    expect(ids).toEqual([
      'base',
      'codehook',
      'route',
      'header',
      'state',
      'files',
      'customCss',
      'creativePane',
      'publish',
    ]);
    for (const block of blocks) {
      expect(block.context.trim().length, block.id).toBeGreaterThan(200);
      expect(block.summary.length, block.id).toBeGreaterThan(0);
    }
  });

  // One text states the creative rules; the prompt and the guide both use it.
  it('gives an outside agent the same creative rules the editor gives the model', () => {
    expect(creativePaneBlock.context).toContain(prompts.rules.creative);
  });

  it('keeps the six building blocks six, and names the extra block as content', () => {
    expect(buildingBlocks.length).toBe(6);
    expect(guideIntro.join(' ')).toContain('six building blocks');
    expect(guideIntro.join(' ')).toContain('creative pane');
  });

  it('says where headings start, for a pane and for a route view', () => {
    const byId = (id: string) => blocks.find((b) => b.id === id)!.context;
    expect(byId('codehook')).toContain('Start headings at <h2>');
    expect(byId('route')).toContain("Start the view's own headings at <h2>");
  });

  // The breakpoint claim, against the site's own Tailwind config.
  it('states the breakpoints the config has', async () => {
    expect(baseBlock.context).toContain(
      'Breakpoints are xs (0), md (801px), xl (1367px). There is no sm, lg or 2xl'
    );
    const { css } = await compileCreativePane(
      '<div class="md:p-1 xl:p-2 sm:p-3 lg:p-4 2xl:p-5"></div>'
    );
    const widths = [...css.matchAll(/min-width:\s*(\d+)px/g)].map((m) => m[1]);
    expect(widths.sort()).toEqual(['1367', '801']);
  });
});
