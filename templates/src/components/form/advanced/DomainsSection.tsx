import { useCallback, useEffect, useState } from 'react';
import { declineWantedDomain, getDomainsState } from '@/utils/api/domains';
import { certificateLastDay } from '@/utils/domainNames';
import { STARTER_PRICE } from '@/utils/hosted';
import DomainsWizard from './DomainsWizard';
import type { DomainsState } from '@/types/tractstack';

interface DomainsSectionProps {
  isMain: boolean;
}

// The site's domain and its redirect domains, for the site's main admin. A site has one
// domain, where its pages answer, and any number of redirect domains, which only send
// the visitor to the domain. On a multi-tenant install every tenant's main admin sees
// this for their own tenant, and nothing of anyone else's: the server decides whose
// names they are from who is signed in. Nobody else sees the section, and on an install
// where nothing could act on it (a developer copy) the server offers no state and it is
// not shown at all.
export default function DomainsSection({ isMain }: DomainsSectionProps) {
  const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
  const allowed = isMain;
  const [state, setState] = useState<DomainsState | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [forWanted, setForWanted] = useState(false);
  // Setup Progress links here with ?domains: the wizard then opens at once, for the
  // domain named when the site was ordered.
  const [openAtOnce, setOpenAtOnce] = useState(() =>
    new URLSearchParams(window.location.search).has('domains')
  );

  const load = useCallback(async () => {
    if (!allowed) return;
    setState(await getDomainsState(tenantId));
  }, [allowed, tenantId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (openAtOnce && state) {
      setOpenAtOnce(false);
      if (state.needsStarter) return;
      setForWanted(true);
      setWizardOpen(true);
    }
  }, [openAtOnce, state]);

  if (!allowed || !state) {
    return null;
  }

  const lastDay = certificateLastDay(state.certificate?.notAfter);

  return (
    <div className="bg-white shadow md:rounded-lg">
      <div className="px-4 py-5 md:p-6">
        <h3 className="text-base font-bold leading-6 text-gray-900">Domains</h3>
        <div className="mt-2 max-w-xl text-sm text-gray-500">
          <p>
            Your site answers at its domain. A redirect domain is another name
            that sends its visitors there.
          </p>
        </div>

        <dl className="mt-4 space-y-4 text-sm">
          <div>
            <dt className="font-bold text-gray-700">Domain</dt>
            <dd className="mt-1 text-gray-900">{state.domain}</dd>
          </div>
          <div>
            <dt className="font-bold text-gray-700">Redirect domains</dt>
            <dd className="mt-1 text-gray-900">
              {state.redirectDomains.length === 0 ? (
                <span className="text-gray-500">None</span>
              ) : (
                <ul className="space-y-1">
                  {state.redirectDomains.map((redirect) => (
                    <li key={redirect.name}>
                      {redirect.name}
                      <span className="ml-2 text-xs text-gray-500">
                        {redirect.name === state.firstAddress
                          ? 'your first address'
                          : redirect.pointsHere
                            ? 'points here'
                            : 'behind a proxy'}
                        {redirect.answers === 'yes'
                          ? ', redirects'
                          : redirect.answers === 'no'
                            ? `, does not redirect (${redirect.detail || 'no answer'})`
                            : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
          {lastDay && (
            <div>
              <dt className="font-bold text-gray-700">Certificate</dt>
              <dd className="mt-1 text-gray-900">Valid until {lastDay.day}</dd>
            </div>
          )}
        </dl>

        {lastDay?.close && (
          <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            {lastDay.daysLeft < 0
              ? 'The certificate has expired.'
              : `The certificate has ${lastDay.daysLeft} days left and has not renewed.`}{' '}
            It should have renewed by itself a month before its last day. Ask
            whoever runs this server to look.
          </div>
        )}

        {state.wantedDomain && !state.needsStarter && (
          <div className="mt-4 rounded-md border border-gray-200 p-4 text-sm text-gray-900">
            <p>
              You asked for{' '}
              <span className="font-bold">{state.wantedDomain}</span> when you
              ordered.{' '}
              {state.wantedState === 'added'
                ? 'It redirects to your site already, and can be made your domain.'
                : 'It is not pointed at your site yet.'}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setForWanted(true);
                  setWizardOpen(true);
                }}
                className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-50"
              >
                Set it up
              </button>
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    await declineWantedDomain(tenantId);
                    void load();
                  })();
                }}
                className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-50"
              >
                I don't want it
              </button>
            </div>
          </div>
        )}

        {state.needsStarter && (
          <p className="mt-4 text-sm text-gray-900">
            Your own domain comes with Starter, {STARTER_PRICE}.
          </p>
        )}

        {(!state.needsStarter ||
          (state.firstAddress && state.firstAddress !== state.domain)) && (
          <div className="mt-5">
            <button
              type="button"
              onClick={() => {
                setForWanted(false);
                setWizardOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded bg-cyan-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-cyan-700 disabled:opacity-50"
            >
              {state.needsStarter
                ? `Go back to ${state.firstAddress}`
                : 'Manage domains'}
            </button>
          </div>
        )}
      </div>

      {wizardOpen && (
        <DomainsWizard
          tenantId={tenantId}
          state={state}
          forWanted={forWanted}
          onClose={() => {
            setWizardOpen(false);
            void load();
          }}
        />
      )}
    </div>
  );
}
