import { useStore } from '@nanostores/react';
import {
  epinetCustomFilters,
  getEpinetCustomFilters,
  setEpinetCustomFilters,
  type EpinetFiltersState,
  type SliceGroup,
} from '@/stores/analytics';

// Which visitors the whole Dashboard is about. A visitor holds many identities at once:
// one from each group can be chosen together, and every number below follows.

const QUESTION = 'q:';
const NAMES: Record<string, string> = {
  arrival: 'Visits',
  known: 'Leads',
  campaign: 'Came from',
};
const EVERYONE: Partial<EpinetFiltersState> = {
  visitorType: 'all',
  arrival: null,
  campaign: null,
  appliedFilters: [],
};

const groupName = (group: SliceGroup) => group.name || NAMES[group.id];

function chosenIn(state: EpinetFiltersState, id: string): string {
  if (id === 'arrival') return state.arrival || '';
  if (id === 'known')
    return state.visitorType === 'all' ? '' : state.visitorType;
  if (id === 'campaign') return state.campaign || '';
  const slug = id.slice(QUESTION.length);
  return (
    state.appliedFilters.find((filter) => filter.beliefSlug === slug)?.value ||
    ''
  );
}

function choose(id: string, value: string): Partial<EpinetFiltersState> {
  if (id === 'arrival') {
    return { arrival: (value || null) as EpinetFiltersState['arrival'] };
  }
  if (id === 'known') {
    return {
      visitorType: (value || 'all') as EpinetFiltersState['visitorType'],
    };
  }
  if (id === 'campaign') return { campaign: value || null };
  const slug = id.slice(QUESTION.length);
  const others = getEpinetCustomFilters().appliedFilters.filter(
    (filter) => filter.beliefSlug !== slug
  );
  return {
    appliedFilters: value ? [...others, { beliefSlug: slug, value }] : others,
  };
}

export default function TrafficSlices() {
  const state = useStore(epinetCustomFilters);
  const { slices, splitBy } = state;
  if (slices.length === 0) return null;

  const update = (change: Partial<EpinetFiltersState>) =>
    setEpinetCustomFilters(window.TRACTSTACK_CONFIG?.tenantId || 'default', {
      ...getEpinetCustomFilters(),
      ...change,
    });
  const sliced = slices.some((group) => chosenIn(state, group.id));
  const pill = (on: boolean) =>
    `rounded-full px-3 py-1 text-sm font-bold ${on ? 'bg-cyan-600 text-white shadow-sm' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`;

  return (
    <section
      aria-label="Which visitors"
      className="mb-6 rounded-lg border border-gray-200 bg-white p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={!sliced}
          className={pill(!sliced)}
          onClick={() => update(EVERYONE)}
        >
          Everyone
        </button>
        <span className="text-sm text-gray-600">
          {sliced
            ? 'Everything below is about the visitors you chose.'
            : 'Choose one from each row, and everything below follows.'}
        </span>
      </div>
      {slices.map((group) => {
        const chosen = chosenIn(state, group.id);
        return (
          <div
            key={group.id}
            role="group"
            aria-label={groupName(group)}
            className="mt-3 flex flex-wrap items-center gap-2"
          >
            <span className="text-sm font-bold text-gray-900">
              {groupName(group)}
            </span>
            {group.options.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={chosen === option.value}
                className={pill(chosen === option.value)}
                onClick={() =>
                  update(
                    choose(
                      group.id,
                      chosen === option.value ? '' : option.value
                    )
                  )
                }
              >
                {option.name} ({option.visitors})
              </button>
            ))}
          </div>
        );
      })}
      <label className="mt-4 flex flex-wrap items-center gap-2 text-sm text-gray-700">
        Start the journey chart with
        <select
          value={splitBy}
          onChange={(event) => update({ splitBy: event.target.value })}
          className="rounded-md border border-gray-300 bg-white px-2 py-1 text-sm"
        >
          <option value="">its own steps</option>
          {slices.map((group) => (
            <option key={group.id} value={group.id}>
              {group.id === 'arrival'
                ? 'New and returning'
                : group.id === 'known'
                  ? 'Known leads and anonymous'
                  : groupName(group)}
            </option>
          ))}
          {splitBy && !slices.some((group) => group.id === splitBy) && (
            <option value={splitBy}>{NAMES[splitBy] || 'A question'}</option>
          )}
        </select>
      </label>
      <p className="mt-3 text-xs text-gray-600">
        Returning means the same browser. An answer stays with a visitor for a
        day, or for as long as they let the site remember them.
      </p>
    </section>
  );
}
