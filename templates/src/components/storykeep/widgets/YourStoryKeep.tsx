import { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import CheckCircleIcon from '@heroicons/react/24/solid/CheckCircleIcon';
import { fullContentMapStore } from '@/stores/analytics';
import { announceBrandChange, onBrandChange } from '@/stores/navigation';
import { takeSetupReturn } from '@/utils/setupReturn';
import { TractStackAPI } from '@/utils/api';
import { getAdvancedConfigStatus } from '@/utils/api/advancedConfig';
import { saveSetupFields, type SetupFields } from '@/utils/api/brandConfig';
import {
  bunnySettingsToFix,
  getBunnyLibraryStatus,
} from '@/utils/api/bunnyConfig';
import { getDomainsState } from '@/utils/api/domains';
import { getFeatures, type FeatureId } from '@/utils/api/featuresConfig';
import { getResourcesByCategory } from '@/utils/api/resourceConfig';
import { transcriptHelpers } from '@/utils/api/transcriptHelpers';
import { BUNNY_VIDEO_CATEGORY } from '@/constants/bunnyVideo';
import { goBackendUrl } from '@/utils/goBackend';
import { getYouTubeSettings } from '@/utils/api/youtubeConfig';
import { press } from '@/utils/press/api';
import { buildBlockPage } from '@/utils/compositor/blockPage';
import { executeSavePipeline } from '@/utils/compositor/savePipeline';
import { fullContentMapStore as editorContentMapStore } from '@/stores/storykeep';
import AskVisitors from './AskVisitors';
import SetupDialog from './SetupDialog';
import {
  STORY_KINDS,
  canDo,
  coreSteps,
  isSettled,
  kindSteps,
  polishSteps,
  shownKinds,
  withKind,
  whoDoes,
  type KindFacts,
  type SetupStep,
  type StepRole,
} from '@/utils/setupSteps';
import type {
  BrandConfig,
  DomainsState,
  FullContentMapItem,
} from '@/types/tractstack';

interface YourStoryKeepProps {
  fullContentMap: FullContentMapItem[];
  homeSlug: string;
  brandConfig: BrandConfig;
  role?: string | null;
  // In full on StoryKeep's first screen; one line that leads there on every other.
  open: boolean;
}

const tenantId = () => window.TRACTSTACK_CONFIG?.tenantId || 'default';

// What the kinds' paths read, besides the content map. What cannot be read leaves its
// step open: it is never called done without knowing.
async function loadKindFacts(
  kinds: FeatureId[],
  isAdmin: boolean
): Promise<Omit<KindFacts, 'contentMap'>> {
  const [features, advanced] = await Promise.all([
    getFeatures(tenantId()),
    getAdvancedConfigStatus(tenantId()).catch(() => null),
  ]);
  const facts: Omit<KindFacts, 'contentMap'> = {
    features,
    advanced,
    bunnyToFix: null,
    hasTranscript: false,
    hasMoment: false,
    videoPageIds: [],
  };
  if (!kinds.includes('video')) return facts;

  if (features.modules.bunny && isAdmin) {
    facts.bunnyToFix = await getBunnyLibraryStatus(tenantId())
      .then(bunnySettingsToFix)
      .catch(() => null);
  }
  const videos = await getResourcesByCategory(
    tenantId(),
    BUNNY_VIDEO_CATEGORY
  ).catch(() => []);
  const read = (key: string) =>
    videos
      .map((video) => video.optionsPayload?.[key])
      .filter((value): value is string => !!value && typeof value === 'string');
  facts.videoPageIds = read('pageStoryFragmentId');
  const transcripts = read('transcriptId');
  facts.hasTranscript = transcripts.length > 0;
  // A page made from a video was made from its moments.
  facts.hasMoment = facts.videoPageIds.length > 0;
  if (features.features.find((item) => item.id === 'video')?.enabled) {
    for (const id of transcripts) {
      if (facts.hasMoment) break;
      facts.hasMoment = await transcriptHelpers
        .getMoments(id)
        .then((moments) => moments.length > 0)
        .catch(() => false);
    }
  }
  return facts;
}

interface StepRowProps {
  step: SetupStep;
  role: StepRole;
  skipped: string[];
  // The first step still open is the one to do next.
  next: boolean;
  onSkip: (key: string, skip: boolean) => void;
  // Makes the first page of a kind; `making` is the one being made.
  onMake: (kind: FeatureId) => void;
  onOpenForm: (step: SetupStep) => void;
  making: FeatureId | null;
}

function StepRow({
  step,
  role,
  skipped,
  next,
  onSkip,
  onMake,
  onOpenForm,
  making,
}: StepRowProps) {
  const setAside = !step.done && skipped.includes(step.key);
  if (step.done || setAside) {
    return (
      <li className="flex flex-wrap items-center gap-2 py-2 text-sm text-gray-600">
        <CheckCircleIcon
          className={`h-5 w-5 flex-shrink-0 ${step.done ? 'text-green-600' : 'text-gray-300'}`}
          aria-hidden="true"
        />
        <span>{step.title}</span>
        {setAside && (
          <>
            <span className="text-xs text-gray-500">Not for me</span>
            <button
              type="button"
              onClick={() => onSkip(step.key, false)}
              className="text-xs font-bold text-cyan-700 underline hover:text-cyan-800"
              aria-label={`Bring back: ${step.title}`}
            >
              Bring back
            </button>
          </>
        )}
      </li>
    );
  }
  const able = canDo(step, role);
  const buttonClass = next
    ? 'rounded-md bg-cyan-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-cyan-700 disabled:opacity-50'
    : 'rounded-md bg-white px-3 py-1.5 text-sm font-bold text-cyan-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50';
  return (
    <li className="flex flex-col gap-2 py-3 md:flex-row md:items-center md:justify-between">
      <div className="flex gap-2">
        <span
          className="mt-0.5 h-5 w-5 flex-shrink-0 rounded-full border-2 border-gray-300"
          aria-hidden="true"
        />
        <div>
          <p className="text-sm font-bold text-gray-900">{step.title}</p>
          <p className="text-sm text-gray-600">
            {step.detail}
            {!able ? (
              <strong> {whoDoes(step)}</strong>
            ) : (
              step.blocked && <strong> {step.blocked}</strong>
            )}
          </p>
        </div>
      </div>
      <div className="flex flex-shrink-0 items-center gap-3 pl-7 md:pl-0">
        <button
          type="button"
          onClick={() => onSkip(step.key, true)}
          className="text-xs text-gray-500 underline hover:text-gray-700"
          aria-label={`Not for me: ${step.title}`}
        >
          Not for me
        </button>
        {able && !step.blocked && step.make && (
          <button
            type="button"
            disabled={making !== null}
            onClick={() => onMake(step.make!)}
            className={buttonClass}
          >
            {making === step.make ? 'Making it...' : step.button}
          </button>
        )}
        {able && !step.blocked && step.form && (
          <button
            type="button"
            onClick={() => onOpenForm(step)}
            className={buttonClass}
          >
            {step.button}
          </button>
        )}
        {able && !step.blocked && !step.make && !step.form && (
          <a href={step.href} className={buttonClass}>
            {step.button}
          </a>
        )}
      </div>
    </li>
  );
}

function StepList({
  steps,
  highlight = true,
  ...rest
}: { steps: SetupStep[]; highlight?: boolean } & Omit<
  StepRowProps,
  'step' | 'next'
>) {
  const next = highlight
    ? steps.find(
        (step) => !isSettled(step, rest.skipped) && canDo(step, rest.role)
      )?.key
    : undefined;
  return (
    <ul className="divide-y divide-gray-100">
      {steps.map((step) => (
        <StepRow
          key={step.key}
          step={step}
          next={step.key === next}
          {...rest}
        />
      ))}
    </ul>
  );
}

// Your StoryKeep: what this site still needs, and a way to each kind of story the owner
// keeps. Any step can be done in any order, or set aside.
export default function YourStoryKeep({
  fullContentMap,
  homeSlug,
  brandConfig,
  role,
  open,
}: YourStoryKeepProps) {
  const isAdmin = role === 'admin';
  const $contentMap = useStore(fullContentMapStore);
  const contentMap =
    $contentMap?.data?.length > 0 ? $contentMap.data : fullContentMap;

  const [stepRole, setStepRole] = useState<StepRole>(
    isAdmin ? 'admin' : 'editor'
  );
  const [homeMenuId, setHomeMenuId] = useState('');
  // A first draft that is not saved yet.
  const [drafting, setDrafting] = useState(false);
  const [making, setMaking] = useState<FeatureId | null>(null);
  const [domains, setDomains] = useState<DomainsState | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [kindFacts, setKindFacts] = useState<Omit<
    KindFacts,
    'contentMap'
  > | null>(null);
  const [kindFactsError, setKindFactsError] = useState(false);
  // What was saved here, ahead of the config the page was given.
  const [saved, setSaved] = useState<Partial<BrandConfig>>({});
  const [saveError, setSaveError] = useState('');
  // Opened by a step's link (?ask).
  const [asking, setAsking] = useState(() =>
    new URLSearchParams(window.location.search).has('ask')
  );

  // The step whose form is open over the page.
  const [formStep, setFormStep] = useState<Pick<
    SetupStep,
    'key' | 'title' | 'detail' | 'form'
  > | null>(null);
  const [notice, setNotice] = useState('');
  // Raised to read again how far the kinds are.
  const [refresh, setRefresh] = useState(0);
  useEffect(() => onBrandChange(() => setRefresh((count) => count + 1)), []);

  // Back from Google: a connection is said, and a failure opens the form that explains it.
  useEffect(() => {
    const back = open ? takeSetupReturn(window.location.search) : null;
    if (!back) return;
    const calendar = back.leftFor === 'calendar';
    if (back.connected) {
      setNotice(
        calendar ? 'Your calendar is connected.' : 'Your channel is connected.'
      );
      history.replaceState(history.state, '', '/storykeep');
      return;
    }
    setFormStep({
      key: calendar ? 'bookings.calendar' : 'youtube.channel',
      title: calendar ? 'Connect your calendar' : 'Connect your channel',
      detail: '',
      form: back.leftFor,
    });
  }, []);

  const current: BrandConfig = { ...brandConfig, ...saved };
  const skipped = current.SETUP_SKIPPED ?? [];
  const kinds = shownKinds(current);
  const kindsKey = kinds.join();

  // The domains state is given to a site's main admin only, on an install that could
  // act on it. For everyone else there is none, and no step.
  useEffect(() => {
    void (async () => {
      const api = new TractStackAPI(tenantId());
      const [me, home, domainsState] = await Promise.all([
        isAdmin
          ? api.get<{ isMain?: boolean }>('/api/v1/auth/me').catch(() => null)
          : null,
        api
          .get<{ menuId?: string }>('/api/v1/nodes/storyfragments/home')
          .catch(() => null),
        getDomainsState(tenantId()).catch(() => null),
      ]);
      if (me?.data?.isMain) setStepRole('main');
      setHomeMenuId(home?.data?.menuId || '');
      setDomains(domainsState);
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!open) return;
    press('current')
      .then((answer) => setDrafting(Boolean(answer.id)))
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open || kinds.length === 0) return;
    let cancelled = false;
    setKindFactsError(false);
    loadKindFacts(kinds, isAdmin)
      .then((facts) => {
        if (!cancelled) setKindFacts(facts);
      })
      .catch((error) => {
        console.error('Could not read how far the setup is:', error);
        if (!cancelled) setKindFactsError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, kindsKey, refresh]);

  const closeForm = () => {
    setFormStep(null);
    setRefresh((count) => count + 1);
    if (window.location.search) {
      history.replaceState(history.state, '', '/storykeep');
    }
  };

  // A step's form closes by itself once the site says the step is done.
  const formStepDone =
    formStep !== null &&
    [
      ...coreSteps({
        brandConfig: current,
        contentMap,
        homeSlug,
        homeHasMenu: homeMenuId !== '',
        domains,
      }),
      ...polishSteps(current),
      ...(kindFacts
        ? kinds.flatMap((id) => kindSteps(id, { ...kindFacts, contentMap }))
        : []),
    ].some((step) => step.key === formStep.key && step.done);
  useEffect(() => {
    if (!formStepDone || !formStep) return;
    setNotice(`Done: ${formStep.title}.`);
    closeForm();
  }, [formStepDone]);

  if (!loaded) return null;

  const save = async (fields: SetupFields) => {
    const before = saved;
    setSaveError('');
    setSaved({ ...saved, ...fields });
    try {
      await saveSetupFields(tenantId(), fields);
      announceBrandChange();
    } catch (error) {
      setSaved(before);
      setSaveError(
        `Not saved: ${error instanceof Error ? error.message : 'try again'}`
      );
    }
  };
  const onSkip = (key: string, skip: boolean) =>
    void save({
      SETUP_SKIPPED: skip
        ? [...skipped, key]
        : skipped.filter((item) => item !== key),
    });

  // Makes a kind's first page, as a draft, and opens it in the editor.
  const onMake = async (kind: FeatureId) => {
    setSaveError('');
    setMaking(kind);
    try {
      const live =
        kind === 'youtube' &&
        (await getYouTubeSettings(tenantId())
          .then((settings) => settings.trackBroadcasts)
          .catch(() => false));
      // The save finds the page's tractstack in the editor's list.
      editorContentMapStore.set(contentMap);
      const built = buildBlockPage(kind, {
        takenSlugs: contentMap.map((item) => item.slug),
        menuId: homeMenuId,
        live,
      });
      await executeSavePipeline(
        built.ctx,
        {
          slug: built.slug,
          isContext: false,
          isCreateMode: true,
          tenantId: tenantId(),
          backendUrl: goBackendUrl(),
          pendingHomePageId: null,
        },
        {
          setStage: () => {},
          setProgress: () => {},
          setStageProgress: () => {},
          logDebug: () => {},
          setIsIndeterminateStage: () => {},
        }
      );
      window.location.href = `/${built.slug}/edit`;
    } catch (error) {
      setMaking(null);
      setSaveError(
        `The page was not made: ${error instanceof Error ? error.message : 'try again'}`
      );
    }
  };

  const core = coreSteps({
    brandConfig: current,
    contentMap,
    homeSlug,
    homeHasMenu: homeMenuId !== '',
    domains,
  });
  const polish = polishSteps(current);
  const settled = (steps: SetupStep[]) =>
    steps.filter((step) => isSettled(step, skipped)).length;
  const coreDone = settled(core) === core.length;
  const allDone = coreDone && settled(polish) === polish.length;
  const shared = {
    role: stepRole,
    skipped,
    onSkip,
    onMake: (kind: FeatureId) => void onMake(kind),
    onOpenForm: setFormStep,
    making,
  };

  if (!open) {
    if (coreDone) return null;
    const next = core.find((step) => !isSettled(step, skipped));
    return (
      <a
        href="/storykeep"
        className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 hover:bg-white"
      >
        <span>
          <strong className="text-gray-900">Your StoryKeep:</strong>{' '}
          {settled(core)} of {core.length} done.
          {next ? ` Next: ${next.title}.` : ''}
        </span>
        <span className="font-bold text-cyan-700">Open</span>
      </a>
    );
  }

  if (asking) {
    return (
      <AskVisitors
        contentMap={contentMap}
        homeSlug={homeSlug}
        onClose={() => {
          setAsking(false);
          history.replaceState(history.state, '', '/storykeep');
        }}
      />
    );
  }

  const others = STORY_KINDS.filter((kind) => !kinds.includes(kind.id));

  return (
    <section
      aria-label="Your StoryKeep"
      className="mb-8 rounded-lg border border-gray-200 bg-white p-4 shadow-sm md:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-gray-900">Your StoryKeep</h2>
        <span className="rounded-full bg-cyan-50 px-3 py-1 text-sm font-bold text-cyan-800">
          {coreDone ? 'All set' : `${settled(core)} of ${core.length} done`}
        </span>
      </div>
      {notice && (
        <p className="mt-2 text-sm font-bold text-green-700" role="status">
          {notice}
        </p>
      )}
      {drafting && (
        <p className="mt-3 rounded-md bg-cyan-50 p-3 text-sm text-gray-800">
          You have a first draft that is not saved yet.{' '}
          <a
            href="/storykeep/start"
            className="font-bold text-cyan-700 underline hover:text-cyan-800"
          >
            Go back to it
          </a>
        </p>
      )}
      {saveError && (
        <p className="mt-2 text-sm font-bold text-red-600" role="alert">
          {saveError}
        </p>
      )}

      {allDone ? null : coreDone ? (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-bold text-cyan-700">
            See the steps
          </summary>
          <StepList steps={core} {...shared} />
        </details>
      ) : (
        <div className="mt-2">
          <StepList steps={core} {...shared} />
        </div>
      )}

      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-bold text-cyan-700">
          {allDone
            ? 'See the steps'
            : `Polish (${settled(polish)} of ${polish.length} done)`}
        </summary>
        <StepList
          steps={allDone ? [...core, ...polish] : polish}
          highlight={false}
          {...shared}
        />
      </details>

      {kinds.map((id) => {
        const kind = STORY_KINDS.find((item) => item.id === id)!;
        const steps = kindFacts
          ? kindSteps(id, { ...kindFacts, contentMap })
          : [];
        const finished = steps.length > 0 && settled(steps) === steps.length;
        const reached = steps.at(-1)?.done === true;
        return (
          <details
            key={id}
            className="mt-4 rounded-md border border-gray-200 p-4"
            open={steps.length > 0 && !finished}
          >
            <summary className="cursor-pointer">
              <span className="text-base font-bold text-gray-900">
                {kind.label}
              </span>{' '}
              <span className="text-sm text-gray-600">
                {reached
                  ? `✓ ${kind.finish}`
                  : steps.length > 0
                    ? `${settled(steps)} of ${steps.length} done. The finish: ${kind.finish.charAt(0).toLowerCase()}${kind.finish.slice(1)}.`
                    : kindFactsError
                      ? 'Could not be read. Reload the page to try again.'
                      : 'Loading...'}
              </span>
            </summary>
            {steps.length > 0 && <StepList steps={steps} {...shared} />}
            {isAdmin && (
              <button
                type="button"
                onClick={() =>
                  void save({
                    STORYKEEPER_KINDS: withKind(current, id, false),
                  })
                }
                className="mt-2 text-xs text-gray-500 underline hover:text-gray-700"
              >
                Take {kind.label} off this list
              </button>
            )}
          </details>
        );
      })}

      {isAdmin && others.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-gray-600">
          <span>{kinds.length > 0 ? 'Also:' : 'You can also keep:'}</span>
          {others.map((kind) => (
            <button
              key={kind.id}
              type="button"
              title={`${kind.line} Needs: ${kind.needs.join(', ')}.`}
              onClick={() =>
                void save({
                  STORYKEEPER_KINDS: withKind(current, kind.id, true),
                })
              }
              className="rounded-full bg-white px-3 py-1 font-bold text-cyan-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50"
            >
              {kind.label}
            </button>
          ))}
        </div>
      )}
      {formStep?.form && (
        <SetupDialog
          title={formStep.title}
          description={formStep.detail}
          form={formStep.form}
          brandConfig={current}
          role={stepRole}
          onClose={closeForm}
        />
      )}
    </section>
  );
}
