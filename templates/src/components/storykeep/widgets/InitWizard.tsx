import { useFormState } from '@/hooks/useFormState';
import StringInput from '@/components/form/StringInput';
import BooleanToggle from '@/components/form/BooleanToggle';
import {
  MAIN_ADMIN_USERNAME,
  signInAsMainAdmin,
  initialSetupState,
  setupStateIntercept,
  validateSetup,
  initializeSystem,
} from '@/utils/api/setupHelpers';

interface InitWizardProps {
  // A production install printed a code that proves the site is the person's.
  setupCodeNeeded: boolean;
}

export default function InitWizard({ setupCodeNeeded }: InitWizardProps) {
  const { state, updateField, errors, isValid, save, saveState, errorMessage } =
    useFormState({
      initialData: initialSetupState,
      validator: (data) => validateSetup(data, setupCodeNeeded),
      interceptor: setupStateIntercept,
      onSave: async (data) => {
        await initializeSystem(data);
        // The form holds the password, so the new account is signed in with it. If
        // that fails, the sign-in form opens with the username filled in.
        const signedIn = await signInAsMainAdmin(data.adminPassword);
        window.location.href = signedIn
          ? '/storykeep'
          : `/storykeep/login?username=${MAIN_ADMIN_USERNAME}`;
      },
    });
  const busy = saveState === 'saving' || saveState === 'success';

  return (
    <div className="mx-auto max-w-2xl p-6">
      <form
        className="rounded-lg bg-white p-8 shadow-lg"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="mb-8">
          <div className="h-16">
            <img
              src="/brand/logo.svg"
              className="pointer-events-none mx-auto h-full"
              alt="Logo"
            />
          </div>

          <h1 className="mb-2 mt-8 text-2xl font-bold text-gray-900">
            Install Tract Stack
          </h1>
          <p className="text-gray-600">
            Create your admin account. Your username is{' '}
            <strong>{MAIN_ADMIN_USERNAME}</strong>; you will need it to sign in
            again.
          </p>
        </div>

        <div className="space-y-6">
          {setupCodeNeeded && (
            <div>
              <StringInput
                label="Setup Code"
                required={true}
                value={state.setupCode}
                onChange={(value) => updateField('setupCode', value)}
                placeholder="xxxxxx-xxxxxx-xxxxxx-xxxxxx"
                error={errors.setupCode}
              />
              <p className="mt-1 text-sm text-gray-500">
                The installer printed it when it finished. It is also SETUP_CODE
                in the backend&apos;s .env. It proves this site is yours, and
                works once.
              </p>
            </div>
          )}

          <div>
            <StringInput
              label="Email Address"
              required={true}
              value={state.email}
              onChange={(value) => updateField('email', value)}
              type="email"
              placeholder="admin@example.com"
              error={errors.email}
            />
            <p className="mt-1 text-sm text-gray-500">
              Used for system notifications and recovery.
            </p>
          </div>

          <div>
            <StringInput
              label="Admin Password"
              required={true}
              value={state.adminPassword}
              onChange={(value) => updateField('adminPassword', value)}
              type="password"
              placeholder="Strong password"
              error={errors.adminPassword}
            />
            <p className="mt-1 text-sm text-gray-500">Minimum 8 characters</p>
          </div>

          <StringInput
            label="Confirm Password"
            required={true}
            value={state.confirmPassword}
            onChange={(value) => updateField('confirmPassword', value)}
            type="password"
            placeholder="Confirm your password"
            error={errors.confirmPassword}
          />

          <div className="rounded-lg border border-gray-200 p-4">
            <BooleanToggle
              value={state.tursoEnabled}
              onChange={(value) => updateField('tursoEnabled', value)}
              label="Enable Turso Database"
            />
            <p className="mt-2 text-sm text-gray-500">
              By default, we use a local SQLite3 database. Enable this to
              connect to a Turso instance.
            </p>

            {state.tursoEnabled && (
              <div className="mt-4 space-y-4 rounded-lg bg-gray-50 p-4">
                <StringInput
                  label="Turso Database URL"
                  required={true}
                  value={state.tursoDatabaseURL}
                  onChange={(value) => updateField('tursoDatabaseURL', value)}
                  placeholder="libsql://your-database.turso.io"
                  error={errors.tursoDatabaseURL}
                />
                <StringInput
                  label="Turso Auth Token"
                  required={true}
                  value={state.tursoAuthToken}
                  onChange={(value) => updateField('tursoAuthToken', value)}
                  type="password"
                  placeholder="Your Turso auth token"
                  error={errors.tursoAuthToken}
                />
              </div>
            )}
          </div>

          {saveState === 'error' && (
            <p className="text-sm font-bold text-red-600" role="alert">
              Not installed: {errorMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || !isValid}
            className="w-full rounded-md bg-cyan-600 px-5 py-2.5 text-base font-bold text-white hover:bg-cyan-700 disabled:opacity-50"
          >
            {busy ? 'Installing...' : 'Install'}
          </button>
        </div>
      </form>
    </div>
  );
}
