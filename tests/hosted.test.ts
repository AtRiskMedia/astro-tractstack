import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  askHost,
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
import HostPanel from '@/components/storykeep/HostPanel';
import type {
  AdvancedConfigStatus,
  BrandConfig,
  DomainsState,
  HostedState,
} from '@/types/tractstack';

// What a host says of a site. The plan's name, the notice, the offers and the address
// are made up here on purpose: the site shows whatever its host says.
const state: HostedState = {
  plan: 'Gold',
  left: 830,
  pointsAWeek: 1250,
  newOn: new Date(2026, 11, 28, 0, 0).toISOString(),
  toBegin: 300,
  notice: '12 days left on Gold.',
  contact: 'host@example.com',
  offers: [
    { id: 'gold-plan', label: 'Get Gold' },
    { id: 'more', label: 'More points' },
  ],
};

type Answer = { status?: number; body: unknown } | Error;
let answers: Record<string, Answer>;
let asked: { path: string; method: string; body: string }[];

beforeEach(() => {
  answers = {};
  asked = [];
  vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    asked.push({
      path,
      method: init?.method || 'GET',
      body: String(init?.body || ''),
    });
    const key = Object.keys(answers).find((end) => path.endsWith(end));
    const answer = key ? answers[key] : new TypeError('fetch failed');
    if (answer instanceof Error) throw answer;
    return new Response(JSON.stringify(answer.body), {
      status: answer.status ?? 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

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

  it('says what a draft needs, in the number its host gave', () => {
    expect(tooFewPoints(120, 300, state.newOn)).toBe(
      'A draft needs 300 points to begin, and you have 120. New points on Monday.'
    );
    expect(pressWords('limit:points', undefined, 0, 500)).toBe(
      'A draft needs 500 points to begin, and you have 0.'
    );
    // Without the host's number no number is made up.
    expect(pressWords('limit:points', undefined, 40)).toBe(
      'You have too few points to begin a draft: 40.'
    );
  });

  it('has its own words for a call that failed, and leaves the others theirs', () => {
    expect(llmErrorMessage('llm:credit:included')).toBe(
      "You're out of points. The top of StoryKeep shows your points."
    );
    for (const kind of ['busy', 'failed']) {
      expect(llmErrorMessage(`llm:${kind}:included`)).toBe(
        "We can't write just now. Try again in a few minutes."
      );
    }
    expect(llmErrorMessage('llm:key:included')).toBe(
      'Your host did not take this. The top of StoryKeep says how your site stands.'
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
    expect(textServicesSaved({ ...status, hosted: true })).toEqual([
      'included',
      'claude',
    ]);
  });

  it('sees that a payment is in', () => {
    expect(paymentIsIn(state, { ...state, plan: 'Platinum' })).toBe(true);
    expect(paymentIsIn(state, { ...state, left: 10830 })).toBe(true);
    expect(paymentIsIn(state, { ...state, left: 700 })).toBe(false);
  });
});

describe('asking the host', () => {
  it('takes its answer as it comes', async () => {
    answers['/config/host'] = { body: state };
    expect(await askHost('one')).toEqual(state);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({
      path: '/api/v1/config/host',
      method: 'GET',
    });
  });

  it('fills in what an answer left out, and makes up nothing else', async () => {
    answers['/config/host'] = {
      body: { plan: 'Gold', left: 5, pointsAWeek: 10, toBegin: 2 },
    };
    expect(await askHost('one')).toEqual({
      plan: 'Gold',
      left: 5,
      pointsAWeek: 10,
      toBegin: 2,
      notice: '',
      contact: '',
      offers: [],
    });
  });

  it('has no state when the host is away, or says nothing', async () => {
    answers['/config/host'] = {
      status: 503,
      body: { error: 'Your host does not answer just now.' },
    };
    expect(await askHost('one')).toBeNull();
    answers['/config/host'] = { body: { left: 5 } };
    expect(await askHost('one')).toBeNull();
    answers = {};
    expect(await askHost('one')).toBeNull();
  });
});

describe('the head of StoryKeep on a hosted site', () => {
  let root: Root;
  let box: HTMLDivElement;

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    box = document.createElement('div');
    document.body.appendChild(box);
    root = createRoot(box);
    window.history.replaceState(null, '', '/storykeep');
    sessionStorage.clear();
  });

  afterEach(() => {
    act(() => root.unmount());
    box.remove();
  });

  const draw = async () => {
    await act(async () => {
      root.render(createElement(HostPanel));
    });
    // The two questions (who is signed in, how the site stands) and what follows them.
    for (let turn = 0; turn < 5; turn += 1) {
      await act(async () => {
        await new Promise((done) => setTimeout(done, 0));
      });
    }
  };
  const buttons = () =>
    Array.from(box.querySelectorAll('button')).map((b) => b.textContent);

  it("shows the host's own words, and its offers to the main admin", async () => {
    answers['/config/host'] = { body: state };
    answers['/auth/me'] = { body: { isMain: true } };
    await draw();
    const text = box.textContent || '';
    expect(text).toContain('Gold');
    expect(text).toContain('830 points left. New points on Monday.');
    expect(text).toContain('12 days left on Gold.');
    expect(text).toContain('host@example.com');
    expect(buttons()).toEqual(['Get Gold', 'More points']);
  });

  it("sends the host's own word back when a button is pressed", async () => {
    answers['/config/host'] = { body: state };
    answers['/auth/me'] = { body: { isMain: true } };
    // No address comes back, so the page stays where it is.
    answers['/config/buy'] = { status: 503, body: { error: 'Not just now.' } };
    await draw();
    await act(async () => {
      (box.querySelectorAll('button')[1] as HTMLButtonElement).click();
      await new Promise((done) => setTimeout(done, 0));
    });
    const bought = asked.find((one) => one.path.endsWith('/config/buy'));
    expect(bought?.method).toBe('POST');
    expect(JSON.parse(bought?.body || '{}')).toEqual({ what: 'more' });
    expect(box.textContent).toContain('Not just now.');
  });

  it('has no buttons for an admin who is not the main one', async () => {
    answers['/config/host'] = { body: state };
    answers['/auth/me'] = { body: { isMain: false } };
    await draw();
    expect(box.textContent).toContain('12 days left on Gold.');
    expect(buttons()).toEqual([]);
  });

  it('shows no notice and no buttons when the host gave none', async () => {
    answers['/config/host'] = {
      body: { ...state, notice: '', offers: [], contact: '' },
    };
    answers['/auth/me'] = { body: { isMain: true } };
    await draw();
    expect(box.textContent).toBe('Gold830 points left. New points on Monday.');
    expect(buttons()).toEqual([]);
  });

  it('says so when the host does not answer', async () => {
    answers['/config/host'] = { status: 503, body: { error: 'away' } };
    answers['/auth/me'] = { body: { isMain: true } };
    await draw();
    expect(box.textContent).toBe('Your host does not answer just now.');
  });

  it('says that a payment is in when someone comes back from paying', async () => {
    window.history.replaceState(null, '', '/storykeep?paid');
    sessionStorage.setItem(
      'tractstack:beforePaying',
      JSON.stringify({ ...state, left: 100 })
    );
    answers['/config/host'] = { body: state };
    answers['/auth/me'] = { body: { isMain: true } };
    await draw();
    expect(box.textContent).toContain('Thank you. Your payment is in.');
    expect(window.location.search).toBe('');
    expect(sessionStorage.getItem('tractstack:beforePaying')).toBeNull();
  });
});

describe('a domain of its own', () => {
  const domains = {
    domain: 'bikes.install.example',
    firstAddress: 'bikes.install.example',
    redirectDomains: [],
    multiTenant: false,
    challengeDomain: '',
    addresses: [],
    wantedDomain: 'other.example',
    wantedState: 'asked',
  } as DomainsState;

  it('is for every site: the wizard opens on its names, whatever the plan', () => {
    expect(wizardOpening(domains, false)).toMatchObject({ step: 'names' });
    expect(wizardOpening(domains, true)).toMatchObject({
      step: 'names',
      names: ['other.example'],
    });
  });

  it('is a step of the set-up that nothing holds back', () => {
    const step = coreSteps({
      brandConfig: {} as BrandConfig,
      contentMap: [],
      homeSlug: 'hello',
      homeHasMenu: false,
      domains,
    }).find((one) => one.key === 'wantedDomain');
    expect(step).toBeDefined();
    expect(step?.blocked).toBeUndefined();
  });
});

// The package is used by many, not by one host. What a host is called, what it charges,
// where it is written to and what it sells are that host's to say, in its own answer.
describe('the package has no host of its own', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = `${dir}/${name}`;
      return statSync(path).isDirectory() ? files(path) : [path];
    });
  // The tests are run from the package's own folder.
  const source = resolve(process.cwd(), 'templates/src');

  it('names no plan, no price and no address', () => {
    const found: string[] = [];
    for (const file of files(source)) {
      if (!/\.(ts|tsx|astro)$/.test(file)) continue;
      const text = readFileSync(file, 'utf8');
      for (const word of [
        'hello@tractstack.com',
        'US$',
        'Starter',
        'tractstack-saas',
        'HOSTED_PLAN',
        'HOSTED_ENDS_ON',
        'SITE_OFFLINE',
        'needsStarter',
        'hostedPlan',
      ]) {
        if (text.includes(word))
          found.push(`${file.slice(source.length)}: ${word}`);
      }
    }
    expect(found).toEqual([]);
  });
});
