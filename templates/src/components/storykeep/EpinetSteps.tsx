import { useEffect, useState } from 'react';
import { TractStackAPI, apiErrorMessage } from '@/utils/api';
import {
  answerInWords,
  answersOf,
  missingAnswers,
  newStep,
  stepIsMissing,
  stepKind,
  STEP_KINDS,
  usualSteps,
  type Epinet,
  type EpinetStep,
  type StepKind,
} from '@/utils/journey';
import type { BeliefNode, FullContentMapItem } from '@/types/tractstack';

interface EpinetStepsProps {
  epinetId: string;
  contentMap: FullContentMapItem[];
  onEditing: (editing: boolean) => void;
  // The steps were saved, so the charts are to be fetched again.
  onSaved: () => void;
}

const quietButton =
  'rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-50';
const field =
  'block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-normal text-gray-900';

const api = () =>
  new TractStackAPI(window.TRACTSTACK_CONFIG?.tenantId || 'default');

// The steps of the site's journey, above its chart: seen, and changed.
export default function EpinetSteps({
  epinetId,
  contentMap,
  onEditing,
  onSaved,
}: EpinetStepsProps) {
  const [epinet, setEpinet] = useState<Epinet | null>(null);
  const [questions, setQuestions] = useState<BeliefNode[]>([]);
  // The steps being edited; null while they are only shown.
  const [steps, setSteps] = useState<EpinetStep[] | null>(null);
  const [before, setBefore] = useState<EpinetStep[] | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let gone = false;
    void (async () => {
      const [journey, ids] = await Promise.all([
        api().get(`/api/v1/nodes/epinets/${epinetId}`),
        api().get('/api/v1/nodes/beliefs'),
      ]);
      const beliefIds: string[] = ids.data?.beliefIds || [];
      const beliefs = beliefIds.length
        ? await api().post('/api/v1/nodes/beliefs', { beliefIds })
        : { success: true, data: { beliefs: [] } };
      if (gone) return;
      if (!journey.success || !beliefs.success) {
        setError('The steps could not be loaded.');
        return;
      }
      setEpinet({ ...journey.data, steps: journey.data.steps || [] });
      setQuestions(beliefs.data.beliefs || []);
    })();
    return () => {
      gone = true;
    };
  }, [epinetId]);

  if (!epinet) {
    return error ? <p className="mb-4 text-sm text-red-700">{error}</p> : null;
  }

  const edit = (next: EpinetStep[] | null) => {
    setSteps(next);
    setError('');
    onEditing(next !== null);
  };

  async function save(next: EpinetStep[], close: boolean) {
    if (!epinet) return;
    setSaving(true);
    setError('');
    const response = await api().put(`/api/v1/nodes/epinets/${epinet.id}`, {
      ...epinet,
      steps: next,
    });
    setSaving(false);
    if (!response.success) {
      setError(apiErrorMessage(response, 'The steps could not be saved'));
      return;
    }
    setBefore(epinet.steps);
    setEpinet({ ...epinet, steps: next });
    if (close) edit(null);
    onSaved();
  }

  const gaps = epinet.steps.flatMap((step) =>
    stepKind(step) === 'who' ? missingAnswers(step, questions) : []
  );

  if (steps === null) {
    return (
      <div className="mb-4 text-sm text-gray-700">
        <div className="flex flex-wrap items-center gap-2">
          {epinet.steps.map((step, index) => (
            <span key={index} className="flex items-center gap-2">
              {index > 0 && <span aria-hidden="true">→</span>}
              <span className="font-bold">{step.title}</span>
              {stepIsMissing(step, questions, contentMap) && (
                <span className="text-amber-800">
                  (names something deleted)
                </span>
              )}
            </span>
          ))}
          <button
            type="button"
            className={quietButton}
            onClick={() => edit(epinet.steps)}
          >
            Edit the steps
          </button>
          {before && (
            <button
              type="button"
              className={quietButton}
              disabled={saving}
              onClick={() => void save(before, true)}
            >
              Undo the last change
            </button>
          )}
        </div>
        {gaps.length > 0 && (
          <p className="mt-2 rounded bg-amber-50 px-3 py-2 text-amber-800">
            {gaps.join(', ')} {gaps.length === 1 ? 'is' : 'are'} not in the
            journey, so visitors who said so are drawn as if they never
            answered.{' '}
            <button
              type="button"
              className="font-bold underline"
              disabled={saving}
              onClick={() =>
                void save(
                  epinet.steps.map((step) =>
                    stepKind(step) === 'who'
                      ? {
                          ...step,
                          values: [
                            ...step.values,
                            ...missingAnswers(step, questions),
                          ],
                        }
                      : step
                  ),
                  true
                )
              }
            >
              Add {gaps.length === 1 ? 'it' : 'them'}
            </button>
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-red-700">
            {error}
          </p>
        )}
      </div>
    );
  }

  const change = (index: number, next: Partial<EpinetStep>) =>
    setSteps(
      steps.map((step, i) => (i === index ? { ...step, ...next } : step))
    );
  const move = (index: number, by: number) => {
    const next = [...steps];
    const [step] = next.splice(index, 1);
    next.splice(index + by, 0, step);
    setSteps(next);
  };

  const details = (step: EpinetStep, index: number) => {
    const kind = stepKind(step);
    if (kind === 'who' || kind === 'answer') {
      const asked = questions.filter(
        (item) => (item.scale === 'custom') === (kind === 'who')
      );
      const question = asked.find((item) => item.slug === step.beliefSlug);
      // An answer no longer offered still counts for those who gave it.
      const answers = [
        ...new Set([...(question ? answersOf(question) : []), ...step.values]),
      ];
      return (
        <>
          <label className="block text-sm font-bold text-gray-700">
            Question
            <select
              className={field}
              value={step.beliefSlug}
              onChange={(event) => {
                const next = asked.find(
                  (item) => item.slug === event.target.value
                );
                if (next) {
                  change(index, {
                    beliefSlug: next.slug,
                    values: answersOf(next),
                  });
                }
              }}
            >
              {!question && (
                <option value={step.beliefSlug}>
                  {step.beliefSlug || 'None yet'} (deleted)
                </option>
              )}
              {asked.map((item) => (
                <option key={item.id} value={item.slug}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-4">
            {answers.map((answer) => (
              <label
                key={answer}
                className="flex items-center gap-2 text-sm text-gray-700"
              >
                <input
                  type="checkbox"
                  checked={step.values.includes(answer)}
                  onChange={(event) =>
                    change(index, {
                      values: event.target.checked
                        ? [...step.values, answer]
                        : step.values.filter((value) => value !== answer),
                    })
                  }
                />
                {answerInWords(answer)}
              </label>
            ))}
          </div>
        </>
      );
    }
    if (kind === 'arrive') return null;
    const type = step.objectType === 'Pane' ? 'Pane' : 'StoryFragment';
    const items = contentMap.filter((item) => item.type === type);
    const chosen = step.objectIds || [];
    return (
      <div className="space-y-2">
        <label className="block text-sm font-bold text-gray-700">
          Which {type === 'Pane' ? 'sections' : 'pages'}
          <select
            className={field}
            value=""
            onChange={(event) =>
              change(index, { objectIds: [...chosen, event.target.value] })
            }
          >
            <option value="">
              {chosen.length === 0
                ? `Any ${type === 'Pane' ? 'section' : 'page'}, or choose one`
                : 'Add another'}
            </option>
            {items
              .filter((item) => !chosen.includes(item.id))
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title || item.slug}
                </option>
              ))}
          </select>
        </label>
        {chosen.map((id) => (
          <button
            key={id}
            type="button"
            className={`${quietButton} mr-2`}
            onClick={() => {
              const rest = chosen.filter((other) => other !== id);
              change(index, { objectIds: rest.length ? rest : undefined });
            }}
          >
            {items.find((item) => item.id === id)?.title || 'Deleted'} ✕
            <span className="sr-only"> Remove</span>
          </button>
        ))}
        {kind === 'goal-click' && (
          <p className="text-sm text-gray-600">
            Only links to a page of this site are counted. An email link, or a
            link to another site, is not.
          </p>
        )}
      </div>
    );
  };

  const kinds = (Object.keys(STEP_KINDS) as StepKind[]).filter((kind) => {
    if (kind === 'who' || kind === 'answer') {
      return questions.some(
        (item) =>
          (item.scale === 'custom') === (kind === 'who') &&
          !steps.some((step) => step.beliefSlug === item.slug)
      );
    }
    return !steps.some((step) =>
      kind.startsWith('goal')
        ? step.gateType === 'conversionAction'
        : stepKind(step) === kind
    );
  });

  return (
    <div className="mb-6 rounded-lg border border-gray-200 bg-gray-50 p-4">
      <p className="mb-4 text-sm text-gray-600">
        Each step is a column of the chart. A change applies to the last 28 days
        too, as soon as you save it.
      </p>
      <ol className="space-y-3">
        {steps.map((step, index) => (
          <li
            key={index}
            className="space-y-3 rounded-lg border border-gray-200 bg-white p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-gray-600">
                {STEP_KINDS[stepKind(step)]}
              </span>
              <span className="flex gap-2">
                <button
                  type="button"
                  className={quietButton}
                  disabled={index === 0}
                  aria-label={`Move ${step.title} earlier`}
                  onClick={() => move(index, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className={quietButton}
                  disabled={index === steps.length - 1}
                  aria-label={`Move ${step.title} later`}
                  onClick={() => move(index, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className={quietButton}
                  aria-label={`Remove ${step.title}`}
                  onClick={() => setSteps(steps.filter((_, i) => i !== index))}
                >
                  Remove
                </button>
              </span>
            </div>
            <label className="block text-sm font-bold text-gray-700">
              Name
              <input
                className={field}
                value={step.title}
                maxLength={60}
                onChange={(event) =>
                  change(index, { title: event.target.value })
                }
              />
            </label>
            {details(step, index)}
          </li>
        ))}
      </ol>
      {!steps.some((step) => stepKind(step) === 'section') && (
        <p className="mt-3 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">
          With no step for sections, what people read and click leaves Activity
          Over Time as well.
        </p>
      )}
      {kinds.length > 0 && steps.length < 8 && (
        <label className="mt-4 block text-sm font-bold text-gray-700">
          Add a step
          <select
            className={field}
            value=""
            onChange={(event) => {
              const kind = event.target.value as StepKind;
              const free = questions.filter(
                (item) => !steps.some((step) => step.beliefSlug === item.slug)
              );
              setSteps([...steps, newStep(kind, free)]);
            }}
          >
            <option value="">Choose what counts</option>
            {kinds.map((kind) => (
              <option key={kind} value={kind}>
                {STEP_KINDS[kind]}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void save(steps, true)}
          className="rounded bg-cyan-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-cyan-700 disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save the steps'}
        </button>
        <button
          type="button"
          className={quietButton}
          onClick={() => edit(null)}
        >
          Cancel
        </button>
        <button
          type="button"
          className={quietButton}
          onClick={() => setSteps(usualSteps(questions))}
        >
          Back to the usual steps
        </button>
      </div>
    </div>
  );
}
