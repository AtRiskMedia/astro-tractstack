import { useEffect, useMemo, useRef, useState } from 'react';
import MakeItYours, {
  type Suggested,
} from '@/components/storykeep/widgets/MakeItYours';
import TextServiceForm from '@/components/form/advanced/TextServiceForm';
import {
  arrivedSuitcase,
  press,
  PressError,
  type PressView,
} from '@/utils/press/api';
import { brandColours } from '@/utils/press/look';
import {
  draftSaver,
  publishTogether,
  type DraftSaver,
  type SavedDraft,
} from '@/utils/press/save';
import { picturesOf, viewOfSuitcase } from '@/utils/press/bring';
import type { Suitcase } from '@/utils/press/unpack';
import { pressWords } from '@/utils/press/words';
import { SANDBOX_URL } from '@/constants/pressLinks';
import DraftFrame from './DraftFrame';
import PressBuild from './PressBuild';
import PressStart from './PressStart';
import { card, field, label, primary, quiet, textLink } from './styles';
import HostedPoints from '@/components/form/advanced/HostedPoints';
import type { BrandConfig, HostedState } from '@/types/tractstack';

interface StartScreenProps {
  brandConfig: BrandConfig;
  isMain: boolean;
  homeSlug: string;
  // The ready-made blocks this site offers.
  blocks: string[];
  privacyUrl: string;
}

const tenantId = () => window.TRACTSTACK_CONFIG?.tenantId || 'default';

// A picture as a PNG: the form for a site's logo takes no WebP.
async function asPng(source: string): Promise<string> {
  const image = new Image();
  image.src = source;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext('2d')!.drawImage(image, 0, 0);
  return canvas.toDataURL('image/png');
}

// Without a key, a new owner is shown two ways on and no wall.
function NoKey({ isMain, onKey }: { isMain: boolean; onKey: () => void }) {
  const [address, setAddress] = useState('');
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      <section className={card}>
        <h2 className="text-xl font-bold text-gray-900">
          Make it in our sandbox
        </h2>
        <p className="mt-2 text-gray-700">
          Free, with nothing to set up. Then bring the draft here.
        </p>
        <label htmlFor="sandbox-address" className={`mt-4 ${label}`}>
          Your website, or your YouTube channel
        </label>
        <input
          id="sandbox-address"
          value={address}
          onChange={(event) => setAddress(event.target.value)}
          placeholder="yoursite.com or @yourchannel"
          autoCapitalize="none"
          spellCheck={false}
          className={field}
        />
        <a
          href={`${SANDBOX_URL}${address.trim() ? `?from=${encodeURIComponent(address.trim())}` : ''}`}
          target="_blank"
          rel="noopener"
          className={`mt-4 inline-block ${primary}`}
        >
          Open the sandbox
        </a>
      </section>
      <section className={card}>
        <h2 className="mb-4 text-xl font-bold text-gray-900">
          Use my own AI account
        </h2>
        <TextServiceForm
          tenantId={tenantId()}
          isMain={isMain}
          onSaved={onKey}
        />
      </section>
    </div>
  );
}

// Where a site starts from what its author already has. A half-finished draft is found
// again here.
export default function StartScreen({
  brandConfig,
  isMain,
  homeSlug,
  blocks,
  privacyUrl,
}: StartScreenProps) {
  const [facts, setFacts] = useState<{
    channels: 'any' | 'own' | 'none';
    writes: boolean;
    points?: HostedState;
  } | null>(null);
  const [build, setBuild] = useState('');
  const [problem, setProblem] = useState('');
  const [error, setError] = useState('');
  const [bringing, setBringing] = useState(false);
  const [view, setView] = useState<PressView | null>(null);
  const [kit, setKit] = useState<Suitcase | null>(null);
  // Drawn again only when the draft is another: the frame looks at what changed.
  const kitPictures = useMemo(() => (kit ? picturesOf(kit) : {}), [kit]);
  const [page, setPage] = useState(0);
  const [seenAs, setSeenAs] = useState('');
  const [logo, setLogo] = useState('');
  const [setUp, setSetUp] = useState(brandConfig.SITE_INIT === true);
  const [later, setLater] = useState(false);
  const [stage, setStage] = useState('');
  const [saved, setSaved] = useState<SavedDraft | null>(null);
  const [published, setPublished] = useState(false);
  const saver = useRef<DraftSaver | null>(null);

  // A draft with what it says of itself. One that was brought is told of by its file.
  const opened = async (id: string) => {
    const now = await press<PressView>('view', { id });
    if (now.source.kind !== 'suitcase') {
      // A draft being made tells its own screen how it goes.
      if (now.status === 'saved') setView(now);
      return;
    }
    const brought = await press<Suitcase>('suitcase', { id });
    setView(viewOfSuitcase(brought, now));
    setKit(brought);
  };

  const load = () =>
    press('current')
      .then(async (answer) => {
        // A hosted site's draft waits at its host until the main admin comes here.
        const waiting =
          !answer.id && isMain
            ? await arrivedSuitcase().catch(() => null)
            : null;
        setFacts({
          channels: answer.channels,
          writes: answer.writes,
          points: answer.points,
        });
        // Saved, and then left before the site was set up: that is what is left to do.
        if (!answer.id && !waiting && answer.saved && !setUp) {
          await opened(answer.saved).catch(() => {});
          setLater(true);
        }
        setBuild(answer.id || waiting?.id || '');
      })
      .catch(() => setError('The server did not answer. Reload the page.'));
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    saver.current = build ? draftSaver(build, blocks) : null;
    setView(null);
    setKit(null);
    setLogo('');
    if (!build) return;
    opened(build).catch(() =>
      setError('Your draft could not be opened. Reload the page.')
    );
  }, [build]);

  // The logo that was read, for "Make it yours".
  const found = view?.card?.logo;
  useEffect(() => {
    if (!found || setUp || !view) return;
    press('picture', { id: view.id, part: found, size: 'small' })
      .then((data) => asPng(`data:${data.type};base64,${data.data}`))
      .then(setLogo)
      .catch(() => {});
  }, [found]);
  useEffect(() => {
    const cased = kit?.pictures.find(
      (picture) => `picture:${picture.id}` === kit.site.logo
    );
    if (!cased || setUp) return;
    asPng(`data:${cased.type};base64,${cased.data}`)
      .then(setLogo)
      .catch(() => {});
  }, [kit]);

  const suggested = useMemo<Suggested>(
    () => ({
      name: kit?.site.name || view?.card?.name,
      language: (kit?.site.language || view?.card?.language || '').slice(0, 2),
      colours: (view?.look && brandColours(view.look.palette)) || undefined,
      fonts: view?.look?.fonts || undefined,
      logo: logo || undefined,
      slogan: kit?.site.slogan || view?.about?.slogan || undefined,
      footer: kit?.site.footer || view?.footer || undefined,
      description:
        kit?.site.description ||
        view?.about?.description ||
        view?.card?.oneLine ||
        undefined,
    }),
    [
      view?.card?.name,
      view?.card?.oneLine,
      view?.look,
      view?.about,
      view?.footer,
      kit,
      logo,
    ]
  );

  const save = async () => {
    setError('');
    setStage('Saving…');
    try {
      setSaved(await saver.current!.save(setStage));
    } catch (err) {
      setError(
        err instanceof PressError
          ? pressWords(err.code, err.resets)
          : `Not saved: ${err instanceof Error ? err.message : 'try again'}`
      );
    } finally {
      setStage('');
    }
  };

  const makeItYours = (
    <MakeItYours
      brandConfig={brandConfig}
      isMain={isMain}
      suggested={build || view ? suggested : undefined}
      onSaved={() => {
        setSetUp(true);
        if (!build || later) window.location.href = '/storykeep';
      }}
      button={build && !later ? 'Continue' : 'Open my StoryKeep'}
      busyButton={build && !later ? 'Saving…' : 'Opening…'}
      onBack={later ? () => setLater(false) : undefined}
    />
  );

  if (error && !facts) {
    return (
      <p className={card} role="alert">
        {error}
      </p>
    );
  }
  if (!facts) return <p className={card}>Loading…</p>;
  if (later && !setUp)
    return <div className="mx-auto max-w-2xl">{makeItYours}</div>;

  if (saved) {
    // Pages and the editor are closed to a site that is not set up.
    if (!setUp) {
      return (
        <div className="mx-auto max-w-2xl space-y-6">
          <p className={card} role="status">
            <strong>Your pages are saved.</strong> One thing before you open
            them.
          </p>
          {makeItYours}
        </div>
      );
    }
    const home = saved.pages.find((item) => item.home) || saved.pages[0];
    return (
      <div className={`mx-auto max-w-2xl ${card}`}>
        <h1
          className="text-2xl font-bold text-gray-900 md:text-3xl"
          role="status"
        >
          {published
            ? 'Your pages are published'
            : 'Your pages are saved as drafts'}
        </h1>
        <p className="mt-2 text-gray-600">
          {published
            ? 'Anyone can see them now.'
            : 'Only people who sign in here can see them.'}
        </p>
        <ul className="mt-4 divide-y divide-gray-100">
          {saved.pages.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between py-3"
            >
              <span className="font-bold text-gray-900">
                {item.title}
                {item.home && (
                  <span className="font-normal text-gray-600">
                    {' '}
                    (home page)
                  </span>
                )}
              </span>
              <a href={`/${item.slug}/edit`} className={textLink}>
                Edit
              </a>
            </li>
          ))}
        </ul>
        {saved.left.length > 0 && (
          <p className="mt-3 text-sm text-gray-700">
            Left out, because this site does not offer it:{' '}
            {saved.left.join(', ')}.
          </p>
        )}
        {error && (
          <p className="mt-3 text-sm font-bold text-red-600" role="alert">
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-4">
          {published && (
            <a href={home.home ? '/' : `/${home.slug}`} className={primary}>
              {home.home ? 'Visit your site' : 'Visit your new page'}
            </a>
          )}
          <a
            href={`/${home.slug}/edit`}
            className={published ? quiet : primary}
          >
            Open {home.home ? 'your home page' : home.title} in the editor
          </a>
          {!published && (
            <button
              type="button"
              className={quiet}
              disabled={stage !== ''}
              onClick={() => {
                setStage('Publishing…');
                setError('');
                publishTogether(saved.pages)
                  .then(() => setPublished(true))
                  .catch((err) =>
                    setError(
                      `Not published: ${err instanceof Error ? err.message : 'try again'}`
                    )
                  )
                  .finally(() => setStage(''));
              }}
            >
              {stage ||
                (saved.pages.length > 1
                  ? 'Publish them together'
                  : 'Publish it')}
            </button>
          )}
        </div>
      </div>
    );
  }

  const saveButton = (finished: boolean) => (
    <button
      type="button"
      className={primary}
      disabled={!finished || stage !== ''}
      onClick={() => void save()}
    >
      {stage || 'Save these drafts'}
    </button>
  );
  const trouble = error && (
    <p className={`mb-6 ${card} font-bold text-red-600`} role="alert">
      {error}
    </p>
  );

  if (build && kit && view) {
    return (
      <div>
        {trouble}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">
              The draft you brought
            </h1>
            <p className="mt-1 text-gray-600">
              {kit.pages.length === 1
                ? 'One page. It is not on your site until you save it.'
                : `${kit.pages.length} pages. They are not on your site until you save them.`}
            </p>
          </div>
          <div className="flex items-center gap-4">
            {saveButton(true)}
            <button
              type="button"
              className={textLink}
              onClick={() => {
                if (
                  !window.confirm(
                    'Put this draft away? Your file stays with you.'
                  )
                )
                  return;
                void press('remove', { id: build }).then(() => setBuild(''));
              }}
            >
              Not this one
            </button>
          </div>
        </div>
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
                  className={`rounded-md px-3 py-1 text-sm font-bold ${index === page ? 'bg-white text-gray-900 ring-1 ring-inset ring-gray-300' : 'text-gray-600 hover:text-gray-900'}`}
                >
                  {index === 0 ? 'Home' : item.title}
                </button>
              ))}
            </div>
          )}
          <DraftFrame
            view={view}
            page={page}
            onPage={setPage}
            seenAs={seenAs}
            onSeenAs={(visitor) => setSeenAs(visitor === seenAs ? '' : visitor)}
            pictures={kitPictures}
          />
        </div>
      </div>
    );
  }

  if (build) {
    return (
      <>
        {trouble}
        <PressBuild
          key={build}
          id={build}
          onView={setView}
          onGone={(why = '') => {
            setProblem(why);
            setBuild('');
          }}
          actions={(_, finished) => saveButton(finished)}
          column
        />
      </>
    );
  }

  const elsewhere = (
    <>
      <a href={`/${homeSlug}/edit`} className={setUp ? textLink : 'hidden'}>
        Start with an empty page
      </a>
      {!setUp && (
        <button
          type="button"
          className={textLink}
          onClick={() => setLater(true)}
        >
          Skip this wizard
        </button>
      )}
    </>
  );

  if (!facts.writes && !bringing) {
    return (
      <div className="mx-auto max-w-5xl">
        <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">
          Start from what you already have
        </h1>
        <p className="mb-6 mt-2 text-gray-600">
          Give the address of your website or YouTube channel, and see a first
          draft of your pages in about a minute. Making one needs our sandbox,
          or your own account with Claude, ChatGPT, Gemini or AssemblyAI.
        </p>
        <NoKey isMain={isMain} onKey={() => void load()} />
        <div className="mt-6 flex flex-wrap gap-4">
          <button
            type="button"
            className={textLink}
            onClick={() => setBringing(true)}
          >
            Bring a draft
          </button>
          {elsewhere}
        </div>
      </div>
    );
  }

  return (
    <PressStart
      key={problem}
      heading={
        <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">
          Start from what you already have
        </h1>
      }
      intro={
        <p className="mt-2 text-gray-600">
          We read what you have published and draft your pages from it. About a
          minute, and nothing is public until you say so.
        </p>
      }
      channels={facts.channels}
      blocks={blocks}
      privacyUrl={privacyUrl}
      mayBring
      way={bringing ? 'bring' : problem ? 'words' : 'address'}
      problem={problem}
      points={
        facts.points && (
          <HostedPoints
            state={facts.points}
            tenantId={tenantId()}
            isMain={isMain}
            onlyWhenShort
          />
        )
      }
      onBegun={(id) => {
        setProblem('');
        setBringing(false);
        setBuild(id);
      }}
    >
      {elsewhere}
    </PressStart>
  );
}
