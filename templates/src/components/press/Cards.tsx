import { useEffect, useMemo, useState, type ReactNode } from 'react';
import AcademicCapIcon from '@heroicons/react/24/outline/AcademicCapIcon';
import BookOpenIcon from '@heroicons/react/24/outline/BookOpenIcon';
import CalendarDaysIcon from '@heroicons/react/24/outline/CalendarDaysIcon';
import HandRaisedIcon from '@heroicons/react/24/outline/HandRaisedIcon';
import HomeIcon from '@heroicons/react/24/outline/HomeIcon';
import MapPinIcon from '@heroicons/react/24/outline/MapPinIcon';
import NewspaperIcon from '@heroicons/react/24/outline/NewspaperIcon';
import PlayIcon from '@heroicons/react/24/outline/PlayIcon';
import QuestionMarkCircleIcon from '@heroicons/react/24/outline/QuestionMarkCircleIcon';
import SparklesIcon from '@heroicons/react/24/outline/SparklesIcon';
import UserGroupIcon from '@heroicons/react/24/outline/UserGroupIcon';
import WrenchScrewdriverIcon from '@heroicons/react/24/outline/WrenchScrewdriverIcon';
import { press, PressError } from '@/utils/press/api';
import type { PressDealt, PressView } from '@/utils/press/api';
import {
  cardPictures,
  cardWords,
  countWords,
  deckWords,
  MOST_PAGES,
  moved,
  pagesOn,
  withCard,
  withPage,
} from '@/utils/press/cards';
import { pressWords } from '@/utils/press/words';
import { classNames } from '@/utils/helpers';
import { field, primary, textLink } from './styles';

const ICONS: Record<string, typeof HomeIcon> = {
  home: HomeIcon,
  paths: SparklesIcon,
  services: WrenchScrewdriverIcon,
  events: CalendarDaysIcon,
  news: NewspaperIcon,
  people: UserGroupIcon,
  questions: QuestionMarkCircleIcon,
  story: BookOpenIcon,
  work: AcademicCapIcon,
  visit: MapPinIcon,
  join: HandRaisedIcon,
  watch: PlayIcon,
};

// Each card turns over as it is dealt, unless the reader asked for less motion.
const CSS = `
.t8k-deck{display:grid;grid-template-columns:repeat(auto-fill,minmax(212px,1fr));gap:20px;list-style:none;margin:0;padding:0}
.t8k-card{display:flex;flex-direction:column;min-height:340px;border-radius:14px;background:#fff;border:1px solid #d1d5db;padding:10px;box-shadow:0 1px 3px rgba(0,0,0,.12)}
.t8k-card-art{position:relative;display:flex;align-items:center;justify-content:center;height:132px;border-radius:8px;overflow:hidden;background:#ecfeff;color:#0e7490}
.t8k-card-paths .t8k-card-art{background:#0e7490;color:#fff}
.t8k-card-art svg{width:52px;height:52px}
.t8k-card-art img{width:100%;height:100%;object-fit:cover;object-position:50% 20%}
.t8k-card-art.logo{background:#f3f4f6}
.t8k-card-art.logo img{object-fit:contain;object-position:50% 50%;width:70%;height:80%}
.t8k-card-faces{display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:66px;width:100%;height:100%;gap:2px;background:#fff}
.t8k-card-count{position:absolute;left:8px;bottom:8px;background:#111827;color:#fff;font-size:13px;font-weight:700;padding:2px 10px;border-radius:99px}
.t8k-card-body{display:flex;flex-direction:column;flex:1;padding:12px 4px 4px}
.t8k-card-off{background:#f9fafb;border-style:dashed}
.t8k-card-off .t8k-card-art{filter:grayscale(1);opacity:.6}
@media (prefers-reduced-motion:no-preference){.t8k-card{animation:t8k-deal .45s both cubic-bezier(.2,.8,.3,1);animation-delay:calc(var(--n)*90ms)}
@keyframes t8k-deal{from{opacity:0;transform:perspective(900px) rotateY(70deg) translateY(12px)}to{opacity:1;transform:none}}}`;

const ADVANCED = 'storykeep-press-advanced';

const remembered = () => {
  try {
    return localStorage.getItem(ADVANCED) === 'yes';
  } catch {
    return false;
  }
};

function Art({
  card,
  view,
  pictures,
}: {
  card: PressDealt;
  view: PressView;
  pictures: Record<string, string>;
}) {
  const Icon = ICONS[card.recipe] || BookOpenIcon;
  const shown = cardPictures(card, view).filter((id) => pictures[id]);
  const count = countWords(card);
  return (
    <div
      className={classNames(
        't8k-card-art',
        card.recipe === 'home' && shown.length > 0 ? 'logo' : ''
      )}
    >
      {shown.length === 0 ? (
        <Icon aria-hidden="true" />
      ) : shown.length > 3 ? (
        <div className="t8k-card-faces">
          {shown.map((id) => (
            <img key={id} src={pictures[id]} alt="" />
          ))}
        </div>
      ) : (
        <img src={pictures[shown[0]]} alt="" />
      )}
      {count && <span className="t8k-card-count">{count}</span>}
    </div>
  );
}

interface CardsProps {
  view: PressView;
  pictures: Record<string, string>;
  // The cards were sent: look at the build again.
  onSent: () => void;
  // Beside the button, such as "Start again".
  children?: ReactNode;
}

// The map of the site, dealt back to its author as cards before anything is built.
export default function Cards({
  view,
  pictures,
  onSent,
  children,
}: CardsProps) {
  const dealt = view.deck!.cards;
  const [cards, setCards] = useState(dealt);
  const [advanced, setAdvanced] = useState(remembered);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const found = JSON.stringify(dealt);
  useEffect(() => setCards(dealt), [found]);

  const changed = useMemo(
    () => JSON.stringify(cards) !== found,
    [cards, found]
  );
  const total = pagesOn(cards);
  const full = total >= MOST_PAGES;

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await press(
        'cards',
        { id: view.id },
        { build: true, ...(changed && { cards }) }
      );
      onSent();
    } catch (err) {
      setError(
        err instanceof PressError
          ? pressWords(err.code, err.resets)
          : 'The server did not answer. Try again.'
      );
      setBusy(false);
    }
  };

  const shown = advanced ? cards : cards.filter((card) => card.on);
  const button = view.built ? 'Make these changes' : 'Build my site';
  return (
    <div>
      <style>{CSS}</style>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          {!view.built && (
            <h1
              className="text-2xl font-bold text-gray-900 md:text-3xl"
              role="status"
            >
              Here is your site
            </h1>
          )}
          <p className="mt-1 text-gray-600">
            {deckWords(cards)}{' '}
            {view.built
              ? 'What is made already stays as it is.'
              : 'Nothing is written yet.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            className={primary}
            disabled={busy || (view.built && !changed)}
            onClick={() => void send()}
          >
            {busy ? 'Starting…' : button}
          </button>
          {children}
        </div>
      </div>
      {error && (
        <p className="mb-4 text-sm font-bold text-red-600" role="alert">
          {error}
        </p>
      )}

      <label className="mb-6 flex w-fit cursor-pointer items-center gap-3 text-sm font-bold text-gray-700">
        <input
          type="checkbox"
          role="switch"
          checked={advanced}
          onChange={(event) => {
            setAdvanced(event.target.checked);
            try {
              localStorage.setItem(ADVANCED, event.target.checked ? 'yes' : '');
            } catch {
              // Only not remembered.
            }
          }}
          className="h-5 w-5 rounded border-gray-300 text-cyan-600 focus:ring-cyan-600"
        />
        Advanced: choose, name and order them yourself
      </label>

      <ul className="t8k-deck" aria-label="The cards of your site">
        {shown.map((card, index) => {
          const words = cardWords(card.recipe);
          const own = card.pages.filter((page) => page.on || advanced);
          const several = card.pages.length > 1;
          return (
            <li
              key={card.recipe}
              className={classNames(
                't8k-card',
                `t8k-card-${card.recipe}`,
                card.on ? '' : 't8k-card-off'
              )}
              style={{ ['--n' as string]: index }}
            >
              <Art card={card} view={view} pictures={pictures} />
              <div className="t8k-card-body">
                <h2 className="text-lg font-bold text-gray-900">
                  {words.name}
                </h2>
                {card.why && (
                  <p className="mt-1 text-sm text-gray-700">{card.why}</p>
                )}
                {!several && (
                  <p className="mt-2 text-xs text-gray-600">{words.makes}</p>
                )}
                {several && !advanced && (
                  <ul className="mt-2 space-y-1 text-xs text-gray-600">
                    {own.map((page) => (
                      <li key={page.key}>{page.name}</li>
                    ))}
                  </ul>
                )}

                {advanced && card.recipe !== 'home' && (
                  <div className="mt-3 space-y-2">
                    {card.on &&
                      own.map((page) => (
                        <div key={page.key} className="flex items-center gap-2">
                          {several && (
                            <input
                              type="checkbox"
                              aria-label={`Make the page ${page.name}`}
                              checked={page.on}
                              disabled={!page.on && full}
                              onChange={(event) =>
                                setCards(
                                  withPage(cards, card.recipe, page.key, {
                                    on: event.target.checked,
                                  })
                                )
                              }
                              className="h-5 w-5 flex-shrink-0 rounded border-gray-300 text-cyan-600 focus:ring-cyan-600"
                            />
                          )}
                          <input
                            aria-label={`Name of the page ${page.name}`}
                            value={page.name}
                            maxLength={80}
                            disabled={!page.on}
                            onChange={(event) =>
                              setCards(
                                withPage(cards, card.recipe, page.key, {
                                  name: event.target.value,
                                })
                              )
                            }
                            className={`${field} mt-0 text-sm`}
                          />
                        </div>
                      ))}
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        className={textLink}
                        disabled={!card.on && full && card.pages.length > 0}
                        onClick={() =>
                          setCards(withCard(cards, card.recipe, !card.on))
                        }
                      >
                        {card.on ? 'Leave out' : 'Add'}
                        <span className="sr-only"> {words.name}</span>
                      </button>
                      {card.on && card.pages.length > 0 && (
                        <>
                          <button
                            type="button"
                            className={textLink}
                            aria-label={`Move ${words.name} earlier`}
                            onClick={() =>
                              setCards(moved(cards, card.recipe, -1))
                            }
                          >
                            ←
                          </button>
                          <button
                            type="button"
                            className={textLink}
                            aria-label={`Move ${words.name} later`}
                            onClick={() =>
                              setCards(moved(cards, card.recipe, 1))
                            }
                          >
                            →
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {advanced && full && (
        <p className="mt-4 text-sm text-gray-600">
          Ten pages is the most a first draft has. Leave one out to add another.
        </p>
      )}
    </div>
  );
}
