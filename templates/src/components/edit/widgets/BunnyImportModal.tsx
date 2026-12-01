import { useMemo, useState } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import BunnyLibraryTable from '@/components/storykeep/controls/content/BunnyLibraryTable';
import { importBunnyVideo } from '@/utils/api/bunnyConfig';
import type { BunnyLibraryVideo } from '@/stores/bunny';
import type { ResourceConfig } from '@/types/tractstack';

interface BunnyImportModalProps {
  open: boolean;
  onClose: () => void;
  // The imported video resources, as the widget editor loaded them.
  imported: ResourceConfig[];
  // Reloads the imported videos after one is imported.
  onImported: () => Promise<void>;
}

// The Transcripts area's library table, full screen, so a video can be imported
// without leaving the page being edited.
export default function BunnyImportModal({
  open,
  onClose,
  imported,
  onImported,
}: BunnyImportModalProps) {
  const [importingGuid, setImportingGuid] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const importedByGuid = useMemo(() => {
    const byGuid = new Map<string, ResourceConfig>();
    imported.forEach((resource) => {
      const guid = resource.optionsPayload?.guid;
      if (typeof guid === 'string' && guid) byGuid.set(guid, resource);
    });
    return byGuid;
  }, [imported]);

  const handleImport = async (video: BunnyLibraryVideo) => {
    const tenantId =
      window.TRACTSTACK_CONFIG?.tenantId ||
      import.meta.env.PUBLIC_TENANTID ||
      'default';
    setImportingGuid(video.guid);
    setImportError(null);
    try {
      await importBunnyVideo(tenantId, video.guid);
      await onImported();
    } catch (error) {
      console.error('Failed to import video', error);
      setImportError(
        error instanceof Error
          ? `Could not import "${video.title}": ${error.message}`
          : `Could not import "${video.title}".`
      );
    } finally {
      setImportingGuid(null);
    }
  };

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
                Import Videos from Bunny
              </Dialog.Title>
              <Dialog.CloseTrigger
                type="button"
                className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200"
              >
                Close
              </Dialog.CloseTrigger>
            </div>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
              <p className="text-sm text-gray-600">
                Search your Bunny Stream library and import a video. An imported
                video can then be picked for this page.
              </p>
              {importError && (
                <div className="rounded-md bg-red-50 p-4">
                  <div className="ml-3">
                    <h3 className="text-sm font-bold text-red-800">Error</h3>
                    <div className="mt-2 text-sm text-red-700">
                      <p>{importError}</p>
                    </div>
                  </div>
                </div>
              )}
              <BunnyLibraryTable
                importedByGuid={importedByGuid}
                importingGuid={importingGuid}
                onImport={handleImport}
              />
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
