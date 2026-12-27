import { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  epinetCustomFilters,
  getEpinetCustomFilters,
  setEpinetCustomFilters,
} from '@/stores/analytics';
import {
  loadOrphanAnalysis,
  orphanAnalysisStore,
} from '@/stores/orphanAnalysis';
import { TractStackAPI, apiErrorMessage } from '@/utils/api';
import { setPagePublished } from '@/utils/api/pagePublish';
import {
  isSliced,
  matchingPages,
  whyNotDelete,
  type PageInsight,
} from '@/utils/pagesView';
import CampaignsModal from '@/components/storykeep/CampaignsModal';
import type { FullContentMapItem } from '@/types/tractstack';

interface PagesViewProps {
  fullContentMap: FullContentMapItem[];
  homeSlug: string;
  onRefresh: () => Promise<void>;
}

const PER_SCREEN = 24;
const RANGES = [
  { hours: 24, name: '24 hours' },
  { hours: 168, name: '7 days' },
  { hours: 672, name: '28 days' },
];

const button =
  'rounded bg-cyan-600 px-3 py-1.5 text-center text-sm font-bold text-white hover:bg-cyan-700';
const quietButton =
  'rounded bg-gray-100 px-3 py-1.5 text-center text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-50';
const pill = (on: boolean) =>
  `rounded-full px-3 py-1 text-sm font-bold ${on ? 'bg-cyan-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`;

const tenant = () => window.TRACTSTACK_CONFIG?.tenantId || 'default';
const count = (n: number, one: string, many: string) => (
  <>
    <strong className="text-gray-900">
      {new Intl.NumberFormat().format(n)}
    </strong>{' '}
    {n === 1 ? one : many}
  </>
);

// The site's pages, each with what people did there, where they came from and whom it
// speaks to, and everything that can be done to it.
export default function PagesView({
  fullContentMap,
  homeSlug,
  onRefresh,
}: PagesViewProps) {
  const filters = useStore(epinetCustomFilters);
  const usage = useStore(orphanAnalysisStore);
  const [insights, setInsights] = useState<Map<string, PageInsight> | null>(
    null
  );
  const [problem, setProblem] = useState('');
  const [query, setQuery] = useState('');
  const [draftsOnly, setDraftsOnly] = useState(false);
  const [byName, setByName] = useState(false);
  const [shown, setShown] = useState(PER_SCREEN);
  const [hours, setHours] = useState(168);
  const [shareFor, setShareFor] = useState<string | null>(null);
  const [busy, setBusy] = useState('');

  const { campaign, arrival, visitorType, appliedFilters } = filters;
  const sliced = isSliced(filters);

  useEffect(() => {
    loadOrphanAnalysis();
  }, []);

  useEffect(() => {
    let gone = false;
    let timer: number | undefined;
    const params = new URLSearchParams({ startHour: String(hours) });
    if (campaign) params.set('campaign', campaign);
    if (arrival) params.set('arrival', arrival);
    if (visitorType !== 'all') params.set('visitorType', visitorType);
    if (appliedFilters.length) {
      params.set('appliedFilters', JSON.stringify(appliedFilters));
    }
    const load = async (tries: number) => {
      const response = await new TractStackAPI(tenant()).get(
        `/api/v1/analytics/pages?${params}`
      );
      if (gone) return;
      if (response.success && response.data?.status !== 'loading') {
        setProblem('');
        setInsights(
          new Map(
            (response.data.pages as PageInsight[]).map((page) => [
              page.id,
              page,
            ])
          )
        );
      } else if (tries > 0) {
        timer = window.setTimeout(() => void load(tries - 1), 2000);
      } else {
        setProblem('The numbers are not ready. Please try again in a minute.');
      }
    };
    setInsights(null);
    void load(10);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [hours, campaign, arrival, visitorType, appliedFilters]);

  const pages = useMemo(
    () =>
      matchingPages(fullContentMap, {
        query,
        draftsOnly,
        byName,
        homeSlug,
        insights,
      }),
    [fullContentMap, query, draftsOnly, byName, homeSlug, insights]
  );
  const hasDrafts = fullContentMap.some(
    (item) => item.type === 'StoryFragment' && item.isPublished === false
  );

  async function act(id: string, work: () => Promise<void>) {
    setBusy(id);
    setProblem('');
    try {
      await work();
      await onRefresh();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'That did not work.');
    }
    setBusy('');
  }

  const publish = (page: FullContentMapItem) =>
    act(page.id, () => setPagePublished(tenant(), page.id, true));

  const remove = (page: FullContentMapItem) => {
    if (!confirm(`Delete "${page.title}"? This cannot be undone.`)) return;
    void act(page.id, async () => {
      const response = await new TractStackAPI(tenant()).request(
        `/api/v1/nodes/storyfragments/${page.id}`,
        { method: 'DELETE' }
      );
      if (!response.success) {
        throw new Error(
          apiErrorMessage(response, 'The page could not be deleted')
        );
      }
      loadOrphanAnalysis();
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-gray-900">Pages</h2>
        <div className="flex flex-wrap gap-2">
          <a href="/create/edit" className={button}>
            New page
          </a>
          <a href="/storykeep/start" className={quietButton}>
            From your website or channel
          </a>
          <a href="/context/create/edit" className={quietButton}>
            New side page
          </a>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label="Find a page"
          placeholder="Find a page"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setShown(PER_SCREEN);
          }}
          className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
        />
        <span role="group" aria-label="Dates" className="flex gap-2">
          {RANGES.map((range) => (
            <button
              key={range.hours}
              type="button"
              aria-pressed={hours === range.hours}
              className={pill(hours === range.hours)}
              onClick={() => setHours(range.hours)}
            >
              {range.name}
            </button>
          ))}
        </span>
        <span role="group" aria-label="Order" className="flex gap-2">
          <button
            type="button"
            aria-pressed={!byName}
            className={pill(!byName)}
            onClick={() => setByName(false)}
          >
            Most visited
          </button>
          <button
            type="button"
            aria-pressed={byName}
            className={pill(byName)}
            onClick={() => setByName(true)}
          >
            By name
          </button>
        </span>
        {(hasDrafts || draftsOnly) && (
          <button
            type="button"
            aria-pressed={draftsOnly}
            className={pill(draftsOnly)}
            onClick={() => setDraftsOnly(!draftsOnly)}
          >
            Drafts
          </button>
        )}
      </div>

      {sliced && (
        <p className="rounded bg-cyan-50 px-3 py-2 text-sm text-gray-900">
          These numbers are for the visitors you chose in Analytics.{' '}
          <button
            type="button"
            className="font-bold underline"
            onClick={() =>
              setEpinetCustomFilters(tenant(), {
                ...getEpinetCustomFilters(),
                campaign: null,
                arrival: null,
                visitorType: 'all',
                appliedFilters: [],
              })
            }
          >
            Count everyone
          </button>
        </p>
      )}
      {problem && (
        <p
          role="alert"
          className="rounded bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {problem}
        </p>
      )}
      {pages.length === 0 && (
        <p className="py-12 text-center text-sm text-gray-600">
          No page matches.
        </p>
      )}

      <ul className="space-y-3">
        {pages.slice(0, shown).map((page) => {
          const side = page.type === 'Pane';
          const address = side ? `/context/${page.slug}` : `/${page.slug}`;
          const home = !side && page.slug === homeSlug;
          const draft = page.isPublished === false;
          const insight = insights?.get(page.id);
          const why = side ? '' : whyNotDelete(page, homeSlug, usage);
          return (
            <li
              key={page.id}
              className="flex flex-col gap-4 rounded-lg border border-gray-200 bg-white p-4 md:flex-row"
            >
              <img
                src={page.thumbSrc || '/static.jpg'}
                srcSet={page.thumbSrcSet || undefined}
                alt=""
                className="hidden rounded-md object-cover md:block"
                style={{ width: 160, height: 84 }}
              />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`${address}/edit`}
                    className="font-bold text-gray-900 underline"
                  >
                    {page.title || page.slug}
                  </a>
                  {home && (
                    <span className="rounded-full bg-blue-100 px-2 text-xs font-bold text-blue-800">
                      Home
                    </span>
                  )}
                  {draft && (
                    <span className="rounded-full bg-amber-100 px-2 text-xs font-bold text-amber-800">
                      Draft
                    </span>
                  )}
                  {side && (
                    <span className="rounded-full bg-gray-100 px-2 text-xs font-bold text-gray-700">
                      Side page
                    </span>
                  )}
                  <span className="break-all text-sm text-gray-500">
                    {home ? '/' : address}
                  </span>
                </div>
                {!side && (
                  <p className="text-sm text-gray-600">
                    {!insights
                      ? problem
                        ? ''
                        : 'Counting...'
                      : insight && insight.visitors > 0
                        ? [
                            count(insight.visitors, 'visitor', 'visitors'),
                            count(
                              insight.readers,
                              'read something',
                              'read something'
                            ),
                            count(insight.clickers, 'clicked', 'clicked'),
                          ].map((part, index) => (
                            <span key={index}>
                              {index > 0 && ' · '}
                              {part}
                            </span>
                          ))
                        : draft
                          ? 'Nobody can open this yet.'
                          : 'Nobody has opened this in these dates.'}
                  </p>
                )}
                {insight?.cameFrom && (
                  <p className="text-sm text-gray-600">
                    Most came from{' '}
                    <strong className="text-gray-900">
                      {insight.cameFrom}
                    </strong>
                  </p>
                )}
                {insight && insight.speaksTo.length > 0 && (
                  <p className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
                    Speaks to
                    {insight.speaksTo.map((name) => (
                      <span
                        key={name}
                        className="rounded-full bg-cyan-50 px-2 text-xs font-bold text-cyan-700"
                      >
                        {name}
                      </span>
                    ))}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <a href={`${address}/edit`} className={button}>
                    Edit
                  </a>
                  <a
                    href={address}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={quietButton}
                  >
                    View
                  </a>
                  {!side && draft && (
                    <button
                      type="button"
                      className={quietButton}
                      disabled={busy === page.id}
                      onClick={() => void publish(page)}
                    >
                      Publish
                    </button>
                  )}
                  {!side && !draft && (
                    <button
                      type="button"
                      className={quietButton}
                      onClick={() => setShareFor(page.slug)}
                    >
                      Share a link
                    </button>
                  )}
                  {!side && (
                    <button
                      type="button"
                      className={quietButton}
                      disabled={why !== '' || busy === page.id}
                      title={why || undefined}
                      onClick={() => remove(page)}
                    >
                      Delete
                    </button>
                  )}
                </div>
                {why && !home && <p className="text-xs text-gray-500">{why}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {pages.length > shown && (
        <button
          type="button"
          className={quietButton}
          onClick={() => setShown(shown + PER_SCREEN)}
        >
          Show more ({pages.length - shown})
        </button>
      )}

      <CampaignsModal
        open={shareFor !== null}
        newFor={shareFor || undefined}
        onClose={() => setShareFor(null)}
        fullContentMap={fullContentMap}
        homeSlug={homeSlug}
      />
    </div>
  );
}
