import { useState } from 'react';
import { press, PressError } from '@/utils/press/api';
import type { PressView } from '@/utils/press/api';
import { pressWords } from '@/utils/press/words';
import { card, field, label, quiet, textLink } from './styles';

const LANGUAGES = [
  ['en', 'English'],
  ['fr', 'French'],
  ['es', 'Spanish'],
  ['de', 'German'],
  ['it', 'Italian'],
  ['pt', 'Portuguese'],
  ['nl', 'Dutch'],
];

interface WhoYouAreProps {
  view: PressView;
  // Something was changed: look at the build again.
  onChanged: () => void;
}

// "Here's who we think you are": what was read, to put right. Nothing waits for it.
export default function WhoYouAre({ view, onChanged }: WhoYouAreProps) {
  const read = view.card!;
  const [name, setName] = useState(read.name);
  const [oneLine, setOneLine] = useState(read.oneLine);
  const [language, setLanguage] = useState(read.language.slice(0, 2));
  const [busy, setBusy] = useState('');
  const [said, setSaid] = useState('');
  const [error, setError] = useState('');

  const save = async (what: string, change: unknown, done: string) => {
    setBusy(what);
    setError('');
    setSaid('');
    try {
      await press('understanding', { id: view.id }, change);
      setSaid(done);
      onChanged();
      return true;
    } catch (err) {
      setError(
        err instanceof PressError
          ? pressWords(err.code, err.resets)
          : 'Not saved. Try again.'
      );
      return false;
    } finally {
      setBusy('');
    }
  };

  const changed =
    name.trim() !== read.name ||
    oneLine.trim() !== read.oneLine ||
    language !== read.language.slice(0, 2);

  return (
    <section className={card} aria-labelledby="who-you-are">
      <h2 id="who-you-are" className="text-xl font-bold text-gray-900">
        Here's who we think you are
      </h2>
      <p className="mt-1 text-sm text-gray-600">
        Put right whatever is wrong. Nothing waits for you.
      </p>

      <div className="mt-4 space-y-4">
        <div>
          <label htmlFor="who-name" className={label}>
            Name
          </label>
          <input
            id="who-name"
            value={name}
            maxLength={120}
            onChange={(event) => setName(event.target.value)}
            className={field}
          />
        </div>
        <div>
          <label htmlFor="who-line" className={label}>
            In one line
          </label>
          <textarea
            id="who-line"
            rows={3}
            value={oneLine}
            maxLength={400}
            onChange={(event) => setOneLine(event.target.value)}
            className={field}
          />
        </div>
        <div>
          <label htmlFor="who-language" className={label}>
            Your pages are in
          </label>
          <select
            id="who-language"
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            className={field}
          >
            {LANGUAGES.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </div>
        {changed && (
          <button
            type="button"
            className={quiet}
            disabled={busy !== '' || !name.trim() || !oneLine.trim()}
            onClick={() =>
              void save(
                'card',
                {
                  name: name.trim(),
                  oneLine: oneLine.trim(),
                  ...(language !== read.language.slice(0, 2) && { language }),
                },
                'Saved.'
              )
            }
          >
            {busy === 'card' ? 'Saving…' : 'Save'}
          </button>
        )}
        {view.stale && (
          <div className="rounded-md bg-cyan-50 p-3 text-sm text-gray-800">
            <p>Your pages were planned before you changed this.</p>
            <button
              type="button"
              className={`mt-2 ${textLink}`}
              onClick={() => {
                void press('retry', { id: view.id }, { again: 'plan' }).then(
                  onChanged
                );
              }}
            >
              Write the pages again from this
            </button>
          </div>
        )}
      </div>

      <p className="mt-3 text-sm font-bold text-green-700" role="status">
        {said}
      </p>
      {error && (
        <p className="mt-1 text-sm font-bold text-red-600" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
