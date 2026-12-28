import type { CSSProperties, ReactNode } from 'react';
import type { StoragePane } from './compositorTypes';

export type DesignLibraryEntry = {
  category: string;
  title: string;
  markdownCount: number;
  retain?: boolean;
  locked?: boolean;
  template: StoragePane;
};

export type DesignLibraryConfig = DesignLibraryEntry[];

export interface BaseComponentProps {
  class?: string;
  style?: CSSProperties | string;
  id?: string;
}

export interface HTMXAttributes {
  'hx-get'?: string;
  'hx-post'?: string;
  'hx-put'?: string;
  'hx-delete'?: string;
  'hx-target'?: string;
  'hx-swap'?: string;
  'hx-trigger'?: string;
  'hx-vals'?: string;
  'hx-headers'?: string;
  [key: `hx-${string}`]: string | undefined;
}

// API Response structure from Go backend
export interface APIResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
  timestamp?: string;
}

// Content structure from Go backend
export interface ContentResponse {
  id: string;
  title: string;
  description?: string;
  html?: string;
  fragments?: FragmentReference[];
  metadata?: Record<string, any>;
}

// Fragment reference
export interface FragmentReference {
  id: string;
  type: string;
  lazy?: boolean;
}

// Event types for tracking and analytics
export interface TractStackEvent {
  type: string;
  target?: string;
  data?: Record<string, any>;
  timestamp?: number;
}

// Fragment component props
export interface FragmentProps
  extends BaseComponentProps, Partial<HTMXAttributes> {
  /** Fragment ID */
  fragmentId?: string;

  /** Whether to load fragment immediately */
  eager?: boolean;

  /** Fallback content while loading */
  fallback?: ReactNode;
}

// Utility type for extracting props from Astro components
export type AstroComponentProps<T> = T extends (props: infer P) => any
  ? P
  : never;

export type Theme =
  | 'light'
  | 'light-bw'
  | 'light-bold'
  | 'dark'
  | 'dark-bw'
  | 'dark-bold';
export const themes: Theme[] = [
  'light',
  'light-bw',
  'light-bold',
  'dark',
  'dark-bw',
  'dark-bold',
];

export interface Topic {
  id: number;
  title: string;
}

// CodeHook execution data
export interface CodeHookData {
  paneId: string;
  target: string;
  payload?: Record<string, string>;
}

export interface MenuLink {
  name: string;
  description: string;
  featured: boolean;
  actionLisp: string;
}

export interface MenuNode {
  id: string;
  title: string;
  theme: string;
  optionsPayload: MenuLink[];
}

export interface FullContentMapItem {
  id: string;
  title: string;
  slug: string;
  type: string;
  // Epinet specific
  promoted?: boolean;
  // Menu specific
  theme?: string;
  // Resource specific
  categorySlug?: string;
  // Pane specific
  isContext?: boolean;
  // The ready-made block a pane shows, when it shows one.
  codeHook?: string;
  // StoryFragment specific
  // false for a draft. Only StoryKeep's own list holds drafts.
  isPublished?: boolean;
  parentId?: string;
  parentTitle?: string;
  parentSlug?: string;
  panes?: string[];
  socialImagePath?: string;
  thumbSrc?: string;
  thumbSrcSet?: string;
  description?: string;
  topics?: string[];
  changed?: string;
  // When the page was made, or first published elsewhere.
  created?: string;
  // Belief specific
  scale?: string;
}

export interface TimeBlock {
  start: string; // "09:00" for business hours or ISO-8601 for unavailable blocks
  end: string;
}

export interface SchedulingConfig {
  timezone: string;
  bufferGapsMinutes: number;
  maxLengthMinutes: number;
  allowRemote: boolean;
  remoteOnly: boolean;
  businessHours: Record<string, TimeBlock>;
  unavailableHours: TimeBlock[];
}

// The site's chosen typefaces (Branding > Fonts). pair is empty when each was chosen
// on its own.
export interface BrandFonts {
  pair: string;
  heading: string;
  headingName: string;
  headingWeight: number;
  text: string;
  textName: string;
}

export interface BrandConfig {
  TENANT_ID: string;
  // Absent: the fonts of custom.css. Only PUT /api/v1/config/fonts writes it.
  BRAND_FONTS?: BrandFonts;
  SITE_INIT?: boolean;
  WORDMARK_MODE?: string;
  OPEN_DEMO?: boolean;
  STYLES_VER?: number;
  HOME_SLUG?: string;
  TRACTSTACK_HOME_SLUG?: string;
  THEME?: string; // e.g., "light-bold"
  BRAND_COLOURS?: string; // e.g., "10120d,fcfcfc,f58333,c8df8c,293f58,a7b1b7,393d34,e3e3e3"
  SOCIALS?: string; // e.g., "github|https://github.com/user,twitter|https://twitter.com/user"
  LOGO?: string;
  WORDMARK?: string;
  FAVICON?: string;
  SITE_URL?: string;
  SITE_LANG?: string; // a language tag, e.g. "en", "fr-CA"
  SLOGAN?: string;
  FOOTER?: string;
  OG?: string;
  OGLOGO?: string;
  OGTITLE?: string;
  OGAUTHOR?: string;
  OGDESC?: string;
  // The site's social card (utils/socialCard.ts): two colours as #rrggbb and
  // 'true' or 'false' for the Open Graph logo.
  OGCARD_BG?: string;
  OGCARD_TEXT?: string;
  OGCARD_LOGO?: string;
  LOGO_BASE64?: string;
  WORDMARK_BASE64?: string;
  OG_BASE64?: string;
  OGLOGO_BASE64?: string;
  FAVICON_BASE64?: string;
  GTAG?: string;
  KNOWN_RESOURCES?: KnownResourcesConfig;
  DESIGN_LIBRARY?: DesignLibraryConfig;
  // The AssemblyAI key is set. Transcription needs it.
  HAS_AAI?: boolean;
  // Designs and copy can be written: a Claude or an AssemblyAI key is set.
  HAS_LLM?: boolean;
  // A host set the site up, and answers for its plan and its points. Told to StoryKeep
  // only: how the site stands is asked of the host there (GET /api/v1/config/host).
  HAS_HOST?: boolean;
  // Search engines are asked not to list the site.
  STAGING_MODE?: boolean;
  HAS_SHOPIFY?: boolean;
  HAS_BUNNY?: boolean;
  HAS_YOUTUBE?: boolean;
  HAS_YOUTUBE_CHANNEL?: boolean;
  // YouTube is active and the owner has live broadcast tracking on.
  HAS_YOUTUBE_LIVE?: boolean;
  SHOW_SHOPIFY_HELPER?: boolean;
  SHOPIFY_ADMIN_SLUG?: string;
  USER_SETUP_WEBHOOKS?: boolean;
  HAS_RESEND?: boolean;
  // Google Calendar is connected (a module flag, like the HAS_ flags above).
  HAS_CALENDAR?: boolean;
  // A feature is in use: its Enable switch is on and every module it needs is
  // connected.
  FEATURE_STORE?: boolean;
  FEATURE_BOOKINGS?: boolean;
  FEATURE_VIDEO?: boolean;
  FEATURE_YOUTUBE?: boolean;
  // The site's pages show the imported YouTube videos: the YouTube switch is on
  // and a channel is stored, connected or waiting to be reconnected.
  FEATURE_YOUTUBE_VIEWS?: boolean;
  SCHEDULING?: SchedulingConfig;
  ADMIN_EMAIL?: string;
  ADMIN_EMAIL_NAME?: string;
  // The kinds of story the owner chose (feature ids). Absent: never asked. []: asked,
  // and none was chosen. Only saveSetupFields writes it: see there.
  STORYKEEPER_KINDS?: string[];
  // The setup steps marked "Not for me".
  SETUP_SKIPPED?: string[];
}

export interface BrandConfigState {
  tenantId: string;
  siteInit: boolean;
  wordmarkMode: string;
  openDemo: boolean;
  stylesVer: number;
  homeSlug: string;
  tractstackHomeSlug: string;
  theme: string;
  brandColours: string[]; // ["10120d", "fcfcfc", "f58333", "c8df8c", "293f58", "a7b1b7", "393d34", "e3e3e3"]
  socials: string[]; // ["github|https://github.com/user", "twitter|https://twitter.com/user"]
  logo: string;
  wordmark: string;
  favicon: string;
  siteUrl: string;
  siteLang: string;
  slogan: string;
  footer: string;
  og: string;
  oglogo: string;
  ogtitle: string;
  ogauthor: string;
  ogdesc: string;
  ogcardBg: string;
  ogcardText: string;
  ogcardLogo: boolean;
  logoBase64?: string;
  wordmarkBase64?: string;
  ogBase64?: string;
  oglogoBase64?: string;
  faviconBase64?: string;
  gtag: string;
  knownResources: KnownResourcesConfig;
  designLibrary?: DesignLibraryConfig;
  hasAAI: boolean;
  hasLLM: boolean;
  hasShopify: boolean;
  showShopifyHelper: boolean;
  hasResend: boolean;
  scheduling: SchedulingConfig;
  adminEmail: string;
  adminEmailName: string;
}

// Form validation types
export interface FieldErrors {
  [key: string]: string;
}

// Form state management types
export interface FormStateConfig<T> {
  initialData: T;
  validator?: (state: T) => FieldErrors;
  interceptor?: (newState: T, field: keyof T, value: any) => T;
  onSave: (data: T) => void;
}

export interface FormStateReturn<T> {
  state: T;
  originalState: T;
  updateField: (field: keyof T, value: any) => void;
  save: () => void;
  cancel: () => void;
  isDirty: boolean;
  isValid: boolean;
  errors: FieldErrors;
}

export type AdminRole = 'admin' | 'editor';

export interface AdminAccount {
  id: string;
  username: string;
  email: string;
  displayName: string;
  role: AdminRole;
  isMain: boolean;
  mustChangePassword: boolean;
  lastLoginAt?: string;
  createdAt?: string;
}

// One thing a hosted site may buy now: what its button says, and the word its host is
// sent back for it.
export interface HostOffer {
  id: string;
  label: string;
}

// How a hosted site stands, in its host's own words. It is shown as it comes: the plan's
// name, the notice, the offers and the address are the host's, and none is written here.
export interface HostedState {
  plan: string;
  left: number;
  pointsAWeek: number;
  // Left out when no new points are coming.
  newOn?: string;
  // The points a draft needs to begin.
  toBegin: number;
  // One line for the site's admins, or ''.
  notice: string;
  // Where the host is written to.
  contact: string;
  offers: HostOffer[];
}

export interface AdvancedConfigStatus {
  tursoConfigured: boolean;
  tursoTokenSet: boolean;
  aaiAPIKeySet: boolean;
  claudeAPIKeySet?: boolean;
  // A key for reading public YouTube channels, for first drafts.
  youtubeAPIKeySet?: boolean;
  openaiAPIKeySet?: boolean;
  geminiAPIKeySet?: boolean;
  // What each text service has cost this month, in millionths of a US dollar.
  spend?: { vendor: string; calls: number; cost: number }[];
  // The service that writes designs and copy: a TextServiceId, or ''.
  textVendor?: string;
  // A host set the site up: its points are among the text services.
  hosted?: boolean;
  tursoEnabled: boolean;
  shopifyStorefrontTokenSet: boolean;
  shopifyAdminApiKeySet: boolean;
  shopifyApiSecretSet: boolean;
  shopifyApiVersion: string;
  shopifyStoreDomainSet: boolean;
  resendApiKeySet: boolean;
  shopifyAdminSlugSet: boolean;
  userSetupWebhooks: boolean;
  googleOauthClientIdSet: boolean;
  googleOauthClientSecretSet: boolean;
  googleCalendarIdSet: boolean;
  googleAccessTokenSet: boolean;
  googleRefreshTokenSet: boolean;
  googleTokenExpirySet: boolean;
  hasGoogleSync: boolean;
  hasResend: boolean;
  bunnyApiKeySet: boolean;
  bunnyLibraryId: string;
  bunnyLibraryName: string;
  bunnyReadOnlyKeySet: boolean;
  hasYouTube: boolean;
  youtubeRefreshTokenSet: boolean;
  youtubePrivacyAccepted: boolean;
  // The connected channel; its fields are empty strings when none is stored.
  youtubeChannel: YouTubeChannelStatus;
  // When the imported YouTube videos will be deleted because access to the
  // channel is gone (RFC 3339); empty while no deletion is pending.
  youtubePurgeAt: string;
  // The push subscription at YouTube's hub: not_subscribed, pending, subscribed
  // or expired; when it expires and when the last notification arrived
  // (RFC 3339, or empty).
  youtubeWebSubStatus: string;
  youtubeWebSubExpiresAt: string;
  youtubeWebSubLastNotificationAt: string;
  stagingMode?: boolean;
}

export interface YouTubeChannelStatus {
  id: string;
  title: string;
  avatar: string;
}

export interface AdvancedConfigState {
  aaiApiKey: string;
  youtubeApiKey: string;
  shopifyStorefrontToken: string;
  shopifyAdminApiKey: string;
  shopifyApiSecret: string;
  shopifyApiVersion: string;
  shopifyStoreDomain: string;
  shopifyAdminSlug: string;
  userSetupWebhooks: boolean;
  resendApiKey: string;
  adminEmail: string;
  adminEmailName: string;
  googleOauthClientId: string;
  googleOauthClientSecret: string;
  googleCalendarId: string;
  // The owner's acceptance of the YouTube privacy policy; YouTube stays off without it.
  youtubePrivacyAccepted: boolean;
  bunnyApiKey: string;
  // Holds a library id only when the admin changed the picker; empty keeps the stored one.
  bunnyLibraryId: string;
}

export interface AdvancedConfigUpdateRequest {
  AAI_API_KEY?: string;
  CLAUDE_API_KEY?: string;
  // Clears the stored key; an empty CLAUDE_API_KEY keeps it.
  REMOVE_CLAUDE_API_KEY?: boolean;
  OPENAI_API_KEY?: string;
  REMOVE_OPENAI_API_KEY?: boolean;
  GEMINI_API_KEY?: string;
  REMOVE_GEMINI_API_KEY?: boolean;
  // Which service writes designs and copy. It needs a key.
  TEXT_SERVICE?: string;
  YOUTUBE_API_KEY?: string;
  REMOVE_YOUTUBE_API_KEY?: boolean;
  HOME_SLUG?: string;
  TRACTSTACK_HOME_SLUG?: string;
  SHOPIFY_STOREFRONT_TOKEN?: string;
  SHOPIFY_API_SECRET?: string;
  SHOPIFY_API_VERSION?: string;
  SHOPIFY_STORE_DOMAIN?: string;
  SHOPIFY_ADMIN_SLUG?: string;
  USER_SETUP_WEBHOOKS?: boolean;
  RESEND_API_KEY?: string;
  GOOGLE_OAUTH_CLIENT_ID?: string;
  GOOGLE_OAUTH_CLIENT_SECRET?: string;
  GOOGLE_CALENDAR_ID?: string;
  YOUTUBE_PRIVACY_ACCEPTED?: boolean;
  BUNNY_API_KEY?: string;
  BUNNY_LIBRARY_ID?: string;
}

export interface MenuNodeState {
  id: string;
  title: string;
  theme: string;
  menuLinks: MenuLinkState[];
}

export interface MenuLinkState {
  name: string;
  description: string;
  featured: boolean;
  actionLisp: string;
}

interface BaseTarget {
  name: string;
  description: string;
}

interface SimpleTarget extends BaseTarget {
  subcommands?: never;
  requiresParam?: never;
  paramLabel?: never;
  requiresSecondParam?: never;
  param2Label?: never;
  placeholder?: never;
}

interface SubcommandTarget extends BaseTarget {
  subcommands: string[];
  requiresParam?: never;
  paramLabel?: never;
  requiresSecondParam?: never;
  param2Label?: never;
  placeholder?: never;
}

interface SingleParamTarget extends BaseTarget {
  subcommands?: never;
  requiresParam: true;
  paramLabel: string;
  requiresSecondParam?: never;
  param2Label?: never;
  requiresThirdParam?: never;
  param3Label?: never;
  placeholder?: string;
}

interface DoubleParamTarget extends BaseTarget {
  subcommands?: never;
  requiresParam: true;
  paramLabel: string;
  requiresSecondParam: true;
  param2Label: string;
  requiresThirdParam?: boolean;
  param3Label?: string;
  placeholder?: never;
}

interface TripleParamTarget extends BaseTarget {
  subcommands?: never;
  requiresParam: true;
  paramLabel: string;
  requiresSecondParam: true;
  param2Label: string;
  requiresThirdParam: true;
  param3Label: string;
  placeholder?: never;
}

type TargetConfig =
  | SimpleTarget
  | SubcommandTarget
  | SingleParamTarget
  | DoubleParamTarget
  | TripleParamTarget;

export type GotoTargets = {
  [key: string]: TargetConfig;
};

export interface BeliefNode {
  id: string;
  title: string;
  slug: string;
  scale: string;
  customValues?: string[];
}

export interface BeliefNodeState {
  id: string;
  title: string;
  slug: string;
  scale: string;
  customValues: string[];
}

// Known Resources types
export interface FieldDefinition {
  type: string;
  optional: boolean;
  defaultValue?: any;
  belongsToCategory?: string;
  minNumber?: number;
  maxNumber?: number;
}

export interface KnownResourcesConfig {
  [categoryName: string]: {
    [fieldName: string]: FieldDefinition;
  };
}

export interface ResourceConfig {
  id: string;
  title: string;
  slug: string;
  categorySlug: string;
  oneliner: string;
  optionsPayload: Record<string, any>; // Object, not JSON string
  actionLisp?: string;
}

export interface ResourceState {
  id: string;
  title: string;
  slug: string;
  categorySlug: string;
  oneliner: string;
  optionsPayload: Record<string, any>;
  actionLisp?: string;
}

// Multi-tenant types following backend interfaces

export interface TenantProvisioningData {
  tenantId: string;
  adminPassword: string;
  name: string;
  email: string;
  tursoEnabled: boolean;
  tursoDatabaseURL?: string;
  tursoAuthToken?: string;
}

export interface TenantCapacity {
  currentCount: number;
  maxTenants: number;
  available: number;
  existingTenants: string[];
}

export interface TenantActivationRequest {
  token: string;
}

// Form state for tenant registration
export interface TenantRegistrationState {
  tenantId: string;
  adminPassword: string;
  name: string;
  email: string;
  tursoEnabled: boolean;
  tursoDatabaseURL: string;
  tursoAuthToken: string;
}

export type ArtpacksStore = Record<string, string[]>;

export interface BunnyPlayer {
  on(event: string, callback: (data: any) => void): void;
  // Without a callback, every listener of the event is removed.
  off(event: string, callback?: (data: any) => void): void;
  getCurrentTime(callback: (time: number) => void): void;
  setCurrentTime(time: number): void;
  play(): void;
  pause(): void;
  call(method: string, ...args: any[]): void;
}

export interface PlayerJS {
  Player: new (elementId: string) => BunnyPlayer;
}

export interface DiscoverySuggestion {
  term: string;
  type: 'EXACT' | 'TOPIC' | 'TEXT' | 'TITLE';
}

export interface FTSResult {
  ID: string;
  Relevance: number;
  Term: string;
}

export interface CategorizedResults {
  storyFragmentResults: FTSResult[];
  contextPaneResults: FTSResult[];
  resourceResults: FTSResult[];
}

export type BookingStatus =
  | 'PENDING'
  | 'IN_CHECKOUT'
  | 'CONFIRMED'
  | 'CANCELLED';
export type AppointmentMode = 'IN_PERSON' | 'REMOTE';
export type GoogleSyncStatus =
  | 'NOT_SYNCED'
  | 'PENDING'
  | 'SYNCED'
  | 'DELETE_PENDING'
  | 'DELETE_SYNCED'
  | 'FAILED';

export interface BookingEntity {
  id: string; // Shopify order id; the booking trace id on sales stored before plan 20
  resourceIds: string[];
  leadId: string;
  startTime: string; // ISO-8601 UTC string
  endTime: string; // ISO-8601 UTC string
  status: BookingStatus;
  appointmentMode: AppointmentMode;
  shopifyOrderId?: string;
  googleEventId?: string;
  googleMeetURL?: string;
  googleSyncStatus: GoogleSyncStatus;
  googleLastError?: string;
  confirmationEmailSent: boolean;
  linkAddedEmailSent: boolean;
  createdAt: string; // ISO-8601 UTC string
  leadEmail?: string;
  leadName?: string;
}

export interface BookingListResponse {
  data: BookingEntity[];
  totalCount: number;
}

export type SaleStatus =
  | 'PAID'
  | 'PARTIALLY_REFUNDED'
  | 'REFUNDED'
  | 'CANCELLED';
export type SaleTag = 'local-pickup' | 'orphan' | 'in-person' | 'remote';

export interface SaleProductLine {
  resourceId: string;
  gid: string;
  variantId: string;
  quantity: number;
  title: string;
  price: string;
  currencyCode: string;
  isLocalPickup: boolean;
}

export interface SaleEntity {
  id: string; // Shopify order id; the booking trace id on sales stored before plan 20
  leadId: string;
  leadEmail?: string;
  leadName?: string;
  bookingId: string | null;
  shopifyOrderId: string;
  totalAmount: string;
  status: SaleStatus;
  products: SaleProductLine[];
  appointmentIntent: boolean;
  tags: SaleTag[];
  booking: BookingEntity | null;
  createdAt: string; // ISO-8601 UTC string
}

export interface SaleListResponse {
  data: SaleEntity[];
  totalCount: number;
}

export interface SaleMetricsResponse {
  paidOrderTotalMonth: string;
  paidOrderTotalYear: string;
  paidOrderTotalAllTime: string;
  paidOrdersMonth: number;
  paidOrdersYear: number;
  paidOrdersAllTime: number;
  averagePaidOrderMonth: string;
  uniquePayingCustomers: number;
  localPickupLineTotalMonth: string;
  localPickupOrdersMonth: number;
  appointmentOrdersMonth: number;
  productOnlyOrdersMonth: number;
  orphanOrdersMonth: number;
  currencyCode: string;
  // Totals of sales in any currency other than currencyCode.
  byCurrency: SaleCurrencyTotals[];
}

export interface SaleCurrencyTotals {
  currencyCode: string;
  paidOrderTotalMonth: string;
  paidOrderTotalYear: string;
  paidOrderTotalAllTime: string;
}

export interface BookingMetricsResponse {
  totalMonthlyConfirmed: number;
  totalAnnualConfirmed: number;
  totalWeeklyConfirmed: number;
  leadConversionAnchor: number;
  pendingLast24h: number;
  confirmedLast24h: number;
}

// The site's domain and its redirect domains (GET /api/v1/domains). A site has one
// domain, where its pages and its Go server answer, and any number of redirect domains,
// which only send the visitor to the domain.
export interface DomainsCertificate {
  names: string[];
  // RFC 3339.
  notAfter: string;
}

export interface DomainsRedirect {
  name: string;
  // Whether the name's addresses are the site's. A redirect domain may be put behind a
  // proxy once it is added, so this is not held against it.
  pointsHere: boolean;
  // Asked through its own name: 'yes' it redirects to the domain, 'no' it answers
  // something else (detail says what), 'unreachable' no connection from the server.
  answers: 'yes' | 'no' | 'unreachable';
  detail?: string;
}

export interface DomainsState {
  domain: string;
  redirectDomains: DomainsRedirect[];
  multiTenant: boolean;
  // The server's challenge domain, or '' when it has none.
  challengeDomain: string;
  // The addresses the domain resolves to.
  addresses: string[];
  certificate?: DomainsCertificate;
  // The id of a domains job that is queued or running.
  job?: string;
  // This install takes orders from a hub, which names it by its domain.
  saasNode?: boolean;
  // Set when the state is one tenant's, on a multi-tenant install: the tenant, and the
  // address it began at, <tenant>.<the install's domain>. When the tenant's domain is
  // another, its first address is a redirect domain that stays.
  tenant?: string;
  firstAddress?: string;
  // The domain named when the site was ordered, while it is not yet the domain: 'asked'
  // when it is no name of the site yet, 'added' when it is a redirect domain.
  wantedDomain?: string;
  wantedState?: 'asked' | 'added';
}

// What DNS says of one name now (POST /api/v1/domains/lookup).
export interface DomainsLookup {
  name: string;
  fault?: string;
  addressesWanted: string[];
  addressesFound: string[];
  pointsHere: boolean;
  www: boolean;
  wildcard: boolean;
  // What _acme-challenge.<name> has to be a CNAME to, when the server does not manage
  // the name's DNS; '' when the server has no challenge domain.
  recordWanted: string;
  recordFound: string;
  recordOk: boolean;
  recordError?: string;
}

// The answer of a check job for one name: what root found. Every value is text.
export interface DomainsCheck {
  name: string;
  fault?: string;
  // 'zone': the server manages the name's DNS. 'alias': the name has its record.
  // 'missing': neither; challengeWhy says why.
  challenge?: 'zone' | 'alias' | 'missing' | '';
  challengeWhy?: string;
  recordWanted?: string;
  recordFound?: string;
  points?: 'yes' | 'no';
  pointsWhy?: string;
  www?: 'yes' | 'no';
  wildcard?: 'yes' | 'no';
  ready?: 'yes' | 'no';
}

export interface DomainsJob {
  jobId: string;
  action: 'check' | 'set' | 'promote';
  names: string[];
  queuedAt: string;
  status: 'queued' | 'started' | 'succeeded' | 'failed';
  // Queued behind another job of the server, a build of a site for one.
  waiting: boolean;
  phase?: string;
  message?: string;
  startedAt?: string;
  result?: unknown;
  logTail?: string;
}
