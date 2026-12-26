import type { ReactNode } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';

interface FullScreenDialogProps {
  title: string;
  description?: string;
  closeLabel?: string;
  onClose: () => void;
  children: ReactNode;
}

// A form over the whole screen, with the way out always in the same place.
export default function FullScreenDialog({
  title,
  description,
  closeLabel = 'Close',
  onClose,
  children,
}: FullScreenDialogProps) {
  return (
    <Dialog.Root
      open={true}
      modal={true}
      preventScroll={true}
      closeOnEscape={false}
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
              <div className="min-w-0">
                <Dialog.Title className="truncate text-lg font-bold text-gray-900">
                  {title}
                </Dialog.Title>
                {description && (
                  <Dialog.Description className="text-sm text-gray-600">
                    {description}
                  </Dialog.Description>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex-shrink-0 rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200"
              >
                {closeLabel}
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {/* Room at the foot for the bar that holds Save. */}
              <div
                className="mx-auto max-w-3xl"
                style={{ paddingBottom: '112px' }}
              >
                {children}
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
