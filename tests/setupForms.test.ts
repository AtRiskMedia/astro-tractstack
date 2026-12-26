import { describe, expect, it } from 'vitest';
import { errorsToShow } from '@/hooks/useFormState';
import { WORKING_WEEK, hoursError } from '@/utils/openingHours';
import { beingSetUpPage } from '@/lib/beingSetUp';
import { initialSetupState, validateSetup } from '@/utils/api/setupHelpers';
import type { BrandConfig } from '@/types/tractstack';

describe('the errors a form shows', () => {
  const errors = {
    siteUrl: 'Site URL is required',
    slogan: 'Too long',
    'menuLinks.1.actionLisp': 'Choose where it goes',
  };

  it('shows none before a field has been left', () => {
    expect(errorsToShow(errors, new Set())).toEqual({});
  });

  it('shows those of the fields that were', () => {
    expect(errorsToShow(errors, new Set(['slogan', 'footer']))).toEqual({
      slogan: 'Too long',
    });
    expect(errorsToShow(errors, new Set(['menuLinks']))).toEqual({
      'menuLinks.1.actionLisp': 'Choose where it goes',
    });
  });
});

describe('opening hours', () => {
  it('starts from a week that can be booked', () => {
    expect(Object.keys(WORKING_WEEK)).toHaveLength(5);
    expect(hoursError(WORKING_WEEK)).toBe('');
  });

  it('says what keeps a week from being booked', () => {
    expect(hoursError({})).toBe('Open at least one day.');
    expect(
      hoursError({ ...WORKING_WEEK, friday: { start: '17:00', end: '09:00' } })
    ).toContain('On Friday');
    expect(hoursError({ monday: { start: '', end: '17:00' } })).toContain(
      'On Monday'
    );
  });
});

describe('the page of a site being set up', () => {
  it('names the site, safely, and is not indexed', async () => {
    const page = beingSetUpPage({ OGTITLE: '<b>Ann & Co</b>' } as BrandConfig);
    const html = await page.text();
    expect(page.status).toBe(200);
    expect(page.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(html).toContain('&lt;b&gt;Ann &amp; Co&lt;/b&gt;');
    expect(html).not.toContain('<b>Ann');
    expect(html).toContain('href="/storykeep"');
  });

  it('does without a name', async () => {
    const html = await beingSetUpPage({} as BrandConfig).text();
    expect(html).toContain('<h1');
    expect(html).toContain('This site is being set up');
  });
});

describe('the install form', () => {
  const filled = {
    ...initialSetupState,
    email: 'a@example.com',
    adminPassword: 'long-enough',
    confirmPassword: 'long-enough',
  };
  it('needs a setup code only on an install that has one', () => {
    expect(validateSetup(filled, false)).toEqual({});
    expect(validateSetup(filled, true)).toHaveProperty('setupCode');
    expect(validateSetup({ ...filled, setupCode: 'abc' }, true)).toEqual({});
  });
});
