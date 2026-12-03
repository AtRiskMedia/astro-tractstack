// Static, hand-maintained per-install manifest of available codehook ids.
// The backend never sees this; it is a frontend build capability list only.
// The package's feature codehooks (shopify-*, youtube-*) are not listed here:
// the editor adds each one while its feature is on (constants/codehooks.ts).
// To add/remove a hook, edit this array AND add/remove the matching blade at
// src/pages/codehooks/{id}.astro. Not regenerated automatically.
export const availableCodeHookIds: string[] = [
  'featured-article',
  'list-content',
  'search-widget',
  'epinet',
  'custom-hero',
  'get-crafting',
];
