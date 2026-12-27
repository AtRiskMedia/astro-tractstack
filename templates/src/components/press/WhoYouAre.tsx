import { useEffect, useState } from 'react';
import { press, PressError } from '@/utils/press/api';
import type { PressView, PressVisitor } from '@/utils/press/api';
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

const MOST = 4;

interface WhoYouAreProps {
  view: PressView;
  // Something was changed: look at the build again.
  onChanged: () => void;
  // Opened by "Tell us who comes".
  open?: boolean;
}

// "Here's who we think you are": what was read, to put right. Nothing waits for it.
export default function WhoYouAre({
  view,
  onChanged,
  open = false,
}: WhoYouAreProps) {
  const read = view.card!;
  const [name, setName] = useState(read.name);
  const [oneLine, setOneLine] = useState(read.oneLine);
  const [language, setLanguage] = useState(read.language.slice(0, 2));
  const [kinds, setKinds] = useState<PressVisitor[]>(read.visitors);
  const [touched, setTouched] = useState(false);
  const [adding, setAdding] = useState(open && read.visitors.length < MOST);
  const [added, setAdded] = useState({ name: '', line: '' });
  const [busy, setBusy] = useState('');
  const [said, setSaid] = useState('');
  const [error, setError] = useState('');

  // What the loop finds later is shown, unless the author is changing it.
  const found = JSON.stringify(read.visitors);
  useEffect(() => {
    if (!touched) setKinds(read.visitors);
  }, [found]);
  useEffect(() => {
    if (open && kinds.length < MOST) setAdding(true);
  }, [open]);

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

  const saveKinds = async (next: PressVisitor[]) => {
    const saved = await save(
      'who',
      {
        visitors: next.map(({ key, name, line }) => ({
          key,
          name: name.trim(),
          line,
        })),
      },
      read.language.startsWith('en')
        ? 'Saved. The rest of your page stays as it is.'
        : 'Saved.'
    );
    setTouched(!saved);
    return saved;
  };

  const changed =
    name.trim() !== read.name ||
    oneLine.trim() !== read.oneLine ||
    language !== read.language.slice(0, 2);
  const kindsChanged = JSON.stringify(kinds) !== found;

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

      <fieldset className="mt-6 border-t border-gray-200 pt-4">
        <legend className="sr-only">Who comes to you</legend>
        <h3 className="text-base font-bold text-gray-900">Who comes to you</h3>
        <p className="mt-1 text-sm text-gray-600">
          {kinds.length > 0
            ? 'People who come for different reasons. You know them better than we do.'
            : 'You know your visitors better than we do. Name two kinds who come for different reasons, and your page can speak to each.'}
        </p>
        <ul className="mt-3 space-y-2">
          {kinds.map((kind, index) => (
            <li key={kind.key || index} className="flex items-center gap-3">
              <input
                aria-label={`Kind of visitor ${index + 1}`}
                value={kind.name}
                maxLength={80}
                onChange={(event) => {
                  setTouched(true);
                  setKinds(
                    kinds.map((item, at) =>
                      at === index
                        ? { ...item, name: event.target.value }
                        : item
                    )
                  );
                }}
                className={`${field} mt-0 flex-1`}
              />
              <button
                type="button"
                className="text-sm text-gray-600 underline hover:text-gray-900"
                aria-label={`Remove ${kind.name}`}
                onClick={() => {
                  setTouched(true);
                  setKinds(kinds.filter((_, at) => at !== index));
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        {kindsChanged && touched && (
          <button
            type="button"
            className={`mt-3 ${quiet}`}
            disabled={busy !== '' || kinds.some((kind) => !kind.name.trim())}
            onClick={() => void saveKinds(kinds)}
          >
            {busy === 'who' ? 'Saving…' : 'Save who comes'}
          </button>
        )}
        {adding && kinds.length < MOST ? (
          <div className="mt-3 rounded-md border border-gray-200 p-3">
            <label htmlFor="who-add-name" className={label}>
              Who are they?
            </label>
            <input
              id="who-add-name"
              value={added.name}
              maxLength={80}
              placeholder="I run a bike shop"
              onChange={(event) =>
                setAdded({ ...added, name: event.target.value })
              }
              className={field}
            />
            <label htmlFor="who-add-line" className={`mt-3 ${label}`}>
              What would you tell them?
            </label>
            <textarea
              id="who-add-line"
              rows={2}
              value={added.line}
              maxLength={300}
              placeholder="We true wheels for other shops, back within two days."
              onChange={(event) =>
                setAdded({ ...added, line: event.target.value })
              }
              className={field}
            />
            <div className="mt-3 flex items-center gap-4">
              <button
                type="button"
                className={quiet}
                disabled={
                  busy !== '' || !added.name.trim() || !added.line.trim()
                }
                onClick={() => {
                  const next: PressVisitor[] = [
                    ...kinds,
                    {
                      key: '',
                      name: added.name.trim(),
                      line: added.line.trim(),
                      by: 'author',
                    },
                  ];
                  void saveKinds(next).then((saved) => {
                    if (!saved) return;
                    setAdded({ name: '', line: '' });
                    setAdding(false);
                  });
                }}
              >
                {busy === 'who' ? 'Saving…' : 'Add them'}
              </button>
              <button
                type="button"
                className={textLink}
                onClick={() => setAdding(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          kinds.length < MOST && (
            <button
              type="button"
              className={`mt-3 ${textLink}`}
              onClick={() => setAdding(true)}
            >
              Add someone
            </button>
          )
        )}
        {!read.language.startsWith('en') && (
          <p className="mt-3 text-sm text-gray-600">
            Magic paths are in English for now.
          </p>
        )}
      </fieldset>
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
