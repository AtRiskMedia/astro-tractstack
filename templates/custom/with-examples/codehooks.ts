// Static, hand-maintained per-install manifest of available codehook ids.
// The backend never sees this; it is a frontend build capability list only.
// To add/remove a hook, edit this array AND add/remove the matching blade at
// src/pages/codehooks/{id}.astro. Not regenerated automatically.
export const availableCodeHookIds: string[] = [
  'featured-article',
  'list-content',
  'search-widget',
  'epinet',
  'shopify-product-grid',
  'shopify-service-list',
  'youtube-video-grid',
  'youtube-single',
  'youtube-latest',
  'youtube-live',
  'youtube-playlist',
  'custom-hero',
  'get-crafting',
];
