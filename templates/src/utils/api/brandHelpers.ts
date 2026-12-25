import { cardDesignOf } from '@/utils/socialCard';
import type { FieldErrors } from '@/hooks/useFormState';
import { getThemeColors } from '@/constants/brandThemes';
import type { BrandConfig, BrandConfigState } from '@/types/tractstack';
import { isSiteLang, siteLang } from '@/utils/siteLang';

/**
 * Convert backend BrandConfig to local state format
 * Splits CSV strings into arrays for easier client-side manipulation
 * Provides safe defaults for undefined values to prevent controlled input warnings
 */
export function convertToLocalState(
  brandConfig: BrandConfig
): BrandConfigState {
  return {
    tenantId: brandConfig.TENANT_ID || `default`,
    siteInit: brandConfig.SITE_INIT ?? false,
    wordmarkMode: brandConfig.WORDMARK_MODE ?? '',
    brandColours: brandConfig.BRAND_COLOURS
      ? brandConfig.BRAND_COLOURS.split(',').map((color) => color.trim())
      : getThemeColors('Default'), // Fallback to Default theme
    openDemo: brandConfig.OPEN_DEMO ?? false,
    homeSlug: brandConfig.HOME_SLUG ?? 'hello',
    tractstackHomeSlug: brandConfig.TRACTSTACK_HOME_SLUG ?? 'HELLO',
    theme: brandConfig.THEME ?? 'light-bold',
    socials: brandConfig.SOCIALS
      ? brandConfig.SOCIALS.split(',').filter((social) => social.trim())
      : [],
    logo: brandConfig.LOGO ?? '',
    wordmark: brandConfig.WORDMARK ?? '',
    og: brandConfig.OG ?? '',
    oglogo: brandConfig.OGLOGO ?? '',
    favicon: brandConfig.FAVICON ?? '',
    siteUrl: brandConfig.SITE_URL ?? '',
    siteLang: siteLang(brandConfig),
    slogan: brandConfig.SLOGAN ?? '',
    footer: brandConfig.FOOTER ?? '',
    ogtitle: brandConfig.OGTITLE ?? '',
    ogauthor: brandConfig.OGAUTHOR ?? '',
    ogdesc: brandConfig.OGDESC ?? '',
    ogcardBg: cardDesignOf(brandConfig).background,
    ogcardText: cardDesignOf(brandConfig).text,
    ogcardLogo: cardDesignOf(brandConfig).logo,
    gtag: brandConfig.GTAG ?? '',
    stylesVer: brandConfig.STYLES_VER ?? 1,
    knownResources: brandConfig.KNOWN_RESOURCES ?? {},
    designLibrary: brandConfig.DESIGN_LIBRARY ?? undefined,
    hasAAI: brandConfig.HAS_AAI ?? false,
    hasLLM: brandConfig.HAS_LLM ?? false,
    hasShopify: brandConfig.HAS_SHOPIFY ?? false,
    showShopifyHelper: brandConfig.SHOW_SHOPIFY_HELPER ?? false,
    hasResend: brandConfig.HAS_RESEND ?? false,
    adminEmail: brandConfig.ADMIN_EMAIL ?? '',
    adminEmailName: brandConfig.ADMIN_EMAIL_NAME ?? '',
    // A schedule that has never been saved arrives from the backend with an
    // empty timezone and no business hours or blackout dates at all (null).
    // The Schedule form reads all three, so each gets its empty value here.
    scheduling: brandConfig.SCHEDULING
      ? {
          ...brandConfig.SCHEDULING,
          timezone: brandConfig.SCHEDULING.timezone || 'UTC',
          businessHours: brandConfig.SCHEDULING.businessHours ?? {},
          unavailableHours: brandConfig.SCHEDULING.unavailableHours ?? [],
        }
      : {
          timezone: 'UTC',
          bufferGapsMinutes: 15,
          maxLengthMinutes: 180,
          allowRemote: false,
          remoteOnly: false,
          businessHours: {},
          unavailableHours: [],
        },
  };
}

/**
 * Convert local state back to backend BrandConfig format
 * Joins arrays back into CSV/pipe-separated strings
 */
export function convertToBackendFormat(
  localState: BrandConfigState
): BrandConfig {
  const scheduling = { ...localState.scheduling };
  if (scheduling.remoteOnly) {
    scheduling.allowRemote = true;
  }

  return {
    TENANT_ID: localState.tenantId,
    SITE_INIT: localState.siteInit,
    WORDMARK_MODE: localState.wordmarkMode,
    BRAND_COLOURS: localState.brandColours.join(','),
    OPEN_DEMO: localState.openDemo,
    STYLES_VER: localState.stylesVer,
    HOME_SLUG: localState.homeSlug,
    TRACTSTACK_HOME_SLUG: localState.tractstackHomeSlug,
    THEME: localState.theme,
    SOCIALS: localState.socials.join(','),
    SITE_URL: localState.siteUrl,
    SITE_LANG: localState.siteLang,
    SLOGAN: localState.slogan,
    FOOTER: localState.footer,
    OGTITLE: localState.ogtitle,
    OGAUTHOR: localState.ogauthor,
    OGDESC: localState.ogdesc,
    OGCARD_BG: localState.ogcardBg,
    OGCARD_TEXT: localState.ogcardText,
    OGCARD_LOGO: localState.ogcardLogo ? 'true' : 'false',
    GTAG: localState.gtag,
    KNOWN_RESOURCES: localState.knownResources,
    DESIGN_LIBRARY: localState.designLibrary,
    HAS_AAI: localState.hasAAI,
    HAS_LLM: localState.hasLLM,
    HAS_SHOPIFY: localState.hasShopify,
    SHOW_SHOPIFY_HELPER: localState.showShopifyHelper,
    HAS_RESEND: localState.hasResend,
    SCHEDULING: scheduling,
    ADMIN_EMAIL: localState.adminEmail,
    ADMIN_EMAIL_NAME: localState.adminEmailName,

    // ALWAYS send asset paths (current state)
    LOGO: localState.logo,
    WORDMARK: localState.wordmark,
    OG: localState.og,
    OGLOGO: localState.oglogo,
    FAVICON: localState.favicon,

    // Only send base64 when uploading
    LOGO_BASE64: localState.logoBase64,
    WORDMARK_BASE64: localState.wordmarkBase64,
    OG_BASE64: localState.ogBase64,
    OGLOGO_BASE64: localState.oglogoBase64,
    FAVICON_BASE64: localState.faviconBase64,
  };
}

/**
 * Which brand fields the signed-in user may change. Site URL, Admin Email and
 * Admin Email Name are the main admin's; a field the user cannot change is not
 * validated, so a stored value never blocks their save.
 */
export interface BrandEditableFields {
  mainAdminFields: boolean;
}

/**
 * Validation function for brand configuration
 * Returns field-level error messages
 */
export function validateBrandConfig(
  state: BrandConfigState,
  editable: BrandEditableFields = { mainAdminFields: true }
): FieldErrors {
  const errors: FieldErrors = {};

  // Validate required fields
  if (!editable.mainAdminFields) {
    // Site URL is not the user's to change.
  } else if (!state.siteUrl?.trim()) {
    errors.siteUrl = 'Site URL is required';
  } else if (!isValidUrl(state.siteUrl)) {
    errors.siteUrl = 'Please enter a valid URL';
  }

  if (!isSiteLang(state.siteLang?.trim())) {
    errors.siteLang = 'Enter a language tag such as en, fr or pt-BR';
  }

  if (!state.slogan?.trim()) {
    errors.slogan = 'Site slogan is required';
  }
  if (!state.footer?.trim()) {
    errors.footer = 'Site footer is required';
  }

  if (editable.mainAdminFields) {
    if (!state.adminEmail?.trim()) {
      errors.adminEmail = 'Admin Email is required';
    } else if (!isValidEmail(state.adminEmail)) {
      errors.adminEmail = 'Please enter a valid email address';
    }

    if (!state.adminEmailName?.trim()) {
      errors.adminEmailName = 'Admin Email Name is required';
    }
  }

  // Validate brand colors (must have exactly 8)
  if (!state.brandColours || state.brandColours.length !== 8) {
    errors.brandColours = 'Must have exactly 8 brand colors';
  } else {
    // Validate each color is a valid hex
    const invalidColors = state.brandColours.filter(
      (color) => !isValidHexColor(color)
    );
    if (invalidColors.length > 0) {
      errors.brandColours = `Invalid hex colors: ${invalidColors.join(', ')}`;
    }
  }

  // Validate social links format
  if (state.socials && state.socials.length > 0) {
    const invalidSocials = state.socials.filter((social) => {
      const parts = social.split('|');
      return parts.length !== 2 || !parts[0].trim() || !isValidUrl(parts[1]);
    });

    if (invalidSocials.length > 0) {
      errors.socials = 'Social links must be in format "platform|url"';
    }
  }

  return errors;
}

/**
 * Helper function to validate URLs
 */
function isValidUrl(url: string): boolean {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Helper function to validate hex colors
 * Accepts both 3 and 6 character hex codes (with or without #)
 */
function isValidHexColor(color: string): boolean {
  const hex = color.startsWith('#') ? color.slice(1) : color;
  return /^([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(hex);
}

/**
 * Helper function to validate email addresses
 */
function isValidEmail(email: string): boolean {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email);
}
