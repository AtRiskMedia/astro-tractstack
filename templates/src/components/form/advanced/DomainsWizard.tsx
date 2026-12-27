import { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import {
  getDomainsJob,
  lookupDomains,
  queueDomainsJob,
} from '@/utils/api/domains';
import {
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
  wizardOpening,
} from '@/utils/domainNames';
import type { DnsCard, DnsRow } from '@/utils/domainNames';
import type {
  DomainsCheck,
  DomainsJob,
  DomainsLookup,
  DomainsState,
} from '@/types/tractstack';

interface DomainsWizardProps {
  tenantId: string;
  state: DomainsState;
  // Opened for the domain named when the site was ordered: the name is in the list
  // already, or, once it is a redirect domain that is ready, its promote step is shown.
  forWanted?: boolean;
  onClose: () => void;
}

type Step = 'names' | 'dns' | 'confirm' | 'promote' | 'working' | 'done';

const POLL_MS = 2000;
// How many answers in a row may fail before a promote is said to have moved the site
// away from this page.
const LOST_AFTER = 5;

// The guided change of a site's redirect domains: the names, the DNS records each new
// name needs and whether they are in place, a confirmation, the work as it happens, and
// how it ended. Nothing is changed before Apply. The work itself is a job of the server
// (t8k-domains.sh, as root); this only asks for it and shows it.
//
// A redirect domain that is ready can also be made the site's domain (a promote): its
// own Confirm step, where the name is typed, then the same work and ending. A promote
// moves the site away from the address this page was loaded from, so its last answers
// may never arrive here: the page then says where the site went.
export default function DomainsWizard({
  tenantId,
  state,
  forWanted = false,
  onClose,
}: DomainsWizardProps) {
  const [opening] = useState(() => wizardOpening(state, forWanted));
  const [step, setStep] = useState<Step>(opening.step);
  const [names, setNames] = useState<string[]>(opening.names);
  const [typed, setTyped] = useState('');
  const [typedFault, setTypedFault] = useState('');
  const [lookups, setLookups] = useState<Record<string, DomainsLookup>>({});
  const [checks, setChecks] = useState<Record<string, DomainsCheck>>({});
  const [checkJob, setCheckJob] = useState<DomainsJob | undefined>();
  const [checkJobId, setCheckJobId] = useState('');
  const [looking, setLooking] = useState(false);
  const [job, setJob] = useState<DomainsJob | undefined>();
  const [jobId, setJobId] = useState('');
  const [error, setError] = useState('');
  const [clock, setClock] = useState(0);
  const [promoteName, setPromoteName] = useState(opening.promoteName);
  const [promoteTyped, setPromoteTyped] = useState('');
  const [lost, setLost] = useState(0);
  const startedAt = useRef(0);

  const change = domainsChange(state, names);

  // A job that was already running when the wizard opened is shown as it goes.
  useEffect(() => {
    if (!state.job) return;
    void (async () => {
      const answer = await getDomainsJob(tenantId, state.job as string);
      if (answer.job && answer.job.action !== 'check') {
        setJobId(answer.job.jobId);
        setJob(answer.job);
        startedAt.current = Date.now();
        setStep('working');
      }
    })();
  }, [state.job, tenantId]);

  // Step 1: the names.
  const addName = () => {
    const name = cleanName(typed);
    if (name === '') return;
    const fault = redirectNamesFault(state.domain, state.multiTenant, [
      ...names,
      name,
    ]);
    if (fault) {
      setTypedFault(fault);
      return;
    }
    setNames([...names, name]);
    setTyped('');
    setTypedFault('');
  };

  // Step 2: what DNS says of the new names, at once; and for a name whose record is not
  // found, the one question only the server's root can answer: does it manage the
  // name's DNS itself.
  const look = useCallback(
    async (which: string[]) => {
      if (which.length === 0) return;
      setLooking(true);
      setError('');
      const answer = await lookupDomains(tenantId, which);
      setLooking(false);
      if (answer.error) {
        setError(answer.error);
        return;
      }
      const found: Record<string, DomainsLookup> = {};
      for (const lookup of answer.lookups) {
        found[lookup.name] = lookup;
      }
      setLookups((previous) => ({ ...previous, ...found }));

      const toAsk = answer.lookups
        .filter((lookup) => !lookup.fault && !lookup.recordOk)
        .map((lookup) => lookup.name);
      if (toAsk.length === 0) return;
      const queued = await queueDomainsJob(tenantId, 'check', toAsk);
      if (queued.jobId) {
        setCheckJob(undefined);
        setCheckJobId(queued.jobId);
      } else if (queued.busy) {
        setError(
          'Another change of this site is still at work. Try again when it has finished.'
        );
      } else {
        setError(queued.error || 'The check could not be started.');
      }
    },
    [tenantId]
  );

  // The check job is asked about until it ends; its answers are kept by name.
  useEffect(() => {
    if (!checkJobId) return;
    let stopped = false;
    const poll = async () => {
      const answer = await getDomainsJob(tenantId, checkJobId);
      if (stopped || !answer.job) return;
      setCheckJob(answer.job);
      if (jobEnded(answer.job)) {
        setChecks((previous) => ({
          ...previous,
          ...checkResults(answer.job),
        }));
        if (answer.job.status === 'failed') {
          setError(answer.job.message || 'The check failed.');
        }
        setCheckJobId('');
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [checkJobId, tenantId]);

  const toDns = () => {
    setStep('dns');
    void look(change.added);
  };

  const checkPending = checkJobId !== '';
  const checkWaiting =
    checkPending && checkJob?.status === 'queued' && checkJob.waiting;
  const cards: DnsCard[] = change.added.map((name) =>
    lookups[name]
      ? dnsCard(
          lookups[name],
          checks[name],
          checkPending && (checkJob?.names || [name]).includes(name),
          !!checkWaiting
        )
      : {
          name,
          fault: '',
          certificateKind: 'checking',
          certificateWhy: '',
          addresses: [],
          optional: [],
          ready: false,
          missing: 0,
        }
  );
  const allReady = cards.length > 0 && cards.every((card) => card.ready);

  // Step 3 to 4: the change itself.
  const apply = async () => {
    setError('');
    const queued = await queueDomainsJob(tenantId, 'set', names);
    if (queued.jobId) {
      setJob(undefined);
      setJobId(queued.jobId);
      startedAt.current = Date.now();
      setClock(0);
      setStep('working');
    } else if (queued.busy) {
      setError(
        'Another change of this site is still at work. Close this and open it again to watch it.'
      );
    } else {
      setError(queued.error || 'The change could not be started.');
    }
  };

  const promote = async () => {
    setError('');
    const queued = await queueDomainsJob(tenantId, 'promote', [promoteName]);
    if (queued.jobId) {
      setJob(undefined);
      setJobId(queued.jobId);
      setLost(0);
      startedAt.current = Date.now();
      setClock(0);
      setStep('working');
    } else if (queued.busy) {
      setError(
        'Another change of this site is still at work. Close this and open it again to watch it.'
      );
    } else {
      setError(queued.error || 'The change could not be started.');
    }
  };

  useEffect(() => {
    if (step !== 'working' || !jobId) return;
    let stopped = false;
    const poll = async () => {
      const answer = await getDomainsJob(tenantId, jobId);
      if (stopped) return;
      if (!answer.job) {
        setLost((count) => count + 1);
        return;
      }
      setLost(0);
      setJob(answer.job);
      if (jobEnded(answer.job)) {
        setStep('done');
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), POLL_MS);
    const tick = window.setInterval(() => {
      setClock(Math.floor((Date.now() - startedAt.current) / 1000));
    }, 1000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.clearInterval(tick);
    };
  }, [step, jobId, tenantId]);

  const mm = String(Math.floor(clock / 60)).padStart(2, '0');
  const ss = String(clock % 60).padStart(2, '0');
  // The name a promote is about: the one chosen here, or the one of a promote that was
  // already at work when this opened.
  const promoting = job?.action === 'promote' ? job.names[0] : promoteName;
  const isPromote = job ? job.action === 'promote' : promoteName !== '';
  const present = state.redirectDomains.map((r) => r.name);
  const titles: Record<Step, string> = {
    names: 'Your domains',
    dns: 'DNS records',
    confirm: 'Confirm',
    promote: "Change the site's domain",
    working: 'Working',
    done: job?.status === 'failed' ? 'It did not work' : 'Done',
  };

  return (
    <Dialog.Root
      open={true}
      modal={true}
      preventScroll={true}
      closeOnEscape={false}
      closeOnInteractOutside={false}
    >
      <Portal>
        <Dialog.Backdrop
          className="fixed inset-0 bg-black bg-opacity-80"
          style={{ zIndex: 9005 }}
        />
        <Dialog.Positioner
          className="fixed inset-0 flex flex-col"
          style={{ zIndex: 9006 }}
        >
          <Dialog.Content className="flex h-full w-full flex-col overflow-hidden bg-white">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-4 py-3">
              <Dialog.Title className="truncate text-lg font-bold text-gray-900">
                Domains: {titles[step]}
              </Dialog.Title>
              <button
                type="button"
                onClick={onClose}
                className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-50"
              >
                {step === 'working' || step === 'done' ? 'Close' : 'Cancel'}
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <div className="mx-auto max-w-xl space-y-4">
                {error && (
                  <div className="rounded-md border border-rose-200 bg-rose-50 p-4">
                    <div className="text-sm text-rose-700">{error}</div>
                  </div>
                )}

                {step === 'names' && (
                  <>
                    <Dialog.Description className="text-sm text-gray-600">
                      Your site answers at {state.domain}. A redirect domain
                      sends its visitors there. Add the names you want to
                      redirect, or remove one. Nothing changes until you apply
                      it.
                    </Dialog.Description>
                    <div>
                      <div className="block text-sm font-bold text-gray-700">
                        Redirect domains
                      </div>
                      {names.length === 0 ? (
                        <p className="mt-2 text-sm text-gray-500">None</p>
                      ) : (
                        <ul className="mt-2 space-y-1">
                          {names.map((name) => (
                            <li
                              key={name}
                              className="flex items-center justify-between gap-2 rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-900"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="truncate">{name}</div>
                                {present.includes(name) &&
                                  promoteReadiness(state, name) ===
                                    'proxied' && (
                                    <div className="text-xs text-gray-500">
                                      behind a proxy: set it to DNS only to make
                                      it the site's domain
                                    </div>
                                  )}
                              </div>
                              {present.includes(name) &&
                                promoteReadiness(state, name) === 'ready' && (
                                  <button
                                    type="button"
                                    disabled={change.changed}
                                    title={
                                      change.changed
                                        ? 'Apply or undo the change of the list first.'
                                        : undefined
                                    }
                                    onClick={() => {
                                      setPromoteName(name);
                                      setPromoteTyped('');
                                      setError('');
                                      setStep('promote');
                                    }}
                                    className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-50"
                                  >
                                    Make this the site's domain
                                  </button>
                                )}
                              <button
                                type="button"
                                disabled={name === state.firstAddress}
                                title={
                                  name === state.firstAddress
                                    ? 'Your first address always redirects to your domain.'
                                    : undefined
                                }
                                onClick={() =>
                                  setNames(names.filter((n) => n !== name))
                                }
                                className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-50"
                              >
                                Remove
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <label
                        htmlFor="domains-add"
                        className="block text-sm font-bold text-gray-700"
                      >
                        Add a name
                      </label>
                      <div className="mt-2 flex items-center gap-2">
                        <input
                          id="domains-add"
                          type="text"
                          value={typed}
                          placeholder="example.org"
                          onChange={(e) => {
                            setTyped(e.target.value);
                            setTypedFault('');
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') addName();
                          }}
                          className="block w-full rounded-md border-0 px-3 py-1.5 text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-cyan-600 md:text-sm md:leading-6"
                        />
                        <button
                          type="button"
                          onClick={addName}
                          className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-50"
                        >
                          Add
                        </button>
                      </div>
                      {typedFault && (
                        <p className="mt-2 text-sm text-rose-700">
                          {typedFault}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={!change.changed}
                      onClick={() =>
                        change.added.length > 0 ? toDns() : setStep('confirm')
                      }
                      className="rounded-md bg-myblue px-3 py-1.5 text-sm font-bold text-white shadow-sm hover:bg-myorange disabled:opacity-50"
                    >
                      Next
                    </button>
                  </>
                )}

                {step === 'dns' && (
                  <>
                    <Dialog.Description className="text-sm text-gray-600">
                      Create these records where each name's DNS is kept. A name
                      must be "DNS only" while it is added; you can put it
                      behind a proxy afterwards.
                    </Dialog.Description>
                    {cards.map((card) => (
                      <DnsCardView
                        key={card.name}
                        card={card}
                        busy={looking}
                        onCheck={() => void look([card.name])}
                      />
                    ))}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setStep('names')}
                        className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-50"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        disabled={!allReady}
                        onClick={() => setStep('confirm')}
                        className="rounded-md bg-myblue px-3 py-1.5 text-sm font-bold text-white shadow-sm hover:bg-myorange disabled:opacity-50"
                      >
                        Next
                      </button>
                    </div>
                  </>
                )}

                {step === 'confirm' && (
                  <>
                    <ul className="space-y-1 text-sm text-gray-900">
                      {changeSummary(state, names).map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setStep(change.added.length > 0 ? 'dns' : 'names')
                        }
                        className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-50"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        onClick={() => void apply()}
                        className="rounded-md bg-myblue px-3 py-1.5 text-sm font-bold text-white shadow-sm hover:bg-myorange disabled:opacity-50"
                      >
                        Apply
                      </button>
                    </div>
                  </>
                )}

                {step === 'promote' && (
                  <>
                    <Dialog.Description className="text-sm text-gray-600">
                      Your site moves from {state.domain} to {promoteName}. Read
                      what that changes before you say yes.
                    </Dialog.Description>
                    <ul className="space-y-1 text-sm text-gray-900">
                      {promoteSummary(state, promoteName).map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                    <div>
                      <label
                        htmlFor="domains-promote"
                        className="block text-sm font-bold text-gray-700"
                      >
                        Type {promoteName} to go on
                      </label>
                      <input
                        id="domains-promote"
                        type="text"
                        value={promoteTyped}
                        onChange={(e) => setPromoteTyped(e.target.value)}
                        className="mt-2 block w-full rounded-md border-0 px-3 py-1.5 text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-cyan-600 md:text-sm md:leading-6"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      {!state.needsStarter && (
                        <button
                          type="button"
                          onClick={() => {
                            setPromoteName('');
                            setStep('names');
                          }}
                          className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-50"
                        >
                          Back
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={cleanName(promoteTyped) !== promoteName}
                        onClick={() => void promote()}
                        className="rounded-md bg-myblue px-3 py-1.5 text-sm font-bold text-white shadow-sm hover:bg-myorange disabled:opacity-50"
                      >
                        Promote
                      </button>
                    </div>
                  </>
                )}

                {(step === 'working' || step === 'done') && (
                  <>
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-gray-900">
                        <span className="font-bold">{jobPhaseLabel(job)}</span>
                      </p>
                      {step === 'working' && (
                        <span className="font-mono text-sm text-black text-opacity-60">
                          {mm}:{ss}
                        </span>
                      )}
                    </div>
                    {step === 'working' && (
                      <p className="text-sm text-gray-600">
                        You can close this. The work goes on, and opening Manage
                        domains again shows it.
                      </p>
                    )}
                    {step === 'working' && isPromote && lost >= LOST_AFTER && (
                      <div className="border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">
                        <p>
                          This page no longer hears from the server. That is
                          what happens when the site moves to its new domain.
                          Open it there and sign in again:
                        </p>
                        <p className="mt-2">
                          <a
                            href={`https://${promoting}/storykeep/advanced`}
                            className="font-bold underline"
                          >
                            {promoting}
                          </a>
                        </p>
                        <p className="mt-2">
                          If the change did not work, the site is back under{' '}
                          {state.domain}, and this page will say why.
                        </p>
                      </div>
                    )}
                    {step === 'done' &&
                      job?.status === 'succeeded' &&
                      isPromote && (
                        <div className="border border-green-300 bg-green-50 p-2 text-sm text-green-900">
                          <p>
                            Your site is now at {promoting}. {state.domain}{' '}
                            redirects to it. Sign in again there:
                          </p>
                          <p className="mt-2">
                            <a
                              href={`https://${promoting}/storykeep/advanced`}
                              className="font-bold underline"
                            >
                              {promoting}
                            </a>
                          </p>
                        </div>
                      )}
                    {step === 'done' &&
                      job?.status === 'succeeded' &&
                      !isPromote && (
                        <div className="border border-green-300 bg-green-50 p-2 text-sm text-green-900">
                          <p>
                            {names.length === 0
                              ? `${state.domain} has no redirect domains now.`
                              : 'Each of these now sends its visitors to your site. Try them:'}
                          </p>
                          <ul className="mt-2 space-y-1">
                            {names.map((name) => (
                              <li key={name}>
                                <a
                                  href={`https://${name}/`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-bold underline"
                                >
                                  {name}
                                </a>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    {step === 'done' && job?.status === 'failed' && (
                      <div className="border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">
                        <p>{job.message || 'The change failed.'}</p>
                        <p className="mt-2">Your site is as it was.</p>
                      </div>
                    )}
                    {job?.logTail && (
                      <pre className="max-h-64 overflow-auto bg-black bg-opacity-5 p-2 text-xs">
                        {job.logTail}
                      </pre>
                    )}
                  </>
                )}
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

function RowView({ row, name }: { row: DnsRow; name: string }) {
  const [copied, setCopied] = useState(false);
  const good = row.status === 'found' || row.status === 'set';
  return (
    <div className="flex items-center justify-between gap-2 text-sm text-gray-900">
      <div className="min-w-0 flex-1">
        <span className="font-bold">{row.type}</span>{' '}
        <span className="font-mono text-xs">
          {row.host === '@' ? name : `${row.host}.${name}`}
        </span>
        <div className="truncate font-mono text-xs text-gray-600">
          {row.value}
        </div>
        {row.foundInstead && (
          <div className="truncate text-xs text-rose-700">
            Now: {row.foundInstead}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(row.value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        }}
        className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-50"
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
      <span
        className={
          good
            ? 'text-xs font-bold text-green-900'
            : 'text-xs font-bold text-gray-500'
        }
      >
        {row.status}
      </span>
    </div>
  );
}

function DnsCardView({
  card,
  busy,
  onCheck,
}: {
  card: DnsCard;
  busy: boolean;
  onCheck: () => void;
}) {
  return (
    <div className="space-y-4 rounded-md border border-gray-200 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="truncate text-base font-bold text-gray-900">
          {card.name}
        </div>
        <span
          className={
            card.ready
              ? 'text-xs font-bold text-green-900'
              : 'text-xs font-bold text-gray-500'
          }
        >
          {card.fault
            ? 'cannot be added'
            : card.ready
              ? 'ready'
              : card.missing > 0
                ? `needs ${card.missing} record${card.missing === 1 ? '' : 's'}`
                : 'checking'}
        </span>
      </div>

      {card.fault ? (
        <p className="text-sm text-rose-700">{card.fault}</p>
      ) : (
        <>
          <div className="space-y-1">
            <div className="text-sm font-bold text-gray-700">
              For the certificate
            </div>
            {card.certificateKind === 'managed' && (
              <p className="text-sm text-gray-600">
                This server manages this name's DNS: the certificate needs
                nothing from you.
              </p>
            )}
            {card.certificateKind === 'checking' && (
              <p className="text-sm text-gray-600">
                Checking whether this server manages this name's DNS…
              </p>
            )}
            {card.certificateKind === 'waiting' && (
              <p className="text-sm text-gray-600">
                Waiting for another job of this server to finish before this can
                be checked. The address records below are checked already.
              </p>
            )}
            {card.certificateKind === 'none' && (
              <p className="text-sm text-rose-700">
                {card.certificateWhy ||
                  "This server does not manage this name's DNS and has no challenge domain to answer for it."}{' '}
                Whoever runs this server has to set one before this name can be
                added.
              </p>
            )}
            {card.certificateKind === 'record' && card.certificate && (
              <>
                <RowView row={card.certificate} name={card.name} />
                <p className="text-xs text-gray-500">
                  Lets this server renew the certificate by itself. Add it once
                  and leave it. At Cloudflare, set it to "DNS only".
                </p>
              </>
            )}
          </div>

          <div className="space-y-1">
            <div className="text-sm font-bold text-gray-700">
              To send visitors to this server
            </div>
            {card.addresses.map((row) => (
              <RowView
                key={`${row.type}-${row.host}-${row.value}`}
                row={row}
                name={card.name}
              />
            ))}
          </div>

          {card.optional.length > 0 && (
            <div className="space-y-1">
              <div className="text-sm font-bold text-gray-700">
                Optional, to redirect these too
              </div>
              {card.optional.map((row) => (
                <RowView
                  key={`${row.type}-${row.host}-${row.value}`}
                  row={row}
                  name={card.name}
                />
              ))}
              <p className="text-xs text-gray-500">
                * makes every other subdomain of the name redirect as well.
              </p>
            </div>
          )}
        </>
      )}

      <button
        type="button"
        disabled={busy}
        onClick={onCheck}
        className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-50"
      >
        Check again
      </button>
    </div>
  );
}
