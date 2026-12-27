import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { press, sandboxSaid } from '@/utils/press/api';
import type { PressRun } from '@/utils/press/run';
import {
  draftAgain,
  followBuild,
  isFinished,
  panesOf,
} from '@/utils/press/run';
import { pressWords, readProblem } from '@/utils/press/words';
import { PressError, type PressView } from '@/utils/press/api';
import { picturesOf, viewOfSuitcase } from '@/utils/press/bring';
import type { Suitcase } from '@/utils/press/unpack';
import { isListKind } from '@/utils/press/api';
import { listPictures } from '@/utils/press/lists';
import { cardPictures } from '@/utils/press/cards';
import Cards from './Cards';
import DraftFrame from './DraftFrame';
import Learning, { learningStatus } from './Learning';
import PathsCheck from './PathsCheck';
import Progress from './Progress';
import WhoYouAre from './WhoYouAre';
import { card, primary, quiet, textLink } from './styles';

interface PressBuildProps {
  id: string;
  // The sandbox answers the question it asked, either way.
  answersEither?: boolean;
  onView?: (view: PressView) => void;
  // The build is gone, or is given up. A problem goes back to the first screen.
  onGone: (problem?: string) => void;
  // What can be done with a finished draft.
  actions: (view: PressView, finished: boolean) => ReactNode;
  // StoryKeep's column is too narrow for anything beside the draft.
  column?: boolean;
}

function Paths({
  view,
  seenAs,
  onSeenAs,
}: {
  view: PressView;
  seenAs: string;
  onSeenAs: (visitor: string) => void;
}) {
  const held = view.held.filter((pane) => !pane.loose);
  const written = held.filter((pane) => pane.has).length;
  if (!view.candidate) return null;
  return (
    <section
      aria-label="Magic paths"
      className="mb-6 rounded-lg border-2 border-cyan-600 bg-cyan-50 p-4 md:p-6"
    >
      <p className="text-lg font-bold text-gray-900">
        <span aria-hidden="true">✨ </span>
        Your magic paths
      </p>
      <p className="mt-1 text-gray-700">
        Your page changes for each kind of visitor.
      </p>
      <div role="status" className="mt-3">
        {!view.question ? (
          view.steps.paths?.state === 'failed' ? (
            <p className="text-sm text-gray-700">
              The question could not be written.{' '}
              <button
                type="button"
                className={textLink}
                onClick={() => void press('retry', { id: view.id }, {})}
              >
                Try again
              </button>
            </p>
          ) : (
            <p className="text-sm text-gray-700">
              People come to you for different reasons. Finding the question to
              ask them…
            </p>
          )
        ) : (
          <p className="font-bold text-gray-900">
            {written < held.length
              ? 'Writing a section for each…'
              : `Your page now has ${held.length} magic paths. Press one to see it change.`}
          </p>
        )}
      </div>
      {view.question && (
        <div className="mt-3">
          <p className="text-gray-900">{view.question}</p>
          <div
            role="group"
            aria-label="See your page as"
            className="mt-2 flex flex-wrap gap-2"
          >
            {[{ visitor: '', answer: 'Everyone', has: true }, ...held].map(
              (pane) => (
                <button
                  key={pane.visitor || 'everyone'}
                  type="button"
                  aria-pressed={seenAs === (pane.visitor || '')}
                  disabled={!pane.has}
                  onClick={() => {
                    onSeenAs(pane.visitor || '');
                    if (pane.visitor) sandboxSaid('pressed');
                  }}
                  className={`rounded-full px-3 py-1 text-sm font-bold ring-1 ring-inset disabled:opacity-50 ${
                    seenAs === (pane.visitor || '')
                      ? 'bg-cyan-700 text-white ring-cyan-700'
                      : 'bg-white text-cyan-700 ring-gray-300 hover:bg-gray-50'
                  }`}
                >
                  {pane.answer}
                </button>
              )
            )}
          </div>
          <p className="mt-2 text-xs text-gray-600">
            This is only a look: nothing is counted. Once you publish, choose an
            answer in Analytics to see those visitors' whole journey.
          </p>
        </div>
      )}
    </section>
  );
}

// A first draft as it is made: what is read, who it is for, and the page taking shape.
export default function PressBuild({
  id,
  answersEither = false,
  onView,
  onGone,
  actions,
  column = false,
}: PressBuildProps) {
  const [planned, setView] = useState<PressView | null>(null);
  // The draft as it was changed in the editor, once any page was.
  const [kit, setKit] = useState<Suitcase | null>(null);
  const view = useMemo(
    () => (planned && kit ? viewOfSuitcase(kit, planned) : planned),
    [planned, kit]
  );
  const [lost, setLost] = useState('');
  const [page, setPage] = useState(0);
  const [seenAs, setSeenAs] = useState('');
  const [pictures, setPictures] = useState<Record<string, string>>({});
  const [showPaths, setShowPaths] = useState(false);
  const run = useRef<PressRun | null>(null);
  const asked = useRef(new Set<string>());

  useEffect(() => {
    setView(null);
    setPictures({});
    asked.current.clear();
    run.current = followBuild(
      id,
      (next) => {
        setView(next);
        onView?.(next);
      },
      (error) => {
        if (
          error instanceof PressError &&
          error.code === 'there is no such draft'
        ) {
          return onGone();
        }
        setLost(
          error instanceof PressError
            ? pressWords(error.code, error.resets)
            : 'The server does not answer. Reload the page: your draft is kept.'
        );
      }
    );
    return () => run.current?.stop();
  }, [id]);

  // The pictures the sections use, each fetched once.
  const wanted = view
    ? [
        ...new Set([
          ...panesOf(view).flatMap((pane) =>
            pane.has ? pane.pictures || [] : []
          ),
          ...listPictures(
            view.lists,
            new Set(
              panesOf(view)
                .map((pane) => pane.kind)
                .filter(isListKind)
            )
          ),
          ...(view.deck?.cards || []).flatMap((card) =>
            cardPictures(card, view)
          ),
          // What was found is shown while the rest is worked out.
          ...(view.deck ? [] : view.pictures.slice(0, 12)),
        ]),
      ].join()
    : '';
  useEffect(() => {
    for (const picture of wanted.split(',').filter(Boolean)) {
      if (asked.current.has(picture)) continue;
      asked.current.add(picture);
      press('picture', { id, part: picture, size: 'small' })
        .then((data) =>
          setPictures((now) => ({
            ...now,
            [picture]: `data:${data.type};base64,${data.data}`,
          }))
        )
        .catch(() => asked.current.delete(picture));
    }
  }, [wanted]);

  const edited = planned?.edited.join() || '';
  useEffect(() => {
    if (!edited || !planned?.whole) return;
    press<Suitcase>('suitcase', { id })
      .then((now) => {
        setKit(now);
        setPictures(picturesOf(now));
      })
      .catch(() => {});
  }, [edited, planned?.whole]);

  // A kind of visitor that is gone is not looked through any more.
  useEffect(() => {
    if (seenAs && !view?.held.some((pane) => pane.visitor === seenAs))
      setSeenAs('');
  }, [view]);

  if (lost) {
    return (
      <p className={card} role="alert">
        {lost}
      </p>
    );
  }
  if (!view) return <p className={card}>Loading your draft…</p>;

  const finished = isFinished(view);
  const dealt = view.status === 'dealt' && !!view.deck;
  const broken = Object.entries(view.steps).find(
    ([name, step]) =>
      step.state === 'failed' && name !== 'paths' && name !== 'who'
  )?.[1];
  const failed = view.status === 'failed' && broken;
  const missed = panesOf(view).filter(
    (pane) => pane.draft === 'failed' && !pane.has
  );
  const total = view.pages.reduce((sum, item) => sum + item.panes.length, 0);
  const written = view.pages.reduce(
    (sum, item) => sum + item.panes.filter((pane) => pane.has).length,
    0
  );
  const giveUp = async (problem?: string) => {
    run.current?.stop();
    await press('remove', { id }).catch(() => null);
    onGone(problem);
  };

  if (failed && readProblem(failed.error || '')) {
    return (
      <div className={`mx-auto max-w-2xl ${card}`} role="alert">
        <h1 className="text-2xl font-bold text-gray-900">
          {view.source.kind === 'youtube'
            ? "We couldn't read that channel."
            : "We couldn't read that site."}
        </h1>
        <p className="mt-2 text-gray-700">{pressWords(failed.error || '')}</p>
        <button
          type="button"
          className={`mt-6 ${primary}`}
          onClick={() => void giveUp(pressWords(failed.error || ''))}
        >
          Go on another way
        </button>
      </div>
    );
  }

  const status = failed
    ? ''
    : !view.deck
      ? learningStatus(view)
      : total === 0
        ? 'Planning your pages'
        : finished
          ? 'Your first draft is ready'
          : view.whole && written === total
            ? 'Writing your magic paths'
            : `Writing your pages: ${written} of ${total} sections`;

  const about = view.card && (
    <>
      {kit ? (
        <p className={`${card} text-sm text-gray-700`}>
          You have changed these pages by hand, so they are kept as they are.
          Your draft goes on from here in the editor.
        </p>
      ) : (
        <WhoYouAre view={view} onChanged={() => run.current?.again()} />
      )}
      {(view.card.gaps || []).length > 0 && (
        <section className={card}>
          <h2 className="text-base font-bold text-gray-900">
            Your visitors may also ask
          </h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-700">
            {(view.card.gaps || []).map((gap) => (
              <li key={gap}>{gap}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );

  const startAgain = (
    <button
      type="button"
      className={textLink}
      onClick={() => {
        if (window.confirm('Start again? This draft will be deleted.')) {
          void giveUp();
        }
      }}
    >
      Start again
    </button>
  );

  // The paths come before the cards, and nothing is written until they were looked at.
  if (dealt && view.check?.needed) {
    return (
      <div className="mx-auto max-w-3xl">
        <PathsCheck view={view} onChanged={() => run.current?.again()} />
        <div className="mt-4">{startAgain}</div>
      </div>
    );
  }

  if (dealt) {
    return (
      <div>
        <Cards
          view={view}
          pictures={pictures}
          onSent={() => run.current?.again()}
        >
          {startAgain}
        </Cards>
        <details className="mt-8">
          <summary className="cursor-pointer text-sm font-bold text-cyan-700">
            Here's who we think you are. Put right whatever is wrong.
          </summary>
          <div className="mt-4 space-y-6">{about}</div>
        </details>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold text-gray-900 md:text-3xl"
            role="status"
          >
            {status || 'Your draft stopped'}
          </h1>
          {finished && (
            <p className="mt-1 text-gray-600">
              A first draft from what you've already published. Change anything.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {view.built && actions(view, finished)}
          {startAgain}
        </div>
      </div>

      {failed && (
        <div className={`mb-6 ${card}`} role="alert">
          <p className="text-gray-800">
            {pressWords(failed.error || 'failed')}
          </p>
          <button
            type="button"
            className={`mt-4 ${primary}`}
            onClick={() =>
              void press('retry', { id }, {}).then(() => run.current?.again())
            }
          >
            Try again
          </button>
        </div>
      )}
      {missed.length > 0 && (
        <div className={`mb-6 ${card}`} role="alert">
          <p className="text-gray-800">
            {missed.length === 1
              ? 'One section was not written.'
              : `${missed.length} sections were not written.`}{' '}
            {pressWords(missed[0].error || 'failed')}
          </p>
          <button
            type="button"
            className={`mt-3 ${quiet}`}
            onClick={() =>
              void Promise.all(missed.map((pane) => draftAgain(id, pane))).then(
                () => run.current?.again()
              )
            }
          >
            Try again
          </button>
        </div>
      )}

      {!finished && !failed && (
        <Progress key={view.built ? 'b' : 'a'} view={view} />
      )}

      {!view.deck && !failed && <Learning view={view} pictures={pictures} />}

      {view.built && view.deck && !kit && (
        <details className="mb-6">
          <summary className="cursor-pointer text-sm font-bold text-cyan-700">
            Your cards. Add a page, or leave one out.
          </summary>
          <div className="mt-4">
            <Cards
              view={view}
              pictures={pictures}
              onSent={() => run.current?.again()}
            />
          </div>
        </details>
      )}

      {view.built && view.check && !kit && (
        <details
          id="your-paths"
          className="mb-6"
          open={showPaths}
          onToggle={(event) => setShowPaths(event.currentTarget.open)}
        >
          <summary className="cursor-pointer text-sm font-bold text-cyan-700">
            Your paths. Take one off, or look for another.
          </summary>
          <div className={`mt-4 ${card}`}>
            <PathsCheck
              view={view}
              onChanged={() => run.current?.again()}
              bare
            />
          </div>
        </details>
      )}

      {view.card && view.built && (
        <div className={column ? '' : 'grid grid-cols-1 gap-6 xl:grid-cols-3'}>
          <div className={column ? '' : 'xl:col-span-2'}>
            <Paths view={view} seenAs={seenAs} onSeenAs={setSeenAs} />
            {answersEither &&
              !view.candidate &&
              view.steps.who?.state === 'done' &&
              view.whole && (
                <section className="mb-6 rounded-lg border border-gray-200 bg-white p-4 md:p-6">
                  {view.card.language.startsWith('en') ? (
                    <>
                      <p className="text-lg font-bold text-gray-900">
                        No magic paths, so your pages are the same for everyone.
                      </p>
                      <p className="mt-1 text-gray-700">
                        <button
                          type="button"
                          className={textLink}
                          onClick={() => {
                            setShowPaths(true);
                            document
                              .getElementById('your-paths')
                              ?.scrollIntoView({ block: 'start' });
                          }}
                        >
                          Look for paths again
                        </button>
                      </p>
                    </>
                  ) : (
                    <p className="text-gray-700">
                      Magic paths are in English for now. Your draft is ready.
                    </p>
                  )}
                </section>
              )}
            {view.held.some((pane) => pane.loose) && (
              <p className="mb-6 rounded-md bg-amber-50 p-3 text-sm text-gray-800">
                A section you changed by hand was for a path you took off. It is
                kept, and everyone sees it now.
              </p>
            )}
            {column && (
              <details className="mb-6">
                <summary className="cursor-pointer text-sm font-bold text-cyan-700">
                  Here's who we think you are. Put right whatever is wrong.
                </summary>
                <div className="mt-4 space-y-6">{about}</div>
              </details>
            )}
            {total > 0 && (
              <div className="overflow-hidden rounded-lg border border-gray-300 bg-white shadow-sm">
                {view.pages.length > 1 && (
                  <div
                    role="group"
                    aria-label="Pages of your draft"
                    className="flex flex-wrap gap-2 border-b border-gray-200 bg-gray-50 px-4 py-2"
                  >
                    {view.pages.map((item, index) => (
                      <button
                        key={item.slug}
                        type="button"
                        aria-pressed={index === page}
                        onClick={() => setPage(index)}
                        className={`rounded-md px-3 py-1 text-sm font-bold ${
                          index === page
                            ? 'bg-white text-gray-900 ring-1 ring-inset ring-gray-300'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        {index === 0 ? 'Home' : item.title}
                      </button>
                    ))}
                  </div>
                )}
                <DraftFrame
                  view={view}
                  page={Math.min(page, view.pages.length - 1)}
                  onPage={setPage}
                  seenAs={seenAs}
                  onSeenAs={(visitor) => {
                    setSeenAs(visitor === seenAs ? '' : visitor);
                    sandboxSaid('pressed');
                  }}
                  pictures={pictures}
                />
              </div>
            )}
          </div>
          {!column && <div className="space-y-6">{about}</div>}
        </div>
      )}
    </div>
  );
}
