import { useState } from 'react';
import { navigate } from 'astro:transitions/client';
import { createBelief } from '@/utils/api/beliefConfig';
import {
  MAX_ANSWERS,
  MIN_ANSWERS,
  answerError,
  leaveQuestionFor,
  questionError,
  questionSlug,
} from '@/utils/compositor/visitorQuestion';
import StringInput from '@/components/form/StringInput';
import type { FullContentMapItem } from '@/types/tractstack';

interface AskVisitorsProps {
  contentMap: FullContentMapItem[];
  homeSlug: string;
  onClose: () => void;
}

// One form for what used to take three places: it makes the question, then opens the page
// in the editor with the question and a section for each answer added, not yet saved.
export default function AskVisitors({
  contentMap,
  homeSlug,
  onClose,
}: AskVisitorsProps) {
  const pages = contentMap
    .filter((item) => item.type === 'StoryFragment' && item.panes?.length)
    .sort((a, b) => Number(b.slug === homeSlug) - Number(a.slug === homeSlug));
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState<string[]>(['', '']);
  const [page, setPage] = useState(pages[0]?.slug ?? '');
  // An error shows once its field has been left, or the form sent.
  const [left, setLeft] = useState<Record<string, boolean>>({});
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const shown = (key: string, text: string, message: string) =>
    sent || (left[key] && text !== '') ? message : '';
  const leave = (key: string) => setLeft((now) => ({ ...now, [key]: true }));

  const submit = async () => {
    setSent(true);
    setError('');
    if (
      questionError(question) ||
      answers.some((answer) => answerError(answer, answers))
    ) {
      return;
    }
    setBusy(true);
    try {
      const text = question.trim();
      const values = answers.map((answer) => answer.trim());
      const slug = questionSlug(
        text,
        contentMap
          .filter((item) => item.type === 'Belief')
          .map((item) => item.slug)
      );
      await createBelief(window.TRACTSTACK_CONFIG?.tenantId || 'default', {
        id: crypto.randomUUID(),
        title: text,
        slug,
        scale: 'custom',
        customValues: values,
      });
      leaveQuestionFor(page, { slug, question: text, answers: values });
      navigate(`/${page}/edit?ask`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save');
      setBusy(false);
    }
  };

  const heading = (
    <div className="flex items-start justify-between gap-4">
      <div>
        <h2 className="text-lg font-bold text-gray-900">
          Speak to different visitors
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          Ask a question on a page. Each visitor then sees the section meant for
          their answer.
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="flex-shrink-0 text-sm font-bold text-gray-600 underline hover:text-gray-900"
      >
        Close
      </button>
    </div>
  );
  const frame =
    'mb-8 rounded-lg border-2 border-cyan-600 bg-white p-4 shadow-sm md:p-6';

  if (pages.length === 0) {
    return (
      <section className={frame}>
        {heading}
        <p className="mt-4 text-sm text-gray-700">
          Write your home page first: the question goes on a page that has at
          least one section.{' '}
          <a
            href="/storykeep/start"
            className="font-bold text-cyan-700 underline hover:text-cyan-800"
          >
            Start from what you have
          </a>
        </p>
      </section>
    );
  }

  return (
    <section className={frame}>
      {heading}
      <form
        className="mt-6 max-w-xl space-y-6"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div onBlur={() => leave('question')}>
          <StringInput
            label="Your question"
            placeholder="Which are you?"
            value={question}
            onChange={setQuestion}
            maxLength={120}
            error={shown('question', question, questionError(question))}
          />
        </div>
        <fieldset className="space-y-3">
          <legend className="text-sm font-bold text-gray-700">
            The answers to choose from
          </legend>
          {answers.map((answer, index) => (
            <div key={index} className="flex items-start gap-2">
              <div className="flex-1" onBlur={() => leave(`${index}`)}>
                <StringInput
                  label={`Answer ${index + 1}`}
                  placeholder={
                    ['New here', 'Regular', 'Just looking', 'Coming back'][
                      index
                    ]
                  }
                  value={answer}
                  onChange={(value) =>
                    setAnswers(
                      answers.map((item, at) => (at === index ? value : item))
                    )
                  }
                  maxLength={60}
                  error={shown(
                    `${index}`,
                    answer,
                    answerError(answer, answers)
                  )}
                />
              </div>
              {answers.length > MIN_ANSWERS && (
                <button
                  type="button"
                  onClick={() =>
                    setAnswers(answers.filter((_, at) => at !== index))
                  }
                  aria-label={`Remove answer ${index + 1}`}
                  className="mt-7 text-sm text-gray-500 underline hover:text-gray-700"
                >
                  Remove
                </button>
              )}
            </div>
          ))}
          {answers.length < MAX_ANSWERS && (
            <button
              type="button"
              onClick={() => setAnswers([...answers, ''])}
              className="text-sm font-bold text-cyan-700 underline hover:text-cyan-800"
            >
              Add an answer
            </button>
          )}
        </fieldset>
        <div>
          <label
            htmlFor="ask-page"
            className="block text-sm font-bold text-gray-700"
          >
            Which page
          </label>
          <select
            id="ask-page"
            value={page}
            onChange={(event) => setPage(event.target.value)}
            className="mt-1 block w-full rounded-md border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300"
          >
            {pages.map((item) => (
              <option key={item.id} value={item.slug}>
                {item.title}
                {item.slug === homeSlug ? ' (home page)' : ''}
              </option>
            ))}
          </select>
        </div>
        {error && (
          <p className="text-sm font-bold text-red-600" role="alert">
            Not saved: {error}
          </p>
        )}
        <div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white hover:bg-cyan-700 disabled:opacity-50"
          >
            {busy ? 'Opening the editor...' : 'Add It to the Page'}
          </button>
          <p className="mt-2 text-sm text-gray-600">
            The editor opens with a section for each answer, for you to write.
            Nothing changes on the page until you save.
          </p>
        </div>
      </form>
    </section>
  );
}
