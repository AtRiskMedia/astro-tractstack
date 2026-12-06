import { useState, type FormEvent } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import StringInput from '@/components/form/StringInput';

interface SignInDialogProps {
  /** The account that opened the page: only it may sign in here. */
  username: string;
  tenantId: string;
  goBackend: string;
  /** Signed in again: the caller runs the save again. */
  onSignedIn: () => void;
  /** Closed without signing in: nothing was saved. */
  onCancel: () => void;
}

/**
 * Shown when a save finds the sign-in expired, before anything is written. The same
 * account signs in again (straight to Go, as the sign-in page does, so Go sets the
 * session cookie) and the save runs again; Cancel leaves the editor as it is.
 */
export default function SignInDialog({
  username,
  tenantId,
  goBackend,
  onSignedIn,
  onCancel,
}: SignInDialogProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const signIn = async (event: FormEvent) => {
    event.preventDefault();
    if (!password || signingIn) return;
    setSigningIn(true);
    setError(null);
    try {
      const response = await fetch(`${goBackend}/api/v1/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Tenant-ID': tenantId,
        },
        body: JSON.stringify({ username, password }),
      });
      const result = await response.json().catch(() => ({}));
      if (response.status === 429) {
        setError('Too many attempts. Try again later.');
      } else if (!response.ok || result.status !== 'ok') {
        setError('Please check your password.');
      } else if (result.mustChangePassword) {
        setError(
          'This account must change its password first: open /storykeep/account in a new tab.'
        );
      } else {
        setPassword('');
        onSignedIn();
        return;
      }
    } catch {
      setError('Could not reach the server. Try again.');
    }
    setSigningIn(false);
  };

  return (
    <Dialog.Root
      open={true}
      modal={true}
      preventScroll={true}
      closeOnInteractOutside={false}
      onOpenChange={(details) => {
        if (!details.open) onCancel();
      }}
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
                Sign in to save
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
              <form className="mx-auto max-w-xl space-y-4" onSubmit={signIn}>
                <Dialog.Description className="text-sm text-gray-600">
                  Your sign-in has expired. Nothing has been saved yet, and your
                  changes are still here. Sign in again to save them.
                </Dialog.Description>
                {error && (
                  <div className="rounded-md bg-red-50 p-4">
                    <div className="text-sm text-red-700">{error}</div>
                  </div>
                )}
                <StringInput
                  label="Username"
                  value={username}
                  onChange={() => {}}
                  disabled={true}
                />
                <StringInput
                  label="Password"
                  type="password"
                  value={password}
                  onChange={setPassword}
                />
                <button
                  type="submit"
                  disabled={signingIn || !password}
                  className="rounded-md bg-myblue px-3 py-1.5 text-sm font-bold text-white shadow-sm hover:bg-myorange disabled:opacity-50"
                >
                  {signingIn ? 'Signing in...' : 'Sign in and save'}
                </button>
              </form>
            </div>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
