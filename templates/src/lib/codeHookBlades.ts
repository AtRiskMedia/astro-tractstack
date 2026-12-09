// The id of every codehook blade of this site, the package's and the site's own: a
// blade is one .astro file in src/pages/codehooks, and its file name is the id. The
// build reads the folder, so a new blade is listed as soon as it is built (at once in
// astro dev). Only for pages rendered on the server.
export const codeHookBladeIds: string[] = Object.keys(
  import.meta.glob('/src/pages/codehooks/*.astro', { query: '?url' })
)
  .map((path) => path.slice(path.lastIndexOf('/') + 1, -'.astro'.length))
  .filter((id) => !id.startsWith('['))
  .sort((a, b) => a.localeCompare(b));
