// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  certificateLastDay,
  changeSummary,
  checkResults,
  cleanName,
  dnsCard,
  domainsChange,
  jobEnded,
  jobPhaseLabel,
  promoteReadiness,
  promoteSummary,
  redirectNamesFault,
  validHostname,
  wantedStep,
  withWantedStep,
  wizardOpening,
} from '@/utils/domainNames';
import type {
  DomainsCheck,
  DomainsJob,
  DomainsLookup,
  DomainsState,
} from '@/types/tractstack';

const root = fileURLToPath(new URL('..', import.meta.url));

const state: DomainsState = {
  domain: 'example.com',
  redirectDomains: [
    { name: 'a.com', pointsHere: true, answers: 'yes' },
    { name: 'b.ca', pointsHere: false, answers: 'yes' },
  ],
  multiTenant: false,
  challengeDomain: 'tractstack.com',
  addresses: ['203.0.113.10'],
};

function lookup(over: Partial<DomainsLookup> = {}): DomainsLookup {
  return {
    name: 'example.org',
    addressesWanted: ['203.0.113.10'],
    addressesFound: ['203.0.113.10'],
    pointsHere: true,
    www: false,
    wildcard: false,
    recordWanted: '_acme-challenge.tractstack.com',
    recordFound: '',
    recordOk: false,
    ...over,
  };
}

// The same cases, with the same verdicts, as the Go server's test
// (TestValidHostnameAndRedirectNamesFault) and the installer's (TestRedirectNamesFault):
// the three copies of the rules agree.
describe('a name the site can have', () => {
  it('knows a hostname', () => {
    const cases: Record<string, boolean> = {
      'example.com': true,
      'a.b-c.example.com': true,
      localhost: true,
      'xn--bcher-kva.example': true,
      '': false,
      'Example.com': false,
      'a_b.com': false,
      '-a.com': false,
      'a-.com': false,
      'a..com': false,
      '.a.com': false,
      'a.com.': false,
      'a.com; id': false,
      '*.a.com': false,
      'a com': false,
      [`${'a'.repeat(64)}.com`]: false,
      [`${'a.'.repeat(126)}a`]: true,
      [`${'a.'.repeat(126)}aa`]: false,
    };
    for (const [name, want] of Object.entries(cases)) {
      expect(validHostname(name), name).toBe(want);
    }
  });

  it('refuses only a name that is no hostname or that the site already answers', () => {
    const cases: [boolean, string[], string][] = [
      [false, [], ''],
      [false, ['a.com', 'b.ca'], ''],
      [false, ['app.example.com'], ''],
      [false, ['notexample.com'], ''],
      [false, ['Bad.com'], "'Bad.com' is not a hostname"],
      [false, ['a.com', 'a.com'], "'a.com' is named twice."],
      [false, ['example.com'], "'example.com' is the site's own domain"],
      [
        false,
        ['www.example.com'],
        "'www.example.com' already redirects to example.com",
      ],
      [
        true,
        ['tenant1.example.com'],
        "'tenant1.example.com' is under example.com, where this multi-tenant site's tenants live.",
      ],
      [true, ['a.com'], ''],
    ];
    for (const [multi, names, want] of cases) {
      const fault = redirectNamesFault('example.com', multi, names);
      if (want === '') {
        expect(fault, names.join(' ')).toBe('');
      } else {
        expect(fault, names.join(' ')).toContain(want);
      }
    }
  });

  it('reads what a person types as the name it means', () => {
    expect(cleanName('  Example.ORG  ')).toBe('example.org');
    expect(cleanName('https://example.org/some/page')).toBe('example.org');
    expect(cleanName('example.org.')).toBe('example.org');
  });
});

describe('the DNS card of a name', () => {
  it('needs nothing for the certificate when the server manages the name', () => {
    const check: DomainsCheck = { name: 'example.org', challenge: 'zone' };
    const card = dnsCard(lookup(), check, false, false);
    expect(card.certificateKind).toBe('managed');
    expect(card.certificate).toBeUndefined();
    expect(card.ready).toBe(true);
    expect(card.missing).toBe(0);
    expect(card.addresses).toEqual([
      { type: 'A', host: '@', value: '203.0.113.10', status: 'found' },
    ]);
  });

  it('shows the record, found, when the lookup finds it right', () => {
    const card = dnsCard(
      lookup({
        recordOk: true,
        recordFound: '_acme-challenge.tractstack.com',
      }),
      undefined,
      false,
      false
    );
    expect(card.certificateKind).toBe('record');
    expect(card.certificate).toEqual({
      type: 'CNAME',
      host: '_acme-challenge',
      value: '_acme-challenge.tractstack.com',
      status: 'found',
      foundInstead: undefined,
    });
    expect(card.ready).toBe(true);
  });

  it('shows the record, not found, when root says the name needs it', () => {
    const check: DomainsCheck = {
      name: 'example.org',
      challenge: 'missing',
      challengeWhy: 'example.org needs one DNS record',
      recordWanted: '_acme-challenge.tractstack.com',
    };
    const card = dnsCard(lookup(), check, false, false);
    expect(card.certificateKind).toBe('record');
    expect(card.certificate?.status).toBe('not found');
    expect(card.certificateWhy).toBe('example.org needs one DNS record');
    expect(card.ready).toBe(false);
    expect(card.missing).toBe(1);

    // A record that points somewhere else is shown as what it is.
    const elsewhere = dnsCard(
      lookup({ recordFound: '_acme-challenge.somewhere-else.net' }),
      check,
      false,
      false
    );
    expect(elsewhere.certificate?.foundInstead).toBe(
      '_acme-challenge.somewhere-else.net'
    );
  });

  it('offers no record when the server has no challenge domain', () => {
    const check: DomainsCheck = {
      name: 'example.org',
      challenge: 'missing',
      challengeWhy: 'this server has no challenge domain',
    };
    const card = dnsCard(lookup({ recordWanted: '' }), check, false, false);
    expect(card.certificateKind).toBe('none');
    expect(card.certificate).toBeUndefined();
    expect(card.ready).toBe(false);
  });

  it('says it is asking, or waiting, while the check job is on its way', () => {
    expect(dnsCard(lookup(), undefined, true, false).certificateKind).toBe(
      'checking'
    );
    expect(dnsCard(lookup(), undefined, true, true).certificateKind).toBe(
      'waiting'
    );
    expect(dnsCard(lookup(), undefined, true, false).ready).toBe(false);
  });

  it('needs the address of the name itself, and only offers www and *', () => {
    const card = dnsCard(
      lookup({
        addressesWanted: ['203.0.113.10', '2001:db8::10'],
        addressesFound: ['203.0.113.10'],
        pointsHere: true,
        www: true,
        wildcard: false,
        recordOk: true,
      }),
      undefined,
      false,
      false
    );
    expect(
      card.addresses.map((r) => `${r.type} ${r.host} ${r.status}`)
    ).toEqual(['A @ found', 'AAAA @ not found']);
    expect(card.optional.map((r) => `${r.type} ${r.host} ${r.status}`)).toEqual(
      ['A www set', 'AAAA www set', 'A * not set', 'AAAA * not set']
    );
    // The name points here by the address it has: the optional rows hold nothing back.
    expect(card.ready).toBe(true);

    const away = dnsCard(
      lookup({ addressesFound: [], pointsHere: false, recordOk: true }),
      undefined,
      false,
      false
    );
    expect(away.ready).toBe(false);
    expect(away.missing).toBe(1);
    expect(away.addresses[0].status).toBe('not found');
  });

  it('shows a fault and nothing else', () => {
    const card = dnsCard(
      lookup({ fault: "'www.example.com' already redirects to example.com" }),
      undefined,
      false,
      false
    );
    expect(card.fault).toContain('already redirects');
    expect(card.addresses).toEqual([]);
    expect(card.ready).toBe(false);
  });
});

describe('a change of the redirect domains', () => {
  it('knows what is added and removed', () => {
    expect(domainsChange(state, ['a.com', 'b.ca'])).toEqual({
      added: [],
      removed: [],
      changed: false,
    });
    expect(domainsChange(state, ['a.com', 'c.org'])).toEqual({
      added: ['c.org'],
      removed: ['b.ca'],
      changed: true,
    });
    expect(domainsChange(state, []).removed).toEqual(['a.com', 'b.ca']);
  });

  it('says it in plain words', () => {
    expect(changeSummary(state, ['a.com', 'c.org'])).toEqual([
      'c.org and everything under it will send visitors to example.com.',
      'b.ca will stop redirecting to example.com.',
      'A new certificate is ordered for example.com, a.com, c.org, each with its wildcard.',
      'example.com stays up throughout: nothing about the site itself changes.',
    ]);
  });
});

describe('a job', () => {
  const job = (over: Partial<DomainsJob>): DomainsJob => ({
    jobId: 'J',
    action: 'set',
    names: [],
    queuedAt: '',
    status: 'started',
    waiting: false,
    ...over,
  });

  it('is said in words', () => {
    expect(jobPhaseLabel(undefined)).toBe('Starting');
    expect(jobPhaseLabel(job({ status: 'queued' }))).toBe('Starting');
    expect(jobPhaseLabel(job({ status: 'queued', waiting: true }))).toBe(
      'Waiting for another job of this server to finish'
    );
    expect(jobPhaseLabel(job({ phase: 'ordering' }))).toBe(
      'Ordering the certificate'
    );
    expect(jobPhaseLabel(job({ phase: 'writing' }))).toBe(
      'Writing the redirects'
    );
    expect(jobPhaseLabel(job({ phase: 'something new' }))).toBe('Working');
    expect(jobPhaseLabel(job({ status: 'succeeded' }))).toBe('Done');
    expect(jobPhaseLabel(job({ status: 'failed' }))).toBe('Failed');
  });

  it('has ended or not', () => {
    expect(jobEnded(undefined)).toBe(false);
    expect(jobEnded(job({ status: 'started' }))).toBe(false);
    expect(jobEnded(job({ status: 'succeeded' }))).toBe(true);
    expect(jobEnded(job({ status: 'failed' }))).toBe(true);
  });

  it('gives the answers of a check by name', () => {
    const result = [
      { name: 'a.com', challenge: 'zone', ready: 'yes' },
      { name: 'b.ca', challenge: 'missing', ready: 'no' },
    ];
    expect(checkResults(job({ action: 'check', result }))['b.ca'].ready).toBe(
      'no'
    );
    // A set's result is not a check's.
    expect(checkResults(job({ action: 'set', result }))).toEqual({});
    expect(checkResults(undefined)).toEqual({});
  });
});

describe("making a redirect domain the site's domain", () => {
  const held = (names: string[]): DomainsState => ({
    ...state,
    certificate: { names, notAfter: '2027-03-01T00:00:00Z' },
  });
  const all = [
    'example.com',
    '*.example.com',
    'a.com',
    '*.a.com',
    'b.ca',
    '*.b.ca',
  ];

  it('is offered for a name that is in the certificate and points here', () => {
    expect(promoteReadiness(held(all), 'a.com')).toBe('ready');
  });

  it('is not offered for a name behind a proxy, and says so', () => {
    expect(promoteReadiness(held(all), 'b.ca')).toBe('proxied');
    const dark = held(all);
    dark.redirectDomains = [
      { name: 'b.ca', pointsHere: false, answers: 'unreachable' },
    ];
    expect(promoteReadiness(dark, 'b.ca')).toBe('not pointing');
  });

  it('is not offered for a name the certificate does not hold', () => {
    expect(promoteReadiness(state, 'a.com')).toBe('no certificate');
    expect(
      promoteReadiness(held(['example.com', '*.example.com']), 'a.com')
    ).toBe('no certificate');
    // The name without its wildcard is not enough: the site answers www of its domain.
    expect(
      promoteReadiness(held(['example.com', '*.example.com', 'a.com']), 'a.com')
    ).toBe('no certificate');
  });

  it('knows a name that the certificate holds by its parent wildcard', () => {
    // app.example.com is left out of the order, since *.example.com covers it.
    const child: DomainsState = {
      ...held(['example.com', '*.example.com', '*.app.example.com']),
      domain: 'example.com',
      redirectDomains: [
        { name: 'app.example.com', pointsHere: true, answers: 'yes' },
      ],
    };
    expect(promoteReadiness(child, 'app.example.com')).toBe('ready');
  });

  it('is not offered for a name that is no redirect domain of the site', () => {
    expect(promoteReadiness(held(all), 'c.org')).toBeNull();
    expect(promoteReadiness(held(all), 'example.com')).toBeNull();
  });

  it('says what changes on a single-tenant site', () => {
    const lines = promoteSummary(state, 'a.com');
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe(
      "The site's domain becomes a.com. example.com becomes a redirect domain: every old link keeps working."
    );
    expect(lines.join(' ')).toContain('signed out');
    expect(lines.join(' ')).toContain('sign-in callbacks at Google');
    expect(lines.join(' ')).not.toContain('tenant');
    expect(lines.join(' ')).not.toContain('INFRA_MAP');
  });

  it('adds the tenants on a multi-tenant site', () => {
    const lines = promoteSummary({ ...state, multiTenant: true }, 'a.com');
    expect(lines).toHaveLength(5);
    expect(lines[4]).toContain(
      "Every tenant's address changes from <tenant>.example.com to <tenant>.a.com."
    );
  });

  it('adds the hub on a SaaS node', () => {
    const lines = promoteSummary({ ...state, saasNode: true }, 'a.com');
    expect(lines).toHaveLength(5);
    expect(lines[4]).toContain('INFRA_MAP');
    expect(
      promoteSummary({ ...state, saasNode: true, multiTenant: true }, 'a.com')
    ).toHaveLength(6);
  });

  it("lets a tenant go back to its first address, and says what a tenant's promote is", () => {
    const tenant: DomainsState = {
      ...state,
      domain: 'customer.com',
      tenant: 'acme',
      firstAddress: 'acme.example.com',
      redirectDomains: [
        { name: 'acme.example.com', pointsHere: false, answers: 'yes' },
      ],
      certificate: {
        names: ['customer.com', '*.customer.com'],
        notAfter: '2027-03-01T00:00:00Z',
      },
    };
    // The first address is not in the tenant's certificate: the server's own covers it.
    expect(promoteReadiness(tenant, 'acme.example.com')).toBe('ready');
    const lines = promoteSummary(tenant, 'acme.example.com');
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain(
      "Your site's domain becomes acme.example.com. customer.com becomes a redirect domain"
    );
    expect(lines[1]).toContain('Nothing is rebuilt.');
    expect(lines.join(' ')).not.toContain('tenant');
    // The certificate a change orders is for the tenant's own names only.
    expect(
      changeSummary(tenant, ['acme.example.com', 'old.net']).join(' ')
    ).toContain(
      'A new certificate is ordered for customer.com, old.net, each with its wildcard.'
    );
    const atFirst: DomainsState = {
      ...tenant,
      domain: 'acme.example.com',
      redirectDomains: [{ name: 'old.net', pointsHere: true, answers: 'yes' }],
    };
    expect(changeSummary(atFirst, []).join(' ')).toContain(
      'No name of your own is left, so the certificate for them is ended.'
    );
  });

  it('names the phases of a promote', () => {
    const job = (phase: string): DomainsJob => ({
      jobId: 'J',
      action: 'promote',
      names: ['a.com'],
      queuedAt: '',
      status: 'started',
      waiting: false,
      phase,
    });
    expect(jobPhaseLabel(job('preparing'))).toBe(
      'Preparing the site for its new domain'
    );
    expect(jobPhaseLabel(job('building'))).toBe(
      'Building the site for its new domain'
    );
    expect(jobPhaseLabel(job('switching'))).toBe(
      'Switching the site to its new domain'
    );
  });
});

describe('the domain named when the site was ordered', () => {
  // Setup Progress's fixed steps, by their keys and in their order.
  const fixed = [
    'hasTitle',
    'hasPanes',
    'hasAnyMenu',
    'hasMenu',
    'hasSeo',
    'hasLogo',
    'hasWordmark',
  ].map((key) => ({ key }));
  const asked: DomainsState = {
    ...state,
    wantedDomain: 'wanted.org',
    wantedState: 'asked',
  };
  const added: DomainsState = {
    ...state,
    wantedDomain: 'a.com',
    wantedState: 'added',
    certificate: {
      names: ['example.com', '*.example.com', 'a.com', '*.a.com'],
      notAfter: '2027-03-01T00:00:00Z',
    },
  };

  it('is no step when there is none, or no state at all', () => {
    // Someone who is not the main admin gets no state from the server.
    expect(wantedStep(null)).toBeNull();
    expect(wantedStep(state)).toBeNull();
    expect(withWantedStep(fixed, null)).toBe(fixed);
    expect(withWantedStep(fixed, null)).toHaveLength(7);
  });

  it('says what to do while it is only asked for', () => {
    expect(wantedStep(asked)).toEqual({
      message: 'You asked for wanted.org. Point it at your site.',
      buttonText: 'Set up your domain',
      href: '/storykeep/advanced?domains',
    });
  });

  it('says what to do once it redirects', () => {
    expect(wantedStep(added)).toEqual({
      message: "a.com is ready. Make it your site's address.",
      buttonText: 'Make it your domain',
      href: '/storykeep/advanced?domains',
    });
  });

  it('has its place after the home page is described, before the logo', () => {
    const steps = withWantedStep(fixed, { key: 'wantedDomain' });
    expect(steps).toHaveLength(8);
    expect(steps.map((s) => s.key)).toEqual([
      'hasTitle',
      'hasPanes',
      'hasAnyMenu',
      'hasMenu',
      'hasSeo',
      'wantedDomain',
      'hasLogo',
      'hasWordmark',
    ]);
    // The list given is not changed.
    expect(fixed).toHaveLength(7);
  });

  it('opens the wizard with the name in the list while it is only asked for', () => {
    expect(wizardOpening(asked, true)).toEqual({
      names: ['a.com', 'b.ca', 'wanted.org'],
      step: 'names',
      promoteName: '',
    });
  });

  it('opens the wizard on the promote step once the name is ready', () => {
    expect(wizardOpening(added, true)).toEqual({
      names: ['a.com', 'b.ca'],
      step: 'promote',
      promoteName: 'a.com',
    });
  });

  it('opens the wizard as always when it is not opened for the name', () => {
    for (const s of [asked, added, state]) {
      expect(wizardOpening(s, false)).toEqual({
        names: ['a.com', 'b.ca'],
        step: 'names',
        promoteName: '',
      });
    }
    expect(wizardOpening(state, true).step).toBe('names');
  });

  it('opens on the list when the name redirects but cannot be promoted yet', () => {
    // b.ca is behind a proxy.
    const proxied: DomainsState = {
      ...added,
      wantedDomain: 'b.ca',
      certificate: {
        names: ['example.com', '*.example.com', 'b.ca', '*.b.ca'],
        notAfter: '2027-03-01T00:00:00Z',
      },
    };
    expect(wizardOpening(proxied, true).step).toBe('names');
  });

  it('does not put a name into the list that the site cannot have', () => {
    const own: DomainsState = { ...asked, wantedDomain: 'www.example.com' };
    expect(wizardOpening(own, true).names).toEqual(['a.com', 'b.ca']);
  });
});

describe("the certificate's last day", () => {
  const now = new Date('2026-12-24T12:00:00Z');
  it('is close at 14 days or less', () => {
    expect(certificateLastDay('2027-02-22T00:00:00Z', now)).toEqual({
      day: '2027-02-22',
      daysLeft: 59,
      close: false,
    });
    expect(certificateLastDay('2027-01-07T12:00:00Z', now)?.close).toBe(true);
    expect(certificateLastDay('2027-01-08T12:00:00Z', now)?.close).toBe(false);
    expect(
      certificateLastDay('2026-12-20T00:00:00Z', now)?.daysLeft
    ).toBeLessThan(0);
    expect(certificateLastDay(undefined, now)).toBeNull();
    expect(certificateLastDay('not a date', now)).toBeNull();
  });
});

// A site receives only the template files utils/inject-files.ts lists.
describe('the domains files reach a site', () => {
  const listed = readFileSync(join(root, 'utils/inject-files.ts'), 'utf-8');
  for (const file of [
    'src/utils/api/domains.ts',
    'src/utils/domainNames.ts',
    'src/components/form/advanced/DomainsSection.tsx',
    'src/components/form/advanced/DomainsWizard.tsx',
  ]) {
    it(`lists ${file}`, () => {
      expect(listed).toContain(`'${file}'`);
      expect(listed).toContain(`../templates/${file}`);
    });
  }
});

// StoryKeep's stylesheet is prebuilt and shipped: a class that is not already in it
// styles nothing. So the two components use only classes it holds, and no bracketed
// arbitrary value.
describe('the domains components use only classes StoryKeep already has', () => {
  const css = readFileSync(join(root, 'templates/css/storykeep.css'), 'utf-8');
  const escape = (name: string) =>
    name.replace(/([:./\[\]%#(),!&>+~*@])/g, '\\$1');
  for (const file of [
    'templates/src/components/form/advanced/DomainsSection.tsx',
    'templates/src/components/form/advanced/DomainsWizard.tsx',
  ]) {
    it(file, () => {
      const source = readFileSync(join(root, file), 'utf-8');
      const classes = new Set<string>();
      for (const match of source.matchAll(/className="([^"]*)"/g)) {
        match[1].split(/\s+/).forEach((name) => name && classes.add(name));
      }
      for (const block of source.matchAll(/className=\{([^}]*)\}/gs)) {
        for (const quoted of block[1].matchAll(/'([^']*)'/g)) {
          quoted[1].split(/\s+/).forEach((name) => name && classes.add(name));
        }
      }
      expect(classes.size).toBeGreaterThan(20);
      const missing = [...classes].filter(
        (name) => !css.includes(`.${escape(name)}`)
      );
      expect(missing).toEqual([]);
      expect(source.match(/[a-z-]+-\[[^\]]+\]/g)).toBeNull();
    });
  }
});
