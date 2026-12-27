import { useState } from 'react';
import {
  INCLUDED_SERVICE,
  TEXT_SERVICES,
  accountName,
  dollars,
  type TextServiceId,
} from '@/constants/textServices';
import { saveAdvancedConfig } from '@/utils/api/advancedConfig';
import HostedPoints from './HostedPoints';
import type {
  AdvancedConfigUpdateRequest,
  HostedState,
} from '@/types/tractstack';

interface TextServiceFormProps {
  tenantId: string;
  isMain: boolean;
  // The services that can be used here, and the one in use.
  saved?: TextServiceId[];
  using?: string;
  spend?: { vendor: string; calls: number; cost: number }[];
  // How a hosted site stands, when it is known.
  points?: HostedState;
  // Called once a change is stored.
  onSaved: () => void;
}

// Which service writes designs and copy, and its key. Each change is saved at once: a
// key is checked with its service first.
export default function TextServiceForm({
  tenantId,
  isMain,
  saved = [],
  using = '',
  spend = [],
  points,
  onSaved,
}: TextServiceFormProps) {
  const hosted = saved.includes('included');
  const offered = [...(hosted ? [INCLUDED_SERVICE] : []), ...TEXT_SERVICES];
  const [chosen, setChosen] = useState<TextServiceId>(
    offered.find((service) => service.id === using)?.id || 'claude'
  );
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Undefined for the points, which have no key.
  const service = TEXT_SERVICES.find((one) => one.id === chosen);
  const hasKey = saved.includes(chosen);

  if (!isMain) {
    return (
      <div>
        <p className="text-gray-700">
          The site's main admin can choose this, in Advanced.
        </p>
        {using === 'included' && points && (
          <HostedPoints state={points} tenantId={tenantId} isMain={false} />
        )}
      </div>
    );
  }

  const send = async (request: AdvancedConfigUpdateRequest) => {
    setBusy(true);
    setError('');
    try {
      await saveAdvancedConfig(tenantId, request);
      setKey('');
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Not saved. Try again.');
    }
    setBusy(false);
  };

  return (
    <div>
      <fieldset>
        <legend className="sr-only">Which service writes</legend>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {offered.map((one) => (
            <label
              key={one.id}
              className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${
                chosen === one.id
                  ? 'border-cyan-600 bg-cyan-50'
                  : 'border-gray-300 bg-white hover:bg-gray-50'
              }`}
            >
              <input
                type="radio"
                name="text-service"
                value={one.id}
                checked={chosen === one.id}
                disabled={busy}
                onChange={() => {
                  setChosen(one.id);
                  setKey('');
                  setError('');
                }}
                className="mt-1"
              />
              <span>
                <span className="block text-sm font-bold text-gray-900">
                  {one.name}
                  {using === one.id ? (
                    <span className="ml-2 text-xs text-green-800">In use</span>
                  ) : (
                    one.id !== 'included' &&
                    saved.includes(one.id) && (
                      <span className="ml-2 text-xs text-gray-600">
                        Key saved
                      </span>
                    )
                  )}
                </span>
                <span className="block text-sm text-gray-600">{one.about}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {hasKey && using !== chosen && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void send({ TEXT_SERVICE: chosen })}
          className="mt-4 rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white hover:bg-cyan-700 disabled:opacity-50"
        >
          {service ? `Use ${service.name}` : 'Use the points of my plan'}
        </button>
      )}

      {!service && points && (
        <HostedPoints state={points} tenantId={tenantId} isMain />
      )}

      {service && (
        <form
          className="mt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void send({ [service.field]: key.trim(), TEXT_SERVICE: chosen });
          }}
        >
          {!hasKey && (
            <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-gray-700">
              <li>
                <a
                  href={service.keys}
                  target="_blank"
                  rel="noopener"
                  className="underline"
                >
                  {service.keysLabel}
                </a>
                , and sign up if you have no account.
              </li>
              <li>
                {service.first} A first draft of a whole site usually costs less
                than a dollar.
              </li>
              <li>Create a key, and paste it here.</li>
            </ol>
          )}
          {service.note && (
            <p className="mb-4 text-sm text-gray-600">{service.note}</p>
          )}
          <label
            htmlFor="text-service-key"
            className="block text-sm font-bold text-gray-700"
          >
            {hasKey
              ? `A new ${accountName(chosen)} key`
              : `${accountName(chosen)} key`}
          </label>
          <input
            id="text-service-key"
            type="password"
            autoComplete="off"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder={hasKey ? '••••••••••••••••' : ''}
            className="mt-1 block w-full rounded-md border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300"
          />
          {error && (
            <p className="mt-2 text-sm font-bold text-red-600" role="alert">
              {error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <button
              type="submit"
              disabled={busy || !key.trim()}
              className="rounded-md bg-cyan-600 px-5 py-2.5 text-base font-bold text-white hover:bg-cyan-700 disabled:opacity-50"
            >
              {busy ? 'Checking it…' : 'Save the key'}
            </button>
            {hasKey && service.remove && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(`Remove the ${accountName(chosen)} key?`)
                  ) {
                    void send({ [service.remove!]: true });
                  }
                }}
                className="text-sm font-bold text-red-700 underline hover:text-red-900 disabled:opacity-50"
              >
                Remove key
              </button>
            )}
          </div>
        </form>
      )}

      {spend.length > 0 && (
        <p className="mt-4 text-sm text-gray-700">
          This month, about{' '}
          {spend
            .map(
              (one) => `${dollars(one.cost)} with ${accountName(one.vendor)}`
            )
            .join(', ')}
          . Your account there has the exact amount.
        </p>
      )}
    </div>
  );
}
