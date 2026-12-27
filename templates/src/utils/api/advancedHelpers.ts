import type {
  AdvancedConfigStatus,
  AdvancedConfigState,
  AdvancedConfigUpdateRequest,
  FieldErrors,
} from '@/types/tractstack';

/**
 * Convert backend status response to local form state
 * Since backend only returns boolean flags, we use empty strings for form values
 */
export function convertToLocalState(
  status: AdvancedConfigStatus | null
): AdvancedConfigState {
  if (!status) {
    return {
      aaiApiKey: '',
      youtubeApiKey: '',
      shopifyStorefrontToken: '',
      shopifyAdminApiKey: '',
      shopifyApiSecret: '',
      shopifyApiVersion: '',
      shopifyStoreDomain: '',
      resendApiKey: '',
      shopifyAdminSlug: '',
      userSetupWebhooks: false,
      googleOauthClientId: '',
      googleOauthClientSecret: '',
      googleCalendarId: '',
      youtubePrivacyAccepted: false,
      bunnyApiKey: '',
      bunnyLibraryId: '',
      adminEmail: '',
      adminEmailName: '',
    };
  }

  // Convert boolean status to empty string form state
  // The form will show as "configured" or "not configured" based on boolean flags
  // but never expose actual values
  return {
    aaiApiKey: '',
    youtubeApiKey: '',
    shopifyStorefrontToken: '',
    shopifyAdminApiKey: '',
    shopifyApiSecret: '',
    shopifyApiVersion: status.shopifyApiVersion || '',
    shopifyStoreDomain: '',
    resendApiKey: '',
    shopifyAdminSlug: '',
    userSetupWebhooks: status.userSetupWebhooks,
    googleOauthClientId: '',
    googleOauthClientSecret: '',
    googleCalendarId: '',
    youtubePrivacyAccepted: status.youtubePrivacyAccepted === true,
    bunnyApiKey: '',
    bunnyLibraryId: '',
    adminEmail: '',
    adminEmailName: '',
  };
}

/**
 * Convert local form state to backend update request format
 * Only include fields that have values (user has entered something)
 */
export function convertToBackendFormat(
  state: AdvancedConfigState
): AdvancedConfigUpdateRequest {
  const request: AdvancedConfigUpdateRequest = {};

  // Only include fields that have been filled in
  if (state.aaiApiKey?.trim()) {
    request.AAI_API_KEY = state.aaiApiKey.trim();
  }

  if (state.youtubeApiKey?.trim()) {
    request.YOUTUBE_API_KEY = state.youtubeApiKey.trim();
  }

  if (state.shopifyStorefrontToken?.trim()) {
    request.SHOPIFY_STOREFRONT_TOKEN = state.shopifyStorefrontToken.trim();
  }

  if (state.shopifyApiSecret?.trim()) {
    request.SHOPIFY_API_SECRET = state.shopifyApiSecret.trim();
  }

  if (state.shopifyApiVersion?.trim()) {
    request.SHOPIFY_API_VERSION = state.shopifyApiVersion.trim();
  }

  if (state.shopifyStoreDomain?.trim()) {
    request.SHOPIFY_STORE_DOMAIN = state.shopifyStoreDomain.trim();
  }

  if (state.shopifyAdminSlug?.trim()) {
    request.SHOPIFY_ADMIN_SLUG = state.shopifyAdminSlug.trim();
  }

  if (state.userSetupWebhooks !== undefined) {
    request.USER_SETUP_WEBHOOKS = state.userSetupWebhooks;
  }

  if (state.youtubePrivacyAccepted !== undefined) {
    request.YOUTUBE_PRIVACY_ACCEPTED = state.youtubePrivacyAccepted;
  }

  if (state.resendApiKey?.trim()) {
    request.RESEND_API_KEY = state.resendApiKey.trim();
  }

  if (state.googleOauthClientId?.trim()) {
    request.GOOGLE_OAUTH_CLIENT_ID = state.googleOauthClientId.trim();
  }
  if (state.googleOauthClientSecret?.trim()) {
    request.GOOGLE_OAUTH_CLIENT_SECRET = state.googleOauthClientSecret.trim();
  }
  if (state.googleCalendarId?.trim()) {
    request.GOOGLE_CALENDAR_ID = state.googleCalendarId.trim();
  }

  if (state.bunnyApiKey?.trim()) {
    request.BUNNY_API_KEY = state.bunnyApiKey.trim();
  }
  // Sent only when the admin changed the library picker, so that unrelated
  // advanced saves never make the backend call Bunny.
  if (state.bunnyLibraryId?.trim()) {
    request.BUNNY_LIBRARY_ID = state.bunnyLibraryId.trim();
  }

  return request;
}

/**
 * Validate advanced configuration state
 */
export function validateAdvancedConfig(
  state: AdvancedConfigState
): FieldErrors {
  const errors: FieldErrors = {};

  if (state.shopifyStoreDomain?.trim()) {
    const domainPattern = /^[a-zA-Z0-9-]+\.myshopify\.com$/;
    if (!domainPattern.test(state.shopifyStoreDomain.trim())) {
      errors.shopifyStoreDomain =
        'Store domain must be in the format "your-shop.myshopify.com"';
    }
  }

  if (state.shopifyApiVersion?.trim()) {
    if (!/^\d{4}-\d{2}$/.test(state.shopifyApiVersion.trim())) {
      errors.shopifyApiVersion =
        'Version must match YYYY-MM format (e.g. 2026-01)';
    }
  }

  if (state.shopifyAdminSlug?.trim()) {
    if (
      state.shopifyAdminSlug.includes('/') ||
      state.shopifyAdminSlug.includes('.')
    ) {
      errors.shopifyAdminSlug =
        'Please enter only the store slug, not the full URL';
    }
  }

  const isConfiguringShopify = Boolean(
    state.shopifyStoreDomain?.trim() ||
    state.shopifyStorefrontToken?.trim() ||
    state.shopifyApiSecret?.trim() ||
    state.shopifyAdminSlug?.trim()
  );

  if (isConfiguringShopify) {
    if (!state.shopifyAdminSlug?.trim()) {
      errors.shopifyAdminSlug =
        'Admin slug is required to generate webhook links.';
    }
    if (!state.userSetupWebhooks) {
      errors.userSetupWebhooks =
        'You must confirm webhooks are configured to ensure synchronization.';
    }
  }

  if (
    state.bunnyLibraryId?.trim() &&
    !/^[0-9]+$/.test(state.bunnyLibraryId.trim())
  ) {
    errors.bunnyLibraryId = 'Choose a library from the list';
  }

  return errors;
}
