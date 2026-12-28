# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

#### [2.22.0] - Unreleased

**A site's host, in one setting.** A site that a host set up has `TRACTSTACK_SAAS_ENDPOINT` in its own `env.json`, and shows at the head of StoryKeep what that host says of it. The package has no host of its own: no plan, no price, no address. A site on a server of your own is as it was. No SQL. It needs the matching `tractstack-go`.

### Added

- **The head of StoryKeep on a hosted site** (`HostPanel.tsx`), above every tab, for every admin: the plan's name, the points that are left and the day new ones come, a notice, and what can be bought. All of it is the host's own answer, asked for when the page opens (`GET /api/v1/config/host`) and shown as it comes. The buttons are the main admin's. Back from the payment page, it says when the payment is in. When the host does not answer: "Your host does not answer just now."

### Changed

- **A domain of its own is for every site.** The Domains section and its wizard no longer ask which plan a hosted site has.
- **How many points a draft needs to begin** is the host's number, told with the refusal. The package has none.
- When a call on points is refused, the message points at the head of StoryKeep and names no address.

### Removed

- `HostedPoints.tsx`, `HostedButtons.tsx`, `PaymentBack.tsx` and `FreeDays.tsx`: the head of StoryKeep has what they showed. A site that has them from an earlier release keeps the files; nothing uses them.
- "This site is temporarily unavailable." (`Layout.astro`), and `SITE_OFFLINE`, `HOSTED_PLAN` and `HOSTED_ENDS_ON` in the brand config. A site is told `HAS_HOST`, in StoryKeep only.

#### [2.21.0] - 2026-12-27

**Staging mode.** A site you are still building, or a copy of one that is live, asks search engines not to list it, and nobody signed in can miss that it does. No SQL. It needs the matching `tractstack-go`.

### Added

- **Staging mode** (`STAGING_MODE` in the site's `env.json`, off unless set). While it is on, every page says `noindex` and `/sitemap.xml` is empty and not cached. Visitors see no difference. Turning it on or off needs no restart and no build.
- **A banner on every page of everyone signed in** (`StagingBanner.astro`), StoryKeep and the editors included. Any admin can turn staging mode off there, without the page loading again. An editor sees the banner without the button.
- **The switch, in Advanced** (`StagingSection.tsx`), for any admin.
- **Ready to launch?** in **Make it yours**: a new site is launched, or kept in staging while you build it. Staging is chosen beforehand.

### Changed

- `/privacy`, `/terms` and the not-found page use the site's layout: its header, footer, fonts, structured data and Google Analytics.
- So do the sign-in page, the forgotten-password page and the page that sets a new password. The last one never loads Google Analytics, and does not tell the next page its address.

#### [2.20.0] - 2026-12-27

**Points, plans and pricing.** For sites that `tractstack-saas` sets up. A site on a server of your own is as it was. No SQL: no table of a site changes. It needs the matching `tractstack-go`.

### Added

- **Included with your site** (`TextServiceForm.tsx`, `HostedPoints.tsx`): a hosted site drafts and rewrites with no key, on the points of its plan. How many are left, and the day new ones come, are shown where a draft begins and in Advanced. An own key can be chosen instead, and points gone back to.
- **Get Starter, Get more points, and Card, invoices and cancelling** (`HostedButtons.tsx`), for the main admin. Back from the payment page, Advanced says when the payment is in.
- **How the free days stand** (`FreeDays.tsx`), above every tab of StoryKeep, for the main admin of a free site.
- **"This site is temporarily unavailable."** (`Layout.astro`): what visitors of a hosted site see once its time is over. Whoever is signed in sees the site, with a line that says so.
- `t8k-uninstall.sh tenant <id>` removes sites of a multi-site install.

### Changed

- **Magic paths are found, and you check them** (`PathsCheck.tsx`). A path is content the site has already, taken word for word; one with too little is none, and people are never divided between visitors. A draft stops before its cards and shows the paths, each with the passages it is made of: uncheck one, **Refine with feedback**, **Look for another path**, or **Continue**. **Who comes to you**, with "What would you tell them?", is gone.
- **A draft shows its steps** while it is made (`Progress.tsx`), each with a clock, and says so when the writing service is slow. It no longer says that you can leave the page.
- **Skip this wizard** is the new name of **Later**, on the start screen of a new site.
- **Make it yours** always asks for the slogan and the line at the foot of every page. Before, it did so only with a draft.
- On the free plan, **Domains** says that a domain comes with Starter, and offers the way back to the first address.
- A multi-site install knows `<id>.agenticwebpress.org` without asking. `<id>.freewebpress.com` and `<id>.tractstack.com` are looked up as any other name is.
- Order forms of `/sandbox` say "Site id: the first part of its address" for a plan named `free`.

#### [2.19.0] - 2026-12-26

**The agentic press.** Give the address of a website or a YouTube channel, some words, or three short answers, and see your site dealt back to you as cards, then drafted, up to ten pages of it, from your own material. No SQL: the new tables make themselves, and no table that exists is changed.

### Added

- **Start from what you have** (`/storykeep/start`, `components/press`). It reads a site's public pages, or a channel's public videos, and shows what it finds as it finds it: pages, pictures, facts, and how many people, events and pieces of news. Who it thinks you are can be put right. The pages are saved as drafts, with a button to publish them together. A page with content is never changed. Leave the screen and come back: it goes on without you.
- **Cards** (`Cards.tsx`). Before anything is written, the site is dealt back as a row of cards, each a recipe with the reason it was dealt: Home, Magic paths, Services, People, News, Events, Questions, Our story, Our work, Visit, Take part, Watch. **Build my site** accepts them. **Advanced** turns cards off and on, names their pages, picks which services get one, and changes their order. A page can be added after the build, and nothing else is made again.
- **Four list blocks: People, News, Events, Questions** (`people-list`, `news-list`, `events-list`, `questions-list`), for any site. They show records kept in Content, in the site's eight colours and two fonts, on four backgrounds whose contrast Branding checks. A past event leaves "upcoming" by itself. News shows short notices and pages with the topic `news` together. The setup screen makes the category when there is none.
- **A draft fills those lists** with the site's own people, news, events and questions, every word copied from the source. Longer articles become pages of their own, on the day they were first published. A category the site has already is never changed.
- **A new site has its own words and pictures from the first day.** A draft writes its slogan, its description and the line at the foot of every page, shown in **Make it yours** to change. The tab icon is made of the logo, or of the site's first letter. Every drafted page has a description of its own and a picture for shared links: the one it opens with, or a card in the site's colours. Until now a new site showed Tract Stack's.
- **Magic paths.** When people come to a site for different reasons, its draft asks one question and has a section for each answer: what that visitor came to find out, with the hours, prices and conditions from the site's own pages. A site where everyone wants the same thing gets no such card. Under **Who comes to you** the author can rename, remove or add a kind of visitor, and the author's word wins.
- **Change this section**, in the editor, on a section that was drafted: Shorter, Bolder, Plainer, Another layout, Start again, or in your own words. What the section was made from stays with it. Creative Design can work **in this page's look**.
- **Choose what writes: Claude, ChatGPT, Gemini or AssemblyAI**, each through the owner's own account, in one form (`TextServiceForm.tsx`) on the start screen and in Advanced. A key is checked before it is saved. With several, one click changes which is used. AssemblyAI, which uses Claude, now sees pictures, shows facts as they are found, and plans with the same model as a Claude key. Every call is priced and kept (`llm_spend`), and Advanced says about what the month has cost.
- **The sandbox** (`/sandbox`) opens on the same screen, with no account. A visitor's draft is kept for 7 days in their browser's name, can be changed in the editor, and can be downloaded. `src/custom/sandbox.ts` is the site's own part: a hub that hosts drafts, and the words of "Want a hand?". An admin sees how far its visitors come, in Analytics. Limits: 50 drafts a day, 2 a browser, 3 an address, 10 section changes and 2 changes to who comes for each.
- **Bring a draft:** a downloaded draft (`.suitcase.json`) opens on any site, in the start screen.
- **Fonts** in Branding: ten pairs, any family of the open library, or your own file, all served by the site.
- **Mailing list** block, a way to leave from every email and from the profile, and a record of what each person agreed to.
- **Campaigns:** a link with a name, which can open a magic path. Each is seen in the journey chart, as is the site a visitor came from.
- **Slices:** the Dashboard for everyone, new or returning visitors, known leads, a campaign, or any answer, and two of them at once.
- **Your journey's steps** can be seen and changed under the chart.
- **"May we remember you for your next visit?"**, asked once, after a visitor has said something about themselves.
- A site can show its **name, in its heading font**, for a wordmark. A new site starts with it.
- `YOUTUBE_API_KEY` in Advanced lets drafts start from any public channel. A connected channel can be read without it.

### Changed

- The list of pages that blocks are given says when each was `created`.
- Someone who leaves a new site half set up comes back to their draft, or to what is left to do. They were asked what kind of story they keep again.
- Web Pages and Manage Content are one tab, **Content**, with the numbers of each page beside it. `/storykeep/manage` leads there.
- "Write your home page" in Your StoryKeep leads to the start screen, where an empty page is one choice.
- A new site chooses its kinds of story, then the start screen. **Make it yours** comes once the draft is saved, and is filled in from it.
- Leads are linked to their visits, so **Known Leads will rise** from this release on.
- Someone who checks out is no longer put down for "Major updates".
- The profile page says what the server keeps. It said that everything stayed in the browser.
- The contact form block has a heading, a line and a button of its own.

### Fixed

- Returning visitors who gave no answer were missing from Anonymous Traffic when the journey begins with a question.
- Saving a journey dropped its mark as the one the Dashboard shows.

### Removed

- The old suitcase of a hosted order, with `HydrateWizard.tsx`. A site that has the file keeps it; nothing uses it, and it can be deleted.
- `saasModalOpenStore` is set by nothing. It stays for this release, so that a site's own code still builds.

Needs the matching tractstack-go.

#### [2.18.0] - 2026-12-25

**Before the upgrade, a site made earlier needs this on its database, once:** `ALTER TABLE storyfragments ADD COLUMN is_published BOOLEAN NOT NULL DEFAULT 1;`. Without it every page fails. Every page it has stays published, and 2.17.0 runs on with the column there. A new site is made with it.

### Added

- **A new site is asked "What kind of story are you keeping?"** (`FirstRun.tsx`): Website, always ticked, and any of Video, Booking, YouTube and Shop, each with the outside services it needs. A short screen follows for the site's name, a set of colours, a logo and the address, and both are saved together. A site that is already set up is never asked. The answer is `STORYKEEPER_KINDS` in the brand config; it switches nothing on.
- **Your StoryKeep** (`YourStoryKeep.tsx`) replaces the Setup Progress card. Every step is in view and can be done in any order, says who may do it, and can be set aside with "Not for me", which is stored (`SETUP_SKIPPED`). Each kind of story has a card with its way from nothing to a published page. What is done is read from the site. The steps are plain functions in `utils/setupSteps.ts`. A step that needs a form of Branding or Advanced opens that form alone, over the whole screen (`SetupDialog.tsx`), and closes it when the step is done. Someone who leaves it to sign in with Google is brought back to it.
- **Draft pages.** Every new page is a draft. The editor offers Save and Save and publish; once all is saved, Publish; and Unpublish in the page's settings, which names the menus that link to the page. A draft's address answers 404 to visitors, and the page is in no list, sitemap, feed, `llms.txt` or search. Someone signed in to StoryKeep sees it at its own address, marked, with `noindex`. A new site's home page is a draft too; once published it stays published. When a draft with a title and a section is saved, the save window asks "Publish this page?". If only the publishing fails, the save window says the page is saved and offers Publish again.
- StoryKeep has a list of pages of its own (`getStoryKeepContentMap`), which holds drafts. It is fetched with the request's cookie and is never put in the list that visitors' pages share.
- **Speak to different visitors:** one form (`AskVisitors.tsx`) makes a question, its answers, and a section for each answer shown only to those who gave it. The sections are added in the open editor, not saved, as one step to undo (`utils/compositor/visitorQuestion.ts`).
- **Make the Page** makes the first page of Booking, YouTube or Shop: a line of words to rewrite and the kind's blocks, with the home page's menu, as a draft (`utils/compositor/blockPage.ts`).
- Until the home page is published, visitors see "This site is being set up" (`lib/beingSetUp.ts`). They were sent to the staff sign-in page. Any other page with no sections answers 404.
- Links can open a tab of the Bookings, Shopify, Transcripts and YouTube areas with `?tab=`.

### Changed

- The install form has its Install button on the page from the start, greyed until the form is right; it slid up only once something was typed. It asks for a setup code only on an install that has one, and then requires it. It signs the new account in, and says that its username is `admin`.
- A form shows an error once its field has been changed and left, or when Save is pressed, which marks every field at fault and goes to the first. Save is no longer greyed out for a reason that is not shown (`useFormState.ts`).
- Site URL, slogan and footer are no longer required in Branding. An empty slogan or footer clears it.
- Switching Bookings on asks for opening hours with the time zone, starting from Monday to Friday, 09:00 to 17:00. A site that is on with no hours says that nobody can book.
- A feature's tab appears or goes as soon as its switch is changed.
- The four feature areas make their resource type the first time they are opened. They asked for a click on Continue. The types are in one place, `utils/resourceTypes.ts`.
- Plain names on screen. Beliefs are Visitor questions; No Magic Path and Has Magic Path are Everyone sees this and Only some visitors see this; Code Hook is Ready-made Block. Nothing stored is renamed.
- The editor says what the author does and gets, a draft to edit, and no longer that AI writes, styles or codes a section.
- The notice that a key is needed leads the main admin to Advanced, and tells anyone else who to ask.

### Fixed

- Links to a section of Branding (`#assets`, `#seo`, `#socials`) go to it, and stay on it while the page above it loads. So do links to a section of Advanced.
- Re-use Pane is not offered when there is no pane to re-use.
- Setup links use the home page's own address, not `/hello/edit`.
- Creating or saving a question that the server refused looked as if it had worked.
- With no footer text, the footer no longer ends in a stray bar.

### Removed

- The Email Sign-up widget and its "Sign up form" design. It never drew a form on a live site. A pane that still holds one shows visitors nothing, and the editor marks it so it can be deleted.

Needs the matching tractstack-go, which has the draft rule, the two settings and the key checks.

#### [2.17.0] - 2026-12-25

### Fixed

- A creative pane's CSS applies inside that pane only. The editor mounts each pane's CSS rewritten for a class only that pane's wrapper has (`utils/compositor/scopeCss.ts`): on the canvas and on the review screens of a new design and of Re-Style. Before, every pane on the canvas shared one sheet, and a later pane's base rule switched off an earlier pane's tablet and desktop rules for the same class. The backend does the same when it serves a pane; the two rewrites run against one list of cases (`tests/fixtures/scope_cases.json`).
- The editor's three previews of a creative pane are what a plain screen of that width applies. Every media query around a rule is read, at any depth, not only `min-width`: a `max-md:` rule is no longer shown at tablet and desktop width, `dark:`, `print:` and `motion-reduce:` rules are left out, and `motion-safe:` rules are in. Rules keep the order the CSS has them, which is the order the live page reads them in. An animation's `@keyframes` is kept whole, so animations show in the editor; before, its steps were stored as loose rules. A stored pane gets its new previews when it is next compiled (an image, link or button edit, or a Re-Style).

- A model's reply is cut down to its section before it is read (`sectionOfReply` in `utils/compositor/creativeIngest.ts`), for a new creative design and for Re-Style. A sentence written before or after the section is dropped, and recorded as a repair. Before, a tag named in such a sentence ("no `<svg>` elements") was parsed as an element and swallowed the section's root, with nothing reported. Pasted HTML is taken as written, as before.
- Re-Style asks for a reply of up to 20,000 tokens, as a new creative design does. It asked for 8,000.
- After a Re-Style, a link or button that kept its place keeps what it does (`restoreLinkActions`): `data-callback`, `data-external` and `data-bunny-payload` are put back when the reply leaves them out and has not changed the link's address. A link or button that had an action and is not in the new version is listed for the user.
- The text repair no longer gathers neighbouring elements into one paragraph. A span becomes a paragraph itself; any other element that only marks up words (`strong`, `em`, `small`) keeps its place and gets a paragraph inside it; and each stretch of bare text gets a paragraph of its own. No element is moved. Before, lines that a column or a grid kept apart were joined into one line, and the join was reported as a repair that lost nothing.

- A phone link is served in a creative pane (`tel:`). Spaces and brackets are taken out of a `tel:` address when HTML enters a pane, because the sanitizer serves no address with a space in it. Prompt rule 6 of `rules.creative` now says a phone number the brief gives is linked as `tel:` with no spaces or brackets, and that a phone number, an email address or a web address is never made up; it used to forbid `tel:`.
- A creative pane stores only what is served. `POST /api/v1/fragments/ast-check` returns the tree with every element and attribute the sanitizer removes taken out, and `ingestCreativeHtml` stores that tree. `type`, `value` and `placeholder` are no longer stored on every element: `type` stays on `ol`, `ul` and `li` and `value` on `li`, where they are served. Panes already stored are not rewritten.
- In the editor, clicking the handle of a creative pane's link opens its panel and stays on the page. The handle sits inside the link, and the click was followed as a click on the link: the browser left the editor for the link's address.
- The link panel of a creative pane shows a link that only has an address as a navigation to that address. It showed a navigation with no target.

- A 1px border draws. The class table wrote it `border-1` (and `border-t-1`, `border-r-1`, `border-b-1`, `border-l-1`), which is not a Tailwind class; also `grow-1`, `shrink-1`, `outline-solid`, `bg-round`, `bg-space`, and `grayscale-1`, `invert-1`, `sepia-1` and their backdrop forms. Each is now written as the class that exists (`border`, `grow`, `outline`, `bg-repeat-round`, `grayscale`). What a pane stores does not change. The old names are still read from a model. The live page of a pane already stored with one of these values changes when that pane is next saved.
- The editor, the save, the parser and the design library make a class from a key and a value with one function (`classNameFor` in `utils/compositor/tailwindClasses.ts`). They disagreed for `filter`, `backdropFILTER` and `animate`.
- The editor draws negative margins and negative space between children. `storykeep.css` is rebuilt with them (2,479,612 to 2,615,523 bytes); it had none, so a negative margin moved the element on the live page and not in the editor.
- The editor offers only values it can draw. 40 of the table's 152 keys are no longer offered (filters, backdrop filters, blend modes, skew, translate, transform origin, divide, accent and placeholder colour, background attachment and origin, animation, cursor, resize, scroll behaviour and snap, touch, select, will-change), and so are the brand colours on border, outline, ring, ring offset, shadow and decoration, three `max-w-screen-` sizes the sites have no screen for, `auto` on padding and space, and negative scroll margin. No key is removed and no stored pane is changed: a value that is not offered is still written and drawn for a pane that has it. A model's class for one of them is dropped and reported, as any unknown class is.
- `h5` is no longer in the editor's `Tag` type. It could not be inserted. A stored `h5` is served, edited and styled as before.

- Editing the text of a heading or list item that holds a link no longer leaves the link dead for visitors. The editor's preview puts a click guard on every link (`pointer-events: none`), and leaving the field stored it. A text edit now saves a cleaned copy of the element (`editedHtmlOf`): no guard, no handles, no outlines. An element that was already there keeps its attributes exactly as the pane holds them. A guard stored by an earlier build is removed when the pane is next edited or saved (`withoutStoredLinkGuards`).
- A text edit stores only what is served: after the edit the new content is put to the backend's check and anything the live page would remove (pasted markup) is taken out. The editor's records of links and images are brought in line with the tree, so a link deleted while typing leaves no stale record, and a pasted link gets a record and an id of its own.
- A link, button or image inside a heading, paragraph or list item has a ✎ handle. The handle is not part of the text and is never saved. Clicking it saves the text being edited first.
- A link or button left with no words by a text edit is removed, and so is an image that was selected and deleted; a note on the pane says what was removed.
- The link panel of a creative pane has a Label field for the words of a link or button (`updateCreativeLabel`), shown when the words are one piece of text. It is a change like any other: undo and redo cover it.

- The page text a model is shown when it writes a description writes a bullet list with bullets and a numbered list with numbers, each list counted from one, and gives `h5` and `h6` their heading marks (`nodesMarkdownGenerator.ts`). Every list item was numbered, the count ran on from one list into the next, and an `h5` had no mark.
- A context page's editor read its share image from a field nothing wrote. It reads the page's own, from the content map.

### Added

- A pane remembers what made it. When a pane made by an editor step is accepted, the step writes a record (`utils/compositor/paneMade.ts`): the step, the vendor and model of each generation it ran and whether it was asked a second time, the installed release, the time, and the kinds the ingest report listed as lost. Written by Standard Design, Design Library copy, Creative Design, Re-Style, Re-Color, Paste HTML, the video page wizard and Rewrite from the moment; a step that asked no model writes a record with no calls. A pane keeps the last ten. The user's brief is not stored.
- The record is the pane's `meta.made`. It is sent with the pane's own save, only when it changed, and loaded with the page for a signed-in admin or editor only. The backend keeps it in a table of its own (`pane_meta`), never in the pane's options.
- The pane's title panel (the **ID** button) shows it in one line, "Made by: Creative Design · claude-sonnet-5-5 · 24 Dec 2026", with the earlier records on a click.
- `callLLM` takes `onReply`, told of each reply's vendor and model; `generateShell` and `generateCopy` pass it on. `recipeHelpers.runSection` returns `vendor` and `model`.
- The integration hands the installed package version to browser code as `__TRACTSTACK_RELEASE__`.

- **Content > Search & Share** (`components/storykeep/controls/content/SeoTable.tsx`): every page and context page with its description, share image and topics, and what is missing. A row is edited in place. **Write missing descriptions** runs the page description writer for every row with none and brings the results back as drafts; nothing is saved until a draft is accepted and **Save accepted** is clicked. **Make missing cards** draws a social card for every row with no share image, to accept and save.
- The screen saves through two new narrow routes, `PUT /api/v1/nodes/storyfragments/:id/seo` and `PUT /api/v1/nodes/panes/:id/seo`, which change the description, topics and share image and nothing else. It never uses the whole-page save, which replaces a page's panes with what it is sent.
- A context page has a description and a share image of its own. They are kept beside the pane (`pane_details`), carried by the content map, and put in the page's head and structured data.
- One social card design for the site, in Branding under SEO & Open Graph: `OGCARD_BG`, `OGCARD_TEXT`, `OGCARD_LOGO`. `utils/socialCard.ts` draws every card, with the site's heading font when it is loaded. The Page SEO panel draws its card with it; its two per-page colour pickers are gone. The card shown in the Page SEO panel and the sample in Branding are the drawn card itself, logo and font included.
- `storedPageText` (`utils/compositor/pageMeta.ts`): a page's text from the payload the backend serves, in the page's own pane order, for a page no editor has open.

### Changed

- What a creative pane can hold is written once, in `templates/src/constants/paneContract.json`, a copy of tractstack-go's `pane_contract.json`. `htmlAst.ts` reads its editable tags, wrapper tags, void tags, stored attributes, icon attributes and ARIA names from it; its two hand-written attribute lists and the `aria-` pattern are gone. `tests/paneContract.test.ts` holds the file's digest and fails when the file is not in the formatter's layout or differs from the backend's.
- The prompt rule on borders, in `rules.standard`, `rules.container` and `rules.shell`, now reads "Border widths are border (1px), border-2, border-4 and border-8, and border-0 for none."
- `paneContract.json` has a `standard` section with the twelve tags a standard pane is given; `ALLOWED_TAGS` reads it.
- `utils/compositor/TemplateMarkdowns.ts` is deleted: its one function was imported nowhere.
- `rules.creative`: rule 4 now says a link, button or image may sit inside a heading, a p or an li; rule 5 ("Labels are final") is removed and the rules after it are renumbered. Both were about the editor, which now reaches a link inside text and can change a label.
- The ingest repair that made a paragraph holding a link into a div (`link-freed`) and the check kind `link-not-configurable` are removed.
- The editor's click guard is written in `paneContract.json` (`editorLinkGuard`); the backend's preview joins it to a link's own style, so a link that has a style is guarded too.
- The grader's contract (`eval/paneContract.ts`) says what an inline icon may hold and that a phone link is served. It said a creative pane could hold no inline `svg`.

Needs the matching tractstack-go, which scopes a pane's CSS when it serves it, serves `tel:` and returns the served tree from the check.

#### [2.16.0] - 2026-12-24

### Added

- Domains: Advanced has a Domains section for the site's main admin, on a production install. It shows the site's domain, each redirect domain with whether it points at the server or is behind a proxy and whether it redirects, and the certificate's last day, with a warning when 14 days or less are left (`DomainsSection.tsx`)
- Manage domains: a wizard that adds and removes redirect domains. For each new name it shows the DNS records to create where the name's DNS is kept, each with a Copy button and whether it was found: the address records, the optional `www` and `*`, and the one `_acme-challenge` `CNAME` a name needs when the server does not manage its DNS. Next stays off until every new name is ready. Then a confirmation in plain words, the work as it happens (phase, clock, the last lines of the log) and how it ended. Nothing changes before Apply, and the window can be closed while the work goes on (`DomainsWizard.tsx`)
- Change the site's domain: a redirect domain that is in the certificate and points at the server has "Make this the site's domain". Its own confirmation lists what changes (the old domain becomes a redirect domain, the site is built again, everyone is signed out, what outside the server still names the old domain) and asks for the name to be typed. A name behind a proxy says so in place of the action. When the page stops hearing from the server at the switch it says where the site went
- on a multi-tenant install every tenant's main admin has the Domains section for their own tenant, and sees nothing of the site's or of another tenant's. A tenant's first address, `<tenant>.<the site's domain>`, stays a redirect domain once the tenant has a domain of its own, and cannot be removed
- Setup Progress has one more step when a domain was named in the order: "You asked for `<name>`. Point it at your site.", after Describe Home Page, and "`<name>` is ready. Make it your site's address." once it redirects. The button opens Advanced with `?domains`, where the wizard opens at once with the name in the list or on its promote step. The Domains section offers the same, with "I don't want it". For a site with no such domain the list and its count are as before
- `utils/goBackend.ts`: `goBackendUrl()` for code that runs in the browser (the address the page was given, else the compiled one), and `goBackendForBrowser(Astro)` for a page's server part. On a multi-tenant install a page served under a tenant's own domain is given that domain with the Go port, so the tenant's session cookie reaches the Go server
- `utils/domainNames.ts` holds what the wizard works out by itself (the name rules, a name's DNS card, a change in words, what a job is doing, whether a name can be promoted), as plain functions with tests

### Changed

- everything that runs in the browser reads the Go server's address through `goBackendUrl()`: seventeen components, `extendFetch.ts`, `utils/api.ts`, `utils/api/brandConfig.ts`, `utils/api/codewordReset.ts` and `utils/compositor/creativeIngest.ts` read `import.meta.env.PUBLIC_GO_BACKEND` directly. A test fails when a file under `components/` reads it again
- `Layout.astro`, `Header.astro` and the sign-in, forgot-password, reset-password and maintenance pages hand the browser the Go server's address for the host the page was served under. On a single-tenant site, and under the install's own domain, that is the compiled address as before

Needs the matching tractstack-go, which has `/api/v1/domains`, `t8k-domains.sh` and the Go server's certificate by name. Against an older tractstack-go the Domains section is not shown.

#### [2.15.0] - 2026-12-24

### Added

- a Claude key: Advanced > API Integrations has a "Claude (designs and copy)" section. With a key, designs and copy are written through the site owner's own Claude account; without one they go through AssemblyAI as before. The key is checked with Claude when it is saved, "Remove key" clears it, and a line says which service writes designs and copy. Transcription still needs the AssemblyAI key
- `HAS_LLM` in the brand config says designs and copy can be written (either key). `HAS_AAI` keeps meaning the AssemblyAI key, which transcription needs. The three "Design with AI" cards, Re-Color, Re-Style and "Write it again" read `HAS_LLM`; Re-Color and Re-Style are now hidden with no key
- what was changed in a reply: the standard parser and the creative ingest return a report of what they repaired and what was lost (`ingestReport.ts`). Loose text is put in a paragraph, a class the model prefixed inside a shell's tablet or desktop string is read once, `header`, `nav`, `main` and `footer` become `div` and `h1` becomes `h2` in a creative pane. Anything lost is listed before the pane is used: above the preview for Creative Design and Refine, on a "The pane is ready, with these changes:" screen for standard panes, Re-Color and library copy, and with "Create anyway" and "Keep editing" for pasted HTML
- a second try: when a reply has faults the model could have avoided, it is asked once more with the list of them and the better reply is kept. Never a third call
- creative ingest puts right two more things with nothing lost on screen: text outside a heading, paragraph or list item is put into a paragraph (a `p` with the class `inline` where it shares a line), so the editor can reach it; a paragraph that holds a link, button or image becomes a div with its words in inline paragraphs beside the link, so the link can be set. A link inside a heading or list item is still reported
- a creative pane keeps an inline `svg` icon made of `path` elements: the tree stores `viewBox`, `xmlns` and `preserveAspectRatio` on the svg and `d` and `fill` on a path (what the page's sanitizer keeps), and stroke attributes become classes. It was stored without its drawing before
- Re-Style keeps a creative pane's own CSS: what Tailwind classes cannot express (keyframes, a pseudo-element, a selector that reaches another element) comes back in a style block and is stored as the pane's CSS, and the pane's CSS before and after is compared (`cssCarry.ts`): an animation, pseudo-element, condition or reaching rule that went missing gets the second try and is listed if still missing. It was dropped before
- every generated result is reviewed before it is used, in one way: Standard Layout, Two-Column Grid, Design Library copy, Creative Design, Re-Style and Re-Color each show the result with Cancel, Back to the prompt (the form, with what was entered) and Accept (`PaneReview.tsx`). A standard pane is shown as a picture; Re-Color shows the pane's own copy in the new design and changes nothing until Apply design. Before, only creative panes were reviewed and a standard pane was inserted at once
- the + between panes opens one menu of compact tiles, on one level: Standard Layout, Two-Column Grid, Creative Design, Design Library, Paste HTML, Code Hook, Visual Break and Re-use Pane, with Blank Slate under them. It was a row of text chips, one of which (Design New) opened a second menu of cards. Inside a tile's own screen, "All options" returns to the tiles
- Code Hook has a screen of its own in the same frame as the other ways to add a pane: a header line, a search box, every hook as a tile with the chosen one marked, and a button that is always in the same place. It was one thin row with a dropdown, and choosing a hook moved the page
- Paste HTML is a tile of its own, offered with or without a key. It was a small link at the foot of Creative Design, so a site with no key could not reach it
- a design whose default text colour is plainly hard to read against what is behind it (a contrast under 3 to 1) is reported and gets the second try
- the AssemblyAI gateway is asked for `claude-sonnet-5-5` at low reasoning effort (it was `claude-sonnet-4-6`); needs the matching tractstack-go
- the prompt rules say what to do when a brief asks for what a pane cannot hold (the nearest thing that works, never an imitation such as a form drawn from paragraphs, never a word to the visitor about the limit), and that a `tel:` link is not served
- a check before a creative pane is used: the backend serves the tree through its real sanitizer and says what will be removed or out of the editor's reach (`POST /api/v1/fragments/ast-check`)
- Page SEO: "Write from this page" writes the page description (at most 155 characters, with a counter and Undo) and suggests up to five tags from the page's own text, with the model instructed as an SEO and SEM specialist
- Extend guide: a "Creative pane HTML" block for an agent that writes HTML to paste into a creative pane; the styling rule lists every restriction; codehooks and route views are told to start at `h2`
- `pnpm test` (vitest, jsdom) runs tests of the parser, the creative ingest, the prompts and the guide. `pnpm eval` runs the measurement of the prompts against real, paid calls; it is not part of `pnpm test`

### Changed

- text calls go to `POST /api/v1/llm/generate` with `system` and `user` as two messages; `/api/v1/aai/aai` is gone. No model name and no temperature are sent from the browser. JSON replies (the design shell, pane titles, page description) are held to a schema
- a reply cut off at the length limit, or declined by the model, is an error and is never used. Failures show plain messages (a rejected key, no credit, a busy service, a timeout) in place of the service's raw error
- prompts: the rules of each pane type are a shared text sent as the system message (`rules.standard`, `rules.container`, `rules.shell`, `rules.creative` in `prompts.json`); a prompt's request no longer carries rules. "Advanced: Edit Full Prompt" edits the request; the rules are always sent and can be read under it. Every example in a prompt passes the parser with nothing lost, and tests keep it so
- copy written into a design-library entry or by a page recipe carries no classes on headings, paragraphs and lists: the design is the container. A `span` and a `button` keep theirs
- a pane's background colour from a model is used only when it is a colour; anything else becomes white and is reported
- Refine: an image that keeps its place in the pane keeps its uploaded file, artpack image or unsaved upload
- placeholders in prompts are filled without reading `$&` or `$1` in the user's text as patterns
- a new page recipe names no model and no temperature: the site's text service uses its default model
- the two-column design shell is now accepted by Claude: every screen size is required in each layer of the shell schema (an empty string where nothing changes), which keeps the schema under Claude's limit of optional fields
- the pane CSS compile behind `POST /api/css` is a function of its own (`utils/creativeCss.ts`), unchanged in what it does

Needs the matching tractstack-go, which has the new routes, the Claude key and the vendor choice.

### Removed

- pasting a pane as JSON (`AddPanePanel_paste.tsx`, the Paste Pane chip) and the development-only button that copied a pane's JSON to the clipboard (`copyPaneToClipboard`)
- ten unused imports and constants the compiler reports with `--noUnusedLocals`
- the Shell JSON direct inject in the Standard Layout and Two-Column forms (`DirectInjectStep.tsx`): it took a model's raw design JSON, showed no warnings, and is not needed now that every generation is checked and reviewed

### Fixed

- a palette colour picked by name was one shade too light: `cyan-600` gave the hex of cyan-500, for every shade from 100 to 900, and a hex was named one shade too dark (`tailwindToHex`, `hexToTailwind`). Colours already stored are stored as they were; a colour picked from now on is the one its name says
- the Re-Color, Re-Style and Restyle-from-library modals were mounted once for every pane on the page, one over the other. Only the pane being restyled mounts one now

#### [2.14.0] - 2026-12-21

### Added

- `create-tractstack` creates the project: run in an empty folder, it writes a new Astro project there with the Astro version this release names, and installs `astro-tractstack` into it. No `create astro` step is needed first. In an Astro project it works as before; in any other folder that is not empty it stops
- `create-tractstack --yes` (or `-y`) asks nothing: every setting comes from `.env` and the options. `.env` must hold `PUBLIC_GO_BACKEND`, `PRIVATE_GO_BACKEND_PATH` and `PUBLIC_ENABLE_MULTI_TENANT` (or pass `--multi-tenant`), and `PUBLIC_TENANTID` when multi-tenant is on
- `create-tractstack --no-build` leaves the first build to the caller
- `create-tractstack --package <spec>` installs `astro-tractstack` into a new project from that spec (a packed file, for one) and not from the release the command came from. `--package` with no value is refused
- setup code: the first-run form (`/storykeep/init`) has a Setup Code field. A production install prints the code at its end and keeps it as `SETUP_CODE` in the backend's `.env`; the backend accepts it once. Leave it empty on a development copy. The code is masked in the form's debug log
- `env.example` names `PRIVATE_GO_BACKEND_PATH`

### Changed

- site id rule: a site id is 3 to 12 characters, lowercase letters and digits, with `-` only between the first and the last. `-ab` and `ab-` are no longer taken for a site id in a host name
- a new pnpm project allows esbuild's build script (`allowBuilds` in `pnpm-workspace.yaml`): pnpm 12 ends an install with an error when a dependency's build script is neither allowed nor refused
- this package is developed with pnpm 12.30.1 (it was 9.15.4). Its pnpm settings moved from the `pnpm` field of `package.json` to `pnpm-workspace.yaml`, and `pnpm-lock.yaml` is left out of prettier

Needs the matching tractstack-go, whose production installer runs `create-tractstack --yes --no-build` and whose backend checks the setup code.

#### [2.13.0] - 2026-12-13

### Added

- structured data: every public page (home page, pages, context pages, the cart) carries a schema.org JSON-LD block describing the site (`WebSite`), the page (`WebPage`) and the organisation (`Organization`). It is built from what is already filled in: the page's title, description and social share image, and from Branding the Site URL, Open Graph Title, Author and Description, the Open Graph Logo (or the Logo) and the social links. Nothing is written until the Site URL is set, and the organisation is left out until an Open Graph Author or Title is set. No backend change is needed
- site language: Branding has a new field, Site Language, in Site Configuration. It takes one language tag (`en`, `fr`, `pt-BR`) and is written as the `lang` of every public page (pages, context pages, the cart, the 404, privacy, terms and maintenance pages) and decides `og:locale` (`fr-CA` gives `fr_CA`; a tag with no region gets its most likely one, so `en` gives `en_US`). The default is `en`, so a site that does not set it serves what it served before. An editor can change it. There is one language per site: no translation and no per-language addresses, and StoryKeep and the built-in privacy and terms text stay in English. Needs the matching tractstack-go, which stores and serves the setting (`SITE_LANG`); with an older backend every page stays `en`
- RSS feed: `/rss.xml` lists the site's pages that have a Page Description, newest change first (at most 50), with title, address, description, topics and change date; `/rss.xml?topic=a,b` keeps only pages with one of those topics. Every public page links to it (`<link rel="alternate" type="application/rss+xml">`), so browsers and feed readers find it from the site address. The feed is named after the Open Graph Title (else the Open Graph Author, else the site's host) and is in the Site Language. There is no feed and no link until the Site URL is set. A page's date is its last change, so editing a page moves it to the top. No backend change is needed
- redirects for moved pages: when a page's slug is changed and saved, the old address answers with a permanent redirect (301) to the new one. Moving a page again points the older addresses straight at the newest one, and moving a page back to an old slug drops that slug's redirect, so a visitor never follows more than one hop. A redirect is used only when no page has the address. Redirects can also be listed, added and removed through the backend (`/api/v1/admin/redirects`, for admins and editors); a redirect must point at a live page and cannot take the address of one, and both its old path and its target must be page slugs (lowercase letters, digits and hyphens), so a redirect never leads to another site. In StoryKeep they are under Manage Content, Redirects: the list of old paths and their target pages, a form to add one (Old path, Target page, Add Redirect) that shows why the backend refused it, and a delete button on each row. Needs the matching tractstack-go, which keeps the redirects; with an older backend a missing page shows the not-found page as before
- content export: the StoryKeep Advanced page has a Content Export section with a Download button (admins only) that downloads `content-export.zip`: one JSON file per content type (pages, panes, page text, menus, resources, beliefs, epinets, file records, redirects and the links between them) and the brand settings files `brand.json`, `knownResources.json` and `designLibrary.json`. Media files are not included, and neither are keys, `env.json`, users, leads, visitors or analytics. It is a record of the site, not a backup that can be loaded back: there is no import. If the export fails partway, the download reports a failure instead of saving a broken zip. Needs the matching tractstack-go (`GET /api/v1/config/export`); with an older backend the button reports that the download failed
- contact form: a new code hook, `contact-form`, shows a form with Name, Email and Message. Each message is emailed to the site's From Email (`ADMIN_EMAIL`) through Resend, from the same outbox as the other emails, with the visitor's address as its reply-to, so replying in the inbox answers the visitor; messages are not stored on the site. The editor offers the hook only while Resend is connected, and the pane shows nothing when it is not. One address can send 5 messages an hour (an IPv6 address counts together with the rest of its /64), and a site sends at most 20 contact messages an hour in all, so a flood cannot fill the inbox or use up the Resend quota; a name is at most 100 characters, an email 254 and a message 5,000. The email template, "Contact Message", can be edited under Emails. A message whose email fails for good is lost. Needs the matching tractstack-go (`POST /api/v1/contact`); with an older backend the form reports that the message could not be sent

### Changed

- production installer (`t8k-install.sh`, shipped with tractstack-go): a first production install on a server no longer stops with "log: command not found" while adding `www-data` to the `t8k` group, and that step now runs `usermod` with `sudo` like the installer's other system changes; an install with no Cloudflare secrets file no longer stops right after "SSL issuance will use manual challenge"; it goes on to the certificate step, which offers the manual DNS challenge as intended. Nothing changes for sites already installed
- unknown pages answer 404: an address with no page behind it now gets the not-found page ("404 - Page Not Found", in the site's language setting) with status 404, in one response and at the address that was asked for. Before, it was redirected to `/404` and from there to the home page, which answered 200, so search engines and link checkers never saw a missing page. The same page now shows for an unknown context page (before: a blank page), for `/404` itself and for a site with no home page. A missing image, stylesheet, script or font still gets an empty 404. No backend change is needed
- footer credit: the line under every public page now reads "Pressed with Tract Stack." instead of "This website has been pressed using Tract Stack. The agentic web press by At Risk Media"; the At Risk Media link is gone. No backend change is needed
- README: slimmed to the name and label, install, the three repositories and their licences, with links to the docs, hosting and At Risk Media; the manifesto, tech stack and roadmap are gone. The package description reads "Astro integration for Tract Stack, the agentic web press."
- creative (HTML) sections: `role` and `aria-*` attributes written in a section's HTML are stored and reach the public page, an image's `alt` is kept whatever punctuation it holds, an image's `srcset` is served when every address in it is relative or http(s), and `rel="nofollow"` is no longer added to plain links to the site's own pages (a path such as `/about`, a page slug, `#` or `?` links, `mailto:` and `tel:`), so search engines can follow them; every other link keeps it. Script, event handlers, `javascript:` addresses and hand-written `hx-*` attributes are removed as before

Needs the matching tractstack-go, which serves these attributes. A section made before this release was stored without its `role` and `aria-*` attributes; they are there only once the section is made again from its HTML.

#### [2.12.0] - 2026-12-12

### Changed

- htmx 2.0.7 is replaced by htmx 4.0.2 on the public pages. Belief clicks, link clicks, the Go Back button and pane refreshes send the same requests as before
- the layout sets htmx 4 through an `htmx-config` meta tag: requests may go to the backend on another origin, htmx leaves the browser history to Astro's router, and an error response from the backend is not put into the page, as before
- the page's htmx listeners are attached once per document and use the htmx 4 event names (`htmx:config:request`, `htmx:before:request`) and request context
- a click made while the connection is lost still restores the connection first; it now waits inside the request itself, since htmx 4 only raises `htmx:confirm` for an element with `hx-confirm`
- htmx 4 gives up on a request after 60 seconds (htmx 2 had no limit); the default is kept

Needs a tractstack-go that allows the `hx-source` and `hx-request-type` request headers (the same release). Update the backend first: an older backend refuses every htmx request from this version, while the new backend still serves sites on htmx 2.

#### [2.11.0] - 2026-12-12

### Added

- striping: a page can be striped with two colours from its settings panel. Sections take the colours in turn and visual breaks take theirs from the sections around them, worked out when the page is shown, in the editor and on the public page; nothing is written into a section. A section with its own colour keeps it, "Reset pane colours" clears them (sections that are also on another page are listed and left out unless ticked), and sections whose text may be hard to read on their colour are listed
- page meta: page-level values are stored by key in a new storyfragment_meta table, created at start; a save sends only the keys that changed
- Update page: a page made from a video's moments keeps a record of what it was made from, so the wizard can be opened on it again from the Transcripts area to write a moment added since, redo a section, or remove the section of a deleted moment. Only those sections change; the rest of the page, hand edits included, stays as it is
- video page: a moment that lacks a selection the recipe names is no longer left out of the page; it is written from the rest of what was said in it
- video page: the wizard opens by asking how the page is written: everything at once, straight to the review, or section by section with each prompt open to change (advanced). Any section can still be redone from the review
- the wizard says when the transcript changed since a section was written, and after a refresh does not bring back copy written before such a change
- page recipes have two stripe colours; a page made from the recipe is striped with them
- in the editor, a section that was written from a moment has "Rewrite from the moment" (the page as it is beside the new copy, one undo step) and "Open in transcript"; a mark shows when the transcript changed since it was written
- the Transcripts page opens a video's transcript at a moment from `?video=` and `?moment=`
- Recover transcripts: a tab in the Transcripts area lists the transcripts AssemblyAI already holds for the account, each matched to the video in the Bunny library it was made from (by the video's own file, otherwise by length, with its date and opening words to check by eye). Recovering one imports the video if needed and stores the transcript; nothing is sent for transcription. A transcript that matches several videos is picked by hand
- Transcribe brings in the transcript AssemblyAI already holds when one matches the video and no other; the button then reads "Import transcript", and the Library tab marks such videos "Transcript at AssemblyAI"

### Changed

- a moments block of a page recipe has one design. An alternate design in an older recipe is no longer used and shows as a warning; breaks need the recipe's two stripe colours
- the page is linked to its video by the page save itself; the separate link step, with "Try again" and "Open the page anyway", is gone
- contrast calculation moved to a shared helper

### Fixed

- the page settings panel applied a background colour to the copy of the page it took when it opened, which could put back an older list of sections
- a session cookie the backend refuses (one left by another site on the same host, or from before a secret changed) sent the browser round and round between StoryKeep and the sign-in page until cookies were cleared; a refused session now opens the sign-in form

Needs a tractstack-go with page meta, the recipe input hashes and the page-save video link (the same release).

#### [2.10.0] - 2026-12-11

### Changed

- dependencies updated to current releases: astro 7.5, @astrojs/react 7 (Oxc for JSX and Fast Refresh), @astrojs/node 11.2, React 19.3, @nanostores/react 2, nanostores 1.5, @ark-ui/react 5.40, TypeScript 7, @types/node 26, recharts 3.11, postcss 8.5.35 and others
- the package accepts @astrojs/react 6 or 7
- requires Node.js 22.23.4 or later, the minimum astro and @astrojs/react already require

### Removed

- react-arborist, path-to-regexp and player.js from the installed dependencies; nothing imports them (the Bunny player script loads from its CDN)

### Fixed

- type check failed with @types/react 19.3, which now knows the webkitdirectory attribute in Extend's folder upload

#### [2.9.3] - 2026-12-11

### Changed

- the footer credit now reads "The agentic web press by At Risk Media"

### Fixed

- the Create a Menu step of the StoryKeep setup wizard linked to /storykeep/content, which the package no longer ships; it now opens /storykeep/manage
- saving custom.css in Extend from a tab opened before a brand colour save (or another admin's save) silently put the old brand colours back; the save now sends the hash of the file it loaded, and if the file has changed since, Extend offers to reload it instead of overwriting. Needs a tractstack-go with the matching custom.css hash check; an older backend ignores the hash and saves as before
- on a dev server the dashboard's Site Build card asked for the last Extend rebuild, which only a production install can answer, and logged a 404 in the console; it no longer asks in dev

#### [2.9.2] - 2026-12-11

### Fixed

- the Paragraph button in the editor's insert menu showed a broken icon on sites without the old icons/text.svg; it now uses icons/p.svg

#### [2.9.1] - 2026-12-08

### Removed

- sandbox launcher example: the get-crafting codehook, SandboxLauncher and SandboxRegisterForm
- the sandbox gate on the codehook picker in the Add Pane panel

#### [2.9.0] - 2026-12-05

### Fixed

- full codebase audit and fixes

#### [2.8.1] - 2026-12-03

### Added

- YouTube integration: connect a channel with Google from Advanced Settings; YouTube dashboard at /storykeep/youtube to look up, import and manage videos and playlists
- YouTube codehooks: single video, video grid, latest video, playlist and live stream
- imported YouTube videos and playlists stored as resource nodes; their YouTube fields are read-only on the resource form
- YouTube widget in the editor picks from imported videos
- YouTube statement on /privacy and /terms while a channel is stored
- Features (capabilities) panel in Advanced Settings to switch Store, Bookings and YouTube on or off
- server-side feature flags; codehooks and the cart only show when their feature is on
- Bookings dashboard at /storykeep/bookings, with booking funnel and paid bookings alert

### Changed

- Shopify components, /cart and /cart/reset moved from custom into core
- cart follows the Store and Bookings features instead of HAS_SHOPIFY
- Videos dashboard renamed Transcripts (/storykeep/transcripts)
- reworked API config section in Advanced Settings

### Removed

- PUBLIC_ENABLE_BUNNY and the Bunny prompt in create-tractstack
- ShopifyCheckout component

#### [2.8.0] - 2026-11-30

### Added

- Bunny integration: Bunny API config in Advanced Settings, video library table, video upload and import
- Videos dashboard at /storykeep/videos
- transcripts: transcribe a Bunny video, transcript workspace with player, moments and toolbar
- page recipes: recipe builder with design picker, section panels and test run
- video page wizard assembles a page from a video, its transcript and a recipe
- enhanced Bunny video select in the editor widget; pick a video chapter in the bunnyMoment time selector
- shared button styles, span types and break colours constants

### Changed

- build formats generated .d.ts files with prettier
- tus-js-client and @tanstack/react-virtual added as dependencies

### Removed

- deprecated bunny-video codehook (BunnyVideoSetup, BunnyVideoWrapper, BunnyVideoHero)
- @calcom/embed-react dependency

#### [2.7.0] - 2026-11-23

### Added

- site user management in Advanced Settings (create, edit and remove admins and editors)
- account page at /storykeep/account (display name, email, change password, delete account)
- forgot password and reset password pages
- login by username and password

### Fixed

- login forwards every Set-Cookie header from the backend

#### [2.6.0] - 2026-11-14

### Added

- Extend at /storykeep/extend: file tree and code editor for a site's custom code, asset uploads, custom.css editor, publish bar and rebuild
- Extend guide with agent prompts for each building block
- file and site backup and restore in Extend
- editors can access Extend
- /custom/[...slug] serves custom files
- build stamp and /api/extend/stamp
- modal action: open a codehook or a URL in a fullscreen iframe
- ActionBuilderField form component
- RESOURCE_TTL_MS in customHelpers for site-owned resource cache TTL

### Changed

- reworked resource loading and caching (lib/resources, resources store)
- custom, media and codehooks are now reserved slugs
- create-tractstack tsconfig includes astro.d.ts

### Removed

- CustomRoutes.astro and the example collections route (/collections/[param1]); collection routes are now created in Extend

### Fixed

- videos reload and autoplay after a view transition

#### [2.5.0] - 2026-7-11

### Changed

- Upgraded astro and all packages

#### [2.4.1] - 2026-6-24

### Changed

- UX improvements for shopify

### Added

- /cart/reset path for debug

#### [2.4.0] - 2026-6-21

### Changed

- decoupled CodeHooks

#### [2.3.5] - 2026-6-12

### Changed

- decoupled customHelpers

#### [2.3.4] - 2026-5-09

### Fixed

- internationalized date dep
- fixed re-use pane glitch (was not adding to StoryFragment.PaneIds)
- fixed glitch with create new context page
- fixed glitch with create create pane on context page
- fixed glitch on /context/[...slug].astro
- fixed context page close button to show home when no history
- editable icons on creative pane
- service-bound shopify products
- tenant-scoped emails
- logout domain cookie on sites using subdomain

### Added

- product sales dashboards
- local pick-up products listed in booking emails

#### [2.3.3] - 2026-5-03

### Added

- Google calendar integration

#### [2.3.2] - 2026-4-12

### Added

- Default config on ShopifyServiceList and ShopifyProductGrid
- AdminEmail field on BrandConfig
- Email templates

### Fixed

- tenantId resolution glitch
- cart nanostore logic
- cleaned up tailwind misuse
- horizontal scroll on menu
- mobile menu
- allow delete of creative pane
- shopify max booking length enforcement

### Updated

- small fixes on shopify UI/UX
- bulk resource ingest example scoped to categorySlug type

#### [2.3.1] - 2026-4-11

### Added

- enhanced shopify integration, removed cal.com integration, built native calendar booking system

#### [2.3.0] - 2026-2-10

### Added

- shopify and cal.com booking integration

#### [2.2.10] - 2026-1-31

### Fixed

- isDirty on add template pane

#### [2.2.9] - 2026-1-16

### Fixed

- on delete pane properly update storyfragment

#### [2.2.8] - 2026-1-16

### Added

- delete and reorder panes

#### [2.2.7] - 2026-1-16

### Added

- drag n' drop !!
- delete / re-order panes

#### [2.2.6] - 2026-1-15

### Updated

- used active SSE connections as proxy for active visitors

#### [2.2.5] - 2026-1-15

### Added

- site health metrics

#### [2.2.4] - 2026-1-13

### Fixed

- logout cookie alignment

#### [2.2.3] - 2026-1-13

### Fixed

- major overhaul on undo stack

#### [2.2.2] - 2026-1-12

### Fixed

- clean-up on html sent to ai restyle
- Ensure sandbox mode works for gen AI

#### [2.2.1] - 2026-1-12

### Updated

- Adjusted token allowance

#### [2.2.0] - 2026-1-11

### Added

- Creative HTML AST panes

### Updated

- Major upgrade on editor UI/UX

#### [2.1.3] - 2025-12-23

### Fixed

- pass paneId to code hook

#### [2.1.2] - 2025-12-18

### Fixed

- sandbox api requires no auto profile

#### [2.1.1] - 2025-12-18

### Fixed

- better fortify sandbox aai with secret token

#### [2.1.0] - 2025-12-17

### Updated

- updated packages / README

#### [2.0.47] - 2025-12-17

### Added

- sandbox as target in actionLisp links

#### [2.0.46] - 2025-12-17

### Fixed

- sandbox

#### [2.0.45] - 2025-12-16

### Added

- restyle colour

#### [2.0.44] - 2025-12-16

### Fixed

- 2-col AI gen with markdown provided
- consolidated the AI gen UI
- Restyle Pane modal

#### [2.0.43] - 2025-12-02

### Fixed

- Init redirect hardening

#### [2.0.42] - 2025-11-26

### Added

- Suitcase packing/unpacking for new tenant

#### [2.0.41] - 2025-11-25

### Fixed

- Panes Preview generator

#### [2.0.40] - 2025-11-25

### Fixed

- middleware tenant id detect take 2

#### [2.0.39] - 2025-11-25

### Fixed

- middleware tenant id detect

#### [2.0.38] - 2025-11-24

### Fixed

- proper use of cookies to backend tractstack-go take 2

#### [2.0.37] - 2025-11-24

### Fixed

- proper use of cookies to backend tractstack-go

#### [2.0.36] - 2025-11-23

### Fixed

- middleware tenant detection

#### [2.0.35] - 2025-11-20

### Added

- proper storykeep/init.astro workflow for instance

#### [2.0.34] - 2025-11-20

### Fixed

- fully removed old multi-tenant reg

#### [2.0.33] - 2025-11-17

### Added

- wired up new SaaS payment gateway

#### [2.0.32] - 2025-11-16

### Removed

- multi-tenant sandbox registration

#### [2.0.31] - 2025-11-15

### Added

- allow BgNode (background image) on storage panes
- redirect path on re-auth

### Fixed

- background image on eraser and designLibrary mode

#### [2.0.30] - 2025-11-15

### Added

- upgrades on design library + gen ai designs

#### [2.0.29] - 2025-11-14

### Fixed

- sandbox profile check

#### [2.0.28] - 2025-11-12

### Updated

- default button styles
- default span styles

#### [2.0.27] - 2025-11-12

### Added

- word carousel

#### [2.0.26] - 2025-11-12

### Fixed

- add gridCss to tailwind whitelist (for real this time)

#### [2.0.25] - 2025-11-12

### Fixed

- add gridCss to tailwind whitelist

#### [2.0.24] - 2025-11-11

### Fixed

- css injection was leaking outline
- ViewportComboBox was glitching on prod; converted to controlled
- UI improvements on settings panel

#### [2.0.23] - 2025-11-11

### Fixed

- button payload persistence through edits

#### [2.0.22] - 2025-11-11

### Fixed

- tailwind reduce fn for xs breakpoint

#### [2.0.21] - 2025-11-11

### Added

- we got Grid Layout!! (fixing 2.0.20)

#### [2.0.20] - 2025-11-11

### Added

- we got Grid Layout!!

#### [2.0.19] - 2025-11-08

### Added

- rough-in for GridLayoutNode AI gen workflow

### Fixed

- data schema on AI gen workflow

#### [2.0.18] - 2025-11-04

### Added

- GridLayoutNode

#### [2.0.17] - 2025-11-03

### Fixed

- Save to Design Library
- Direct inject mode for gen AI

#### [2.0.16] - 2025-11-02

### Added

- instant sandbox!

#### [2.0.15] - 2025-11-01

### Added

- create new pane using designs or AI mix

#### [2.0.14] - 2025-10-30

### Added

- design library and live redesign !!

#### [2.0.13] - 2025-10-29

### Fixed

- major tune-up on gen AI pipeline

#### [2.0.12] - 2025-10-25

### Added

- generate with AI on panes

#### [2.0.11] - 2025-10-25

### Fixed

- sitemap fixed

#### [2.0.10] - 2025-10-24

### Added

- custom styling major enhancement

#### [2.0.9] - 2025-10-19

### Added

- ability to un-strong or em

#### [2.0.8] - 2025-10-19

### Fixed

- bunny video integration in editor

#### [2.0.7] - 2025-10-18

### Fixed

- bunny video integration via actionLisp

#### [2.0.6] - 2025-10-18

### Added

- custom HeaderWidget rough-in with resource fetching

#### [2.0.5] - 2025-10-14

### Fixed

- passing storyfragment description
- layout observers in edit.astro re-run on view transition

#### [2.0.4] - 2025-10-14

### Added

- open mode interactive disclosure

#### [2.0.3] - 2025-10-14

### Added

- horizontal scroll and min width on mobile epinet

### Fixed

- ability to edit known resources

## [2.0.2] - 2025-10-14

### Added

- belief gates exposed UI on epinets

### [2.0.1] - 2025-10-13

### Changed

- visual tune-up on epinet

### [2.0.0] - 2025-10-10

### Changed

- released 2.0.0 under MIT license

### [2.0.0-rc.71] - 2025-10-09

### Updated

- internationalized lib

### [2.0.0-rc.70] - 2025-10-08

### Added

- ProductGrid and ProductCard codehooks

### [2.0.0-rc.69] - 2025-10-07

### Added

- image fields now available on resources

### Fixed

- various UI fixes on ListContentSetup

### [2.0.0-rc.68] - 2025-10-07

### Changed

- MIT license on this repo

### [2.0.0-rc.67] - 2025-10-06

### Fixed

- epinet codehook route was missed prop for table view
- save modal has dashboard option
- toggle now self-aware! (was broken for tf before)
- ensure pending analytics events fire on page nav

### [2.0.0-rc.66] - 2025-10-06

### Fixed

- mostly UI/UX fixes in interactive disclosure
- min-w-xs on SettingsPanel; extra bottom margin in edit (avoid overlapping on small screens)

### [2.0.0-rc.65] - 2025-10-06

### Fixed

- major overhaul on HTMX + sse backend handshake

### [2.0.0-rc.64] - 2025-10-05

### Added

- proper quoting on actionLisp identifyAs

### [2.0.0-rc.63] - 2025-10-04

### Added

- major improvements on interactiveDisclosure

-### [2.0.0-rc.62] - 2025-10-04

### Added

- bootstrap icons
- interactive disclosure! (not in backend yet)
- full rebuild on actionLisp to allow declare and identifyAs actions
- button payloads on Menu too

### [2.0.0-rc.61] - 2025-10-02

### Fixed

- cleaned-up ToolMode UX
- code hook container display of variables
- escape in storykeep to return to edit mode; resets UX now

### [2.0.0-rc.60] - 2025-10-01

### Fixed

- template designs

### [2.0.0-rc.59] - 2025-10-01

### Fixed

- inner scroll in artpack config

### [2.0.0-rc.58] - 2025-09-30

### Fixed

- pane id in html for deep link (storyfragmentPane actionLisp)
- ensure tailwindToHex on visual breaks
- flipped property on visual breaks for correct colour matching
- added overflow-hidden in layout
- bgColour on ListContent and FeaturedArticle
- better loading animation

### [2.0.0-rc.57] - 2025-09-29

### Changed

- tightened up styles on codehooks

### [2.0.0-rc.56] - 2025-09-29

### Added

- no results indicator on search-widget

### Changed

- initial css

### [2.0.0-rc.55] - 2025-09-28

### Added

- featured article and search widget code hooks

### [2.0.0-rc.54] - 2025-09-27

### Added

- proper bunny video UI in editor

### [2.0.0-rc.53] - 2025-09-27

### Added

- full bunny player w/ chapters as inline widget

### [2.0.0-rc.52] - 2025-09-26

### Fixed

- incorrect css on footer

### [2.0.0-rc.51] - 2025-09-26

### Added

- proper 404

### [2.0.0-rc.50] - 2025-09-25

### Added

- Bunny video!

### [2.0.0-rc.49] - 2025-09-25

### Added

- unset + magic paths on code hooks

### [2.0.0-rc.48] - 2025-09-22

### Changed

- beautifying the search + discovery

### [2.0.0-rc.47] - 2025-09-22

### Fixed

- mobile responsive issue with autocomplete
- corrected debounce + throttling logic on search

### [2.0.0-rc.46] - 2025-09-22

### Added

- quality of life UI fixes for search

### [2.0.0-rc.45] - 2025-09-22

### Added

- full-text-search with discovery!!

### [2.0.0-rc.44] - 2025-09-20

### Changed

- made search modal and results really pretty + good UX

### [2.0.0-rc.43] - 2025-09-20

### Fixed

- eek! absolute paths on og meta

### [2.0.0-rc.42] - 2025-09-20

### Fixed

- og image in storyData for per page custom og

### [2.0.0-rc.41] - 2025-09-20

### Fixed

- more tune-up on search mobile responsiveness

### [2.0.0-rc.40] - 2025-09-20

### Fixed

- tune-up on search

### [2.0.0-rc.39] - 2025-09-20

### Added

- initSearch helper added

### [2.0.0-rc.38] - 2025-09-19

### Added

- Search results order + some style updates

### [2.0.0-rc.37] - 2025-09-19

### Added

- We got power search!

### [2.0.0-rc.36] - 2025-09-19

### Fixed

- Consistent visual effect across storykeep dashboards

### [2.0.0-rc.35] - 2025-09-19

### Changed

- Better visual effect on storykeep dashboard

### [2.0.0-rc.34] - 2025-09-18

### Fixed

- Improvements on pane slug+title with auto gen in backend; batch panes endpoint added

### [2.0.0-rc.33] - 2025-09-18

### Fixed

- Lot more UX improvements in edit workflow and pretty storykeep dashboard visual

### [2.0.0-rc.32] - 2025-09-18

### Fixed

- Lots of UX improvements in edit workflow

### [2.0.0-rc.31] - 2025-09-17

### Fixed

- EpinetTableView data access

### [2.0.0-rc.30] - 2025-09-16

### Fixed

- StoryFragmentTable delete method

### [2.0.0-rc.29] - 2025-09-16

### Fixed

- Removed caching on internal api route for orphan analysis

### [2.0.0-rc.28] - 2025-09-16

### Fixed

- Proper orphan analysis fetching

### [2.0.0-rc.27] - 2025-09-16

### Fixed

- Safer analytics fetch; avoid flooding

### [2.0.0-rc.26] - 2025-09-15

### Added

- Set/change homepage slug when editing storyfragment

### Fixed

- Various UX quality-of-life improvements

### [2.0.0-rc.25] - 2025-09-15

### Fixed

- Tailwind CSS generation pipeline

### [2.0.0-rc.24] - 2025-09-13

### Changed

- HTMX now bundle in

### [2.0.0-rc.23] - 2025-09-13

### Changed

- PUBLIC_ENABLE_BUNNY env variable added to conditionally load the playerjs

### [2.0.0-rc.22] - 2025-09-12

### Fixed

- pass proper codehook options via storyData

### [2.0.0-rc.21] - 2025-09-10

### Fixed

- proper display for code hook params

### Changed

- Cleaned-up collections, code hooks, + custom routes examples

### [2.0.0-rc.20] - 2025-09-10

### Changed

- Wired page loading indicator to all page loads!

### [2.0.0-rc.19] - 2025-09-10

### Fixed

- correct typing on resourcesPayload
- enableMultiTenant handling
- proper inject of prettier and gitignore

### [2.0.0-rc.18] - 2025-09-10

### Fixed

- Correctly use available codehooks (do not hardcode defaults)

### Changed

- Copy .prettierignore into host on install

### [2.0.0-rc.17] - 2025-09-09

### Fixed

- wired up cache bursting on css
- tidy up on custom codehooks
- Configure Code Hook button now works regardless of tool mode
- pass resourcesPayload from backend

### [2.0.0-rc.16] - 2025-09-09

### Fixed

- Small layout glitch in edit.astro
- Another layout glitch on Add Panel

### Changed

- Always generate tailwind on save

### [2.0.0-rc.15] - 2025-09-09

### Fixed

- Edit link now requires auth
- Clear session and cookies on init

### Changed

- Analytics panel condensed view on mobile

### [2.0.0-rc.14] - 2025-09-09

### Fixed

- Fixed sysop panel for real

### Fixed

- Fixed dropdown positioning and overflow issues in ViewportComboBox component
- Improved time validation logic in EpinetDurationSelector (changed `<=` to `<` for end time comparison)
- Added proper overflow handling for dashboard analytics sections
- Enhanced class extraction algorithm in nodes store to include all descendant nodes when traversing dirty node trees
- Added viewport change notifications to trigger coordinated re-renders

### Added

- Added `useDropdownDirection` utility for intelligent dropdown positioning
- Added responsive padding classes for consistent mobile/desktop layouts across StoryKeep pages
- Added max-width constraints and proper container sizing for better content layout

### Changed

- Improved code formatting and consistency across template literals in multiple components
- Enhanced sticky bottom bar styling with better conditional class formatting
- Updated all StoryKeep pages to use consistent responsive padding (`p-3.5 md:p-8`)
- Refactored getDirtyNodesClassData method to properly traverse node hierarchies for class extraction

### [2.0.0-rc.12] - 2025-09-08

### Fixed

- updated packages

### [2.0.0-rc.11] - 2025-09-08

### Fixed

- correct initial frontend.css; better tailwind output for gen
- removed unnecessary bottom padding on consumers of UnsavedChangesBar, except the RegistrationForm
- correct url for create menu in SiteWizard
- proper detection of createMenu mode
- made SiteWizard responsively use fullContentMap

### [2.0.0-rc.10] - 2025-09-08

### Fixed

- proper listener for sysop panel

### [2.0.0-rc.9] - 2025-09-07

### Fixed

- added proper bottom padding on RegistrationForm and all consumers of UnsavedChangesBar
- ensured correct usage of PUBLIC_ENABLE_MULTI_TENANT in create-tractstack

### [2.0.0-rc.8] - 2025-09-04

### Fixed

- Epinet visualization issues
- proper permissions

### [2.0.0-rc.7] - 2025-09-04

### Fixed

- mobile layout panel overlap

### Changed

- updated footer text
- added rounded to base designs

### [2.0.0-rc.6] - 2025-09-04

### Fixed

- loading indicator >90 race glitch
- sane install defaults
- correctly wired Add style panel
- quality of life + styles small touches

### [2.0.0-rc.5] - 2025-09-04

### Fixed

- bootstrapped proper brand assets + initial css

### [2.0.0-rc.4] - 2025-09-03

### Fixed

- multi-tenant detection during install

### Changed

- tidy up build script messages

### [2.0.0-rc.3] - 2025-09-02

### Fixed

- using `latest` tag

# [2.0.0-rc.2] - 2025-09-02

### Fixed

- Major tune-up to run off localhost via install script!

## [2.0.0-rc.1] - 2025-08-28

### Fixed

- Fixed authentication in `/api/tailwind` endpoint to properly forward user cookies instead of using hardcoded admin password, resolving CSS generation failures during save process
- Added year range on the Footer copyright

### Changed

- Don't ask tenant ID during init unless multi-tenant mode

## [2.0.0-rc.0] - 2025-08-27

### Changed

- Complete port of TractStack to Go backend architecture. All features from legacy version now available with thin client Astro frontend and Go backend integration.

[2.0.0-rc.1]: https://github.com/AtRiskMedia/astro-tractstack/releases/tag/v2.0.0-rc.1
[2.0.0-rc.0]: https://github.com/AtRiskMedia/astro-tractstack/releases/tag/v2.0.0-rc.0
