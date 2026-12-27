import type {
  DomainsCheck,
  DomainsJob,
  DomainsLookup,
  DomainsState,
} from '@/types/tractstack';

// What the Domains wizard works out by itself: whether a typed name can be a name of the
// site, the rows of a name's DNS card, what a change comes to in words, and what a job is
// doing. No React here, so that all of it is tested as plain functions.

const HOSTNAME =
  /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

// The installer's valid_hostname: lowercase letters, digits, '-' and '.', no part
// starting or ending with '-', at most 253 characters.
export function validHostname(name: string): boolean {
  return name !== '' && name.length <= 253 && HOSTNAME.test(name);
}

// Why a list of redirect domains cannot be this site's, or '' when it can as far as the
// browser can tell. The rules and their words are the Go server's and the installer's.
// Whether a name belongs to another site of the same server only the job finds out.
export function redirectNamesFault(
  domain: string,
  multiTenant: boolean,
  names: string[]
): string {
  const seen = new Set<string>();
  for (const name of names) {
    if (!validHostname(name)) {
      return `'${name}' is not a hostname: lowercase letters, digits, '-' and '.' only.`;
    }
    if (seen.has(name)) {
      return `'${name}' is named twice.`;
    }
    if (name === domain) {
      return `'${name}' is the site's own domain: there is nothing to redirect.`;
    }
    if (name === `www.${domain}`) {
      return `'${name}' already redirects to ${domain}: every site answers www of its domain.`;
    }
    if (multiTenant && name.endsWith(`.${domain}`)) {
      return `'${name}' is under ${domain}, where this multi-tenant site's tenants live.`;
    }
    seen.add(name);
  }
  return '';
}

// What a person types, as the name it means: spaces off, lower case, no scheme, no path,
// no final dot.
export function cleanName(typed: string): string {
  return typed
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/\.$/, '');
}

export interface DnsRow {
  type: 'CNAME' | 'A' | 'AAAA';
  // The host part to enter at the DNS provider: '@' is the name itself.
  host: string;
  value: string;
  // 'found' and 'not found' for a needed row; 'set' and 'not set' for an optional one.
  status: 'found' | 'not found' | 'set' | 'not set';
  // What is there instead, when the record points somewhere else.
  foundInstead?: string;
}

export interface DnsCard {
  name: string;
  fault: string;
  // How the certificate of the name is answered:
  //   'managed'   the server manages the name's DNS: nothing is needed;
  //   'record'    the name needs its one CNAME, which is certificate;
  //   'checking'  the server is being asked whether it manages the name's DNS;
  //   'waiting'   that question is held up behind another job of the server;
  //   'none'      the server has no challenge domain, and does not manage the name's DNS.
  certificateKind: 'managed' | 'record' | 'checking' | 'waiting' | 'none';
  certificate?: DnsRow;
  // Why the certificate cannot be answered, in the server's words, when it said.
  certificateWhy: string;
  // The address records of the name itself: needed.
  addresses: DnsRow[];
  // www and every other subdomain: offered, never needed.
  optional: DnsRow[];
  ready: boolean;
  // How many records are still to be created.
  missing: number;
}

function addressType(address: string): 'A' | 'AAAA' {
  return address.includes(':') ? 'AAAA' : 'A';
}

// The DNS card of one name, from what the Go server looked up and, when there is one,
// what root answered in a check job. checkPending says a check job for the name is on
// its way, and checkWaiting that it is held up behind another job.
export function dnsCard(
  lookup: DomainsLookup,
  check: DomainsCheck | undefined,
  checkPending: boolean,
  checkWaiting: boolean
): DnsCard {
  const card: DnsCard = {
    name: lookup.name,
    fault: lookup.fault || check?.fault || '',
    certificateKind: 'checking',
    certificateWhy: '',
    addresses: [],
    optional: [],
    ready: false,
    missing: 0,
  };
  if (card.fault) {
    return card;
  }

  const recordWanted = lookup.recordWanted || check?.recordWanted || '';
  const recordRow = (found: boolean, instead: string): DnsRow => ({
    type: 'CNAME',
    host: '_acme-challenge',
    value: recordWanted,
    status: found ? 'found' : 'not found',
    foundInstead: !found && instead ? instead : undefined,
  });

  if (lookup.recordOk) {
    // The record is there and right: nothing more is asked of anyone.
    card.certificateKind = 'record';
    card.certificate = recordRow(true, '');
  } else if (check && check.challenge === 'zone') {
    card.certificateKind = 'managed';
  } else if (check && check.challenge === 'alias') {
    card.certificateKind = 'record';
    card.certificate = recordRow(true, '');
  } else if (check && check.challenge === 'missing') {
    card.certificateWhy = check.challengeWhy || '';
    if (recordWanted) {
      card.certificateKind = 'record';
      card.certificate = recordRow(
        false,
        lookup.recordFound || check.recordFound || ''
      );
    } else {
      card.certificateKind = 'none';
    }
  } else if (checkPending) {
    card.certificateKind = checkWaiting ? 'waiting' : 'checking';
  }

  const found = new Set(lookup.addressesFound);
  for (const address of lookup.addressesWanted) {
    card.addresses.push({
      type: addressType(address),
      host: '@',
      value: address,
      status: found.has(address) ? 'found' : 'not found',
    });
  }
  for (const [host, set] of [
    ['www', lookup.www],
    ['*', lookup.wildcard],
  ] as [string, boolean][]) {
    for (const address of lookup.addressesWanted) {
      card.optional.push({
        type: addressType(address),
        host,
        value: address,
        status: set ? 'set' : 'not set',
      });
    }
  }

  const certificateSettled =
    card.certificateKind === 'managed' ||
    (card.certificateKind === 'record' && card.certificate?.status === 'found');
  card.ready = lookup.pointsHere && certificateSettled;
  card.missing =
    (card.certificate?.status === 'not found' ? 1 : 0) +
    (lookup.pointsHere
      ? 0
      : Math.max(
          1,
          card.addresses.filter((row) => row.status === 'not found').length
        ));
  return card;
}

export interface DomainsChange {
  added: string[];
  removed: string[];
  changed: boolean;
}

// What a new list of redirect domains comes to against the site's present one.
export function domainsChange(
  state: DomainsState,
  names: string[]
): DomainsChange {
  const present = state.redirectDomains.map((r) => r.name);
  const added = names.filter((name) => !present.includes(name));
  const removed = present.filter((name) => !names.includes(name));
  return {
    added,
    removed,
    changed:
      added.length > 0 ||
      removed.length > 0 ||
      names.join(',') !== present.join(','),
  };
}

// The change in plain words, for the Confirm step: one sentence each.
export function changeSummary(state: DomainsState, names: string[]): string[] {
  const change = domainsChange(state, names);
  const lines: string[] = [];
  for (const name of change.added) {
    lines.push(
      `${name} and everything under it will send visitors to ${state.domain}.`
    );
  }
  for (const name of change.removed) {
    lines.push(`${name} will stop redirecting to ${state.domain}.`);
  }
  if (change.added.length > 0 || change.removed.length > 0) {
    // A tenant's first address is under the server's own certificate, not the tenant's.
    const all = [state.domain, ...names].filter(
      (name) => name !== state.firstAddress
    );
    lines.push(
      all.length > 0
        ? `A new certificate is ordered for ${all.join(', ')}, each with its wildcard.`
        : 'No name of your own is left, so the certificate for them is ended.'
    );
  }
  lines.push(
    `${state.domain} stays up throughout: nothing about the site itself changes.`
  );
  return lines;
}

// What a job is doing, as the wizard says it.
export function jobPhaseLabel(job: DomainsJob | undefined): string {
  if (!job) {
    return 'Starting';
  }
  if (job.status === 'succeeded') {
    return 'Done';
  }
  if (job.status === 'failed') {
    return 'Failed';
  }
  if (job.status === 'queued') {
    return job.waiting
      ? 'Waiting for another job of this server to finish'
      : 'Starting';
  }
  switch (job.phase) {
    case 'checking':
      return 'Checking the names';
    case 'ordering':
      return 'Ordering the certificate';
    case 'writing':
      return 'Writing the redirects';
    case 'reloading':
      return 'Reloading the web server';
    case 'preparing':
      return 'Preparing the site for its new domain';
    case 'building':
      return 'Building the site for its new domain';
    case 'switching':
      return 'Switching the site to its new domain';
    case 'proving':
      return 'Proving that each name answers';
    default:
      return 'Working';
  }
}

// Whether a redirect domain can be made the site's domain now, and if not, why not:
//   'ready'           it is in the certificate with its wildcard, and points here;
//   'proxied'         it redirects, but through a proxy: the site's own domain cannot
//                     be behind one;
//   'not pointing'    it neither points here nor redirects;
//   'no certificate'  the site's certificate does not hold it.
// The server checks all of this again, and more, before it changes anything.
export type PromoteReadiness =
  | 'ready'
  | 'proxied'
  | 'not pointing'
  | 'no certificate';

export function promoteReadiness(
  state: DomainsState,
  name: string
): PromoteReadiness | null {
  const redirect = state.redirectDomains.find((r) => r.name === name);
  if (!redirect) {
    return null;
  }
  // A tenant's first address is under the server's own domain and certificate: it can
  // always be gone back to.
  if (name === state.firstAddress) {
    return 'ready';
  }
  const held = state.certificate?.names || [];
  // The installer's certificate_holds: the name itself, or the wildcard one label up.
  const covered =
    held.includes(name) ||
    (name.includes('.') &&
      held.includes(`*.${name.slice(name.indexOf('.') + 1)}`));
  if (!covered || !held.includes(`*.${name}`)) {
    return 'no certificate';
  }
  if (redirect.pointsHere) {
    return 'ready';
  }
  return redirect.answers === 'yes' ? 'proxied' : 'not pointing';
}

// What making a redirect domain the site's domain comes to, for its Confirm step: one
// sentence each. The words are the ones t8k-domains.sh prints at a terminal.
export function promoteSummary(state: DomainsState, name: string): string[] {
  const old = state.domain;
  if (state.tenant) {
    // One tenant of a multi-tenant install: nothing is built, and the server's one Go
    // server restarts.
    return [
      `Your site's domain becomes ${name}. ${old} becomes a redirect domain: every old link keeps working.`,
      'Nothing is rebuilt. Your site is away for some seconds while the server restarts.',
      'Everyone signed in is signed out, you too: a sign-in belongs to the address it was made under.',
      `What lives outside this server and still names ${old} is yours to change: sign-in callbacks at Google, webhooks at Stripe or Shopify, the sending domain for email.`,
    ];
  }
  const lines = [
    `The site's domain becomes ${name}. ${old} becomes a redirect domain: every old link keeps working.`,
    'The site is built again, which takes some minutes, and is away for some seconds at the end.',
    'Everyone signed in is signed out, you too: a sign-in belongs to the address it was made under.',
    `What lives outside this server and still names ${old} is yours to change: sign-in callbacks at Google, webhooks at Stripe or Shopify, the sending domain for email.`,
  ];
  if (state.multiTenant) {
    lines.push(
      `Every tenant's address changes from <tenant>.${old} to <tenant>.${name}. Each old address redirects to its new one, and each tenant has outside settings of its own of the same kinds.`
    );
  }
  if (state.saasNode) {
    lines.push(
      'This is a SaaS node: the hub names it by its domain (INFRA_MAP). Change that entry before the next order.'
    );
  }
  return lines;
}

// The domain named when the site was ordered, as one step of Your StoryKeep: its
// sentence, its button, and where the button leads. null when there is none to offer.
export interface WantedStep {
  message: string;
  buttonText: string;
  href: string;
}

export function wantedStep(state: DomainsState | null): WantedStep | null {
  if (!state || !state.wantedDomain) {
    return null;
  }
  if (state.wantedState === 'added') {
    return {
      message: `${state.wantedDomain} is ready. Make it your site's address.`,
      buttonText: 'Make it your domain',
      href: '/storykeep/advanced?domains',
    };
  }
  return {
    message: `You asked for ${state.wantedDomain}. Point it at your site.`,
    buttonText: 'Set up your domain',
    href: '/storykeep/advanced?domains',
  };
}

// Your StoryKeep's steps with the wanted domain's step put in its place: after the
// home page is described. With no step to add, the list is the one given.
export function withWantedStep<T extends { key: string }>(
  steps: T[],
  step: T | null
): T[] {
  if (!step) {
    return steps;
  }
  const at = steps.findIndex((s) => s.key === 'description');
  if (at < 0) {
    return [...steps, step];
  }
  return [...steps.slice(0, at + 1), step, ...steps.slice(at + 1)];
}

// How the wizard opens when it is opened for the wanted domain: with the name already
// in the list while it is only asked for, and on its promote step once it is a redirect
// domain that is ready. Otherwise as it always opens.
export function wizardOpening(
  state: DomainsState,
  forWanted: boolean
): { names: string[]; step: 'names' | 'promote'; promoteName: string } {
  const present = state.redirectDomains.map((r) => r.name);
  // All a free site may do is go back to where it began.
  if (state.needsStarter && state.firstAddress) {
    return { names: present, step: 'promote', promoteName: state.firstAddress };
  }
  const wanted = state.wantedDomain || '';
  if (!forWanted || wanted === '') {
    return { names: present, step: 'names', promoteName: '' };
  }
  if (present.includes(wanted)) {
    return promoteReadiness(state, wanted) === 'ready'
      ? { names: present, step: 'promote', promoteName: wanted }
      : { names: present, step: 'names', promoteName: '' };
  }
  if (
    redirectNamesFault(state.domain, state.multiTenant, [...present, wanted])
  ) {
    return { names: present, step: 'names', promoteName: '' };
  }
  return { names: [...present, wanted], step: 'names', promoteName: '' };
}

export function jobEnded(job: DomainsJob | undefined): boolean {
  return !!job && (job.status === 'succeeded' || job.status === 'failed');
}

// The answers of a check job, by name.
export function checkResults(
  job: DomainsJob | undefined
): Record<string, DomainsCheck> {
  const byName: Record<string, DomainsCheck> = {};
  if (job && job.action === 'check' && Array.isArray(job.result)) {
    for (const entry of job.result as DomainsCheck[]) {
      if (entry && typeof entry.name === 'string') {
        byName[entry.name] = entry;
      }
    }
  }
  return byName;
}

// The certificate's last day, and whether it is close: 14 days away or less means it has
// not renewed, since a certificate that renews is replaced a month before its last day.
export function certificateLastDay(
  notAfter: string | undefined,
  now: Date = new Date()
): { day: string; daysLeft: number; close: boolean } | null {
  if (!notAfter) {
    return null;
  }
  const last = new Date(notAfter);
  if (Number.isNaN(last.getTime())) {
    return null;
  }
  const daysLeft = Math.floor(
    (last.getTime() - now.getTime()) / (24 * 3600 * 1000)
  );
  return {
    day: last.toISOString().slice(0, 10),
    daysLeft,
    close: daysLeft <= 14,
  };
}
