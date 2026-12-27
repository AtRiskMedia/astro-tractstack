import { useEffect, useState } from 'react';
import { navigate } from 'astro:transitions/client';
import { press } from '@/utils/press/api';
import {
  QUESTION_KINDS,
  WEBSITE_KIND,
  keepStoryKinds,
  storyKindsAnswer,
} from '@/utils/setupSteps';

// The first screen of a new site: what kind of story it keeps. The answer waits in this
// browser until "Make it yours" saves it with the rest.
export default function FirstRun() {
  const [kinds, setKinds] = useState<string[]>(
    () => storyKindsAnswer() || [WEBSITE_KIND.id]
  );
  // Someone who has answered, or has a draft, comes back to where they were.
  const [looking, setLooking] = useState(true);
  useEffect(() => {
    if (storyKindsAnswer()) {
      void navigate('/storykeep/start', { history: 'replace' });
      return;
    }
    press('current')
      .then((answer) => {
        if (answer.id || answer.saved) {
          void navigate('/storykeep/start', { history: 'replace' });
        } else {
          setLooking(false);
        }
      })
      .catch(() => setLooking(false));
  }, []);
  const card =
    'mx-auto max-w-2xl rounded-lg border border-gray-200 bg-white p-6 shadow-sm md:p-8';
  const button =
    'rounded-md bg-cyan-600 px-5 py-2.5 text-base font-bold text-white hover:bg-cyan-700 disabled:opacity-50';

  if (looking) return <p className={card}>Loading…</p>;
  return (
    <form
      className={card}
      onSubmit={(event) => {
        event.preventDefault();
        keepStoryKinds(kinds);
        navigate('/storykeep/start');
      }}
    >
      <h1
        id="story-kinds"
        className="text-2xl font-bold text-gray-900 md:text-3xl"
      >
        What kind of story are you keeping?
      </h1>
      <p className="mt-2 text-gray-600">
        Pick any that fit. You can change this later.
      </p>
      <div
        role="group"
        aria-labelledby="story-kinds"
        className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2"
      >
        {QUESTION_KINDS.map((kind) => {
          const chosen = kinds.includes(kind.id);
          // Every site is a website.
          const fixed = kind.id === WEBSITE_KIND.id;
          return (
            <label
              key={kind.id}
              className={`flex items-start gap-3 rounded-lg border-2 p-4 ${
                fixed ? 'md:col-span-2' : 'cursor-pointer'
              } ${
                chosen
                  ? 'border-cyan-600 bg-cyan-50'
                  : 'border-gray-200 bg-white hover:border-gray-300'
              }`}
            >
              <input
                type="checkbox"
                checked={chosen}
                disabled={fixed}
                onChange={() =>
                  setKinds(
                    chosen
                      ? kinds.filter((id) => id !== kind.id)
                      : [...kinds, kind.id]
                  )
                }
                className="mt-1 h-5 w-5 flex-shrink-0 rounded border-gray-300 text-cyan-600 focus:ring-cyan-600"
              />
              <span>
                <span className="block text-lg font-bold text-gray-900">
                  {kind.label}
                </span>
                <span className="block text-sm text-gray-600">{kind.line}</span>
                <span className="mt-2 block text-xs text-gray-700">
                  <strong>Needs:</strong> {kind.needs.join(', ')}
                </span>
                {kind.optional.length > 0 && (
                  <span className="block text-xs text-gray-700">
                    <strong>Optional:</strong> {kind.optional.join(', ')}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
      <div className="mt-8">
        <button type="submit" className={button}>
          Continue
        </button>
      </div>
    </form>
  );
}
