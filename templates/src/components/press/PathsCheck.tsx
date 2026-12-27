import { useEffect, useState, type FormEvent } from 'react';
import { press, PressError } from '@/utils/press/api';
import type { PressVisitor, PressView } from '@/utils/press/api';
import { pressWords } from '@/utils/press/words';
import { card, field, label, primary, quiet } from './styles';

// The most paths there can be.
const MOST = 4;

interface PathsCheckProps {
  view: PressView;
  // Something was changed: look at the build again.
  onChanged: () => void;
  // Under another heading already.
  bare?: boolean;
}

const from = (address: string) => {
  // What the author added is read as a page of its own.
  if (address === 'owner') return 'what you told us';
  try {
    const url = new URL(address);
    return `${url.hostname.replace(/^www\./, '')}${url.pathname === '/' ? '' : url.pathname}`;
  } catch {
    return address;
  }
};

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function Found({ path }: { path: PressVisitor }) {
  const found = path.found || [];
  const items = path.items || [];
  if (found.length + items.length === 0) return null;
  return (
    <details className="mt-2 text-sm text-gray-700">
      <summary className="cursor-pointer font-bold text-cyan-700">
        What it is made of
      </summary>
      <ul className="mt-2 space-y-2">
        {found.map((said) => (
          <li key={said.words}>
            “{said.words}”{' '}
            <span className="text-gray-600">({from(said.from)})</span>
          </li>
        ))}
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </details>
  );
}

// The paths that were found in the content, for their author to look at. A new draft waits
// here. Nothing is asked for to fill a path: one is there, or it is not.
export default function PathsCheck({
  view,
  onChanged,
  bare = false,
}: PathsCheckProps) {
  const check = view.check!;
  const [on, setOn] = useState<string[]>(check.kept);
  const [asking, setAsking] = useState<'' | 'refine' | 'look'>('');
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState<'' | 'go' | 'search'>('');
  const [seconds, setSeconds] = useState(0);
  const [said, setSaid] = useState('');
  const [error, setError] = useState('');
  const where = view.source.kind === 'youtube' ? 'channel' : 'site';
  const paths = check.offered;

  // Those that were just found are on; what was on or off before stays as it was.
  const keys = paths.map((path) => path.key).join();
  const [known, setKnown] = useState(keys);
  useEffect(() => {
    if (keys === known) return;
    const before = known.split(',');
    setOn(
      paths
        .map((path) => path.key)
        .filter((key) => on.includes(key) || !before.includes(key))
    );
    setKnown(keys);
  }, [keys]);

  useEffect(() => {
    if (busy !== 'search') return;
    setSeconds(0);
    const timer = setInterval(() => setSeconds((was) => was + 1), 1000);
    return () => clearInterval(timer);
  }, [busy]);

  const ask = async (kind: 'go' | 'search', body: unknown) => {
    setBusy(kind);
    setError('');
    setSaid('');
    try {
      const answer = await press<{ found: number }>(
        'paths',
        { id: view.id },
        body
      );
      onChanged();
      return answer.found;
    } catch (err) {
      setError(
        err instanceof PressError
          ? pressWords(err.code, err.resets)
          : 'The server did not answer. Try again.'
      );
      return null;
    } finally {
      setBusy('');
    }
  };

  const search = async (event: FormEvent) => {
    event.preventDefault();
    if (!asking || !words.trim()) return;
    const found = await ask('search', { do: asking, words: words.trim() });
    if (found === null) return;
    if (found === 0) {
      setSaid(
        asking === 'look'
          ? 'We read it with the rest, and found no other path.'
          : 'We found nothing that way. Your paths are as they were.'
      );
      return;
    }
    setSaid(
      asking === 'look'
        ? found === 1
          ? 'We found one more.'
          : `We found ${found} more.`
        : 'This is what we found that way.'
    );
    setAsking('');
    setWords('');
  };

  const count = on.length;
  return (
    <section className={bare ? '' : card} aria-label="Your paths">
      {!bare && (
        <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">
          {paths.length === 0
            ? `We found no paths in your ${where}`
            : paths.length === 1
              ? `We found one path in your ${where}`
              : `We found these paths in your ${where}`}
        </h1>
      )}
      <p className={`text-gray-700 ${bare ? '' : 'mt-2'}`}>
        Your home page can ask visitors one question, and show each of them what
        is there for them.{' '}
        {paths.length === 0
          ? 'For that, there has to be enough on it for more than one kind of visitor.'
          : "Each path is made of what you've published, and nothing is added to it."}
      </p>

      {paths.length > 0 && (
        <ul className="mt-6 space-y-3">
          {paths.map((path) => (
            <li
              key={path.key}
              className={`rounded-lg border p-4 ${on.includes(path.key) ? 'border-cyan-600' : 'border-gray-300'}`}
            >
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={on.includes(path.key)}
                  disabled={busy !== ''}
                  onChange={(event) =>
                    setOn(
                      event.target.checked
                        ? [...on, path.key]
                        : on.filter((key) => key !== path.key)
                    )
                  }
                  className="mt-1 h-5 w-5 flex-shrink-0 rounded border-gray-300 text-cyan-600 focus:ring-cyan-600"
                />
                <span>
                  <span className="block text-lg font-bold text-gray-900">
                    {path.name}
                  </span>
                  {(path.what || path.came) && (
                    <span className="block text-gray-700">
                      {sentence(path.what || path.came || '')}
                    </span>
                  )}
                </span>
              </label>
              <div className="pl-7">
                <Found path={path} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {check.direction && (
        <p className="mt-4 text-sm text-gray-600">
          You asked for: “{check.direction}”
        </p>
      )}
      {paths.length > 0 && count < 2 && (
        <p className="mt-4 text-sm font-bold text-gray-900">
          A question needs two answers. With{' '}
          {count === 0 ? 'no paths' : 'one path'}, your pages are the same for
          everyone.
        </p>
      )}

      {asking && (
        <form
          onSubmit={(event) => void search(event)}
          className="mt-6 rounded-lg bg-gray-50 p-4"
        >
          <label htmlFor="paths-words" className={label}>
            {asking === 'refine'
              ? 'What should we look for, or give more weight?'
              : 'Who is missing, and what is there for them?'}
          </label>
          <textarea
            id="paths-words"
            rows={4}
            autoFocus
            maxLength={4000}
            value={words}
            disabled={busy !== ''}
            onChange={(event) => setWords(event.target.value)}
            placeholder={
              asking === 'refine'
                ? 'Focus on the breadth of the team, not just the founder.'
                : 'We also train other shops: two days, every May and October, $300 a person.'
            }
            className={field}
          />
          <p className="mt-2 text-sm text-gray-600">
            {asking === 'refine'
              ? `We read your ${where} again with this in mind, and change what you ask about. The other paths stay. Your words here never go on a page.`
              : `We read this as part of your ${where}, so what you write here can go on a page.`}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <button
              type="submit"
              className={primary}
              disabled={busy !== '' || !words.trim()}
            >
              {busy === 'search' ? `Reading… ${seconds} s` : 'Look'}
            </button>
            <button
              type="button"
              className="text-sm text-gray-600 underline hover:text-gray-900"
              disabled={busy !== ''}
              onClick={() => {
                setAsking('');
                setWords('');
                setSaid('');
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <p className="mt-4 text-sm font-bold text-gray-900" role="status">
        {said}
      </p>
      {error && (
        <p className="mt-2 text-sm font-bold text-red-600" role="alert">
          {error}
        </p>
      )}

      {!asking && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={primary}
            disabled={busy !== ''}
            onClick={() =>
              void ask('go', {
                do: 'go',
                keep: paths
                  .map((path) => path.key)
                  .filter((key) => on.includes(key)),
              }).then((answer) => {
                if (answer !== null && !check.needed) setSaid('Saved.');
              })
            }
          >
            {check.needed ? 'Continue' : 'Save'}
          </button>
          <button
            type="button"
            className={quiet}
            disabled={busy !== ''}
            onClick={() => {
              setSaid('');
              setAsking('refine');
            }}
          >
            Refine with feedback
          </button>
          {paths.length < MOST && (
            <button
              type="button"
              className={quiet}
              disabled={busy !== ''}
              onClick={() => {
                setSaid('');
                setAsking('look');
              }}
            >
              Look for another path
            </button>
          )}
        </div>
      )}
    </section>
  );
}
