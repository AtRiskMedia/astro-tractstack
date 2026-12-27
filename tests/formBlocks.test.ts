import { describe, expect, it } from 'vitest';
import {
  buildFormBlockOptions,
  parseFormBlockOptions,
} from '@/utils/formBlocks';
import { defaultBlockOptions } from '@/utils/compositor/blockPage';
import { offeredCodeHooks } from '@/constants/codehooks';
import type { BrandConfig } from '@/types/tractstack';

describe('the words of a form block', () => {
  it('start with a heading for the list, and as before for a contact form', () => {
    expect(parseFormBlockOptions('mailing-list', null).title).toBe(
      'Join the list'
    );
    expect(parseFormBlockOptions('contact-form', '')).toEqual({
      title: '',
      text: '',
      button: 'Send message',
    });
  });

  it('come back as they were written, an emptied heading too', () => {
    const words = { title: '', text: 'Once a month.', button: 'Count me in' };
    expect(
      parseFormBlockOptions('mailing-list', buildFormBlockOptions(words))
    ).toEqual(words);
  });

  it('are never anything but text of a sensible length', () => {
    const odd = parseFormBlockOptions(
      'mailing-list',
      JSON.stringify({ title: 7, text: 'x'.repeat(999), button: ' ' })
    );
    expect(odd).toEqual({
      title: 'Join the list',
      text: 'x'.repeat(300),
      button: 'Join the list',
    });
    for (const junk of ['{', 'null', '[]', '"x"']) {
      expect(parseFormBlockOptions('mailing-list', junk).button).toBe(
        'Join the list'
      );
    }
  });

  it('are there from the moment a block is added', () => {
    expect(defaultBlockOptions('mailing-list')).toContain('Join the list');
    expect(defaultBlockOptions('contact-form')).toContain('Send message');
  });
});

describe('the mailing list is offered', () => {
  const offered = (brand: Partial<BrandConfig>) =>
    offeredCodeHooks(['mailing-list', 'epinet'], brand as BrandConfig);
  it('to every site but a shop that cannot send email', () => {
    expect(offered({})).toContain('mailing-list');
    expect(offered({ FEATURE_STORE: true, HAS_RESEND: true })).toContain(
      'mailing-list'
    );
    expect(offered({ FEATURE_STORE: true })).toEqual(['epinet']);
  });
});
