import { useRef, useState, type ReactNode } from 'react';
import { bringSuitcase, press, PressError } from '@/utils/press/api';
import type { PressSource } from '@/utils/press/api';
import { pressWords } from '@/utils/press/words';
import {
  GOOGLE_PRIVACY_URL,
  SANDBOX_URL,
  YOUTUBE_TERMS_URL,
} from '@/constants/pressLinks';
import { card, field, label, primary, quiet, textLink } from './styles';

type Way = 'address' | 'answers' | 'words' | 'bring';

const TYPES = [
  ['', 'Work it out from what I have'],
  ['hire', 'Be hired'],
  ['join', 'Bring people together'],
  ['follow', 'Be followed'],
  ['buy', 'Sell things'],
  ['support', 'Win support for a cause'],
];

const QUESTIONS = [
  [
    'What do you do, and for whom?',
    'We mend bicycles for people who ride them to work.',
  ],
  [
    'What should a visitor do?',
    'Bring the bike in, or write to ask about a repair.',
  ],
  [
    'What should people know about you?',
    'Sam has run the shop since 1998. Repairs are done the same day.',
  ],
];

export const isChannel = (typed: string): boolean =>
  /^@\S+$/.test(typed.trim()) ||
  /^(https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be)(\/|$)/i.test(
    typed.trim()
  );

interface PressStartProps {
  heading: ReactNode;
  // Under the heading.
  intro?: ReactNode;
  // What this site can read of YouTube: any channel, its own, or none.
  channels: 'any' | 'own' | 'none';
  blocks: string[];
  privacyUrl: string;
  from?: string;
  // The sandbox takes no files.
  mayBring: boolean;
  // Told as an address is typed, for words that depend on it.
  onTyped?: (typed: string) => void;
  onBegun: (id: string) => void;
  // What went wrong with the last build, and where to go on from it.
  problem?: string;
  way?: Way;
  // Under Go: the points of a hosted site.
  points?: ReactNode;
  children?: ReactNode;
}

// One box to start from. What is typed is only read once Go is pressed.
export default function PressStart({
  heading,
  intro,
  channels,
  blocks,
  privacyUrl,
  from = '',
  mayBring,
  onTyped,
  onBegun,
  problem = '',
  way: firstWay = 'address',
  points,
  children,
}: PressStartProps) {
  const [way, setWay] = useState<Way>(firstWay);
  const [address, setAddress] = useState(from);
  const [mine, setMine] = useState(false);
  const [answers, setAnswers] = useState(['', '', '']);
  const [videos, setVideos] = useState('');
  const [words, setWords] = useState('');
  const [type, setType] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(problem);
  const file = useRef<HTMLInputElement>(null);
  const channel = isChannel(address);
  const elsewhere = way === 'address' && channel && channels === 'none';

  const send = async (start: () => Promise<{ id: string }>) => {
    setBusy(true);
    setError('');
    try {
      onBegun((await start()).id);
    } catch (err) {
      setError(
        err instanceof PressError
          ? pressWords(err.code, err.resets, err.left)
          : 'The server did not answer. Try again.'
      );
      setBusy(false);
    }
  };

  const go = () => {
    const source: PressSource =
      way === 'words'
        ? { kind: 'words', words }
        : way === 'answers'
          ? {
              kind: 'answers',
              answers,
              videos: videos.split(/\s+/).filter(Boolean).slice(0, 6),
            }
          : { kind: channel ? 'youtube' : 'website', address: address.trim() };
    if (way === 'address' && !address.trim()) {
      return setError('Type an address or a @handle first.');
    }
    if (way === 'answers' && !answers[0].trim()) {
      return setError('Answer the first question. The others help.');
    }
    if (way === 'words' && words.trim().split(/\s+/).length < 20) {
      return setError('Paste a little more: a paragraph or two.');
    }
    if (!mine) {
      return setError(
        'Tick the box to say that this is yours, or that you may use it.'
      );
    }
    void send(() =>
      press('begin', {}, { source: { ...source, type }, blocks })
    );
  };

  const other = (to: Way, text: string) =>
    way !== to && (
      <button
        type="button"
        className={textLink}
        onClick={() => {
          setWay(to);
          setError('');
        }}
      >
        {text}
      </button>
    );

  return (
    <form
      className={`mx-auto max-w-2xl ${card}`}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (way !== 'bring' && !elsewhere) go();
      }}
    >
      {heading}
      {intro}

      <div className="mt-6">
        {way === 'address' && (
          <>
            <label htmlFor="press-address" className={label}>
              Your website, or your YouTube channel
            </label>
            <div className="mt-1 flex flex-col gap-3 md:flex-row">
              <input
                id="press-address"
                type="text"
                inputMode="url"
                autoComplete="url"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                value={address}
                onChange={(event) => {
                  setAddress(event.target.value);
                  onTyped?.(event.target.value);
                }}
                placeholder="yoursite.com or @yourchannel"
                className={`${field} mt-0 flex-1 text-lg`}
              />
              {!elsewhere && (
                <button type="submit" className={primary} disabled={busy}>
                  {busy ? 'Starting…' : 'Go'}
                </button>
              )}
            </div>
            {channel && channels === 'own' && (
              <p className="mt-2 text-sm text-gray-600">
                This site can read the channel that is connected to it.
              </p>
            )}
          </>
        )}

        {way === 'answers' && (
          <div className="space-y-4">
            {QUESTIONS.map(([question, example], index) => (
              <div key={question}>
                <label htmlFor={`press-answer-${index}`} className={label}>
                  {question}
                </label>
                <textarea
                  id={`press-answer-${index}`}
                  rows={index === 2 ? 4 : 2}
                  value={answers[index]}
                  onChange={(event) =>
                    setAnswers(
                      answers.map((item, at) =>
                        at === index ? event.target.value : item
                      )
                    )
                  }
                  placeholder={example}
                  className={field}
                />
              </div>
            ))}
            <div>
              <label htmlFor="press-videos" className={label}>
                Links to a few of your videos (optional)
              </label>
              <textarea
                id="press-videos"
                rows={2}
                value={videos}
                onChange={(event) => setVideos(event.target.value)}
                placeholder="https://www.youtube.com/watch?v=…"
                className={field}
              />
            </div>
          </div>
        )}

        {way === 'words' && (
          <>
            <label htmlFor="press-words" className={label}>
              Your words
            </label>
            <textarea
              id="press-words"
              rows={8}
              value={words}
              onChange={(event) => setWords(event.target.value)}
              placeholder="An About page, a brochure, a letter: anything you have written about what you do."
              className={field}
            />
          </>
        )}

        {way === 'bring' && (
          <>
            <p className="text-gray-700">
              Choose the file you downloaded. Its name ends in{' '}
              <strong>.suitcase.json</strong>.
            </p>
            <input
              ref={file}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              id="press-file"
              onChange={(event) => {
                const chosen = event.target.files?.[0];
                event.target.value = '';
                if (!chosen) return;
                if (chosen.size > 10 * 1024 * 1024) {
                  return setError('That file is too large to be a draft.');
                }
                void send(async () => bringSuitcase(await chosen.text()));
              }}
            />
            <button
              type="button"
              className={`mt-4 ${primary}`}
              disabled={busy}
              onClick={() => file.current?.click()}
            >
              {busy ? 'Opening…' : 'Choose the file'}
            </button>
          </>
        )}
      </div>

      {elsewhere ? (
        <div className="mt-4 rounded-md bg-cyan-50 p-4">
          <p className="text-gray-800">
            Your channel can be read in our sandbox, with nothing to set up.
            Make your draft there, then bring it here.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <a
              href={`${SANDBOX_URL}?from=${encodeURIComponent(address.trim())}`}
              target="_blank"
              rel="noopener"
              className={primary}
            >
              Open the sandbox
            </a>
            <button
              type="button"
              className={quiet}
              onClick={() => setWay('bring')}
            >
              Bring a draft
            </button>
          </div>
        </div>
      ) : (
        way !== 'bring' && (
          <>
            <label className="mt-4 flex items-start gap-3 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={mine}
                onChange={(event) => setMine(event.target.checked)}
                className="mt-0.5 h-5 w-5 flex-shrink-0 rounded border-gray-300 text-cyan-600 focus:ring-cyan-600"
              />
              <span>
                This is mine, or I may use it, and I agree to the{' '}
                <a
                  href={privacyUrl}
                  target="_blank"
                  rel="noopener"
                  className="underline"
                >
                  privacy policy
                </a>
                .
                {way === 'address' && channel && (
                  <>
                    {' '}
                    YouTube's{' '}
                    <a
                      href={YOUTUBE_TERMS_URL}
                      target="_blank"
                      rel="noopener"
                      className="underline"
                    >
                      Terms of Service
                    </a>{' '}
                    and Google's{' '}
                    <a
                      href={GOOGLE_PRIVACY_URL}
                      target="_blank"
                      rel="noopener"
                      className="underline"
                    >
                      Privacy Policy
                    </a>{' '}
                    apply too.
                  </>
                )}
              </span>
            </label>
            {way !== 'address' && (
              <button
                type="submit"
                className={`mt-4 ${primary}`}
                disabled={busy}
              >
                {busy ? 'Starting…' : 'Go'}
              </button>
            )}
            <details className="mt-4 text-sm text-gray-700">
              <summary className="cursor-pointer">A site to…</summary>
              <label htmlFor="press-type" className="sr-only">
                What the site is for
              </label>
              <select
                id="press-type"
                value={type}
                onChange={(event) => setType(event.target.value)}
                className={field}
              >
                {TYPES.map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </details>
          </>
        )
      )}

      {way !== 'bring' && points}

      {error && (
        <p className="mt-4 text-sm font-bold text-red-600" role="alert">
          {error}
        </p>
      )}

      <div className="mt-6 border-t border-gray-200 pt-4">
        <p className="text-sm text-gray-600">
          {way === 'address'
            ? 'No website or channel?'
            : 'Or start another way:'}
        </p>
        <div className="mt-2 flex flex-wrap gap-4">
          {other('address', 'From an address')}
          {other('answers', 'Answer three questions')}
          {other('words', 'Paste your words')}
          {mayBring && other('bring', 'Bring a draft')}
          {children}
        </div>
      </div>
    </form>
  );
}
