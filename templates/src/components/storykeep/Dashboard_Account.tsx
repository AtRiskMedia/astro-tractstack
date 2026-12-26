import { useState, useEffect, useRef, useCallback } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import { useFormState } from '@/hooks/useFormState';
import UnsavedChangesBar from '@/components/form/UnsavedChangesBar';
import StringInput from '@/components/form/StringInput';
import {
  getMe,
  updateMe,
  changePassword,
  deleteMe,
} from '@/utils/api/adminsConfig';
import type { FieldErrors } from '@/hooks/useFormState';

interface AccountState {
  displayName: string;
  email: string;
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

interface StoryKeepDashboardAccountProps {
  isMain: boolean;
  forceChange?: boolean;
  username?: string;
  role?: 'admin' | 'editor';
}

const EMPTY_STATE: AccountState = {
  displayName: '',
  email: '',
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
};

// forceChange: the forced password change asks for the current password in its own
// dialog. Otherwise it is asked once, when the changes are saved.
function validateAccount(
  state: AccountState,
  forceChange: boolean
): FieldErrors {
  const errors: FieldErrors = {};

  if (state.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.email)) {
    errors.email = 'Please enter a valid email address';
  }

  const hasPasswordInput = Boolean(
    (forceChange && state.currentPassword) ||
    state.newPassword ||
    state.confirmPassword
  );
  if (hasPasswordInput) {
    if (forceChange && !state.currentPassword) {
      errors.currentPassword = 'Current password is required';
    }
    if (!state.newPassword) {
      errors.newPassword = 'New password is required';
    } else if (state.newPassword.length < 8) {
      errors.newPassword = 'New password should be at least 8 characters long';
    }
    if (state.newPassword !== state.confirmPassword) {
      errors.confirmPassword = 'Passwords do not match';
    }
  }

  return errors;
}

export default function StoryKeepDashboard_Account({
  isMain,
  forceChange = false,
  username = '',
  role,
}: StoryKeepDashboardAccountProps) {
  const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loaded, setLoaded] = useState<AccountState | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const hasHydrated = useRef(false);
  const baseline = useRef({ displayName: '', email: '' });
  // Saving asks for the current password in a dialog; the save reads it from here.
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [passwordForSave, setPasswordForSave] = useState('');
  const savePassword = useRef('');

  useEffect(() => {
    async function load() {
      try {
        setIsLoading(true);
        const me = await getMe(tenantId);
        baseline.current = {
          displayName: me.displayName,
          email: me.email,
        };
        setLoaded({
          ...EMPTY_STATE,
          displayName: me.displayName,
          email: me.email,
        });
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'Failed to load account'
        );
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, [tenantId]);

  const onSave = useCallback(
    async (state: AccountState): Promise<AccountState> => {
      const displayName = state.displayName.trim();
      const email = state.email.trim();
      const currentPassword = forceChange
        ? state.currentPassword
        : savePassword.current;

      if (
        displayName !== baseline.current.displayName ||
        email !== baseline.current.email
      ) {
        await updateMe(tenantId, { displayName, email, currentPassword });
        baseline.current = { displayName, email };
      }

      if (state.newPassword) {
        await changePassword(tenantId, {
          currentPassword,
          newPassword: state.newPassword,
        });
        if (forceChange) {
          window.location.href = '/storykeep';
        }
      }

      return {
        ...EMPTY_STATE,
        displayName,
        email,
      };
    },
    [tenantId, forceChange]
  );

  const validator = useCallback(
    (state: AccountState) => validateAccount(state, forceChange),
    [forceChange]
  );

  const formState = useFormState<AccountState>({
    initialData: loaded || EMPTY_STATE,
    validator,
    onSave,
  });

  // The dialog closes once its save went through; a refused save keeps it open
  // with the reason.
  useEffect(() => {
    if (confirmOpen && formState.saveState === 'success') {
      setConfirmOpen(false);
      setPasswordForSave('');
      savePassword.current = '';
    }
  }, [confirmOpen, formState.saveState]);

  const closeConfirm = () => {
    setConfirmOpen(false);
    setPasswordForSave('');
    savePassword.current = '';
  };

  const confirmSave = async () => {
    if (!passwordForSave) return;
    savePassword.current = passwordForSave;
    await formState.save();
  };

  useEffect(() => {
    if (!loaded || hasHydrated.current) return;
    formState.resetToState(loaded);
    hasHydrated.current = true;
  }, [loaded, formState]);

  const handleDelete = async () => {
    if (
      !window.confirm(
        'Delete your account? This cannot be undone and you will be signed out.'
      )
    ) {
      return;
    }
    setIsDeleting(true);
    setDeleteError('');
    try {
      await deleteMe(tenantId);
      window.location.href = '/storykeep/logout';
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Failed to delete account'
      );
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <div className="text-gray-500">Loading account...</div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-md bg-red-50 p-4">
        <div className="text-sm text-red-700">{loadError}</div>
      </div>
    );
  }

  const { state, updateField, errors } = formState;

  // A password set by an administrator must be changed before anything else:
  // a full-screen modal that cannot be closed, holding only the new password and
  // a way to sign out. Saving it goes on to the dashboard (onSave).
  if (forceChange) {
    const saving = formState.saveState === 'saving';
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
                  Password change required
                </Dialog.Title>
                <a
                  href="/storykeep/logout"
                  className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200"
                >
                  Logout
                </a>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                <div className="mx-auto max-w-xl space-y-4">
                  <Dialog.Description className="text-sm text-gray-600">
                    {username ? `Signed in as ${username}. ` : ''}
                    Your password was set by an administrator. Choose a new
                    password to continue using StoryKeep.
                  </Dialog.Description>
                  {formState.errorMessage && (
                    <div className="rounded-md bg-red-50 p-4">
                      <div className="text-sm text-red-700">
                        {formState.errorMessage}
                      </div>
                    </div>
                  )}
                  <StringInput
                    label="Current Password"
                    type="password"
                    value={state.currentPassword}
                    onChange={(value) => updateField('currentPassword', value)}
                    error={errors.currentPassword}
                  />
                  <StringInput
                    label="New Password"
                    type="password"
                    value={state.newPassword}
                    onChange={(value) => updateField('newPassword', value)}
                    error={errors.newPassword}
                  />
                  <StringInput
                    label="Confirm New Password"
                    type="password"
                    value={state.confirmPassword}
                    onChange={(value) => updateField('confirmPassword', value)}
                    error={errors.confirmPassword}
                  />
                  <button
                    type="button"
                    onClick={() => formState.save()}
                    disabled={
                      saving || !formState.isValid || !state.newPassword
                    }
                    className="rounded-md bg-myblue px-3 py-1.5 text-sm font-bold text-white shadow-sm hover:bg-myorange disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : 'Save new password'}
                  </button>
                </div>
              </div>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    );
  }

  const confirmSaving = formState.saveState === 'saving';

  return (
    <div className="space-y-8">
      <UnsavedChangesBar
        formState={{
          ...formState,
          save: async () => {
            if (formState.isValid) setConfirmOpen(true);
            // Nothing is sent: this marks the fields at fault.
            else await formState.save();
          },
        }}
      />

      {confirmOpen && (
        <Dialog.Root
          open={true}
          onOpenChange={(details) => {
            if (!details.open && !confirmSaving) closeConfirm();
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
                    Confirm your password
                  </Dialog.Title>
                  <Dialog.CloseTrigger
                    type="button"
                    disabled={confirmSaving}
                    className="rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-50"
                  >
                    Cancel
                  </Dialog.CloseTrigger>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  <form
                    className="mx-auto max-w-xl space-y-4"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void confirmSave();
                    }}
                  >
                    <Dialog.Description className="text-sm text-gray-600">
                      {username ? `Signed in as ${username}. ` : ''}
                      Enter your current password to save the changes to your
                      account.
                    </Dialog.Description>
                    {formState.saveState === 'error' &&
                      formState.errorMessage && (
                        <div className="rounded-md bg-red-50 p-4">
                          <div className="text-sm text-red-700">
                            {formState.errorMessage}
                          </div>
                        </div>
                      )}
                    <StringInput
                      label="Current Password"
                      type="password"
                      value={passwordForSave}
                      onChange={setPasswordForSave}
                    />
                    <button
                      type="submit"
                      disabled={confirmSaving || !passwordForSave}
                      className="rounded-md bg-myblue px-3 py-1.5 text-sm font-bold text-white shadow-sm hover:bg-myorange disabled:opacity-50"
                    >
                      {confirmSaving ? 'Saving...' : 'Save changes'}
                    </button>
                  </form>
                </div>
              </Dialog.Content>
            </Dialog.Positioner>
          </Portal>
        </Dialog.Root>
      )}

      <div className="bg-white shadow md:rounded-lg">
        <div className="px-4 py-5 md:p-6">
          <h3 className="text-base font-bold leading-6 text-gray-900">
            My Account
          </h3>
          <div className="mt-2 max-w-xl text-sm text-gray-500">
            <p>
              {username ? `Signed in as ${username}` : 'Signed in'}
              {role ? ` (${role}${isMain ? ', main admin' : ''})` : ''}
            </p>
          </div>
          <div className="mt-5 space-y-4">
            <StringInput
              label="Display Name"
              value={state.displayName}
              onChange={(value) => updateField('displayName', value)}
              error={errors.displayName}
            />
            <StringInput
              label="Email"
              type="email"
              value={state.email}
              onChange={(value) => updateField('email', value)}
              error={errors.email}
            />
          </div>
        </div>
      </div>

      <div className="bg-white shadow md:rounded-lg">
        <div className="px-4 py-5 md:p-6">
          <h3 className="text-base font-bold leading-6 text-gray-900">
            Change Password
          </h3>
          <div className="mt-2 max-w-xl text-sm text-gray-500">
            <p>Leave blank to keep your current password.</p>
          </div>
          <div className="mt-5 space-y-4">
            <StringInput
              label="New Password"
              type="password"
              value={state.newPassword}
              onChange={(value) => updateField('newPassword', value)}
              error={errors.newPassword}
            />
            <StringInput
              label="Confirm New Password"
              type="password"
              value={state.confirmPassword}
              onChange={(value) => updateField('confirmPassword', value)}
              error={errors.confirmPassword}
            />
          </div>
        </div>
      </div>

      {!isMain && (
        <div className="bg-white shadow md:rounded-lg">
          <div className="px-4 py-5 md:p-6">
            <h3 className="text-base font-bold leading-6 text-gray-900">
              Delete Account
            </h3>
            <div className="mt-2 max-w-xl text-sm text-gray-500">
              <p>Permanently delete your account and sign out.</p>
            </div>
            {deleteError && (
              <div className="mt-3 text-sm text-red-700">{deleteError}</div>
            )}
            <div className="mt-5">
              <button
                type="button"
                onClick={handleDelete}
                disabled={isDeleting}
                className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-bold text-white shadow-sm hover:bg-red-700 disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : 'Delete my account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
