import { useEffect, useState } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import ArrowDownTrayIcon from '@heroicons/react/24/outline/ArrowDownTrayIcon';
import { TractStackAPI } from '@/utils/api';

interface LeadRow {
  id: string;
  firstName: string;
  email: string;
  createdAt: string;
  source: string;
}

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
                          Source
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200 bg-white">
                      {leads.map((lead, index) => (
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
                          <td className="px-6 py-3 text-sm text-gray-500">
                            {lead.source}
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
