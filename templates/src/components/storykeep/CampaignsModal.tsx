import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import StringInput from '@/components/form/StringInput';
import {
  campaignLink,
  codeFromName,
  getCampaigns,
  getQuestions,
  saveCampaign,
  type Campaign,
  type CampaignInput,
} from '@/utils/api/campaignConfig';
import type { BeliefNode, FullContentMapItem } from '@/types/tractstack';

interface CampaignsModalProps {
  open: boolean;
  onClose: () => void;
  // The address of a page to start a new campaign for, as the window opens.
  newFor?: string;
  fullContentMap: FullContentMapItem[];
  homeSlug: string;
}

const button =
  'rounded bg-cyan-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-cyan-700 disabled:opacity-50';
const quietButton =
  'rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200';
const selectStyle =
  'block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm';

function CampaignForm({
  campaign,
  startPage,
  pages,
  questions,
  homeSlug,
  onSaved,
  onCancel,
}: {
  campaign: Campaign | null;
  startPage: string;
  pages: FullContentMapItem[];
  questions: BeliefNode[];
  homeSlug: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(campaign?.name || '');
  const [code, setCode] = useState(campaign?.code || '');
  const [codeTyped, setCodeTyped] = useState(campaign !== null);
  const [pageSlug, setPageSlug] = useState(campaign?.pageSlug || startPage);
  const [path, setPath] = useState(
    campaign?.beliefSlug ? `${campaign.beliefSlug}|${campaign.answer}` : ''
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const ending = codeTyped ? code : codeFromName(name);
  const page = pages.find((item) => item.slug === pageSlug);

  async function save(event: FormEvent) {
    event.preventDefault();
    const [beliefSlug = '', answer = ''] = path.split('|');
    const input: CampaignInput = {
      name,
      code: ending,
      pageSlug,
      beliefSlug,
      answer,
      archived: campaign?.archived || false,
    };
    setSaving(true);
    setError('');
    try {
      await saveCampaign(
        window.TRACTSTACK_CONFIG?.tenantId || 'default',
        campaign?.id || null,
        input
      );
      onSaved();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save the campaign'
      );
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void save(event)}
      className="mb-6 max-w-3xl space-y-4 rounded-lg border border-gray-200 bg-gray-50 p-4"
    >
      <StringInput
        label="What will you call it?"
        value={name}
        onChange={setName}
        placeholder="Lighting video"
        maxLength={80}
        required
      />
      <div className="space-y-1">
        <label
          htmlFor="campaign-page"
          className="block text-sm font-bold text-gray-700"
        >
          Which page does the link go to?
        </label>
        <select
          id="campaign-page"
          value={pageSlug}
          onChange={(event) => setPageSlug(event.target.value)}
          className={selectStyle}
        >
          {!page && <option value={pageSlug}>{pageSlug} (deleted)</option>}
          {pages.map((item) => (
            <option key={item.id} value={item.slug}>
              {item.title || item.slug}
            </option>
          ))}
        </select>
        {page?.isPublished === false && (
          <p className="text-sm text-amber-800">
            This page is a draft. Visitors can't open the link until you publish
            it.
          </p>
        )}
      </div>
      {questions.length > 0 && (
        <div className="space-y-1">
          <label
            htmlFor="campaign-path"
            className="block text-sm font-bold text-gray-700"
          >
            Which sections should they see?
          </label>
          <select
            id="campaign-path"
            value={path}
            onChange={(event) => setPath(event.target.value)}
            className={selectStyle}
          >
            <option value="">What everyone sees</option>
            {questions.map((question) => (
              <optgroup key={question.id} label={question.title}>
                {(question.customValues || []).map((answer) => (
                  <option key={answer} value={`${question.slug}|${answer}`}>
                    {answer}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <p className="text-sm text-gray-600">
            They see the sections written for that answer. It isn't recorded as
            something they told you.
          </p>
        </div>
      )}
      {campaign === null && (
        <StringInput
          label="How should the link end?"
          value={ending}
          onChange={(value) => {
            setCodeTyped(true);
            setCode(value.toLowerCase());
          }}
          maxLength={40}
          required
        />
      )}
      <p className="break-all font-mono text-sm text-gray-700">
        {campaignLink(window.location.origin, homeSlug, pageSlug, ending)}
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className={button} disabled={saving}>
          {saving ? 'Saving...' : campaign ? 'Save' : 'Make the link'}
        </button>
        <button type="button" className={quietButton} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// The links an author shares. Who came by each one is in the journey chart behind it.
export default function CampaignsModal({
  open,
  onClose,
  newFor,
  fullContentMap,
  homeSlug,
}: CampaignsModalProps) {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [questions, setQuestions] = useState<BeliefNode[]>([]);
  const [editing, setEditing] = useState<Campaign | 'new' | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [copied, setCopied] = useState('');
  const [error, setError] = useState('');

  const pages = fullContentMap.filter((item) => item.type === 'StoryFragment');
  const tenantId = () => window.TRACTSTACK_CONFIG?.tenantId || 'default';

  async function load() {
    try {
      const [list, asked] = await Promise.all([
        getCampaigns(tenantId()),
        getQuestions(tenantId()),
      ]);
      setCampaigns(list);
      setQuestions(asked);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load campaigns');
    }
  }

  useEffect(() => {
    if (!open) return;
    setEditing(newFor ? 'new' : null);
    void load();
  }, [open]);

  if (!open) return null;

  async function archive(campaign: Campaign) {
    try {
      await saveCampaign(tenantId(), campaign.id, {
        ...campaign,
        archived: !campaign.archived,
      });
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save the campaign'
      );
    }
  }

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(link);
      window.setTimeout(() => setCopied(''), 2000);
    } catch {
      setError('The link could not be copied. Select it and copy it by hand.');
    }
  }

  const archivedCount = (campaigns || []).filter((c) => c.archived).length;
  const shown = (campaigns || []).filter((c) => showArchived || !c.archived);

  return (
    <Dialog.Root
      open={true}
      onOpenChange={(details) => {
        if (!details.open) onClose();
      }}
      modal={true}
      preventScroll={true}
      closeOnEscape={true}
      closeOnInteractOutside={false}
    >
      <Portal>
        <Dialog.Backdrop
          className="fixed inset-0 bg-black bg-opacity-80"
          style={{ zIndex: 9005 }}
        />
        <Dialog.Positioner
          className="fixed inset-0 flex flex-col"
          style={{ zIndex: 9006 }}
        >
          <Dialog.Content className="flex h-full w-full flex-col overflow-hidden bg-white">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-4 py-3">
              <Dialog.Title className="truncate text-lg font-bold text-gray-900">
                Campaigns
              </Dialog.Title>
              <div className="flex items-center gap-2">
                {editing === null && campaigns !== null && (
                  <button
                    type="button"
                    className={button}
                    onClick={() => setEditing('new')}
                  >
                    New campaign
                  </button>
                )}
                <Dialog.CloseTrigger type="button" className={quietButton}>
                  Close
                </Dialog.CloseTrigger>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <Dialog.Description className="mb-4 max-w-3xl text-sm text-gray-600">
                Make a link for each place you share your site: a video, a
                newsletter, a poster. The journey chart shows who came by each
                one and what they did next.
              </Dialog.Description>
              {error && (
                <div
                  role="alert"
                  className="mb-4 rounded-md bg-red-50 p-4 text-sm text-red-700"
                >
                  {error}
                </div>
              )}
              {editing !== null && (
                <CampaignForm
                  key={editing === 'new' ? 'new' : editing.id}
                  campaign={editing === 'new' ? null : editing}
                  startPage={newFor || homeSlug}
                  pages={pages}
                  questions={questions}
                  homeSlug={homeSlug}
                  onCancel={() => setEditing(null)}
                  onSaved={() => {
                    setEditing(null);
                    void load();
                  }}
                />
              )}
              {!error && campaigns === null && (
                <div className="py-12 text-center text-sm text-gray-500">
                  Loading campaigns...
                </div>
              )}
              {campaigns !== null && shown.length === 0 && editing === null && (
                <div className="py-12 text-center text-sm text-gray-500">
                  No campaigns yet.
                </div>
              )}
              <ul className="max-w-3xl space-y-3">
                {shown.map((campaign) => {
                  const link = campaignLink(
                    window.location.origin,
                    homeSlug,
                    campaign.pageSlug,
                    campaign.code
                  );
                  const question = questions.find(
                    (item) => item.slug === campaign.beliefSlug
                  );
                  return (
                    <li
                      key={campaign.id}
                      className="rounded-lg border border-gray-200 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-gray-900">
                          {campaign.name}
                          {campaign.archived && ' (archived)'}
                        </span>
                        <span className="text-sm text-gray-600">
                          {campaign.visitors} visitor
                          {campaign.visitors === 1 ? '' : 's'} in all
                        </span>
                      </div>
                      <p className="mt-1 break-all font-mono text-sm text-gray-700">
                        {link}
                      </p>
                      {campaign.beliefSlug && (
                        <p className="mt-1 text-sm text-gray-600">
                          Opens the sections for "{campaign.answer}" (
                          {question?.title || campaign.beliefSlug})
                        </p>
                      )}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={button}
                          onClick={() => void copy(link)}
                        >
                          {copied === link ? 'Copied' : 'Copy link'}
                        </button>
                        <button
                          type="button"
                          className={quietButton}
                          aria-label={`Edit ${campaign.name}`}
                          onClick={() => setEditing(campaign)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className={quietButton}
                          aria-label={`${campaign.archived ? 'Restore' : 'Archive'} ${campaign.name}`}
                          onClick={() => void archive(campaign)}
                        >
                          {campaign.archived ? 'Restore' : 'Archive'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {archivedCount > 0 && (
                <p className="mt-4 text-sm text-gray-600">
                  <button
                    type="button"
                    className="underline"
                    onClick={() => setShowArchived(!showArchived)}
                  >
                    {showArchived ? 'Hide' : 'Show'} archived ({archivedCount})
                  </button>{' '}
                  Their links still work and are still counted.
                </p>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
