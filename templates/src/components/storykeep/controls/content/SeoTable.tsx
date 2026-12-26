import { useMemo, useState } from 'react';
import {
  saveSeo,
  loadStoredPageText,
  uploadSocialImage,
} from '@/utils/api/seoConfig';
import { cardDesignOf, drawSocialCard } from '@/utils/socialCard';
import { writePageMeta, DESCRIPTION_LIMIT } from '@/utils/compositor/pageMeta';
import {
  draftUpdate,
  imageSource,
  isMissingSomething,
  readTopics,
  rowsToWrite,
  seoRows,
  siteTopics,
  type SeoDraft,
  type SeoRow,
} from '@/utils/seoRows';
import { SITE_SEO_WARNINGS } from '@/utils/setupSteps';
import type { BrandConfig, FullContentMapItem } from '@/types/tractstack';

interface SeoTableProps {
  fullContentMap: FullContentMapItem[];
  brandConfig: BrandConfig | null;
  onRefresh: () => Promise<void> | void;
}

const buttonClass =
  'rounded-md bg-cyan-600 px-3 py-1.5 text-sm font-bold text-white shadow-sm hover:bg-cyan-700 disabled:opacity-50';
const quietButtonClass =
  'rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-bold text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-50';

// Every page and context page, with the description, topics and social image
// each has and what is missing. A row is edited in place and saved through the
// narrow save, which changes those fields and nothing else of the page.
export default function SeoTable({
  fullContentMap,
  brandConfig,
  onRefresh,
}: SeoTableProps) {
  const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
  const rows = useMemo(() => seoRows(fullContentMap), [fullContentMap]);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editDescription, setEditDescription] = useState('');
  const [editTopics, setEditTopics] = useState('');
  const [drafts, setDrafts] = useState<Record<string, SeoDraft>>({});
  const [running, setRunning] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [confirmRun, setConfirmRun] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // What the last run used. It is the run's, not the drafts': it stays as
  // drafts are saved or discarded.
  // Cards drawn for rows with no share image, waiting for the user. Nothing
  // is uploaded or saved until a card is accepted and saved.
  const [cards, setCards] = useState<
    Record<string, { data: string; accepted: boolean }>
  >({});
  const [drawing, setDrawing] = useState(false);
  const [runUse, setRunUse] = useState<{
    input: number;
    output: number;
    model: string;
  } | null>(null);

  const shown = onlyMissing ? rows.filter(isMissingSomething) : rows;
  const toWrite = rowsToWrite(rows).filter((row) => !drafts[row.id]);
  const missingCount = rows.filter(isMissingSomething).length;
  const accepted = rows.filter((row) => draftUpdate(row, drafts[row.id]));

  const open = (row: SeoRow) => {
    setOpenId(row.id);
    setEditDescription(row.description);
    setEditTopics(row.topics.join(', '));
    setError(null);
  };

  const saveRow = async (row: SeoRow) => {
    setSaving(true);
    setError(null);
    try {
      await saveSeo(tenantId, row, {
        description: editDescription.trim(),
        ...(row.kind === 'page' && { topics: readTopics(editTopics) }),
      });
      setOpenId(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  // Writes a draft for every row with no description. Nothing is saved.
  const runWriter = async () => {
    setConfirmRun(false);
    setError(null);
    setNotice(null);
    const targets = toWrite;
    const existingTags = siteTopics(rows);
    setRunning({ done: 0, total: targets.length });
    const use = { input: 0, output: 0, model: '' };
    for (let i = 0; i < targets.length; i++) {
      const row = targets[i];
      const draft: SeoDraft = {
        description: '',
        suggestedTopics: [],
        addedTopics: [],
        accepted: false,
        inputTokens: 0,
        outputTokens: 0,
        model: '',
      };
      try {
        const pageText = await loadStoredPageText(tenantId, row);
        if (!pageText.trim()) {
          throw new Error('This page has no text to write from.');
        }
        const meta = await writePageMeta({
          title: row.title,
          pageText,
          existingTags,
          isSandboxMode: false,
          onReply: (reply) => {
            draft.inputTokens += reply.inputTokens;
            draft.outputTokens += reply.outputTokens;
            draft.model = reply.model;
            use.input += reply.inputTokens;
            use.output += reply.outputTokens;
            use.model = reply.model;
          },
        });
        draft.description = meta.description;
        draft.suggestedTopics =
          row.kind === 'page'
            ? meta.topics.filter((topic) => !row.topics.includes(topic))
            : [];
      } catch (err) {
        draft.error = err instanceof Error ? err.message : String(err);
      }
      setDrafts((current) => ({ ...current, [row.id]: draft }));
      setRunning({ done: i + 1, total: targets.length });
    }
    setRunning(null);
    setRunUse(use);
  };

  const changeDraft = (id: string, change: Partial<SeoDraft>) =>
    setDrafts((current) => ({
      ...current,
      [id]: { ...current[id], ...change },
    }));
  const discardDraft = (id: string) =>
    setDrafts((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });

  const withoutImage = rows.filter(
    (row) => row.missing.image && !cards[row.id]
  );
  const acceptedCards = rows.filter((row) => cards[row.id]?.accepted);

  // Draws a card, in the site's design, for every row with no share image.
  const makeCards = async () => {
    setError(null);
    setNotice(null);
    setDrawing(true);
    const design = cardDesignOf(brandConfig);
    const logoUrl = design.logo ? brandConfig?.OGLOGO || '' : '';
    try {
      for (const row of withoutImage) {
        const data = await drawSocialCard(row.title, design, { logoUrl });
        setCards((current) => ({
          ...current,
          [row.id]: { data, accepted: false },
        }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDrawing(false);
    }
  };
  const discardCard = (id: string) =>
    setCards((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });

  const saveAcceptedCards = async () => {
    setSaving(true);
    setError(null);
    let saved = 0;
    try {
      for (const row of acceptedCards) {
        const path = await uploadSocialImage(
          tenantId,
          row.id,
          cards[row.id].data
        );
        await saveSeo(tenantId, row, { socialImagePath: path });
        discardCard(row.id);
        saved++;
      }
      setNotice(`${saved} ${saved === 1 ? 'card' : 'cards'} saved.`);
    } catch (err) {
      setError(
        `${saved} saved, then: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setSaving(false);
      await onRefresh();
    }
  };

  const saveAccepted = async () => {
    setSaving(true);
    setError(null);
    let saved = 0;
    try {
      for (const row of accepted) {
        const update = draftUpdate(row, drafts[row.id]);
        if (!update) continue;
        await saveSeo(tenantId, row, update);
        discardDraft(row.id);
        saved++;
      }
      setNotice(
        `${saved} ${saved === 1 ? 'description' : 'descriptions'} saved.`
      );
    } catch (err) {
      setError(
        `${saved} saved, then: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setSaving(false);
      await onRefresh();
    }
  };

  const siteDescription = brandConfig?.OGDESC || '';
  const siteImage = brandConfig?.OG || '';

  return (
    <div className="space-y-6">
      <div className="rounded-md border border-gray-200 bg-white p-4">
        <h3 className="text-lg font-bold text-gray-900">Site-wide defaults</h3>
        <p className="mt-1 text-sm text-gray-600">
          A page with no description or social image of its own shows the
          site&apos;s.
        </p>
        <dl className="mt-3 space-y-2 text-sm">
          <div>
            <dt className="font-bold text-gray-700">Description</dt>
            <dd className="text-gray-900">
              {siteDescription || (
                <span className="text-amber-700">
                  {SITE_SEO_WARNINGS.description}
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className="font-bold text-gray-700">Social image</dt>
            <dd className="text-gray-900">
              {siteImage || (
                <span className="text-amber-700">
                  {SITE_SEO_WARNINGS.image} Until then the stock image is used.
                </span>
              )}
            </dd>
          </div>
        </dl>
        <a
          href="/storykeep/branding#seo"
          className="mt-3 inline-block text-sm font-bold text-cyan-700 underline"
        >
          Change in Branding
        </a>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-gray-700">
          {rows.length} pages and context pages, {missingCount} with something
          missing.
        </p>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={onlyMissing}
            onChange={(e) => setOnlyMissing(e.target.checked)}
            className="h-4 w-4 rounded border-gray-300 text-cyan-600"
          />
          Only rows with something missing
        </label>
        <div className="flex-grow" />
        <button
          type="button"
          className={buttonClass}
          disabled={toWrite.length === 0 || !!running || saving}
          onClick={() => setConfirmRun(true)}
        >
          Write missing descriptions ({toWrite.length})
        </button>
        <button
          type="button"
          className={quietButtonClass}
          disabled={withoutImage.length === 0 || drawing || saving}
          onClick={makeCards}
        >
          Make missing cards ({withoutImage.length})
        </button>
      </div>

      {confirmRun && (
        <div className="rounded-md border border-cyan-200 bg-cyan-50 p-4 text-sm text-cyan-900">
          <p>
            This asks the site&apos;s text model to write a description for{' '}
            <strong>
              {toWrite.length} {toWrite.length === 1 ? 'page' : 'pages'}
            </strong>{' '}
            that {toWrite.length === 1 ? 'has' : 'have'} none: one call each, of
            up to 12,000 characters of the page&apos;s text. Nothing is saved by
            the run. Each description comes back as a draft for you to read,
            change, accept or discard. A page that already has a description is
            not touched.
          </p>
          <div className="mt-3 flex gap-2">
            <button type="button" className={buttonClass} onClick={runWriter}>
              Write {toWrite.length} drafts
            </button>
            <button
              type="button"
              className={quietButtonClass}
              onClick={() => setConfirmRun(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {running && (
        <p className="text-sm text-gray-700" role="status">
          Writing {running.done} of {running.total}…
        </p>
      )}

      {Object.keys(drafts).length > 0 && !running && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p>
            {Object.keys(drafts).length} drafts, {accepted.length} accepted.
            {runUse && runUse.input + runUse.output > 0 && (
              <>
                {' '}
                The run used {runUse.input.toLocaleString()} tokens in and{' '}
                {runUse.output.toLocaleString()} out
                {runUse.model ? ` (${runUse.model})` : ''}.
              </>
            )}
          </p>
          <p className="mt-1">
            Saving a description does more than fill the page&apos;s head: the
            page enters the site&apos;s RSS feed, which lists only pages that
            have one, and its changed date moves to now.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className={buttonClass}
              disabled={accepted.length === 0 || saving}
              onClick={saveAccepted}
            >
              Save accepted ({accepted.length})
            </button>
            <button
              type="button"
              className={quietButtonClass}
              disabled={saving}
              onClick={() => setDrafts({})}
            >
              Discard all drafts
            </button>
          </div>
        </div>
      )}

      {Object.keys(cards).length > 0 && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p>
            {Object.keys(cards).length} cards drawn in the site&apos;s social
            card design, {acceptedCards.length} accepted. None is stored yet. A
            card is the page&apos;s title on the colours set in Branding; change
            the design there and make the cards again.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className={buttonClass}
              disabled={acceptedCards.length === 0 || saving}
              onClick={saveAcceptedCards}
            >
              Save accepted cards ({acceptedCards.length})
            </button>
            <button
              type="button"
              className={quietButtonClass}
              disabled={saving}
              onClick={() =>
                setCards((current) =>
                  Object.fromEntries(
                    Object.entries(current).map(([id, card]) => [
                      id,
                      { ...card, accepted: true },
                    ])
                  )
                )
              }
            >
              Accept all
            </button>
            <button
              type="button"
              className={quietButtonClass}
              disabled={saving}
              onClick={() => setCards({})}
            >
              Discard all cards
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          className="rounded-md bg-red-50 p-3 text-sm text-red-700"
          role="alert"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          className="rounded-md bg-green-50 p-3 text-sm text-green-800"
          role="status"
        >
          {notice}
        </div>
      )}

      <div className="overflow-x-auto rounded-md border border-gray-200 bg-white">
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold uppercase text-gray-600">
            <tr>
              <th className="px-3 py-2">Page</th>
              <th className="px-3 py-2">Description</th>
              <th className="px-3 py-2">Social image</th>
              <th className="px-3 py-2">Topics</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {shown.map((row) => {
              const draft = drafts[row.id];
              const source = imageSource(row, siteImage);
              return (
                <tr key={row.id} data-seo-row={row.slug} className="align-top">
                  <td className="px-3 py-2">
                    <div className="font-bold text-gray-900">{row.title}</div>
                    <div className="text-xs text-gray-500">
                      {row.kind === 'page'
                        ? `/${row.slug}`
                        : `/context/${row.slug}`}
                    </div>
                    {row.isDraft && (
                      <div className="mt-1 inline-flex rounded-full bg-amber-100 px-2 text-xs font-bold leading-5 text-amber-800">
                        Not published
                      </div>
                    )}
                  </td>
                  <td className="max-w-md px-3 py-2">
                    {openId === row.id ? (
                      <div className="space-y-1">
                        <textarea
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          rows={3}
                          aria-label={`Description of ${row.title}`}
                          className="w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
                        />
                        <div
                          className={`text-xs ${editDescription.length > DESCRIPTION_LIMIT ? 'text-amber-700' : 'text-gray-500'}`}
                        >
                          {editDescription.length} of {DESCRIPTION_LIMIT}{' '}
                          characters
                        </div>
                      </div>
                    ) : draft ? (
                      <div className="space-y-1" data-seo-draft>
                        {draft.error ? (
                          <p className="text-red-700">{draft.error}</p>
                        ) : (
                          <>
                            <textarea
                              value={draft.description}
                              onChange={(e) =>
                                changeDraft(row.id, {
                                  description: e.target.value,
                                })
                              }
                              rows={3}
                              aria-label={`Draft description of ${row.title}`}
                              className="w-full rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-sm"
                            />
                            <div className="text-xs text-amber-800">
                              Draft, not saved. {draft.description.length} of{' '}
                              {DESCRIPTION_LIMIT} characters.
                            </div>
                          </>
                        )}
                      </div>
                    ) : row.description ? (
                      <span className="text-gray-900">{row.description}</span>
                    ) : (
                      <span className="font-bold text-amber-700">Missing</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {cards[row.id] ? (
                      <div className="space-y-1" data-seo-card>
                        <img
                          src={cards[row.id].data}
                          alt={`Card for ${row.title}`}
                          className="w-40 rounded border border-amber-300"
                        />
                        <div className="flex items-center gap-2 text-xs text-amber-800">
                          <label className="flex items-center gap-1">
                            <input
                              type="checkbox"
                              checked={cards[row.id].accepted}
                              onChange={(e) =>
                                setCards((current) => ({
                                  ...current,
                                  [row.id]: {
                                    ...current[row.id],
                                    accepted: e.target.checked,
                                  },
                                }))
                              }
                              className="h-4 w-4 rounded border-gray-300 text-cyan-600"
                            />
                            Accept
                          </label>
                          <button
                            type="button"
                            className="underline"
                            onClick={() => discardCard(row.id)}
                          >
                            Discard
                          </button>
                        </div>
                      </div>
                    ) : source === 'own' ? (
                      row.thumbSrc ? (
                        <img
                          src={row.thumbSrc}
                          alt={`Share image of ${row.title}`}
                          className="w-40 rounded border border-gray-200"
                        />
                      ) : (
                        <span className="text-gray-900">Its own</span>
                      )
                    ) : (
                      <span className="text-amber-700">
                        {source === 'site' ? "The site's" : 'The stock image'}
                      </span>
                    )}
                  </td>
                  <td className="max-w-xs px-3 py-2">
                    {row.kind === 'context' ? (
                      <span className="text-gray-400">
                        Not for context pages
                      </span>
                    ) : openId === row.id ? (
                      <input
                        type="text"
                        value={editTopics}
                        onChange={(e) => setEditTopics(e.target.value)}
                        aria-label={`Topics of ${row.title}`}
                        placeholder="comma, separated"
                        className="w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
                      />
                    ) : (
                      <>
                        {row.topics.length > 0 ? (
                          <span className="text-gray-900">
                            {row.topics.join(', ')}
                          </span>
                        ) : (
                          <span className="font-bold text-amber-700">
                            Missing
                          </span>
                        )}
                        {draft && draft.suggestedTopics.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {draft.suggestedTopics.map((topic) => {
                              const added = draft.addedTopics.includes(topic);
                              return (
                                <button
                                  key={topic}
                                  type="button"
                                  onClick={() =>
                                    changeDraft(row.id, {
                                      addedTopics: added
                                        ? draft.addedTopics.filter(
                                            (t) => t !== topic
                                          )
                                        : [...draft.addedTopics, topic],
                                    })
                                  }
                                  className={`rounded-full border px-2 py-0.5 text-xs ${added ? 'border-cyan-600 bg-cyan-600 text-white' : 'border-gray-300 bg-white text-gray-700'}`}
                                  title={
                                    added
                                      ? 'Will be added'
                                      : 'Suggested: click to add'
                                  }
                                >
                                  {added ? '✓ ' : '+ '}
                                  {topic}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    {openId === row.id ? (
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          className={buttonClass}
                          disabled={saving}
                          onClick={() => saveRow(row)}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className={quietButtonClass}
                          onClick={() => setOpenId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : draft ? (
                      <div className="flex justify-end gap-2">
                        {!draft.error && (
                          <label className="flex items-center gap-1 text-sm text-gray-700">
                            <input
                              type="checkbox"
                              checked={draft.accepted}
                              onChange={(e) =>
                                changeDraft(row.id, {
                                  accepted: e.target.checked,
                                })
                              }
                              className="h-4 w-4 rounded border-gray-300 text-cyan-600"
                            />
                            Accept
                          </label>
                        )}
                        <button
                          type="button"
                          className={quietButtonClass}
                          onClick={() => discardDraft(row.id)}
                        >
                          Discard
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={quietButtonClass}
                        onClick={() => open(row)}
                      >
                        Edit
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
