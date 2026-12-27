// Where first drafts send people outside the site. The docs build reads this list and
// fails when a page is missing (tractstack-docs, scripts/check-product-links.mjs).
export const DOCS = {
  sandbox: 'https://tractstack.org/guides/operate/sandbox/',
  bringADraft: 'https://tractstack.org/guides/pages/bring-a-draft/',
  firstDraft: 'https://tractstack.org/guides/pages/first-draft/',
  magicPaths: 'https://tractstack.org/guides/adaptive/magic-paths/',
} as const;

export const SANDBOX_URL = 'https://tractstack.com/sandbox';

export const INSTALL_COMMAND =
  'curl -fsSL https://get.tractstack.com | bash -s -- --quick';

export const YOUTUBE_TERMS_URL = 'https://www.youtube.com/t/terms';
export const GOOGLE_PRIVACY_URL = 'https://policies.google.com/privacy';
