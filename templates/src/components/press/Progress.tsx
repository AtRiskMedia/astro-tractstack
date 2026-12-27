import { useEffect, useRef, useState } from 'react';
import type { PressView } from '@/utils/press/api';
import { pathsWritten } from '@/utils/press/run';
import { card } from './styles';

export interface BuildStep {
  label: string;
  state: 'done' | 'running' | 'waiting';
}

// The steps of a draft, up to its cards and then after them, each as it stands. One that
// the draft can do without counts as done when it failed.
export function buildSteps(view: PressView): BuildStep[] {
  const one = (label: string, ...names: string[]): BuildStep => {
    const states = names.map((name) => view.steps[name]?.state);
    return {
      label,
      state: states.every((state) => state === 'done' || state === 'failed')
        ? 'done'
        : states.some(Boolean)
          ? 'running'
          : 'waiting',
    };
  };
  if (!view.built) {
    return [
      one('Reading what you have published', 'read'),
      one('Working out who you are', 'understand'),
      one('Looking for people, news and events', 'lists', 'more'),
      one('Finding the paths in it', 'who'),
      one('Dealing your cards', 'cards'),
    ];
  }
  const all = view.pages.flatMap((page) => page.panes);
  const written = all.filter((pane) => pane.has).length;
  const sections: BuildStep = {
    label:
      all.length > 0
        ? `Writing your sections: ${written} of ${all.length}`
        : 'Writing your sections',
    state:
      view.whole && written === all.length && all.length > 0
        ? 'done'
        : all.length > 0
          ? 'running'
          : 'waiting',
  };
  return [
    { label: 'Planning your pages', state: view.whole ? 'done' : 'running' },
    sections,
    ...(view.candidate
      ? [
          {
            label: 'Writing your magic paths',
            state: pathsWritten(view)
              ? ('done' as const)
              : view.steps.paths
                ? ('running' as const)
                : ('waiting' as const),
          },
        ]
      : []),
  ];
}

// After this many seconds with nothing new, the screen says that it is still at work.
const QUIET = 20;

// What a draft is doing, with a clock that moves, so that a slow step does not look like
// one that stopped.
export default function Progress({ view }: { view: PressView }) {
  const steps = buildSteps(view);
  const [now, setNow] = useState(() => Date.now());
  // When each step was first seen at work, and when anything last changed.
  const began = useRef<Record<string, number>>({});
  const changed = useRef({ version: view.version, at: Date.now() });
  if (changed.current.version !== view.version) {
    changed.current = { version: view.version, at: Date.now() };
  }
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const done = steps.filter((step) => step.state === 'done').length;
  return (
    <div className={`mb-6 ${card}`}>
      <div
        role="progressbar"
        aria-label="Your draft"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={done}
        style={{
          height: 8,
          borderRadius: 4,
          background: '#e5e7eb',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            // Never empty: something is under way from the start.
            width: `${Math.max(5, (done / steps.length) * 100)}%`,
            height: '100%',
            background: '#0891b2',
            transition: 'width 0.5s',
          }}
        />
      </div>
      <ul className="mt-4 space-y-2">
        {steps.map((step, index) => {
          // By its place: the words of one change as it goes.
          const key = `${view.built ? 'b' : 'a'}${index}`;
          if (step.state === 'running') began.current[key] ??= Date.now();
          const seconds = Math.max(
            0,
            Math.floor((now - (began.current[key] ?? now)) / 1000)
          );
          return (
            <li
              key={key}
              className={`flex items-center gap-3 ${
                step.state === 'running'
                  ? 'font-bold text-gray-900'
                  : step.state === 'done'
                    ? 'text-gray-700'
                    : 'text-gray-500'
              }`}
            >
              <span
                aria-hidden="true"
                className="flex h-5 w-5 flex-shrink-0 items-center justify-center"
              >
                {step.state === 'done' ? (
                  <span className="text-green-700">✓</span>
                ) : step.state === 'running' ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-cyan-600" />
                ) : (
                  <span className="h-2 w-2 rounded-full bg-gray-300" />
                )}
              </span>
              <span>
                {step.label}
                <span className="sr-only">
                  {step.state === 'done'
                    ? ', done'
                    : step.state === 'running'
                      ? ', under way'
                      : ', to come'}
                </span>
              </span>
              {step.state === 'running' && (
                <span
                  className="ml-auto text-sm font-normal text-gray-600"
                  aria-hidden="true"
                >
                  {seconds < 60
                    ? `${seconds} s`
                    : `${Math.floor(seconds / 60)} min ${seconds % 60} s`}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {now - changed.current.at > QUIET * 1000 && (
        <p className="mt-4 text-sm font-bold text-gray-900" role="status">
          Still working. The writing service is slow to answer, and we keep
          asking.
        </p>
      )}
      <p className="mt-4 text-sm text-gray-600">
        Your draft is kept, even if this page is closed.
      </p>
    </div>
  );
}
