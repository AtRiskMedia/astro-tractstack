import { describe, expect, it } from 'vitest';
import {
  freeLine,
  newPoints,
  paymentIsIn,
  pointsLine,
  tooFewPoints,
} from '@/utils/hosted';
import { wizardOpening } from '@/utils/domainNames';
import { coreSteps } from '@/utils/setupSteps';
import { llmErrorMessage } from '@/utils/compositor/llmErrors';
import { pressWords } from '@/utils/press/words';
import { textServicesSaved } from '@/utils/api/advancedConfig';
import type {
  AdvancedConfigStatus,
  BrandConfig,
  DomainsState,
  HostedState,
} from '@/types/tractstack';

const state: HostedState = {
  status: 'live',
  plan: 'free',
  left: 830,
  pointsAWeek: 1250,
  newOn: new Date(2026, 11, 28, 0, 0).toISOString(),
  offline: false,
  paid: false,
};

describe('the points of a hosted site', () => {
  it('says how many are left and when more come', () => {
    expect(pointsLine(state)).toBe('830 points left. New points on Monday.');
    expect(pointsLine({ ...state, left: 24500, newOn: undefined })).toBe(
      '24,500 points left.'
    );
    expect(pointsLine({ ...state, left: 1, newOn: '' })).toBe('1 point left.');
  });

  it("names the day in the reader's own time", () => {
    // Midnight in Toronto is still Sunday for who reads it further west.
    expect(newPoints(new Date(2026, 11, 27, 21, 0).toISOString())).toBe(
      'New points on Sunday.'
    );
    expect(newPoints('nonsense')).toBe('');
  });

  it('says whom to write to when points are off or the plan is over', () => {
    expect(pointsLine({ ...state, status: 'stopped', left: 0 })).toBe(
      'Points are switched off for this site. Write to hello@tractstack.com.'
    );
    expect(pointsLine({ ...state, status: 'ended', left: 0 })).toBe(
      'Your plan has ended. Write to hello@tractstack.com to start it again.'
    );
  });

  it('says what a draft needs', () => {
    expect(tooFewPoints(320, state.newOn)).toBe(
      'A draft needs 500 points to begin, and you have 320. New points on Monday.'
    );
    expect(pressWords('limit:points', undefined, 0)).toBe(
      'A draft needs 500 points to begin, and you have 0.'
    );
  });

  it('has its own words for a call that failed, and leaves the others theirs', () => {
    expect(llmErrorMessage('llm:credit:included')).toBe(
      "You're out of points. Advanced shows your points."
    );
    for (const kind of ['busy', 'failed']) {
      expect(llmErrorMessage(`llm:${kind}:included`)).toBe(
        "We can't write just now. Try again in a few minutes."
      );
    }
    expect(llmErrorMessage('llm:key:included')).toBe(
      'Points are not switched on for this site. Write to hello@tractstack.com.'
    );
    expect(llmErrorMessage('llm:timeout:included')).toBe(
      'No reply came back in time. Try again.'
    );
    expect(llmErrorMessage('llm:credit:claude')).toContain(
      'Your Claude account'
    );
  });

  it('is offered only on a hosted site', () => {
    const status = { claudeAPIKeySet: true } as AdvancedConfigStatus;
    expect(textServicesSaved(status)).toEqual(['claude']);
    expect(textServicesSaved({ ...status, hostedPlan: 'pro' })).toEqual([
      'included',
      'claude',
    ]);
  });
});

describe('the days of a free site', () => {
  const ends = new Date(2027, 1, 25, 12, 0);
  const brand = {
    HOSTED_PLAN: 'free',
    HOSTED_ENDS_ON: ends.toISOString(),
  } as BrandConfig;
  const at = (days: number) => new Date(ends.getTime() + days * 86_400_000);

  it('counts them, and says when visitors stop seeing the site', () => {
    expect(freeLine(brand, at(-45.5))).toBe(
      '46 days left on Free. Starter is US$10 a month.'
    );
    expect(freeLine(brand, at(-0.1))).toBe(
      '1 day left on Free. Starter is US$10 a month.'
    );
    expect(freeLine(brand, at(0))).toBe(
      'Your weekly points have stopped. Visitors can see your site until 27 March.'
    );
    expect(freeLine({ ...brand, SITE_OFFLINE: true }, at(31))).toBe(
      "Visitors can't see your site. Starter puts it back."
    );
  });

  it('is said of no other site', () => {
    expect(freeLine({ ...brand, HOSTED_PLAN: 'starter' }, at(-9))).toBe('');
    expect(freeLine({ ...brand, HOSTED_ENDS_ON: '' }, at(-9))).toBe('');
    expect(freeLine({} as BrandConfig)).toBe('');
  });

  it('offers a domain only with Starter, but for the way back', () => {
    const domains = {
      domain: 'bikes.example',
      firstAddress: 'bikes.install.example',
      redirectDomains: [
        { name: 'bikes.install.example', pointsHere: true, answers: 'yes' },
      ],
      multiTenant: false,
      challengeDomain: '',
      addresses: [],
      wantedDomain: 'other.example',
      wantedState: 'asked',
      needsStarter: true,
    } as DomainsState;
    expect(wizardOpening(domains, true)).toMatchObject({
      step: 'promote',
      promoteName: 'bikes.install.example',
    });
    const step = (state: DomainsState) =>
      coreSteps({
        brandConfig: brand,
        contentMap: [],
        homeSlug: 'hello',
        homeHasMenu: false,
        domains: state,
      }).find((one) => one.key === 'wantedDomain');
    expect(step(domains)?.blocked).toContain('Starter, US$10 a month');
    expect(step({ ...domains, needsStarter: false })?.blocked).toBeUndefined();
  });

  it('sees that a payment is in', () => {
    expect(paymentIsIn(state, { ...state, plan: 'starter' })).toBe(true);
    expect(paymentIsIn(state, { ...state, left: 10830 })).toBe(true);
    expect(paymentIsIn(state, { ...state, left: 700 })).toBe(false);
  });
});
