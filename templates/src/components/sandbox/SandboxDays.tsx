import { useEffect, useState } from 'react';
import { TractStackAPI } from '@/utils/api';

interface Day {
  day: string;
  steps: Record<string, number>;
}

const STEPS: [string, string][] = [
  ['arrived', 'arrived'],
  ['go', 'pressed Go'],
  ['unread', 'could not be read'],
  ['dealt', 'dealt their cards'],
  ['build', 'pressed Build'],
  ['ready', 'drafts ready'],
  ['candidate', 'candidates for magic paths'],
  ['pressed', 'pressed a path'],
  ['who', 'looked at their paths'],
  ['changed', 'sections changed'],
  ['keep', 'opened Keep this'],
  ['downloaded', 'downloaded'],
  ['hand', 'asked for a hand'],
  ['hosting', 'chose hosting'],
  ['limit', 'turned away by a limit'],
];

const UNREAD: [string, string][] = [
  ['unread:unreachable', 'no answer'],
  ['unread:refused', 'turned us away'],
  ['unread:empty', 'too little to read'],
  ['unread:address', 'not an address'],
  ['unread:other', 'other'],
];

// The counts of some days as one. A step with kinds of its own is their sum.
export function added(days: Day[]): Record<string, number> {
  const sum: Record<string, number> = {};
  for (const { steps } of days) {
    for (const [step, number] of Object.entries(steps)) {
      sum[step] = (sum[step] || 0) + number;
      const [kind, ...rest] = step.split(':');
      if (rest.length > 0) sum[kind] = (sum[kind] || 0) + number;
    }
  }
  return sum;
}

// Where the sandbox's visitors stop, for the site's admins. Numbers and nothing else:
// nothing about who came is kept.
export default function SandboxDays() {
  const [answer, setAnswer] = useState<{ on: boolean; days: Day[] } | null>(
    null
  );
  const [span, setSpan] = useState<1 | 7 | 28>(7);
  useEffect(() => {
    new TractStackAPI(window.TRACTSTACK_CONFIG?.tenantId || 'default')
      .get<{ on: boolean; days: Day[] }>('/api/v1/sandbox/days?days=28')
      .then((response) => response.success && setAnswer(response.data || null))
      .catch(() => {});
  }, []);
  if (!answer?.on) return null;
  const first = new Date(Date.now() - span * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const sum = added(answer.days.filter((day) => day.day > first));
  const unread = UNREAD.filter(([step]) => sum[step]);
  return (
    <section
      aria-labelledby="sandbox-days"
      className="mt-8 rounded-lg border border-gray-200 bg-white p-4 shadow-sm md:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="sandbox-days" className="text-lg font-bold text-gray-900">
          Your sandbox
        </h2>
        <div role="group" aria-label="How far back" className="flex gap-2">
          {(
            [
              [1, 'Today'],
              [7, '7 days'],
              [28, '28 days'],
            ] as const
          ).map(([days, name]) => (
            <button
              key={days}
              type="button"
              aria-pressed={span === days}
              onClick={() => setSpan(days)}
              className={`rounded-full px-3 py-1 text-sm font-bold ring-1 ring-inset ring-gray-300 ${span === days ? 'bg-cyan-700 text-white' : 'bg-white text-cyan-700 hover:bg-gray-50'}`}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {STEPS.map(([step, name]) => (
          <div key={step} className="rounded-md bg-gray-50 p-3">
            <dd className="text-2xl font-bold text-gray-900">
              {sum[step] || 0}
            </dd>
            <dt className="text-sm text-gray-600">{name}</dt>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-gray-600">
        {sum.who > 0 &&
          `Looked at their paths: ${sum['who:yes'] || 0} kept two or more, ${sum['who:no'] || 0} did not. `}
        {unread.length > 0 &&
          `Not read: ${unread.map(([step, name]) => `${name} ${sum[step]}`).join(', ')}. `}
        It cost ${((sum.cost || 0) / 1e6).toFixed(2)} to make these drafts.
        Nothing about who came is kept.
      </p>
    </section>
  );
}
