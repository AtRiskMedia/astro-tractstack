import { useEffect, useState } from 'react';
import { Dialog, Portal } from '@ark-ui/react';
import StringInput from '../StringInput';
import BooleanToggle from '../BooleanToggle';
import EnumSelect from '../EnumSelect';
import {
  getBunnyLibraries,
  getBunnyLibraryStatus,
  applyBunnyRecommendedSettings,
  type BunnyLibrarySummary,
  type BunnyLibraryStatus,
  type BunnyApplyResult,
} from '@/utils/api/bunnyConfig';
import type { FormStateReturn } from '@/hooks/useFormState';
import type {
  AdvancedConfigState,
  AdvancedConfigStatus,
} from '@/types/tractstack';

interface APIConfigSectionProps {
  formState: FormStateReturn<AdvancedConfigState>;
  status: AdvancedConfigStatus | null;
}

const GOOGLE_APP_HOME_URL = 'https://renees.freewebpress.com/';
const GOOGLE_PRIVACY_URL = 'https://renees.freewebpress.com/privacy';
const GOOGLE_TERMS_URL = 'https://renees.freewebpress.com/terms';
const GOOGLE_AUTHORIZED_DOMAIN = 'freewebpress.com';
const GOOGLE_REDIRECT_URI =
  'https://renees.freewebpress.com/api/google/oauth/callback';
const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
] as const;
const GOOGLE_VERIFICATION_VIDEO_URL =
  'https://www.youtube.com/watch?v=kJI4XdqiiAI';

export default function APIConfigSection({
  formState,
  status,
}: APIConfigSectionProps) {
  const { state, updateField, errors, isDirty, saveState } = formState;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isGoogleConnecting, setIsGoogleConnecting] = useState(false);
  const [isGoogleDisconnecting, setIsGoogleDisconnecting] = useState(false);
  const goBackend =
    import.meta.env.PUBLIC_GO_BACKEND || 'http://localhost:8080';

  // Bunny Stream
  const isDevMode = import.meta.env.DEV;
  const bunnyTenantId =
    (typeof window !== 'undefined' && window.TRACTSTACK_CONFIG?.tenantId) ||
    'default';
  const bunnyKeyConfigured = status?.bunnyApiKeySet;
  const bunnyStoredLibraryId = status?.bunnyLibraryId || '';
  const bunnyStoredLibraryName = status?.bunnyLibraryName || '';
  const bunnyLibraryConfigured = Boolean(bunnyStoredLibraryId);
  const [bunnyLibraries, setBunnyLibraries] = useState<BunnyLibrarySummary[]>(
    []
  );
  const [bunnyLibrariesError, setBunnyLibrariesError] = useState('');
  const [isLoadingBunnyLibraries, setIsLoadingBunnyLibraries] = useState(false);
  const [bunnyLibraryStatus, setBunnyLibraryStatus] =
    useState<BunnyLibraryStatus | null>(null);
  const [bunnyLibraryStatusError, setBunnyLibraryStatusError] = useState('');
  const [isApplyingBunny, setIsApplyingBunny] = useState(false);
  const [bunnyApplyResult, setBunnyApplyResult] =
    useState<BunnyApplyResult | null>(null);
  const [bunnyApplyError, setBunnyApplyError] = useState('');

  // The library list needs only the saved account key, so it loads before a
  // library is selected.
  useEffect(() => {
    if (!bunnyKeyConfigured) return;
    let cancelled = false;
    const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
    setIsLoadingBunnyLibraries(true);
    setBunnyLibrariesError('');
    getBunnyLibraries(tenantId)
      .then((libraries) => {
        if (!cancelled) setBunnyLibraries(libraries);
      })
      .catch((error) => {
        if (!cancelled) {
          setBunnyLibrariesError(
            error instanceof Error
              ? error.message
              : 'Failed to list Bunny libraries'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingBunnyLibraries(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bunnyKeyConfigured]);

  useEffect(() => {
    if (!bunnyKeyConfigured || !bunnyStoredLibraryId) return;
    let cancelled = false;
    const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
    setBunnyLibraryStatusError('');
    getBunnyLibraryStatus(tenantId)
      .then((libraryStatus) => {
        if (!cancelled) setBunnyLibraryStatus(libraryStatus);
      })
      .catch((error) => {
        if (!cancelled) {
          setBunnyLibraryStatusError(
            error instanceof Error
              ? error.message
              : 'Failed to read Bunny library status'
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [bunnyKeyConfigured, bunnyStoredLibraryId]);

  const bunnyLibraryOptions = [
    ...bunnyLibraries.map((library) => ({
      value: library.id,
      label: `${library.name} (${library.id})`,
    })),
    // Keep the stored library selectable even when the account no longer lists it.
    ...(bunnyStoredLibraryId &&
    !bunnyLibraries.some((library) => library.id === bunnyStoredLibraryId)
      ? [
          {
            value: bunnyStoredLibraryId,
            label: `${bunnyStoredLibraryName || 'Current library'} (${bunnyStoredLibraryId})`,
          },
        ]
      : []),
  ];
  const bunnyLibraryPendingChange = Boolean(state.bunnyLibraryId);

  // What the library needs, where to change it in the Bunny dashboard, and
  // whether it is already right (null until the status has loaded). Shown in
  // development mode, where StoryKeep never changes the library itself.
  const bunnyDevChecklist: {
    setting: string;
    wanted: string;
    where: string;
    note?: string;
    ok: boolean | null;
  }[] = [
    {
      setting: 'MP4 fallback',
      wanted: 'on',
      where: 'Library > Encoding > "MP4 fallback".',
      note: 'It only takes effect for videos uploaded after you turn it on.',
      ok: bunnyLibraryStatus ? bunnyLibraryStatus.enableMP4Fallback : null,
    },
    {
      setting: 'Keep original files',
      wanted: 'on',
      where: 'Library > Encoding > "Keep original files".',
      note: 'It only takes effect for videos uploaded after you turn it on.',
      ok: bunnyLibraryStatus ? bunnyLibraryStatus.keepOriginalFiles : null,
    },
    {
      setting: 'Serve original files',
      wanted: 'on',
      where:
        'Library > Encoding > "Serve original files". It cannot be on while DRM is on.',
      note: 'It only takes effect for videos uploaded after you turn it on.',
      ok: bunnyLibraryStatus ? bunnyLibraryStatus.exposeOriginals : null,
    },
    {
      setting: 'Block direct url file access',
      wanted: 'off',
      where: 'Library > Security > "Block direct url file access".',
      note: 'While it is on, Bunny refuses every file request that has no referrer, so AssemblyAI cannot fetch a video and the Transcripts area shows blank thumbnails.',
      ok: bunnyLibraryStatus ? !bunnyLibraryStatus.blockNoneReferrer : null,
    },
    {
      setting: 'Allowed and blocked domains (referrers)',
      wanted: 'none',
      where: 'Library > Security > Domains, and the Pull Zone > Security page.',
      ok: bunnyLibraryStatus ? !bunnyLibraryStatus.hasReferrerRules : null,
    },
    {
      setting: 'CDN token authentication',
      wanted: 'off',
      where:
        'Library > Security, and the Pull Zone (Library > API > Pull Zone > Manage).',
      ok: bunnyLibraryStatus ? !bunnyLibraryStatus.zoneSecurityEnabled : null,
    },
    {
      setting: 'DRM',
      wanted: 'off',
      where: 'Library > Security > the DRM toggle.',
      ok: bunnyLibraryStatus ? !bunnyLibraryStatus.enableDRM : null,
    },
  ];

  // Only the settings that still need changing are listed. Until the status has
  // loaded (or when it cannot be read) nothing is known, so all are listed.
  const bunnyDevPending = bunnyDevChecklist.filter((item) => item.ok !== true);

  const handleBunnyLibraryChange = (libraryId: string) => {
    // Empty means "keep the stored library", so that only a real change is sent.
    updateField(
      'bunnyLibraryId',
      libraryId === bunnyStoredLibraryId ? '' : libraryId
    );
  };

  const handleBunnyApplyRecommended = async () => {
    setIsApplyingBunny(true);
    setBunnyApplyError('');
    setBunnyApplyResult(null);
    try {
      const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
      const result = await applyBunnyRecommendedSettings(tenantId, goBackend);
      setBunnyApplyResult(result);
      setBunnyLibraryStatus(result.status);
    } catch (error) {
      setBunnyApplyError(
        error instanceof Error
          ? error.message
          : 'Failed to apply recommended Bunny settings'
      );
    } finally {
      setIsApplyingBunny(false);
    }
  };

  // Status flags
  const aaiConfigured = status?.aaiAPIKeySet;
  const shopifyStorefrontConfigured = status?.shopifyStorefrontTokenSet;
  const shopifySecretConfigured = status?.shopifyApiSecretSet;
  const shopifyDomainConfigured = status?.shopifyStoreDomainSet;
  const shopifyVersionConfigured = Boolean(status?.shopifyApiVersion);
  const shopifyAdminSlugConfigured = status?.shopifyAdminSlugSet;
  const shopifyWebhooksConfigured = status?.userSetupWebhooks;
  const resendConfigured = status?.hasResend;
  const resendKeyConfigured = status?.resendApiKeySet;
  const googleHasSync = status?.hasGoogleSync;
  const googleClientIDConfigured = status?.googleOauthClientIdSet;
  const googleClientSecretConfigured = status?.googleOauthClientSecretSet;
  const googleCalendarConfigured = status?.googleCalendarIdSet;
  const googleCredentialsSaved = Boolean(
    googleClientIDConfigured &&
    googleClientSecretConfigured &&
    googleCalendarConfigured
  );
  const googleCredentialsPendingSave = isDirty || saveState === 'saving';
  const canStartGoogleConnect =
    googleCredentialsSaved && !googleCredentialsPendingSave && !googleHasSync;

  const renderStatusBadge = (isConfigured: boolean | undefined) => {
    if (status === null) {
      return (
        <span className="ml-2 inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-800">
          Loading...
        </span>
      );
    }
    return isConfigured ? (
      <span className="ml-2 inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-800">
        ✓ Set
      </span>
    ) : (
      <span className="ml-2 inline-flex items-center rounded-full bg-yellow-100 px-2 py-0.5 text-xs font-bold text-yellow-800">
        Not Set
      </span>
    );
  };

  // A readiness badge: `ok` is the state the video pipeline needs.
  const renderBunnyReadinessBadge = (label: string, ok: boolean) => (
    <span
      key={label}
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold ${
        ok ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'
      }`}
    >
      {ok ? '✓' : '!'} {label}
    </span>
  );

  const handleGoogleConnect = async () => {
    setIsGoogleConnecting(true);
    try {
      const response = await fetch('/api/google/oauth/start');
      const payload = await response.json();
      if (!response.ok || !payload.authorization) {
        throw new Error(payload?.error || 'Failed to start Google OAuth');
      }
      window.location.href = payload.authorization;
    } catch (error) {
      console.error('Failed to start Google OAuth:', error);
      alert(error instanceof Error ? error.message : 'Google OAuth failed');
    } finally {
      setIsGoogleConnecting(false);
    }
  };

  const handleGoogleDisconnect = async () => {
    setIsGoogleDisconnecting(true);
    try {
      const response = await fetch('/api/google/oauth/disconnect', {
        method: 'POST',
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to disconnect Google OAuth');
      }
      window.location.reload();
    } catch (error) {
      console.error('Failed to disconnect Google OAuth:', error);
      alert(
        error instanceof Error ? error.message : 'Failed to disconnect Google'
      );
    } finally {
      setIsGoogleDisconnecting(false);
    }
  };

  return (
    <div className="bg-white shadow md:rounded-lg">
      <div className="px-4 py-5 md:p-6">
        <h3 className="text-base font-bold leading-6 text-gray-900">
          API Integrations
        </h3>
        <div className="mt-2 max-w-xl text-sm text-gray-500">
          <p>
            Configure external services to enable advanced features like AI,
            Commerce, and Email.
          </p>
        </div>

        <div className="mt-6 space-y-8">
          {/* AssemblyAI Section */}
          <div className="border-t border-gray-100 pt-6">
            <div className="mb-4 flex items-center justify-between">
              <h4 className="text-sm font-bold text-gray-900">
                AssemblyAI (Audio Intelligence)
              </h4>
              {renderStatusBadge(aaiConfigured)}
            </div>
            <StringInput
              label="API Key"
              value={state.aaiApiKey}
              onChange={(value) => updateField('aaiApiKey', value)}
              type="password"
              placeholder={
                aaiConfigured ? '••••••••••••••••' : 'Enter AssemblyAI API key'
              }
              error={errors.aaiApiKey}
            />
            <p className="mt-2 text-xs text-gray-500">
              Required for audio transcription and analysis.
              {aaiConfigured && ' Leave blank to keep existing key.'}
            </p>
          </div>

          {/* Bunny Stream Section */}
          <div className="border-t border-gray-100 pt-6">
            <div className="mb-4 flex items-center justify-between">
              <h4 className="text-sm font-bold text-gray-900">
                Bunny Stream (Video)
              </h4>
              {renderStatusBadge(bunnyKeyConfigured && bunnyLibraryConfigured)}
            </div>

            <div className="space-y-4">
              <div>
                <StringInput
                  label="Account API Key"
                  value={state.bunnyApiKey}
                  onChange={(value) => updateField('bunnyApiKey', value)}
                  type="password"
                  placeholder={
                    bunnyKeyConfigured
                      ? '••••••••••••••••'
                      : 'Enter Bunny account API key'
                  }
                  error={errors.bunnyApiKey}
                />
                <p className="mt-1 text-xs text-gray-500">
                  To get it, sign in to Bunny, open your{' '}
                  <a
                    href="https://dash.bunny.net/account/settings"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-cyan-700 underline hover:text-cyan-900"
                  >
                    account settings
                  </a>{' '}
                  and copy the key under <strong>API Keys</strong>. This is the
                  account API key, not a video library's API key or a storage
                  password. It stays on the server and is used to list your
                  video libraries.
                  {bunnyKeyConfigured && ' Leave blank to keep existing key.'}
                </p>
              </div>

              {!bunnyKeyConfigured ? (
                <p className="text-xs text-gray-500">
                  Save the account API key first. Your video libraries are then
                  listed here to choose from.
                </p>
              ) : (
                <div>
                  {isLoadingBunnyLibraries ? (
                    <p className="text-sm text-gray-500">
                      Loading video libraries...
                    </p>
                  ) : (
                    <EnumSelect
                      id="bunny-library-select"
                      label="Video Library"
                      value={state.bunnyLibraryId || bunnyStoredLibraryId}
                      onChange={handleBunnyLibraryChange}
                      options={bunnyLibraryOptions}
                      placeholder="Select a video library"
                      error={errors.bunnyLibraryId}
                    />
                  )}
                  {bunnyLibrariesError && (
                    <p className="mt-1 text-xs text-red-600">
                      {bunnyLibrariesError}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-gray-500">
                    One library per site.
                    {bunnyLibraryConfigured
                      ? ` Connected to ${bunnyStoredLibraryName || bunnyStoredLibraryId}.`
                      : ' Choose a library, then save.'}
                    {bunnyLibraryPendingChange &&
                      ' Save to connect the selected library.'}
                  </p>
                </div>
              )}

              {bunnyKeyConfigured && bunnyLibraryConfigured && (
                <div className="space-y-3">
                  <h5 className="text-sm font-bold text-gray-900">
                    Library readiness
                  </h5>
                  {bunnyLibraryStatusError && (
                    <p className="text-xs text-red-600">
                      {bunnyLibraryStatusError}
                    </p>
                  )}
                  <p className="text-sm text-gray-500">
                    Webhook URL for this library:{' '}
                    <code className="break-all rounded bg-gray-100 px-1 py-0.5 text-xs">
                      {goBackend}/api/v1/hooks/bunny?tenantId={bunnyTenantId}
                    </code>
                    . Bunny calls it when a video finishes encoding, so
                    StoryKeep notices sooner. Without it, StoryKeep still checks
                    every minute.
                  </p>
                  {!bunnyLibraryStatus && !bunnyLibraryStatusError && (
                    <p className="text-sm text-gray-500">
                      Checking library settings...
                    </p>
                  )}
                  {bunnyLibraryStatus && (
                    <>
                      <div className="flex flex-wrap gap-2">
                        {renderBunnyReadinessBadge(
                          'MP4 fallback',
                          bunnyLibraryStatus.enableMP4Fallback
                        )}
                        {renderBunnyReadinessBadge(
                          'Keep original files',
                          bunnyLibraryStatus.keepOriginalFiles
                        )}
                        {renderBunnyReadinessBadge(
                          'Serve original files',
                          bunnyLibraryStatus.exposeOriginals
                        )}
                        {renderBunnyReadinessBadge(
                          bunnyLibraryStatus.enableDRM ? 'DRM on' : 'DRM off',
                          !bunnyLibraryStatus.enableDRM
                        )}
                        {renderBunnyReadinessBadge(
                          bunnyLibraryStatus.zoneSecurityEnabled
                            ? 'CDN token authentication on'
                            : 'CDN token authentication off',
                          !bunnyLibraryStatus.zoneSecurityEnabled
                        )}
                        {renderBunnyReadinessBadge(
                          bunnyLibraryStatus.playerTokenAuthenticationEnabled
                            ? 'Player token authentication on'
                            : 'Player token authentication off',
                          !bunnyLibraryStatus.playerTokenAuthenticationEnabled
                        )}
                        {renderBunnyReadinessBadge(
                          bunnyLibraryStatus.blockNoneReferrer
                            ? 'Direct file access blocked'
                            : 'Direct file access allowed',
                          !bunnyLibraryStatus.blockNoneReferrer
                        )}
                        {renderBunnyReadinessBadge(
                          bunnyLibraryStatus.hasReferrerRules
                            ? 'Referrer rules set'
                            : 'No referrer rules',
                          !bunnyLibraryStatus.hasReferrerRules
                        )}
                        <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-bold text-gray-800">
                          {bunnyLibraryStatus.webhookUrl
                            ? 'Webhook URL set'
                            : 'Webhook URL not set'}
                        </span>
                      </div>
                      {(bunnyLibraryStatus.enableDRM ||
                        bunnyLibraryStatus.zoneSecurityEnabled ||
                        bunnyLibraryStatus.blockNoneReferrer ||
                        bunnyLibraryStatus.hasReferrerRules) && (
                        <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                          DRM, CDN token authentication, blocked direct access
                          and referrer rules stop AssemblyAI from fetching a
                          video file for transcription. They are reported here
                          and never changed by StoryKeep; turn them off in the
                          Bunny dashboard to transcribe videos.
                        </div>
                      )}
                    </>
                  )}

                  {isDevMode ? (
                    !bunnyLibraryStatus &&
                    !bunnyLibraryStatusError ? null : bunnyDevPending.length ===
                      0 ? (
                      bunnyLibraryStatus && (
                        <div className="rounded-md bg-green-50 p-4 text-sm text-green-800">
                          <span className="font-bold">
                            ✓ This library is ready.
                          </span>{' '}
                          Nothing needs changing in Bunny.
                        </div>
                      )
                    ) : (
                      <div className="rounded-md bg-blue-50 p-4">
                        <div className="flex">
                          <div className="flex-shrink-0">
                            <span className="text-blue-400">ℹ️</span>
                          </div>
                          <div className="ml-3">
                            <h3 className="text-sm font-bold text-blue-800">
                              {bunnyLibraryStatus
                                ? bunnyDevPending.length === 1
                                  ? 'Development mode: change this setting in Bunny yourself'
                                  : 'Development mode: change these settings in Bunny yourself'
                                : 'Development mode: check these settings in Bunny yourself'}
                            </h3>
                            <div className="mt-2 space-y-3 text-sm text-blue-700">
                              <p>
                                This site is running in development mode, so
                                StoryKeep does not change your Bunny library.
                                Sign in at{' '}
                                <a
                                  href="https://dash.bunny.net"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-bold underline hover:text-blue-900"
                                >
                                  dash.bunny.net
                                </a>
                                , open <strong>Stream</strong>, choose the
                                library{' '}
                                <strong>
                                  {bunnyStoredLibraryName ||
                                    bunnyStoredLibraryId}
                                </strong>{' '}
                                and make{' '}
                                {bunnyDevPending.length === 1
                                  ? 'the setting below'
                                  : 'each setting below'}{' '}
                                match. Reload this page to check again.
                              </p>
                              <ul className="space-y-2">
                                {bunnyDevPending.map((item) => (
                                  <li key={item.setting}>
                                    <div className="font-bold text-blue-900">
                                      {item.setting}: {item.wanted}
                                    </div>
                                    <div className="text-xs">{item.where}</div>
                                    {item.note && (
                                      <div className="text-xs">{item.note}</div>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={handleBunnyApplyRecommended}
                        disabled={isApplyingBunny}
                        className="inline-flex items-center rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-offset-2 disabled:opacity-50"
                      >
                        {isApplyingBunny
                          ? 'Applying...'
                          : 'Apply recommended settings'}
                      </button>
                      <p className="text-xs text-gray-500">
                        Turns on MP4 fallback, Keep original files and Serve
                        original files. Bunny produces those files only for
                        videos uploaded afterwards.
                      </p>
                      {bunnyApplyError && (
                        <p className="text-xs text-red-600">
                          {bunnyApplyError}
                        </p>
                      )}
                      {bunnyApplyResult && (
                        <div className="text-xs text-gray-700">
                          <p className="font-bold text-green-700">
                            Recommended settings applied.
                          </p>
                          {bunnyApplyResult.skipped.map((skipped) => (
                            <p key={skipped.setting} className="text-amber-700">
                              {skipped.reason}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Shopify Section */}
          <div className="border-t border-gray-100 pt-6">
            <div className="mb-4 flex items-center justify-between">
              <h4 className="text-sm font-bold text-gray-900">
                Shopify (Commerce)
              </h4>
              {renderStatusBadge(
                shopifyStorefrontConfigured &&
                  shopifySecretConfigured &&
                  shopifyDomainConfigured &&
                  shopifyVersionConfigured &&
                  shopifyAdminSlugConfigured &&
                  shopifyWebhooksConfigured
              )}
            </div>
            <div className="space-y-4">
              <div>
                <StringInput
                  label="Shopify Store Domain"
                  value={state.shopifyStoreDomain}
                  onChange={(value) => updateField('shopifyStoreDomain', value)}
                  placeholder={
                    shopifyDomainConfigured
                      ? 'your-shop.myshopify.com'
                      : 'your-shop.myshopify.com'
                  }
                  error={errors.shopifyStoreDomain}
                />
                <p className="mt-1 text-xs text-gray-500">
                  The primary .myshopify.com domain for your store.
                </p>
              </div>

              <div>
                <StringInput
                  label="Shopify Admin Slug"
                  value={state.shopifyAdminSlug}
                  onChange={(value) => updateField('shopifyAdminSlug', value)}
                  placeholder="your-store-slug"
                  error={errors.shopifyAdminSlug}
                />
                <p className="mt-1 text-xs text-gray-500">
                  The internal Shopify slug (found in
                  admin.shopify.com/store/SLUG).
                </p>
              </div>

              <div>
                <StringInput
                  label="API Version"
                  value={state.shopifyApiVersion}
                  onChange={(value) => updateField('shopifyApiVersion', value)}
                  type="text"
                  placeholder="2026-01"
                  error={errors.shopifyApiVersion}
                />
                <p className="mt-1 text-xs text-gray-500">
                  Target specific Shopify API version (YYYY-MM).
                </p>
              </div>

              <div>
                <StringInput
                  label="Headless channel, Private Access Token"
                  value={state.shopifyStorefrontToken}
                  onChange={(value) =>
                    updateField('shopifyStorefrontToken', value)
                  }
                  type="password"
                  placeholder={
                    shopifyStorefrontConfigured
                      ? '••••••••••••••••'
                      : 'shpat_...'
                  }
                  error={errors.shopifyStorefrontToken}
                />
                <p className="mt-1 text-xs text-gray-500">
                  Private access token for fetching products.
                  {shopifyStorefrontConfigured &&
                    ' Leave blank to keep existing.'}
                </p>
              </div>

              <div>
                <StringInput
                  label="API Secret Key"
                  value={state.shopifyApiSecret}
                  onChange={(value) => updateField('shopifyApiSecret', value)}
                  type="password"
                  placeholder={
                    shopifySecretConfigured ? '••••••••••••••••' : 'shpss_...'
                  }
                  error={errors.shopifyApiSecret}
                />
                <p className="mt-1 text-xs text-gray-500">
                  Required for Webhook signature verification.
                  {shopifySecretConfigured && ' Leave blank to keep existing.'}
                </p>
              </div>

              {!shopifyWebhooksConfigured && (
                <div className="mt-6 border-t border-gray-100 pt-6">
                  <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-4">
                    <h5 className="text-sm font-bold text-amber-800">
                      Webhook Configuration Required
                    </h5>
                    <p className="mb-3 mt-1 text-xs text-amber-700">
                      To ensure synchronization between Shopify and the
                      TractStack native booking system, you must configure
                      webhook subscriptions within your Shopify Admin panel.
                    </p>
                    <button
                      onClick={() => setIsModalOpen(true)}
                      className="text-xs font-bold text-amber-900 underline hover:text-amber-700"
                      type="button"
                    >
                      [ Detailed Instructions ]
                    </button>
                  </div>

                  <BooleanToggle
                    label="Webhooks Manually Configured"
                    description="I have manually created the required webhooks in my Shopify Admin."
                    value={state.userSetupWebhooks}
                    onChange={(value) =>
                      updateField('userSetupWebhooks', value)
                    }
                  />
                </div>
              )}
            </div>
          </div>

          {/* Resend Section */}
          <div className="border-t border-gray-100 pt-6">
            <div className="mb-4 flex items-center justify-between">
              <h4 className="text-sm font-bold text-gray-900">
                Resend (Transactional Email)
              </h4>
              {renderStatusBadge(resendConfigured)}
            </div>
            <StringInput
              label="API Key"
              value={state.resendApiKey}
              onChange={(value) => updateField('resendApiKey', value)}
              type="password"
              placeholder={resendKeyConfigured ? '••••••••••••••••' : 're_...'}
              error={errors.resendApiKey}
            />
            <p className="mt-2 text-xs text-gray-500">
              Required for sending system emails.
              {resendKeyConfigured && ' Leave blank to keep existing key.'}
            </p>
            <StringInput
              label="From Email"
              value={state.adminEmail}
              onChange={(value) => updateField('adminEmail', value)}
              type="email"
              placeholder="admin@example.com"
              required={true}
              error={errors.adminEmail}
            />
            <StringInput
              label="From Name"
              value={state.adminEmailName}
              onChange={(value) => updateField('adminEmailName', value)}
              placeholder="Your Site Name"
              required={true}
              error={errors.adminEmailName}
            />
          </div>

          {/* Google Calendar / Meet Section */}
          <div className="border-t border-gray-100 pt-6">
            <div className="mb-4 flex items-center justify-between">
              <h4 className="text-sm font-bold text-gray-900">
                Google Calendar + Meet (Remote Sync)
              </h4>
              {renderStatusBadge(googleHasSync)}
            </div>
            <div className="space-y-4">
              <StringInput
                label="Google OAuth Client ID"
                value={state.googleOauthClientId}
                onChange={(value) => updateField('googleOauthClientId', value)}
                placeholder={
                  googleClientIDConfigured
                    ? '••••••••••••••••'
                    : 'Enter Google OAuth client ID'
                }
              />
              <StringInput
                label="Google OAuth Client Secret"
                value={state.googleOauthClientSecret}
                onChange={(value) =>
                  updateField('googleOauthClientSecret', value)
                }
                type="password"
                placeholder={
                  googleClientSecretConfigured
                    ? '••••••••••••••••'
                    : 'Enter Google OAuth client secret'
                }
              />
              <StringInput
                label="Google Calendar ID"
                value={state.googleCalendarId}
                onChange={(value) => updateField('googleCalendarId', value)}
                placeholder={
                  googleCalendarConfigured
                    ? '••••••••••••••••'
                    : 'example@gmail.com or calendar ID'
                }
              />
              <div className="rounded-md border border-gray-200 bg-gray-50 p-4 text-xs text-gray-700">
                <p className="font-bold text-gray-900">OAuth setup notes</p>
                <p className="mt-2">
                  Ensure Google Calendar API is enabled in APIs &amp; Services
                  for this same project before running OAuth.
                </p>
                <ol className="mt-2 list-decimal space-y-1 pl-4">
                  <li>
                    Open Google Auth Platform <strong>Clients</strong>, create a
                    Web application client, and set Authorized redirect URI to:
                    <code className="ml-1 rounded bg-gray-100 px-1 py-0.5">
                      {GOOGLE_REDIRECT_URI}
                    </code>
                  </li>
                  <li>
                    Open <strong>Audience</strong> and set:
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      <li>App type: External</li>
                      <li>Publishing status: In production</li>
                    </ul>
                  </li>
                  <li>
                    Open <strong>Data Access</strong> and add scopes:
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      {GOOGLE_SCOPES.map((scope) => (
                        <li key={scope}>
                          <code className="rounded bg-gray-100 px-1 py-0.5">
                            {scope}
                          </code>
                        </li>
                      ))}
                    </ul>
                  </li>
                  <li>
                    Open <strong>Branding</strong> and set:
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      <li>
                        Application home page:
                        <code className="ml-1 rounded bg-gray-100 px-1 py-0.5">
                          {GOOGLE_APP_HOME_URL}
                        </code>
                      </li>
                      <li>
                        Application privacy policy link:
                        <code className="ml-1 rounded bg-gray-100 px-1 py-0.5">
                          {GOOGLE_PRIVACY_URL}
                        </code>
                      </li>
                      <li>
                        Application terms of service link:
                        <code className="ml-1 rounded bg-gray-100 px-1 py-0.5">
                          {GOOGLE_TERMS_URL}
                        </code>
                      </li>
                      <li>
                        Authorized domain:
                        <code className="ml-1 rounded bg-gray-100 px-1 py-0.5">
                          {GOOGLE_AUTHORIZED_DOMAIN}
                        </code>
                      </li>
                    </ul>
                  </li>
                  <li>
                    Open <strong>Verification Center</strong>, start
                    verification, and use this default demo video URL:
                    <code className="ml-1 rounded bg-gray-100 px-1 py-0.5">
                      {GOOGLE_VERIFICATION_VIDEO_URL}
                    </code>
                  </li>
                  <li>
                    Create client credentials and copy:
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      <li>
                        web.client_id into Google OAuth Client ID in StoryKeep.
                      </li>
                      <li>
                        web.client_secret into Google OAuth Client Secret in
                        StoryKeep.
                      </li>
                    </ul>
                  </li>
                  <li>
                    Open Google Calendar, select the target calendar, then copy
                    Calendar ID from Integrate calendar settings.
                  </li>
                  <li>
                    Save credentials in StoryKeep, then click Connect Google to
                    complete OAuth and store refresh token linkage.
                  </li>
                </ol>
              </div>
              <div className="flex gap-3">
                {canStartGoogleConnect ? (
                  <button
                    type="button"
                    onClick={handleGoogleConnect}
                    disabled={isGoogleConnecting}
                    className="rounded-md bg-black px-4 py-2 text-xs font-bold text-white hover:bg-gray-800 disabled:opacity-50"
                  >
                    {isGoogleConnecting ? 'Connecting...' : 'Connect Google'}
                  </button>
                ) : (
                  <div className="flex items-center rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
                    {googleHasSync
                      ? 'Google is already connected'
                      : 'Save Google credentials before connecting'}
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleGoogleDisconnect}
                  disabled={isGoogleDisconnecting || !googleHasSync}
                  className="rounded-md border border-gray-300 bg-white px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                >
                  {isGoogleDisconnecting ? 'Disconnecting...' : 'Disconnect'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Dialog.Root
        open={isModalOpen}
        onOpenChange={(details) => setIsModalOpen(details.open)}
        preventScroll={true}
        lazyMount
        unmountOnExit
      >
        <Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black bg-opacity-75" />
          <Dialog.Positioner className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <Dialog.Content
              className="relative flex w-full max-w-2xl flex-col overflow-hidden rounded-lg bg-white shadow-xl"
              style={{ maxHeight: '90vh' }}
            >
              {/* Header - Fixed height */}
              <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
                <Dialog.Title className="text-xl font-bold text-gray-900">
                  How to Configure Webhooks in Shopify
                </Dialog.Title>
                <Dialog.CloseTrigger asChild>
                  <button
                    className="text-gray-400 hover:text-gray-600"
                    type="button"
                  >
                    <span className="text-2xl">&times;</span>
                  </button>
                </Dialog.CloseTrigger>
              </div>

              {/* Body - Scrollable via flex-1 */}
              <div className="flex-1 overflow-y-auto p-6 text-sm text-gray-700">
                <ol className="mb-6 list-decimal space-y-2 pl-5">
                  <li>Log in to your Shopify Admin dashboard.</li>
                  <li>
                    Click on <strong>Settings</strong> (the gear icon) in the
                    bottom left corner.
                  </li>
                  <li>
                    In the left sidebar, select <strong>Notifications</strong>.
                  </li>
                  <li>
                    Scroll all the way to the bottom to the{' '}
                    <strong>Webhooks</strong> section.
                  </li>
                  <li>
                    Click the <strong>Create webhook</strong> button.
                  </li>
                  <li>
                    For each required webhook (listed below), configure the
                    following settings:
                    <ul className="mt-2 list-disc space-y-1 pl-5">
                      <li>
                        <strong>Event:</strong> Select the specific event (e.g.,
                        Order payment, Product update).
                      </li>
                      <li>
                        <strong>Format:</strong> Select JSON (TractStack relies
                        on JSON unmarshaling).
                      </li>
                      <li>
                        <strong>URL:</strong> Enter your backend webhook URL:{' '}
                        <code className="rounded bg-gray-100 px-1 py-0.5 text-xs">
                          {goBackend}/api/v1/hooks/shopify
                        </code>
                      </li>
                      <li>
                        <strong>Webhook API version:</strong> Select the version
                        that matches your ShopifyAPIVersion configured in
                        TractStack.
                      </li>
                    </ul>
                  </li>
                  <li>
                    Click <strong>Save</strong>.
                  </li>
                </ol>

                <div className="mb-6 border-l-4 border-red-500 bg-red-50 p-4">
                  <p className="font-bold text-red-800">CRITICAL:</p>
                  <p className="mt-1 text-red-700">
                    After saving your first webhook, Shopify will display a{' '}
                    <strong>Webhook signing secret</strong> at the bottom of the
                    Webhooks section. You must copy this secret and add it to
                    your TractStack API Config as the Shopify API Secret. The
                    backend uses this to verify the HMAC signature of all
                    incoming payloads.
                  </p>
                </div>

                <h4 className="mb-3 text-lg font-bold">
                  Required Webhooks Breakdown
                </h4>
                <p className="mb-4">
                  You must create a separate webhook subscription for each of
                  the following four topics. All of them should point to the
                  exact same URL:{' '}
                  <code className="rounded bg-gray-100 px-1 py-0.5 text-xs">
                    {goBackend}/api/v1/hooks/shopify
                  </code>
                </p>

                <div className="space-y-4">
                  <div className="rounded border border-gray-200 bg-gray-50 p-4">
                    <h5 className="font-bold">1. Order Paid</h5>
                    <ul className="mt-2 space-y-1 text-xs">
                      <li>
                        <span className="font-bold text-gray-900">
                          Shopify Event Name:
                        </span>{' '}
                        Order payment
                      </li>
                      <li>
                        <span className="font-bold text-gray-900">
                          Purpose:
                        </span>{' '}
                        Transitions the corresponding hold in the bookings
                        database table from PENDING to CONFIRMED.
                      </li>
                    </ul>
                  </div>

                  <div className="rounded border border-gray-200 bg-gray-50 p-4">
                    <h5 className="font-bold">3. Product Update</h5>
                    <ul className="mt-2 space-y-1 text-xs">
                      <li>
                        <span className="font-bold text-gray-900">
                          Shopify Event Name:
                        </span>{' '}
                        Product update
                      </li>
                    </ul>
                  </div>

                  <div className="rounded border border-gray-200 bg-gray-50 p-4">
                    <h5 className="font-bold">4. Product Deletion</h5>
                    <ul className="mt-2 space-y-1 text-xs">
                      <li>
                        <span className="font-bold text-gray-900">
                          Shopify Event Name:
                        </span>{' '}
                        Product deletion
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </div>
  );
}
