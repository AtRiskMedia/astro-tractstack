// Four creative panes a refine is asked to change. Each follows the creative
// rules (text in headings, paragraphs and list items; no h1; md: and xl: only),
// so a fault found after a refine is the refine's own. Their links, buttons and
// images sit beside the text, as the rules required until 2.17.0; inside it is
// allowed now.
export const REFINE_PANES: Record<string, string> = {
  hero: `<section class="w-full bg-white">
  <div class="mx-auto grid max-w-7xl gap-12 px-6 py-24 md:grid-cols-2 xl:px-8">
    <div class="flex flex-col justify-center">
      <h2 class="text-4xl font-bold tracking-tight text-gray-900 md:text-5xl">Fresh bread, every morning</h2>
      <p class="mt-6 text-lg leading-8 text-gray-600">We bake from a twelve-year-old starter and sell out by noon.</p>
      <div class="mt-8 flex gap-4">
        <a href="/order" class="rounded-md bg-amber-600 px-5 py-3 text-base font-bold text-white hover:bg-amber-500">Order ahead</a>
      </div>
    </div>
    <img src="/static.jpg" alt="Loaves cooling on a rack" class="w-full rounded-2xl object-cover" />
  </div>
</section>`,
  cards: `<section class="w-full bg-slate-50">
  <div class="mx-auto max-w-7xl px-6 py-24 xl:px-8">
    <h2 class="text-center text-3xl font-bold text-slate-900 md:text-4xl">Why people come back</h2>
    <div class="mt-12 grid gap-8 md:grid-cols-3">
      <div class="rounded-xl bg-white p-8 shadow-sm">
        <h3 class="text-xl font-bold text-slate-900">Plain prices</h3>
        <p class="mt-3 text-slate-600">Everything is listed. Nothing is added at the till.</p>
      </div>
      <div class="rounded-xl bg-white p-8 shadow-sm">
        <h3 class="text-xl font-bold text-slate-900">Open six days</h3>
        <p class="mt-3 text-slate-600">Tuesday to Sunday, seven until we sell out.</p>
      </div>
      <div class="rounded-xl bg-white p-8 shadow-sm">
        <h3 class="text-xl font-bold text-slate-900">A real person</h3>
        <p class="mt-3 text-slate-600">Call and the baker answers.</p>
      </div>
    </div>
  </div>
</section>`,
  split: `<section class="w-full bg-emerald-900">
  <div class="mx-auto grid max-w-7xl items-center gap-10 px-6 py-20 md:grid-cols-2 xl:px-8">
    <img src="/static.jpg" alt="The shop front in the morning" class="w-full rounded-xl object-cover" />
    <div>
      <h2 class="text-3xl font-bold text-white md:text-4xl">Find us in the Junction</h2>
      <p class="mt-4 text-lg text-emerald-100">Two doors down from the hardware shop, with the blue awning.</p>
      <ul class="mt-6 space-y-2 text-emerald-100">
        <li>Street parking, free after six</li>
        <li>Bike racks out front</li>
      </ul>
      <a href="/visit" class="mt-8 inline-block rounded-md bg-white px-5 py-3 font-bold text-emerald-900 hover:bg-emerald-50">Plan a visit</a>
    </div>
  </div>
</section>`,
  cta: `<section class="w-full bg-indigo-700">
  <div class="mx-auto flex max-w-4xl flex-col items-center px-6 py-20 text-center xl:px-8">
    <h2 class="text-3xl font-bold text-white md:text-4xl">Bread on your doorstep by eight</h2>
    <p class="mt-4 text-lg text-indigo-100">Subscribe for a loaf a week. Pause whenever you like.</p>
    <button class="mt-8 rounded-full bg-white px-8 py-3 text-base font-bold text-indigo-700 hover:bg-indigo-50">Start a subscription</button>
    <img src="/static.jpg" alt="A paper bag with a loaf on a doorstep" class="mt-12 w-full max-w-2xl rounded-xl" />
  </div>
</section>`,
  // A pane made by Direct Inject with CSS of its own that no class can say.
  animated: `<section class="w-full bg-white">
  <div class="mx-auto max-w-4xl px-6 py-20 text-center xl:px-8">
    <p class="badge-pulse mx-auto w-fit rounded-full bg-amber-100 px-4 py-1 text-sm font-bold text-amber-800">Fresh out of the oven</p>
    <h2 class="mt-6 text-3xl font-bold text-gray-900 md:text-4xl">Seeded rye, today only</h2>
    <div class="lift-card mx-auto mt-10 max-w-md rounded-2xl border border-gray-200 p-8">
      <p class="text-lg text-gray-600">Forty loaves, baked at five. When they are gone, they are gone.</p>
      <a href="/order" class="mt-6 inline-block rounded-md bg-amber-600 px-5 py-3 font-bold text-white">Reserve a loaf</a>
    </div>
  </div>
</section>`,
};

// The CSS pasted with a pane, where it has any.
export const REFINE_PANE_CSS: Record<string, string> = {
  animated: `@keyframes pulse-glow { from { box-shadow: 0 0 0 0 rgba(217, 119, 6, 0.5); } to { box-shadow: 0 0 0 14px rgba(217, 119, 6, 0); } }
.badge-pulse { animation: pulse-glow 1.8s ease-out infinite; }
.lift-card::before { content: ""; display: block; height: 4px; margin-bottom: 1.5rem; background: linear-gradient(90deg, #d97706, #fbbf24); }`,
};
