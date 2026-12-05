import { useEffect, useState } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import StringInput from '@/components/form/StringInput';
import { setCustomerDetails } from '@/stores/commerce';
import {
  checkCodewordResetToken,
  resetCodeword,
} from '@/utils/api/codewordReset';

interface ProfileResetProps {
  token: string;
  onSuccess: () => void;
  onRequestNew: () => void;
  onCancel: () => void;
}

/**
 * The emailed reset link's form, full screen: a new codeword, twice. Saving signs the
 * visitor in and fills the checkout's saved customer details.
 */
export const ProfileReset = ({
  token,
  onSuccess,
  onRequestNew,
  onCancel,
}: ProfileResetProps) => {
  const [valid, setValid] = useState<boolean | null>(null);
  const [codeword, setCodeword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let active = true;
    checkCodewordResetToken(token).then((ok) => {
      if (active) setValid(ok);
    });
    return () => {
      active = false;
    };
  }, [token]);

  const handleSave = async () => {
    setError(null);
    if (!codeword) {
      setError('Choose a codeword.');
      return;
    }
    if (codeword !== confirm) {
      setError('The codewords do not match.');
      return;
    }
    setIsSaving(true);
    const result = await resetCodeword(token, codeword);
    setIsSaving(false);
    if (!result.success) {
      setError(result.error || 'This link is invalid or has expired.');
      return;
    }
    const profile = result.data?.profile;
    if (profile?.LeadID) {
      setCustomerDetails({
        email: profile.Email,
        name: profile.Firstname,
        leadId: profile.LeadID,
      });
    }
    onSuccess();
  };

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
              <Dialog.Title className="truncate text-lg font-bold text-gray-900">
                Choose a new codeword
              </Dialog.Title>
              <button
                type="button"
                onClick={onCancel}
                className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200"
              >
                Cancel
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <div className="mx-auto max-w-xl space-y-4">
                {valid === null && (
                  <Dialog.Description className="text-sm text-gray-600">
                    Checking your link...
                  </Dialog.Description>
                )}
                {valid === false && (
                  <>
                    <Dialog.Description className="text-sm text-gray-600">
                      This link is invalid or has expired.
                    </Dialog.Description>
                    <button
                      type="button"
                      onClick={onRequestNew}
                      className="rounded-md bg-myblue px-3 py-1.5 text-sm font-bold text-white shadow-sm hover:bg-myorange"
                    >
                      Request a new link
                    </button>
                  </>
                )}
                {valid === true && (
                  <>
                    <Dialog.Description className="text-sm text-gray-600">
                      Enter your new codeword twice. Saving signs you in.
                    </Dialog.Description>
                    {error && (
                      <div className="rounded-md bg-red-50 p-4">
                        <div className="text-sm text-red-700">{error}</div>
                      </div>
                    )}
                    <StringInput
                      label="New codeword"
                      type="password"
                      value={codeword}
                      onChange={setCodeword}
                    />
                    <StringInput
                      label="Confirm codeword"
                      type="password"
                      value={confirm}
                      onChange={setConfirm}
                    />
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={isSaving || !codeword}
                      className="rounded-md bg-myblue px-3 py-1.5 text-sm font-bold text-white shadow-sm hover:bg-myorange disabled:opacity-50"
                    >
                      {isSaving ? 'Saving...' : 'Save codeword'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};
