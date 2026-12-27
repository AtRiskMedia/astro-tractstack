import { featureCodeHooks } from '@/constants/codehooks';
import prompts from '@/constants/prompts.json';

export type GuideBlockId =
  | 'base'
  | 'codehook'
  | 'route'
  | 'header'
  | 'state'
  | 'files'
  | 'customCss'
  | 'creativePane'
  | 'publish';

export interface GuideBlock {
  id: GuideBlockId;
  title: string;
  summary: string[];
  context: string;
}

export const guideIntro: string[] = [
  'A TractStack site is extended through six building blocks: a codehook (pane), a collection route (pages), the custom header, state in the header, custom files at /custom/, and custom.css. Nothing else is extensible. One more block below covers HTML for a creative pane, which is content pasted into a page, not code.',
  'Each block below carries the TractStack contract as agent context. Load the base context into your agent once per session, then the block you are building, then describe what you want. The agent writes code that fits; you paste it here.',
];

const base = `# TractStack Extend — base context

You are writing code for a TractStack site (Astro SSR + Go backend). The site owner pastes your output into the Storykeep Extend editor. Follow these contracts exactly; code outside them will not run or will be overwritten.

## The six building blocks (nothing else is extensible)
1. Codehook — custom Astro rendered inside one pane of a page.
2. Collection route — custom pages at /<route>/<slug> driven by resources of one category.
3. Custom header — src/custom/HeaderWidget.astro, rendered on every public page rendered through Layout (including collection route views).
4. State — data fetched in the header (server) or held by islands mounted from the header (client).
5. Custom files — static files uploaded to /custom/ (images, js, css, json…).
6. custom.css — the site stylesheet at /media/css/custom.css for CSS Tailwind cannot express.

## Where you may write
- src/custom/** — your components, helpers, islands, route views (src/custom/pages/<Name>.astro).
- src/custom/customHelpers.ts — the site's shared functions. Edit it freely and add your own exports. The package imports these from it, so keep them exported: getResourceUrl, getResourceImage, getResourceDescription, initSearch, resourceFormHideFields, resourceJsonifyFields. Without one of them the build fails and the running site stays as it was.
- src/pages/codehooks/<id>.astro — codehook blades created via Extend.
- src/pages/<route>/[param1].astro — route blades created via Extend: which data the route loads.
- custom.css via the Extend custom.css editor.
- Static files via Extend Assets (served at /custom/).

## Never write
- .env*, node_modules, dist, releases, astro.config.mjs, package.json, pnpm-lock.yaml, tailwind.config.cjs
- src/layouts, src/lib, src/components, src/utils, src/stores
- src/pages/api, src/pages/context, src/pages/media, src/pages/custom, src/pages/[...slug]*, src/pages/storykeep*
- public/
- Core codehook blades: featured-article, list-content, search-widget, epinet, mailing-list, people-list, news-list, events-list, questions-list, ${featureCodeHooks.map((hook) => hook.id).join(', ')}, [...hookId]
You may import from @/lib, @/utils, @/stores, @/types and @/components; you may not edit them.

## Ids and names
Codehook ids and route names: /^[a-z][a-z0-9-]{1,62}$/ (lowercase, starts with a letter, 2–63 chars).

## Styling rule
Always adhere to TractStack Tailwind restrictions; only when that is not enough, add custom classes in custom.css. The restrictions for code are these three:
- Tailwind classes must appear as complete literal strings. No string-built classes (\`bg-\${color}\`).
- Breakpoints are xs (0), md (801px), xl (1367px). There is no sm, lg or 2xl: a class with one of those prefixes produces no CSS.
- Any other Tailwind class may be used in code, arbitrary values included (text-[2.5rem]). The narrower class list that TractStack's own panes are limited to applies to panes made in the editor, not to your code.
- The build does not scan your files. A Tailwind class not already used on the site is only generated after a rebuild and then a Storykeep page save. Say so when you introduce one.
- custom.css holds what Tailwind cannot do (keyframes, complex selectors, third-party widget overrides). Keep the existing :root brand variables and @font-face rules intact.

## Output contract
- Return complete files, each headed by its path (e.g. src/custom/Thing.astro). No diffs, no fragments.
- End with:
  Rebuild: yes/no
  New Tailwind classes: yes/no
  custom.css changed: yes/no
`;

const codehook = `# Building block: codehook (pane)

A codehook renders your Astro code inside a single pane of a page. Use it for a feature that lives in one place on a page. It is not a whole page (use a collection route) and not every page (use the custom header).

## Files
- Blade (trunk): src/pages/codehooks/<id>.astro — created by Extend "Create hook". It starts with \`export const partial = true;\` — keep that line.
- Supporting code: src/custom/** imported via '@/custom/…'.
- The file name is the id. There is no list to keep: every blade in the folder is offered in the page editor once it is built.

## Inputs
The blade is fetched server-side as HTML with query params:
  ?paneId=<pane id>&options=<JSON string>
Read them with Astro.url.searchParams.get('paneId' | 'options'). Parse options with JSON.parse inside try/catch; treat missing options as {}.
The tenant is never a query param: use Astro.locals.tenant?.id || import.meta.env.PUBLIC_TENANTID || 'default'.
The server-side fetch sends no visitor cookies, so a blade cannot read the visitor's session; a React island calls the backend from the browser instead.

## Rendering
- Output HTML for the pane only — no <html>, <head>, Layout or global styles.
- Start headings at <h2>. The page's header already renders the page title as the one <h1>.
- Kind "astro" renders static Astro. Kind "astro+jsx" mounts a React island from src/custom with client:visible, or with client:load when it must run before it is seen (for example one that keeps asking the server). The component must render on the server: read window, document and localStorage only in an effect or a handler, so the pane's content is in the page from the start and nothing jumps when its script loads.
- Pane visibility follows the pane's belief rules: a codehook pane stays hidden until its belief conditions show it.

## Publish
Blade and src/custom changes need a rebuild.
`;

const route = `# Building block: collection route (pages)

A collection route serves /<route>/<slug> for every resource whose category is <route>. Use it for a family of pages (events, products, team members) driven by resources managed in Storykeep.

## Files
- Blade: src/pages/<route>/[param1].astro — generated by Extend "Create route". It loads the data and hands it to the view. Edit it when the route needs more than its own category.
- View: src/custom/pages/<Name>.astro — <Name> is the route name upper-camelled on '-' (sneaky-food → SneakyFood). This is your file.

## What the generated blade does
- Returns 404 only when no slug is present.
- Loads the resources of the categories in CATEGORIES, at first only <route>, and passes them to the view. Add categories there when the view needs related resources. To reuse an answer for a while, pass { ttlMs: RESOURCE_TTL_MS } as the fourth argument of getCodeHookResources (the third is a list of slugs, [] for all).
- Change here what is passed to the view; change the view's Props with it.
- Renders the view directly; the view owns the document.

## View contract
  export interface Props { route: string; slug: string; resources: ResourceNode[] }
  (ResourceNode from '@/types/compositorTypes')
- Find the current resource yourself: resources.find(r => r.slug === slug). Render a not-found state or return a 404 Response when it is missing.
- Wrap the view in Layout from '@/layouts/Layout.astro' (required prop: title).
- Layout provides custom.css, the Tailwind bundle, the header widget, the header, the footer and session wiring.
- The header that Layout renders shows the title prop as the page's one <h1>. Start the view's own headings at <h2>.
- Pass menu, ogImage, brandConfig, sessionId and storyfragmentId when you have them.
- One URL segment after the route only (/<route>/<slug>).

## Publish
Needs a rebuild.
`;

const header = `# Building block: custom header

src/custom/HeaderWidget.astro renders on every public page rendered through Layout (including collection route views), above the main header. It is not rendered in Storykeep or the editor. Use it for site-wide banners, alerts, and for mounting site-wide client islands.

## Contract
  export interface Props { tenantId: string }
  const { tenantId } = Astro.props;
- The default file ships fully commented out; replace it with a complete working file.
- Keep it light: it runs on every page request.
- Import supporting components from '@/custom/…'.

## Publish
Needs a rebuild.
`;

const state = `# Building block: state (in the custom header)

State lives in the custom header, on the server or in the client.

## Server state — same for every visitor
  import { getHeaderResources } from '@/lib/resources';
  import { RESOURCE_TTL_MS } from '@/custom/customHelpers';
  const resources = await getHeaderResources(tenantId, ['promotions'], RESOURCE_TTL_MS);
- Fetches resources by category from the backend.
- Cached in-process, keyed by tenant + categories + slugs. By default every call asks the backend whether the resources changed (304 when unchanged), so a change shows on the next page load. Pass RESOURCE_TTL_MS (or getCodeHookResources(..., { ttlMs })) to reuse an answer for that long without asking. Empty results are cached.
- Use for content every visitor sees (banners, announcements, menus).

## Client state — per visitor
- Mount a React island from the header (client:load or client:only="react") from src/custom/**.
- Keep per-visitor data in the island (localStorage, nanostores in src/custom). Never put per-visitor data in server state; it would be shared across visitors.

## Choosing
Same for everyone → server. Different per visitor or changes without a page load → client.

## Publish
Needs a rebuild.
`;

const files = `# Building block: custom files (/custom/)

Extend → Assets uploads static files served at /custom/<path>. Use it for images, fonts, data files, standalone scripts and stylesheets referenced by your code.

## Rules
- Live on upload; no rebuild.
- Allowed file types: .png .jpg .jpeg .gif .webp .avif .svg .ico .woff .woff2 .ttf .otf .css .js .json .txt .md .csv .pdf .wasm .data .unityweb .glb .mp3 .ogg .zip. Any other type, and a file with no extension, is refused; code goes in Source, not Assets. A zip is refused whole if any file in it is not an allowed type.
- Path segments: letters, digits, '.', '_' and '-' only.
- Text files (.js .css .json .txt .md .svg .csv) are editable in Extend; zips can be expanded in place.
- Reference files by absolute URL: /custom/<path>.
- /custom/ is not Storykeep's /media/ library and not the build's public/ directory.
`;

const customCss = `# Building block: custom.css

The site stylesheet: config/<tenant>/media/css/custom.css, served at /media/css/custom.css and loaded on every page before the Tailwind bundle.

## Rules
- Edit it in Extend → "Edit custom.css". Saving is live; no rebuild for CSS-only changes. Reload any editor tab that was open before the save.
- Use it only for what Tailwind restrictions cannot express: keyframes, complex selectors, pseudo-elements beyond Tailwind, third-party widget overrides.
- Keep the existing :root brand variables (--brand-1 … --brand-8, --font-main, --font-action, --scale) and @font-face rules. Brand color changes in Storykeep rewrite those variables.
- Prefix your classes to avoid collisions (e.g. .x-…).
- Return the complete file, existing content included.
`;

const creativeRules = (prompts as { rules: { creative: string } }).rules
  .creative;

const creativePane = `# Creative pane HTML

You are writing one section of a web page as HTML (and optionally CSS) for a TractStack "creative pane". The site owner pastes your output into Storykeep: Add pane → Paste HTML. This is content, not code: no Astro, no JavaScript, no files, no rebuild.

## What happens to your HTML
- It is stored as a tree, and served through a sanitizer on every request. An element or attribute the sanitizer does not allow is removed from the live page without an error.
- Its Tailwind classes are compiled for this pane alone, so a class the site has never used works at once. That is different from code in src/custom, which needs a rebuild.
- Afterwards it is edited in Storykeep, where only some things can be reached: text inside headings, paragraphs and list items can be retyped; a link, button or image, beside them or inside them, can be given its destination or its picture, and a link's or button's words can be changed. Nothing can be added, removed or moved: a structural change means pasting the section again.
- When it is pasted, Storykeep lists what will be lost or out of the editor's reach. An empty list is the goal.

${creativeRules}

## Custom CSS (optional)
Give CSS only for what Tailwind cannot express: keyframes, complex selectors. Use your own class names in it; they are stored with the pane and apply to this pane's HTML. The CSS applies inside this pane only: a rule such as h2 { … } reaches this pane's headings and no others, and an animation's name is this pane's own. An @font-face is the exception: it is site-wide.

## Output contract
1. The HTML of the section: one root element, nothing before or after it.
2. If custom CSS is needed, a second block headed "Custom CSS" holding the CSS only.
No explanations, no <html>, <head>, <body>, <script> or <style> tags.

## Symptoms
- An element is missing on the live page → it cannot be kept: a form, input, video, iframe or picture, or a shape inside an svg other than path (circle, rect, line, g).
- An svg icon is there but not as drawn → only viewBox on the svg and d and fill on a path are kept. Storykeep turns stroke attributes into classes when the HTML is pasted; anything else about the icon is dropped.
- A wrapper lost its background or spacing → it was a header, nav, main or footer. Storykeep turns these into div when pasted; write div or section yourself.
- Text cannot be clicked into in the editor → it is not inside a heading, a p or an li. Storykeep puts such text into a p when the HTML is pasted: each loose piece gets a p of its own, with the class inline where it shares a line, and a loose sentence with a marked-up word in it becomes more than one piece. Write the p yourself.
- A style does nothing → it uses sm:, lg: or 2xl:. Only md: and xl: exist.
- A second page title appears → an h1 was used. Storykeep turns it into h2 when pasted; start at h2.
`;

const publish = `# Publish and verify

## Badges
- saved — written to disk, not yet in the running build.
- live (built) — included in the current build.
- live (dev) — astro dev; HMR applies it.
- Assets are live on upload. custom.css is live on save.

## What needs what
- Source (codehooks, routes, header, src/custom) → Build → Rebuild site. Done when the build stamp matches the job.
- New Tailwind classes → rebuild, then save any page in Storykeep to regenerate the stylesheet.
- custom.css → save in Extend; the stylesheet URL version changes on save. Reload any editor tab that was open before the save.
- Assets → upload; nothing else.

## History
Extend keeps a short design history keyed by the frontend build stamp: a few prior versions per file, and a few sealed full-site points created when you queue Rebuild. Per-file restore writes historical bytes live (source stays "saved" until rebuild). Site restore replaces the design tree, regenerates the registry, clears tenant cache, and immediately starts a rebuild — confirm carefully.

## Symptoms
- Code change not visible → badge still "saved"; rebuild.
- Element unstyled → Tailwind class new to the site; rebuild, then save a page in Storykeep. Or a class built from a template string; use literals.
- custom.css change not visible → not saved via Extend, or the selector does not match.
- Codehook pane empty → blade not rebuilt, blade error, or the pane's belief rules hide it.
- Route 404 → no slug in the URL, or the view returns 404 for an unmatched slug.
- /custom/ file 404 → wrong path or refused extension.
`;

export const baseBlock: GuideBlock = {
  id: 'base',
  title: 'Base context',
  summary: [
    'The contracts every block shares: where code may live, what is off limits, ids, the styling rule and the output format.',
    'Copy into your agent once per session.',
  ],
  context: base,
};

export const buildingBlocks: GuideBlock[] = [
  {
    id: 'codehook',
    title: 'Codehook (pane)',
    summary: [
      'Custom Astro rendered inside one pane of a page.',
      'Source → Hooks. Needs a rebuild.',
    ],
    context: codehook,
  },
  {
    id: 'route',
    title: 'Collection route (pages)',
    summary: [
      'Pages at /<route>/<slug> for every resource in one category.',
      'Source → Routes. Needs a rebuild.',
    ],
    context: route,
  },
  {
    id: 'header',
    title: 'Custom header',
    summary: [
      'HeaderWidget.astro, rendered on every public page rendered through Layout (including collection route views).',
      'Source → Hooks → HeaderWidget.astro. Needs a rebuild.',
    ],
    context: header,
  },
  {
    id: 'state',
    title: 'State in the header',
    summary: [
      'Server state shared by every visitor, or client state per visitor, held in the custom header.',
      'Source → Files under src/custom. Needs a rebuild.',
    ],
    context: state,
  },
  {
    id: 'files',
    title: 'Custom files (/custom/)',
    summary: ['Static files served at /custom/.', 'Assets. Live on upload.'],
    context: files,
  },
  {
    id: 'customCss',
    title: 'custom.css',
    summary: [
      'Site CSS for what Tailwind restrictions cannot express.',
      'Edit custom.css. Live on save.',
    ],
    context: customCss,
  },
];

// HTML for a creative pane is content an agent can write, but it is not one of
// the six building blocks: it is pasted into a page, not built into the site.
export const creativePaneBlock: GuideBlock = {
  id: 'creativePane',
  title: 'Creative pane HTML',
  summary: [
    'HTML and CSS an agent writes for one section of a page, pasted through Add pane → Paste HTML.',
    'Content, not code. Live when the page is saved; no rebuild.',
  ],
  context: creativePane,
};

export const publishBlock: GuideBlock = {
  id: 'publish',
  title: 'Publish and verify',
  summary: [
    'What each change needs to go live, what the badges mean, and what common symptoms point to.',
  ],
  context: publish,
};
