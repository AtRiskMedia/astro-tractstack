import { useEffect, useState } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import ArrowDownTrayIcon from '@heroicons/react/24/outline/ArrowDownTrayIcon';
import { TractStackAPI } from '@/utils/api';
import { contactPersona } from '@/constants';

interface LeadRow {
  id: string;
  firstName: string;
  email: string;
  createdAt: string;
  preference: string;
  joinedFrom: string;
  askedToRejoin: boolean;
  wantsHand: boolean;
  draftFrom: string;
}

const PREFERENCES: Record<string, string> = Object.fromEntries(
  contactPersona.map((item) => [item.id, item.title])
);
const SOURCES: Record<string, string> = {
  list: 'Mailing list',
  profile: 'Profile',
  checkout: 'Checkout',
  sandbox: 'Sandbox',
};
const FILTERS: { name: string; keeps: (lead: LeadRow) => boolean }[] = [
  { name: 'Everyone', keeps: () => true },
  { name: 'Can be emailed', keeps: (lead) => lead.preference !== 'none' },
  {
    name: 'News',
    keeps: (lead) => lead.preference === 'major' || lead.preference === 'all',
  },
  { name: 'Asked for a hand', keeps: (lead) => lead.wantsHand },
];

interface LeadsListModalProps {
  open: boolean;
  onClose: () => void;
  onDownload: () => void;
  isDownloading: boolean;
}

// Every lead on screen, for admins: the same rows the CSV download holds.
export default function LeadsListModal({
  open,
  onClose,
  onDownload,
  isDownloading,
}: LeadsListModalProps) {
  const [leads, setLeads] = useState<LeadRow[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLeads(null);
    setError('');
    const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
    new TractStackAPI(tenantId)
      .get<{ leads: LeadRow[] }>('/api/v1/admin/leads')
      .then((response) => {
        if (cancelled) return;
        if (!response.success || !response.data) {
          setError(response.error || 'Failed to load leads');
          return;
        }
        setLeads(response.data.leads || []);
      })
      .catch((err) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : 'Failed to load leads');
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const shown = (leads || []).filter(FILTERS[filter].keeps);

  async function remove(lead: LeadRow) {
    const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
    const response = await new TractStackAPI(tenantId).post(
      `/api/v1/admin/leads/${lead.id}/remove`,
      {}
    );
    if (!response.success) {
      setError(response.error || 'The lead could not be removed from the list');
      return;
    }
    setLeads((current) =>
      (current || []).map((item) =>
        item.id === lead.id ? { ...item, preference: 'none' } : item
      )
    );
  }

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
                Leads{leads ? ` (${leads.length})` : ''}
              </Dialog.Title>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onDownload}
                  disabled={isDownloading}
                  className="inline-flex items-center gap-1 rounded bg-cyan-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-cyan-700 disabled:opacity-50"
                >
                  <ArrowDownTrayIcon className="h-4 w-4" />
                  {isDownloading ? 'Downloading...' : 'Download'}
                </button>
                <Dialog.CloseTrigger
                  type="button"
                  className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200"
                >
                  Close
                </Dialog.CloseTrigger>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <Dialog.Description className="mb-4 text-sm text-gray-600">
                Every lead, newest first.
              </Dialog.Description>
              {error && (
                <div className="rounded-md bg-red-50 p-4">
                  <div className="text-sm text-red-700">{error}</div>
                </div>
              )}
              {!error && leads === null && (
                <div className="py-12 text-center text-sm text-gray-500">
                  Loading leads...
                </div>
              )}
              {leads !== null && leads.length === 0 && (
                <div className="py-12 text-center text-sm text-gray-500">
                  No leads yet.
                </div>
              )}
              {leads !== null && leads.length > 0 && (
                <div className="mb-4 flex flex-wrap gap-2">
                  {FILTERS.map(({ name, keeps }, index) => (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={filter === index}
                      onClick={() => setFilter(index)}
                      className={`rounded-full px-3 py-1 text-sm font-bold ${filter === index ? 'bg-cyan-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                    >
                      {name} ({leads.filter(keeps).length})
                    </button>
                  ))}
                </div>
              )}
              {leads !== null && leads.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-bold uppercase tracking-wider text-gray-500">
                          First Name
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-bold uppercase tracking-wider text-gray-500">
                          Email
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-bold uppercase tracking-wider text-gray-500">
                          Created
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-bold uppercase tracking-wider text-gray-500">
                          Preference
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-bold uppercase tracking-wider text-gray-500">
                          Joined from
                        </th>
                        <th className="px-6 py-3">
                          <span className="sr-only">Remove from list</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200 bg-white">
                      {shown.map((lead, index) => (
                        <tr key={`${lead.id}-${index}`}>
                          <td className="px-6 py-3 text-sm text-gray-900">
                            {lead.firstName}
                          </td>
                          <td className="px-6 py-3 text-sm text-gray-900">
                            {lead.email}
                          </td>
                          <td className="px-6 py-3 text-sm text-gray-500">
                            {lead.createdAt}
                          </td>
                          <td className="px-6 py-3 text-sm text-gray-900">
                            {PREFERENCES[lead.preference] || lead.preference}
                            {lead.askedToRejoin && ' (asked to rejoin)'}
                          </td>
                          <td className="px-6 py-3 text-sm text-gray-500">
                            {SOURCES[lead.joinedFrom] || ''}
                            {lead.draftFrom && `: ${lead.draftFrom}`}
                          </td>
                          <td className="px-6 py-3 text-right">
                            {lead.preference !== 'none' && (
                              <button
                                type="button"
                                aria-label={`Remove ${lead.email} from the list`}
                                onClick={() => void remove(lead)}
                                className="text-sm text-gray-700 underline"
                              >
                                Remove from list
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
