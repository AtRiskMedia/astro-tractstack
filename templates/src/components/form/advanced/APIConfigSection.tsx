import { goBackendUrl } from '@/utils/goBackend';
import { useEffect, useState } from 'react';
import { Dialog, Portal } from '@ark-ui/react';
import StringInput from '../StringInput';
import BooleanToggle from '../BooleanToggle';
import EnumSelect from '../EnumSelect';
import YouTubePrivacyPolicy from './YouTubePrivacyPolicy';
import CapabilitiesPanel, { CAPABILITIES_PANEL_ID } from './CapabilitiesPanel';
import { scrollToSection } from '@/utils/scrollToSection';
import { leftFromSetup, noteLeaving } from '@/utils/setupReturn';
import type { AdvancedForm } from '@/utils/setupSteps';
import type { ModuleId } from '@/utils/api/featuresConfig';
import { saveAdvancedConfig } from '@/utils/api/advancedConfig';
import {
  subscribeYouTubePush,
  type YouTubePushState,
} from '@/utils/api/youtubeConfig';
import {
  bunnySettingsToFix,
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
  SchedulingConfig,
} from '@/types/tractstack';

interface APIConfigSectionProps {
  formState: FormStateReturn<AdvancedConfigState>;
  status: AdvancedConfigStatus | null;
  // The Schedule settings, shown read-only in the Capabilities panel.
  scheduling: SchedulingConfig | undefined;
  // From Email and From Name are the main admin's to change.
  isMain: boolean;
  // One section alone, open, for a step of Your StoryKeep.
  only?: AdvancedForm;
}

const API_INTEGRATIONS_ID = 'api-integrations';
const SECTION_ELEMENT_ID_PREFIX = 'api-section-';
const sectionElementId = (key: string) => `${SECTION_ELEMENT_ID_PREFIX}${key}`;

const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
] as const;
const YOUTUBE_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
// The `?youtube=` status the OAuth callback redirects back with, when it is a failure.
const YOUTUBE_CONNECT_ERRORS: Record<string, string> = {
  oauth_error:
    'Google did not grant access, so YouTube was not connected. Click Connect YouTube to try again.',
  token_exchange_failed:
    'Google rejected the sign-in. Check the Google OAuth Client ID, Client Secret and Authorized redirect URI, then try again.',
  no_channel:
    'The Google account you signed in with has no YouTube channel. Sign in with the account that owns the channel.',
  channel_lookup_failed:
    'YouTube did not return your channel. Check that YouTube Data API v3 is enabled in the Google Cloud project, then try again.',
  other_channel:
    'This site is connected to another YouTube channel. Sign in with the account that owns it, or click Disconnect YouTube first to switch channels.',
  persist_failed: 'The connection could not be saved. Try again.',
};
// The `?google=` status the OAuth callback redirects back with, when Google Calendar
// was not connected.
const CALENDAR_CONNECT_ERRORS: Record<string, string> = {
  oauth_error:
    'Google did not grant access, so Google Calendar was not connected. Click Connect Google to try again.',
  token_exchange_failed:
    'Google rejected the sign-in. Check the Google OAuth Client ID, Client Secret and Authorized redirect URI, then try again.',
  persist_failed: 'The connection could not be saved. Try again.',
};
// The `?google=` statuses of a round trip that could not be matched to Calendar or
// YouTube.
const GOOGLE_RETURN_ERRORS: Record<string, string> = {
  invalid_state:
    'The Google sign-in expired before it finished, so nothing was connected. Click Connect again.',
  invalid_callback:
    'Google returned without a sign-in, so nothing was connected. Click Connect again.',
};
// The sections whose setup needs keys only the main admin may change.
const MAIN_ONLY_SETUP = new Set([
  'claude',
  'aai',
  'bunny',
  'shopify',
  'resend',
  'google',
]);

export default function APIConfigSection({
  formState,
  status,
  scheduling,
  isMain,
  only,
}: APIConfigSectionProps) {
  const { state, updateField, errors, isDirty, saveState } = formState;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isRemovingClaudeKey, setIsRemovingClaudeKey] = useState(false);
  const [removeClaudeKeyError, setRemoveClaudeKeyError] = useState('');
  const [isYouTubePolicyOpen, setIsYouTubePolicyOpen] = useState(false);
  const [isGoogleConnecting, setIsGoogleConnecting] = useState(false);
  const [isGoogleDisconnecting, setIsGoogleDisconnecting] = useState(false);
  const [isYouTubeConnecting, setIsYouTubeConnecting] = useState(false);
  const [isYouTubeDisconnecting, setIsYouTubeDisconnecting] = useState(false);
  const [youtubeConnectError, setYouTubeConnectError] = useState('');
  const [calendarError, setCalendarError] = useState('');
  // A Google round trip that failed before it could be matched to an integration.
  const [googleReturnError, setGoogleReturnError] = useState('');
  // The line the Capabilities panel shows when Google returns with a new connection.
  const [connectNotice, setConnectNotice] = useState('');
  // The element the page scrolls to, once the Capabilities panel above the sections
  // has loaded and the page has its final height.
  const [scrollTargetId, setScrollTargetId] = useState('');
  const [capabilitiesReady, setCapabilitiesReady] = useState(false);
  // Whether the YouTube feature is on, as the Capabilities panel last reported.
  const [youtubeFeatureEnabled, setYouTubeFeatureEnabled] = useState(false);
  // The push subscription as last answered by a subscribe call made here;
  // until then the page's status holds it.
  const [youtubePush, setYouTubePush] = useState<YouTubePushState | null>(null);
  const [isYouTubeSubscribing, setIsYouTubeSubscribing] = useState(false);
  const [youtubePushError, setYouTubePushError] = useState('');
  const [siteOrigin, setSiteOrigin] = useState('');
  // Sections the admin switched open. A section that is already set is always open.
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const setSectionOpen = (key: string, open: boolean) =>
    setOpenSections((current) => ({ ...current, [key]: open }));
  // Which section is shown when only one is. The Capabilities panel can lead to another.
  const [shownSection, setShownSection] = useState<string | undefined>(only);
  const isAway = (...keys: string[]) =>
    shownSection !== undefined && !keys.includes(shownSection);
  const goBackend = goBackendUrl();

  // Bunny Stream
  const isDevMode = import.meta.env.DEV;
  const bunnyTenantId =
    (typeof window !== 'undefined' && window.TRACTSTACK_CONFIG?.tenantId) ||
    'default';
  const tenantId = bunnyTenantId;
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

  // The address StoryKeep is open at (for the redirect URI in the setup notes), and
  // the status the Google OAuth callback came back with. A new connection lands on the
  // Capabilities panel; a failure lands on the section where it is fixed.
  useEffect(() => {
    setSiteOrigin(window.location.origin);
    const params = new URLSearchParams(window.location.search);
    const youtubeStatus = params.get('youtube');
    const googleStatus = params.get('google');
    // Google always returns here. Someone who left from Your StoryKeep is taken back.
    if (!only && (youtubeStatus || googleStatus) && leftFromSetup()) {
      window.location.replace(`/storykeep${window.location.search}`);
      return;
    }

    // Drop a successful callback's status, so a reload does not repeat it.
    const dropStatus = (key: string) => {
      const url = new URL(window.location.href);
      url.searchParams.delete(key);
      window.history.replaceState({}, '', url.toString());
    };

    if (youtubeStatus && youtubeStatus !== 'connected') {
      setSectionOpen('youtube', true);
      setYouTubeConnectError(
        YOUTUBE_CONNECT_ERRORS[youtubeStatus] ||
          'YouTube was not connected. Try again.'
      );
      setScrollTargetId(sectionElementId('youtube'));
    }
    if (youtubeStatus === 'connected') {
      dropStatus('youtube');
      setConnectNotice('YouTube is connected.');
      setScrollTargetId(CAPABILITIES_PANEL_ID);
    }

    if (googleStatus === 'connected') {
      dropStatus('google');
      setConnectNotice(
        'Google Calendar is connected. Bookings can now be enabled.'
      );
      setScrollTargetId(CAPABILITIES_PANEL_ID);
    } else if (googleStatus && GOOGLE_RETURN_ERRORS[googleStatus]) {
      setGoogleReturnError(GOOGLE_RETURN_ERRORS[googleStatus]);
      setScrollTargetId(API_INTEGRATIONS_ID);
    } else if (googleStatus) {
      setSectionOpen('calendar', true);
      setCalendarError(
        CALENDAR_CONNECT_ERRORS[googleStatus] ||
          'Google Calendar was not connected. Try again.'
      );
      setScrollTargetId(sectionElementId('calendar'));
    }

    if (only) {
      if (isMain || !MAIN_ONLY_SETUP.has(only)) setSectionOpen(only, true);
      return;
    }

    // A link from another screen names the panel or a section in its hash.
    const followHash = () => {
      const target = window.location.hash.slice(1);
      if (target === CAPABILITIES_PANEL_ID) {
        setScrollTargetId(target);
      } else if (target.startsWith(SECTION_ELEMENT_ID_PREFIX)) {
        setSectionOpen(target.slice(SECTION_ELEMENT_ID_PREFIX.length), true);
        setScrollTargetId(target);
      }
    };
    followHash();
    window.addEventListener('hashchange', followHash);
    return () => {
      window.removeEventListener('hashchange', followHash);
    };
  }, []);

  useEffect(() => {
    if (only || !scrollTargetId || !capabilitiesReady) return;
    scrollToSection(scrollTargetId);
    setScrollTargetId('');
  }, [scrollTargetId, capabilitiesReady]);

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
  // How many of the library's settings stand in the way of transcripts, for the
  // Capabilities panel; null until the library's status has been read.
  const bunnyLibraryToFix = bunnyLibraryStatus
    ? bunnySettingsToFix(bunnyLibraryStatus)
    : null;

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
  const claudeConfigured = status?.claudeAPIKeySet;
  // Which service writes designs and copy: Claude when its key is set, else
  // AssemblyAI when its key is set, else nothing.
  const textVendor = status?.textVendor || '';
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

  const youtubeConnected = status?.hasYouTube;
  const youtubeChannel = status?.youtubeChannel;
  const youtubeChannelStored = Boolean(youtubeChannel?.id);
  // The channel is still stored but its tokens are gone: Google revoked the grant.
  const youtubeReconnectRequired =
    youtubeChannelStored && status?.youtubeRefreshTokenSet !== true;
  // The date the imported videos are deleted, once access to the channel was
  // removed at Google.
  const youtubePurgeDate = status?.youtubePurgeAt
    ? new Date(status.youtubePurgeAt).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '';
  const youtubeCredentialsSaved = Boolean(
    googleClientIDConfigured && googleClientSecretConfigured
  );
  // Acceptance of the privacy policy: saved, or switched on and sent with Connect
  // YouTube. YouTube is not connected, and is not active, without it.
  const youtubePrivacyAccepted = status?.youtubePrivacyAccepted === true;
  const youtubeTokensStored = status?.youtubeRefreshTokenSet === true;
  // Unsaved edits to the Google OAuth client must be saved first: the server signs
  // in with the saved client.
  const youtubeClientPendingSave =
    saveState === 'saving' ||
    Boolean(
      state.googleOauthClientId?.trim() || state.googleOauthClientSecret?.trim()
    );
  const canStartYouTubeConnect =
    youtubeCredentialsSaved &&
    state.youtubePrivacyAccepted &&
    !youtubeClientPendingSave &&
    !(youtubeChannelStored && youtubeTokensStored);

  // The channel's push notifications: what a subscribe call here last answered,
  // else what the page loaded with.
  const youtubePushStatus =
    youtubePush?.youtubeWebSubStatus ||
    status?.youtubeWebSubStatus ||
    'not_subscribed';
  const youtubePushExpiresAt =
    youtubePush?.youtubeWebSubExpiresAt ?? status?.youtubeWebSubExpiresAt ?? '';
  const youtubePushLastNotificationAt =
    youtubePush?.youtubeWebSubLastNotificationAt ??
    status?.youtubeWebSubLastNotificationAt ??
    '';
  const formatYouTubePushTime = (value: string) =>
    new Date(value).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  const youtubePushLabel =
    youtubePushStatus === 'subscribed'
      ? youtubePushExpiresAt
        ? `Subscribed until ${formatYouTubePushTime(youtubePushExpiresAt)}; renewed automatically`
        : 'Subscribed'
      : youtubePushStatus === 'pending'
        ? 'Pending verification'
        : youtubePushStatus === 'expired'
          ? 'Expired'
          : 'Not subscribed';

  // Calendar and YouTube are offered once the shared Google OAuth client is saved.
  const googleClientSaved = youtubeCredentialsSaved;
  // An unset section is collapsed behind its switch; a set one is always shown.
  const sectionSet: Record<string, boolean> = {
    claude: Boolean(claudeConfigured),
    aai: Boolean(aaiConfigured),
    bunny: Boolean(bunnyKeyConfigured || bunnyLibraryConfigured),
    shopify: Boolean(
      shopifyStorefrontConfigured ||
      shopifySecretConfigured ||
      shopifyDomainConfigured ||
      shopifyVersionConfigured ||
      shopifyAdminSlugConfigured ||
      shopifyWebhooksConfigured
    ),
    resend: Boolean(resendKeyConfigured),
    google: Boolean(googleClientIDConfigured || googleClientSecretConfigured),
    calendar: Boolean(googleCalendarConfigured || googleHasSync),
    youtube:
      youtubeChannelStored || youtubePrivacyAccepted || youtubePurgeDate !== '',
  };
  const isSectionOpen = (key: string) =>
    sectionSet[key] || openSections[key] === true;

  // Alone and open, a section needs no switch to open it.
  const isOnlyForm = (key: string) => !!only && isSectionOpen(key);

  // Opens the section where a module is connected and scrolls to it. Calendar and
  // YouTube have no section until the Google OAuth client is saved, so before that
  // they lead to the client's section.
  // A non-main admin is only taken to a section the main admin must set up: its
  // inputs are the main admin's, so it is not opened for them.
  const openModuleSection = (module: ModuleId) => {
    const key =
      (module === 'calendar' || module === 'youtube') && !googleClientSaved
        ? 'google'
        : module;
    if (isMain || !MAIN_ONLY_SETUP.has(key)) {
      setSectionOpen(key, true);
    }
    if (only) setShownSection(key);
    setScrollTargetId(sectionElementId(key));
  };

  const renderYouTubeBadge = () => {
    if (status === null) {
      return renderStatusBadge(undefined);
    }
    if (youtubeConnected) {
      return (
        <span className="ml-2 inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-800">
          ✓ Connected
        </span>
      );
    }
    if (youtubeReconnectRequired) {
      return (
        <span className="ml-2 inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
          Reconnect required
        </span>
      );
    }
    return renderStatusBadge(false);
  };

  // Removes the stored Claude key at once (it is not part of the form's save:
  // an empty key field keeps what is stored). Designs and copy then go through
  // AssemblyAI when its key is set, or are off.
  const handleRemoveClaudeKey = async () => {
    const confirmed = window.confirm(
      aaiConfigured
        ? 'Remove the Claude key? Designs and copy will be written through AssemblyAI.'
        : 'Remove the Claude key? Designs and copy will be turned off.'
    );
    if (!confirmed) return;
    setIsRemovingClaudeKey(true);
    setRemoveClaudeKeyError('');
    try {
      await saveAdvancedConfig(tenantId, { REMOVE_CLAUDE_API_KEY: true });
      window.location.reload();
    } catch (error) {
      setRemoveClaudeKeyError(
        error instanceof Error ? error.message : 'The key could not be removed.'
      );
      setIsRemovingClaudeKey(false);
    }
  };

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
    noteLeaving(only ? 'calendar' : null);
    setIsGoogleConnecting(true);
    setCalendarError('');
    try {
      const response = await fetch('/api/google/oauth/start', {
        method: 'POST',
      });
      const payload = await response.json();
      if (!response.ok || !payload.authorization) {
        throw new Error(payload?.error || 'Failed to start Google OAuth');
      }
      window.location.href = payload.authorization;
    } catch (error) {
      console.error('Failed to start Google OAuth:', error);
      setCalendarError(
        error instanceof Error ? error.message : 'Failed to start Google OAuth'
      );
    } finally {
      setIsGoogleConnecting(false);
    }
  };

  const handleYouTubeConnect = async () => {
    noteLeaving(only ? 'youtube' : null);
    setIsYouTubeConnecting(true);
    try {
      const response = await fetch(
        '/api/google/oauth/start?purpose=youtube&privacyAccepted=true',
        {
          method: 'POST',
        }
      );
      const payload = await response.json();
      if (!response.ok || !payload?.authorization) {
        throw new Error(payload?.error || 'Failed to start YouTube connection');
      }
      window.location.href = payload.authorization;
    } catch (error) {
      console.error('Failed to start YouTube connection:', error);
      alert(
        error instanceof Error ? error.message : 'YouTube connection failed'
      );
    } finally {
      setIsYouTubeConnecting(false);
    }
  };

  const handleYouTubeSubscribe = async () => {
    setIsYouTubeSubscribing(true);
    setYouTubePushError('');
    try {
      const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
      setYouTubePush(await subscribeYouTubePush(tenantId, goBackend));
    } catch (error) {
      console.error('Failed to subscribe to YouTube notifications:', error);
      setYouTubePushError(
        error instanceof Error
          ? error.message
          : 'Failed to subscribe to YouTube notifications'
      );
    } finally {
      setIsYouTubeSubscribing(false);
    }
  };

  const handleYouTubeDisconnect = async () => {
    const confirmed = window.confirm(
      'Disconnect YouTube?\n\nEVERY YOUTUBE VIDEO IMPORTED INTO THIS SITE WILL BE DELETED FROM THIS SITE NOW, together with its group, featured and other settings here. Pages that show these videos will stop showing them.\n\nThis cannot be undone. Nothing changes on YouTube.'
    );
    if (!confirmed) {
      return;
    }
    setIsYouTubeDisconnecting(true);
    try {
      const response = await fetch(
        '/api/google/oauth/disconnect?purpose=youtube',
        {
          method: 'POST',
        }
      );
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to disconnect YouTube');
      }
      // Reload without the callback's ?youtube= status.
      window.location.href = window.location.pathname;
    } catch (error) {
      console.error('Failed to disconnect YouTube:', error);
      alert(
        error instanceof Error ? error.message : 'Failed to disconnect YouTube'
      );
    } finally {
      setIsYouTubeDisconnecting(false);
    }
  };

  const handleGoogleDisconnect = async () => {
    setIsGoogleDisconnecting(true);
    setCalendarError('');
    try {
      const response = await fetch('/api/google/oauth/disconnect', {
        method: 'POST',
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to disconnect Google OAuth');
      }
      // Reload without the callback's ?google= status.
      window.location.href = window.location.pathname;
    } catch (error) {
      console.error('Failed to disconnect Google OAuth:', error);
      setCalendarError(
        error instanceof Error ? error.message : 'Failed to disconnect Google'
      );
    } finally {
      setIsGoogleDisconnecting(false);
    }
  };

  return (
    <div id={API_INTEGRATIONS_ID} className="bg-white shadow md:rounded-lg">
      <div className="px-4 py-5 md:p-6">
        <h3
          hidden={!!only}
          className="text-base font-bold leading-6 text-gray-900"
        >
          API Integrations
        </h3>
        <div hidden={!!only} className="mt-2 max-w-xl text-sm text-gray-500">
          <p>
            Configure external services to enable drafting help, Commerce, and
            Email.
          </p>
        </div>

        {googleReturnError && (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-800">
            {googleReturnError}
          </div>
        )}

        <div className="mt-6 space-y-8">
          <div hidden={isAway('capabilities')}>
            <CapabilitiesPanel
              tenantId={tenantId}
              scheduling={scheduling}
              notice={connectNotice}
              onOpenModule={openModuleSection}
              onReady={() => setCapabilitiesReady(true)}
              bunnyLibraryToFix={bunnyLibraryToFix}
              onYouTubeEnabledChange={setYouTubeFeatureEnabled}
              // Switching YouTube on subscribes to the channel's notifications
              // once. In dev mode YouTube cannot reach the backend, so nothing is
              // asked of it.
              onYouTubeSwitchedOn={() => {
                if (!isDevMode) void handleYouTubeSubscribe();
              }}
            />
          </div>

          <p hidden={isAway('claude', 'aai')} className="text-sm text-gray-700">
            Designs and copy are written by:{' '}
            <strong>
              {status === null
                ? '...'
                : textVendor === 'claude'
                  ? 'Claude'
                  : textVendor === 'aai'
                    ? 'AssemblyAI'
                    : 'nothing yet: add a Claude or AssemblyAI key'}
            </strong>
          </p>

          {/* Claude Section */}
          <div
            id={sectionElementId('claude')}
            hidden={isAway('claude')}
            className="border-t border-gray-100 pt-6"
          >
            <div className="mb-4 flex items-center justify-between">
              <h4 className="text-sm font-bold text-gray-900">
                Claude (designs and copy)
              </h4>
              {renderStatusBadge(claudeConfigured)}
            </div>
            {!sectionSet.claude && !isOnlyForm('claude') && (
              <>
                <BooleanToggle
                  label="Set up Claude"
                  size="sm"
                  value={isSectionOpen('claude')}
                  onChange={(value) => setSectionOpen('claude', value)}
                  disabled={!isMain}
                />
                {!isMain && (
                  <p className="mt-1 text-xs text-gray-500">
                    Only the main admin can change this.
                  </p>
                )}
              </>
            )}
            {isSectionOpen('claude') && (
              <>
                <StringInput
                  label="API Key"
                  value={state.claudeApiKey}
                  onChange={(value) => updateField('claudeApiKey', value)}
                  type="password"
                  placeholder={
                    claudeConfigured
                      ? '••••••••••••••••'
                      : 'Enter Claude API key'
                  }
                  disabled={!isMain}
                  error={errors.claudeApiKey}
                />
                {!isMain && (
                  <p className="mt-1 text-xs text-gray-500">
                    Only the main admin can change this.
                  </p>
                )}
                <p className="mt-2 text-xs text-gray-500">
                  Optional. With a Claude key, designs and copy are written
                  through your own Claude account. Without one they are written
                  through AssemblyAI. The key is checked with Claude when you
                  save.
                  {claudeConfigured && ' Leave blank to keep the existing key.'}
                </p>
                {claudeConfigured && isMain && (
                  <>
                    <button
                      type="button"
                      onClick={handleRemoveClaudeKey}
                      disabled={isRemovingClaudeKey}
                      className="mt-2 text-xs font-bold text-red-700 underline hover:text-red-900 disabled:opacity-50"
                    >
                      {isRemovingClaudeKey ? 'Removing...' : 'Remove key'}
                    </button>
                    {removeClaudeKeyError && (
                      <p className="mt-1 text-xs text-red-700">
                        {removeClaudeKeyError}
                      </p>
                    )}
                  </>
                )}
              </>
            )}
          </div>

          {/* AssemblyAI Section */}
          <div
            id={sectionElementId('aai')}
            hidden={isAway('aai')}
            className="border-t border-gray-100 pt-6"
          >
            <div className="mb-4 flex items-center justify-between">
              <h4 className="text-sm font-bold text-gray-900">
                AssemblyAI (transcription)
              </h4>
              {renderStatusBadge(aaiConfigured)}
            </div>
            {!sectionSet.aai && !isOnlyForm('aai') && (
              <>
                <BooleanToggle
                  label="Set up AssemblyAI"
                  size="sm"
                  value={isSectionOpen('aai')}
                  onChange={(value) => setSectionOpen('aai', value)}
                  disabled={!isMain}
                />
                {!isMain && (
                  <p className="mt-1 text-xs text-gray-500">
                    Only the main admin can change this.
                  </p>
                )}
              </>
            )}
            {isSectionOpen('aai') && (
              <>
                <StringInput
                  label="API Key"
                  value={state.aaiApiKey}
                  onChange={(value) => updateField('aaiApiKey', value)}
                  type="password"
                  placeholder={
                    aaiConfigured
                      ? '••••••••••••••••'
                      : 'Enter AssemblyAI API key'
                  }
                  disabled={!isMain}
                  error={errors.aaiApiKey}
                />
                {!isMain && (
                  <p className="mt-1 text-xs text-gray-500">
                    Only the main admin can change this.
                  </p>
                )}
                <p className="mt-2 text-xs text-gray-500">
                  Needed for transcripts. Also writes designs and copy when no
                  Claude key is set.
                  {aaiConfigured && ' Leave blank to keep the existing key.'}
                </p>
              </>
            )}
          </div>

          {/* Bunny Stream Section */}
          <div
            id={sectionElementId('bunny')}
            hidden={isAway('bunny')}
            className="border-t border-gray-100 pt-6"
          >
            <div className="mb-4 flex items-center justify-between">
              <h4 className="text-sm font-bold text-gray-900">
                Bunny Stream (Video)
              </h4>
              {renderStatusBadge(bunnyKeyConfigured && bunnyLibraryConfigured)}
            </div>
            {!sectionSet.bunny && !isOnlyForm('bunny') && (
              <>
                <BooleanToggle
                  label="Set up Bunny Stream"
                  size="sm"
                  value={isSectionOpen('bunny')}
                  onChange={(value) => setSectionOpen('bunny', value)}
                  disabled={!isMain}
                />
                {!isMain && (
                  <p className="mt-1 text-xs text-gray-500">
                    Only the main admin can change this.
                  </p>
                )}
              </>
            )}
            {isSectionOpen('bunny') && (
              <>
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
                      disabled={!isMain}
                      error={errors.bunnyApiKey}
                    />
                    {!isMain && (
                      <p className="mt-1 text-xs text-gray-500">
                        Only the main admin can change this.
                      </p>
                    )}
                    <p className="mt-1 text-xs text-gray-500">
                      {bunnyKeyConfigured ? (
                        'Leave blank to keep existing key.'
                      ) : (
                        <>
                          To get it, sign in to Bunny, open your{' '}
                          <a
                            href="https://dash.bunny.net/account/settings"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-cyan-700 underline hover:text-cyan-900"
                          >
                            account settings
                          </a>{' '}
                          and copy the key under <strong>API Keys</strong>. This
                          is the account API key, not a video library's API key
                          or a storage password. It stays on the server and is
                          used to list your video libraries.
                        </>
                      )}
                    </p>
                  </div>

                  {!bunnyKeyConfigured ? (
                    <p className="text-xs text-gray-500">
                      Save the account API key first. Your video libraries are
                      then listed here to choose from.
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
                          disabled={!isMain}
                          error={errors.bunnyLibraryId}
                        />
                      )}
                      {!isMain && (
                        <p className="mt-1 text-xs text-gray-500">
                          Only the main admin can change this.
                        </p>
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
                          {goBackend}/api/v1/hooks/bunny?tenantId=
                          {bunnyTenantId}
                        </code>
                        . Bunny calls it when a video finishes encoding, so
                        StoryKeep notices sooner. Without it, StoryKeep still
                        checks every minute.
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
                              bunnyLibraryStatus.enableDRM
                                ? 'DRM on'
                                : 'DRM off',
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
                              DRM, CDN token authentication, blocked direct
                              access and referrer rules stop AssemblyAI from
                              fetching a video file for transcription. They are
                              reported here and never changed by StoryKeep; turn
                              them off in the Bunny dashboard to transcribe
                              videos.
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
                                    StoryKeep does not change your Bunny
                                    library. Sign in at{' '}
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
                                        <div className="text-xs">
                                          {item.where}
                                        </div>
                                        {item.note && (
                                          <div className="text-xs">
                                            {item.note}
                                          </div>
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
                                <p
                                  key={skipped.setting}
                                  className="text-amber-700"
                                >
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
              </>
            )}
          </div>

          {/* Shopify Section */}
          <div
            id={sectionElementId('shopify')}
            hidden={isAway('shopify')}
            className="border-t border-gray-100 pt-6"
          >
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
            {!sectionSet.shopify && !isOnlyForm('shopify') && (
              <>
                <BooleanToggle
                  label="Set up Shopify"
                  size="sm"
                  value={isSectionOpen('shopify')}
                  onChange={(value) => setSectionOpen('shopify', value)}
                  disabled={!isMain}
                />
                {!isMain && (
                  <p className="mt-1 text-xs text-gray-500">
                    Only the main admin can change this.
                  </p>
                )}
              </>
            )}
            {isSectionOpen('shopify') && (
              <>
                <div className="space-y-4">
                  <div>
                    <StringInput
                      label="Shopify Store Domain"
                      value={state.shopifyStoreDomain}
                      onChange={(value) =>
                        updateField('shopifyStoreDomain', value)
                      }
                      placeholder={
                        shopifyDomainConfigured
                          ? 'your-shop.myshopify.com'
                          : 'your-shop.myshopify.com'
                      }
                      disabled={!isMain}
                      error={errors.shopifyStoreDomain}
                    />
                    {!isMain && (
                      <p className="mt-1 text-xs text-gray-500">
                        Only the main admin can change this.
                      </p>
                    )}
                    <p className="mt-1 text-xs text-gray-500">
                      {shopifyDomainConfigured
                        ? 'Leave blank to keep existing.'
                        : 'The primary .myshopify.com domain for your store.'}
                    </p>
                  </div>

                  <div>
                    <StringInput
                      label="Shopify Admin Slug"
                      value={state.shopifyAdminSlug}
                      onChange={(value) =>
                        updateField('shopifyAdminSlug', value)
                      }
                      placeholder="your-store-slug"
                      error={errors.shopifyAdminSlug}
                    />
                    <p className="mt-1 text-xs text-gray-500">
                      {shopifyAdminSlugConfigured
                        ? 'Leave blank to keep existing.'
                        : 'The internal Shopify slug (found in admin.shopify.com/store/SLUG).'}
                    </p>
                  </div>

                  <div>
                    <StringInput
                      label="API Version"
                      value={state.shopifyApiVersion}
                      onChange={(value) =>
                        updateField('shopifyApiVersion', value)
                      }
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
                      disabled={!isMain}
                      error={errors.shopifyStorefrontToken}
                    />
                    {!isMain && (
                      <p className="mt-1 text-xs text-gray-500">
                        Only the main admin can change this.
                      </p>
                    )}
                    <p className="mt-1 text-xs text-gray-500">
                      {shopifyStorefrontConfigured
                        ? 'Leave blank to keep existing.'
                        : 'Private access token for fetching products.'}
                    </p>
                  </div>

                  <div>
                    <StringInput
                      label="API Secret Key"
                      value={state.shopifyApiSecret}
                      onChange={(value) =>
                        updateField('shopifyApiSecret', value)
                      }
                      type="password"
                      placeholder={
                        shopifySecretConfigured
                          ? '••••••••••••••••'
                          : 'shpss_...'
                      }
                      disabled={!isMain}
                      error={errors.shopifyApiSecret}
                    />
                    {!isMain && (
                      <p className="mt-1 text-xs text-gray-500">
                        Only the main admin can change this.
                      </p>
                    )}
                    <p className="mt-1 text-xs text-gray-500">
                      {shopifySecretConfigured
                        ? 'Leave blank to keep existing.'
                        : 'Required for Webhook signature verification.'}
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
              </>
            )}
          </div>

          {/* Resend Section */}
          <div
            id={sectionElementId('resend')}
            hidden={isAway('resend')}
            className="border-t border-gray-100 pt-6"
          >
            <div className="mb-4 flex items-center justify-between">
              <h4 className="text-sm font-bold text-gray-900">
                Resend (Transactional Email)
              </h4>
              {renderStatusBadge(resendConfigured)}
            </div>
            {!sectionSet.resend && !isOnlyForm('resend') && (
              <>
                <BooleanToggle
                  label="Set up Resend"
                  size="sm"
                  value={isSectionOpen('resend')}
                  onChange={(value) => setSectionOpen('resend', value)}
                  disabled={!isMain}
                />
                {!isMain && (
                  <p className="mt-1 text-xs text-gray-500">
                    Only the main admin can change this.
                  </p>
                )}
              </>
            )}
            {isSectionOpen('resend') && (
              <>
                <p className="mb-4 text-xs text-gray-700">
                  Resend sends this site's emails: booking confirmations and
                  cancellations, password reset, the activation email of a new
                  visitor profile and the alert for a payment whose booking hold
                  has expired. Bookings needs it.
                </p>
                <StringInput
                  label="API Key"
                  value={state.resendApiKey}
                  onChange={(value) => updateField('resendApiKey', value)}
                  type="password"
                  placeholder={
                    resendKeyConfigured ? '••••••••••••••••' : 're_...'
                  }
                  disabled={!isMain}
                  error={errors.resendApiKey}
                />
                {!isMain && (
                  <p className="mt-1 text-xs text-gray-500">
                    Only the main admin can change this.
                  </p>
                )}
                <p className="mt-2 text-xs text-gray-500">
                  {resendKeyConfigured
                    ? 'Leave blank to keep existing key.'
                    : 'Required for sending system emails.'}
                </p>
                <StringInput
                  label="From Email"
                  value={state.adminEmail}
                  onChange={(value) => updateField('adminEmail', value)}
                  type="email"
                  placeholder="admin@example.com"
                  required={isMain}
                  disabled={!isMain}
                  error={errors.adminEmail}
                />
                {!isMain && (
                  <p className="mt-1 text-xs text-gray-500">
                    Only the main admin can change this.
                  </p>
                )}
                <StringInput
                  label="From Name"
                  value={state.adminEmailName}
                  onChange={(value) => updateField('adminEmailName', value)}
                  placeholder="Your Site Name"
                  required={isMain}
                  disabled={!isMain}
                  error={errors.adminEmailName}
                />
                {!isMain && (
                  <p className="mt-1 text-xs text-gray-500">
                    Only the main admin can change this.
                  </p>
                )}
              </>
            )}
          </div>

          {/* Google OAuth client (shared by Calendar and YouTube) */}
          <div
            id={sectionElementId('google')}
            hidden={isAway('google')}
            className="border-t border-gray-100 pt-6"
          >
            <div className="mb-4 flex items-center justify-between">
              <h4 className="text-sm font-bold text-gray-900">
                Google (OAuth client)
              </h4>
              {renderStatusBadge(
                googleClientIDConfigured && googleClientSecretConfigured
              )}
            </div>
            {!sectionSet.google && !isOnlyForm('google') && (
              <>
                <BooleanToggle
                  label="Set up a Google OAuth client"
                  size="sm"
                  value={isSectionOpen('google')}
                  onChange={(value) => setSectionOpen('google', value)}
                  disabled={!isMain}
                />
                {!isMain && (
                  <p className="mt-1 text-xs text-gray-500">
                    Only the main admin can change this.
                  </p>
                )}
              </>
            )}
            {isSectionOpen('google') && (
              <>
                <div className="space-y-4">
                  <p className="text-xs text-gray-700">
                    One Google Cloud project and one OAuth client serve both
                    Google integrations below. Set it up once here, then connect
                    Google Calendar, YouTube, or both. Each has its own Connect
                    button and its own sign-in.
                  </p>
                  <StringInput
                    label="Google OAuth Client ID"
                    value={state.googleOauthClientId}
                    onChange={(value) =>
                      updateField('googleOauthClientId', value)
                    }
                    placeholder={
                      googleClientIDConfigured
                        ? '••••••••••••••••'
                        : 'Enter Google OAuth client ID'
                    }
                    disabled={!isMain}
                  />
                  {!isMain && (
                    <p className="mt-1 text-xs text-gray-500">
                      Only the main admin can change this.
                    </p>
                  )}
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
                    disabled={!isMain}
                  />
                  {!isMain && (
                    <p className="mt-1 text-xs text-gray-500">
                      Only the main admin can change this.
                    </p>
                  )}
                  {!googleClientSaved && (
                    <div className="rounded-md border border-gray-200 bg-gray-50 p-4 text-xs text-gray-700">
                      <p className="font-bold text-gray-900">
                        Google Cloud setup notes
                      </p>
                      <p className="mt-2">
                        Do these in order. Google does not let you publish the
                        app until Branding is filled in.
                      </p>
                      <ol className="mt-2 list-decimal space-y-1 pl-4">
                        <li>
                          Open{' '}
                          <a
                            href="https://console.cloud.google.com"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 underline"
                          >
                            Google Cloud Console
                          </a>{' '}
                          and select (or create) the project for this site.
                        </li>
                        <li>
                          Open{' '}
                          <a
                            href="https://console.developers.google.com/auth/overview"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 underline"
                          >
                            Google Auth Platform
                          </a>
                          . If it says it is not configured yet, click{' '}
                          <strong>Get Started</strong>: enter an App name and
                          User support email, choose <strong>External</strong>{' '}
                          under Audience, enter a contact email, agree to the
                          policy and click <strong>Create</strong>.
                        </li>
                        <li>
                          Open{' '}
                          <a
                            href="https://console.developers.google.com/auth/branding"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 underline"
                          >
                            Branding
                          </a>
                          :
                          <ul className="mt-1 list-disc space-y-1 pl-4">
                            <li>
                              Under Authorized domains, first add this site's
                              public domain (the top-level domain, for example
                              example.com, not a subdomain). Every link on that
                              page must be on an authorized domain.
                            </li>
                            <li>
                              Set the application home page, privacy policy link
                              and terms of service link to this site's public
                              pages.
                            </li>
                          </ul>
                        </li>
                        <li>
                          Open{' '}
                          <a
                            href="https://console.developers.google.com/auth/audience"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 underline"
                          >
                            Audience
                          </a>
                          , click <strong>Publish app</strong> and confirm, so
                          the publishing status reads In production. Google then
                          says the app requires verification. That is expected:
                          do not submit it yet.
                        </li>
                        <li>
                          Open{' '}
                          <a
                            href="https://console.developers.google.com/auth/clients"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 underline"
                          >
                            Clients
                          </a>
                          , click <strong>Create client</strong> and choose{' '}
                          <strong>Web application</strong>. Then set:
                          <ul className="mt-1 list-disc space-y-1 pl-4">
                            <li>
                              Authorized JavaScript origins:
                              <code className="ml-1 rounded bg-gray-100 px-1 py-0.5">
                                {siteOrigin}
                              </code>
                            </li>
                            <li>
                              Authorized redirect URIs:
                              <code className="ml-1 rounded bg-gray-100 px-1 py-0.5">
                                {siteOrigin}/api/google/oauth/callback
                              </code>
                            </li>
                          </ul>
                        </li>
                        <li>
                          Click <strong>Create</strong> and copy the Client ID
                          and Client Secret into the two fields above. Google
                          shows the full secret only once, when the client is
                          created.
                        </li>
                        <li>
                          Save here, then follow the notes under Google Calendar
                          or YouTube below.
                        </li>
                        <li>
                          Until Google has verified the app, it shows a "Google
                          hasn't verified this app" page before the consent
                          screen: click <strong>Advanced</strong>, then the link
                          to continue. To remove that page, open the{' '}
                          <a
                            href="https://console.developers.google.com/auth/verification"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 underline"
                          >
                            Verification Center
                          </a>{' '}
                          and submit the app once everything below is connected.
                        </li>
                      </ol>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Google Calendar / Meet Section */}
          {googleClientSaved && (
            <div
              id={sectionElementId('calendar')}
              hidden={isAway('calendar')}
              className="border-t border-gray-100 pt-6"
            >
              <div className="mb-4 flex items-center justify-between">
                <h4 className="text-sm font-bold text-gray-900">
                  Google Calendar + Meet (Bookings)
                </h4>
                {renderStatusBadge(googleHasSync)}
              </div>
              {!sectionSet.calendar && !isOnlyForm('calendar') && (
                <BooleanToggle
                  label="Set up Google Calendar + Meet"
                  size="sm"
                  value={isSectionOpen('calendar')}
                  onChange={(value) => setSectionOpen('calendar', value)}
                />
              )}
              {isSectionOpen('calendar') && (
                <>
                  <div className="space-y-4">
                    <p className="text-xs text-gray-700">
                      Bookings needs this. Your calendar blocks the times that
                      are already taken, each booking is added to it, and remote
                      bookings get their Google Meet link from it. Uses the
                      Google OAuth client above.
                    </p>
                    {calendarError && (
                      <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-800">
                        {calendarError}
                      </div>
                    )}
                    <StringInput
                      label="Google Calendar ID"
                      value={state.googleCalendarId}
                      onChange={(value) =>
                        updateField('googleCalendarId', value)
                      }
                      placeholder={
                        googleCalendarConfigured
                          ? '••••••••••••••••'
                          : 'example@gmail.com or calendar ID'
                      }
                    />
                    {!googleHasSync && (
                      <div className="rounded-md border border-gray-200 bg-gray-50 p-4 text-xs text-gray-700">
                        <p className="font-bold text-gray-900">
                          Calendar setup notes
                        </p>
                        <ol className="mt-2 list-decimal space-y-1 pl-4">
                          <li>
                            Open the{' '}
                            <a
                              href="https://console.developers.google.com/apis/library"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-600 underline"
                            >
                              API Library
                            </a>
                            , search Google Calendar API and click{' '}
                            <strong>Enable</strong>.
                          </li>
                          <li>
                            Open{' '}
                            <a
                              href="https://console.developers.google.com/auth/scopes"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-600 underline"
                            >
                              Data Access
                            </a>
                            , click <strong>Add or remove scopes</strong>, and
                            under Manually add scopes add these, then click{' '}
                            <strong>Update</strong> and <strong>Save</strong>:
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
                            Open Google Calendar, select the target calendar,
                            then copy Calendar ID from Integrate calendar
                            settings into Google Calendar ID above.
                          </li>
                          <li>
                            Save here, then click Connect Google and sign in
                            with the Google account that owns the calendar.
                          </li>
                        </ol>
                      </div>
                    )}
                    <div className="flex gap-3">
                      {canStartGoogleConnect ? (
                        <button
                          type="button"
                          onClick={handleGoogleConnect}
                          disabled={isGoogleConnecting}
                          className="rounded-md bg-black px-4 py-2 text-xs font-bold text-white hover:bg-gray-800 disabled:opacity-50"
                        >
                          {isGoogleConnecting
                            ? 'Connecting...'
                            : 'Connect Google'}
                        </button>
                      ) : (
                        <div className="flex items-center rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
                          {googleHasSync
                            ? 'Google is already connected'
                            : 'Save the Google OAuth client and Google Calendar ID before connecting'}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={handleGoogleDisconnect}
                        disabled={isGoogleDisconnecting || !googleHasSync}
                        className="rounded-md border border-gray-300 bg-white px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                      >
                        {isGoogleDisconnecting
                          ? 'Disconnecting...'
                          : 'Disconnect'}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* YouTube Section */}
          {googleClientSaved && (
            <div
              id={sectionElementId('youtube')}
              hidden={isAway('youtube')}
              className="border-t border-gray-100 pt-6"
            >
              <div className="mb-4 flex items-center justify-between">
                <h4 className="text-sm font-bold text-gray-900">
                  YouTube (Channel)
                </h4>
                {renderYouTubeBadge()}
              </div>
              {!sectionSet.youtube && !isOnlyForm('youtube') && (
                <BooleanToggle
                  label="Set up YouTube"
                  size="sm"
                  value={isSectionOpen('youtube')}
                  onChange={(value) => setSectionOpen('youtube', value)}
                />
              )}
              {isSectionOpen('youtube') && (
                <>
                  <div className="space-y-4">
                    <p className="text-xs text-gray-700">
                      Optional. Connects one YouTube channel to this site,
                      read-only. Uses the Google OAuth client above.
                    </p>
                    {youtubeChannelStored ? (
                      <p className="text-xs text-gray-700">
                        <span className="font-bold text-gray-900">
                          Privacy policy accepted.
                        </span>{' '}
                        <button
                          type="button"
                          onClick={() => setIsYouTubePolicyOpen(true)}
                          className="font-bold text-gray-900 underline hover:text-gray-700"
                        >
                          Read the privacy policy
                        </button>
                      </p>
                    ) : (
                      <div>
                        <BooleanToggle
                          label="I accept the YouTube privacy policy for this site"
                          description="Required to connect. While a channel is connected, the policy is shown on this site's privacy page."
                          value={state.youtubePrivacyAccepted}
                          onChange={(value) =>
                            updateField('youtubePrivacyAccepted', value)
                          }
                          required={true}
                        />
                        <button
                          type="button"
                          onClick={() => setIsYouTubePolicyOpen(true)}
                          className="mt-2 text-xs font-bold text-gray-900 underline hover:text-gray-700"
                        >
                          Read the privacy policy
                        </button>
                      </div>
                    )}
                    {youtubeConnectError && (
                      <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-800">
                        {youtubeConnectError}
                      </div>
                    )}
                    {youtubeChannelStored && youtubeChannel && (
                      <div className="flex items-center gap-3 rounded-md border border-gray-200 bg-white p-3">
                        {youtubeChannel.avatar ? (
                          <img
                            src={youtubeChannel.avatar}
                            alt=""
                            className="h-10 w-10 flex-shrink-0 rounded-full"
                          />
                        ) : (
                          <div className="h-10 w-10 flex-shrink-0 rounded-full bg-gray-200" />
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-gray-900">
                            {youtubeChannel.title || youtubeChannel.id}
                          </p>
                          <a
                            href={`https://www.youtube.com/channel/${youtubeChannel.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-blue-600 underline"
                          >
                            youtube.com/channel/{youtubeChannel.id}
                          </a>
                        </div>
                      </div>
                    )}
                    {youtubeConnected && (
                      <div className="space-y-2 rounded-md border border-gray-200 bg-white p-3 text-xs text-gray-700">
                        <p className="text-sm font-bold text-gray-900">
                          Notifications from YouTube
                        </p>
                        <p>
                          YouTube tells this site when a video is uploaded or
                          its title or description changes, so it shows here at
                          once. Without notifications, imported videos are still
                          kept up to date several times a day.
                        </p>
                        <p>
                          <span className="font-bold">Status:</span>{' '}
                          {youtubePushLabel}
                        </p>
                        <p>
                          <span className="font-bold">Last notification:</span>{' '}
                          {youtubePushLastNotificationAt
                            ? formatYouTubePushTime(
                                youtubePushLastNotificationAt
                              )
                            : 'none yet'}
                        </p>
                        {youtubePushError && (
                          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-800">
                            {youtubePushError}
                          </div>
                        )}
                        {isDevMode ? (
                          <div className="rounded-md bg-blue-50 p-3 text-xs text-blue-800">
                            <span className="font-bold">Development mode.</span>{' '}
                            YouTube cannot reach this backend address (
                            {goBackend}), so this site does not subscribe to
                            notifications here.
                          </div>
                        ) : (
                          youtubeFeatureEnabled && (
                            <button
                              type="button"
                              onClick={handleYouTubeSubscribe}
                              disabled={isYouTubeSubscribing}
                              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                            >
                              {isYouTubeSubscribing
                                ? 'Subscribing...'
                                : 'Subscribe again'}
                            </button>
                          )
                        )}
                      </div>
                    )}
                    {youtubePurgeDate && (
                      <div className="rounded-md border-2 border-red-300 bg-red-50 p-3 text-sm font-bold text-red-800">
                        Every YouTube video imported into this site will be
                        deleted from this site on {youtubePurgeDate}, because
                        Google no longer accepts this site's access to the
                        channel. Click Connect YouTube before then to keep them.
                        Nothing changes on YouTube.
                      </div>
                    )}
                    {youtubeReconnectRequired && (
                      <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-800">
                        Reconnect required. Google no longer accepts this site's
                        access to the channel. Click Connect YouTube to sign in
                        again.
                      </div>
                    )}
                    {!youtubeConnected && (
                      <div className="rounded-md border border-gray-200 bg-gray-50 p-4 text-xs text-gray-700">
                        <p className="font-bold text-gray-900">
                          YouTube setup notes
                        </p>
                        <ol className="mt-2 list-decimal space-y-1 pl-4">
                          <li>
                            Open the{' '}
                            <a
                              href="https://console.developers.google.com/apis/library"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-600 underline"
                            >
                              API Library
                            </a>
                            , search YouTube Data API v3 and click{' '}
                            <strong>Enable</strong>.
                          </li>
                          <li>
                            Open{' '}
                            <a
                              href="https://console.developers.google.com/auth/scopes"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-600 underline"
                            >
                              Data Access
                            </a>
                            , click <strong>Add or remove scopes</strong>, and
                            under Manually add scopes add this, then click{' '}
                            <strong>Update</strong> and <strong>Save</strong>:
                            <code className="ml-1 rounded bg-gray-100 px-1 py-0.5">
                              {YOUTUBE_SCOPE}
                            </code>
                          </li>
                          <li>
                            Click Connect YouTube and sign in with the Google
                            account that owns the channel. If Google offers a
                            choice of channels, choose the one this site is
                            built around.
                          </li>
                        </ol>
                      </div>
                    )}
                    <div className="flex gap-3">
                      {canStartYouTubeConnect ? (
                        <button
                          type="button"
                          onClick={handleYouTubeConnect}
                          disabled={isYouTubeConnecting}
                          className="rounded-md bg-black px-4 py-2 text-xs font-bold text-white hover:bg-gray-800 disabled:opacity-50"
                        >
                          {isYouTubeConnecting
                            ? 'Connecting...'
                            : 'Connect YouTube'}
                        </button>
                      ) : (
                        <div className="flex items-center rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
                          {youtubeChannelStored && youtubeTokensStored
                            ? 'YouTube is already connected'
                            : !youtubeCredentialsSaved ||
                                youtubeClientPendingSave
                              ? 'Save the Google OAuth client before connecting'
                              : 'Switch on the privacy policy acceptance to connect'}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={handleYouTubeDisconnect}
                        disabled={
                          isYouTubeDisconnecting || !youtubeChannelStored
                        }
                        className="rounded-md border border-gray-300 bg-white px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                      >
                        {isYouTubeDisconnecting
                          ? 'Disconnecting...'
                          : 'Disconnect YouTube'}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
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
                          {goBackend}/api/v1/hooks/shopify?tenantId={tenantId}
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
                  the following five topics. All of them should point to the
                  exact same URL:{' '}
                  <code className="rounded bg-gray-100 px-1 py-0.5 text-xs">
                    {goBackend}/api/v1/hooks/shopify?tenantId={tenantId}
                  </code>
                </p>

                <div className="space-y-4">
                  <div className="rounded border border-gray-200 bg-gray-50 p-4">
                    <h5 className="font-bold">1. Order Payment</h5>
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
                        Records the sale and confirms the booking the order paid
                        for.
                      </li>
                    </ul>
                  </div>

                  <div className="rounded border border-gray-200 bg-gray-50 p-4">
                    <h5 className="font-bold">2. Product Update</h5>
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
                    <h5 className="font-bold">3. Product Deletion</h5>
                    <ul className="mt-2 space-y-1 text-xs">
                      <li>
                        <span className="font-bold text-gray-900">
                          Shopify Event Name:
                        </span>{' '}
                        Product deletion
                      </li>
                    </ul>
                  </div>

                  <div className="rounded border border-gray-200 bg-gray-50 p-4">
                    <h5 className="font-bold">4. Refund Create</h5>
                    <ul className="mt-2 space-y-1 text-xs">
                      <li>
                        <span className="font-bold text-gray-900">
                          Shopify Event Name:
                        </span>{' '}
                        Refund create
                      </li>
                      <li>
                        <span className="font-bold text-gray-900">
                          Purpose:
                        </span>{' '}
                        Records refunds on the sale; a full refund cancels its
                        booking.
                      </li>
                    </ul>
                  </div>

                  <div className="rounded border border-gray-200 bg-gray-50 p-4">
                    <h5 className="font-bold">5. Order Cancellation</h5>
                    <ul className="mt-2 space-y-1 text-xs">
                      <li>
                        <span className="font-bold text-gray-900">
                          Shopify Event Name:
                        </span>{' '}
                        Order cancellation
                      </li>
                      <li>
                        <span className="font-bold text-gray-900">
                          Purpose:
                        </span>{' '}
                        Marks the sale cancelled and cancels its booking.
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>

      <Dialog.Root
        open={isYouTubePolicyOpen}
        onOpenChange={(details) => setIsYouTubePolicyOpen(details.open)}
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
              <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
                <Dialog.Title className="text-xl font-bold text-gray-900">
                  YouTube API Services privacy policy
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

              <div className="flex-1 overflow-y-auto p-6 text-sm text-gray-700">
                <YouTubePrivacyPolicy showHeading={false} />
              </div>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </div>
  );
}
