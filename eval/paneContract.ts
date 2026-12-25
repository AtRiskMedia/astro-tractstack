// What each kind of pane can hold, as the grader is told it. It is the same text
// whichever prompts are being measured, so it favours neither side: without it
// the grader marks a reply down for doing what the pane forces (an h2 where the
// brief said h1, the nearest palette colour where it gave a hex).

const STANDARD = `- Elements: h2, h3, h4, p, ul, ol, li, span, em, strong, a and button. There is no h1 (h2 is the highest heading), no div or section, and no img, svg, table, form, input, video or audio.
- Classes: a fixed subset of Tailwind. Colours come from the Tailwind palette only (text-green-700): a class cannot hold a hex colour or any other arbitrary value, and there is no opacity suffix (bg-white/10). Font weight is normal or bold only. The only screen sizes are md: and xl:; there is no sm:, lg: or 2xl:. hover: works on a button only. There is no divide-*, ring-inset or backdrop blur.
- The background colour of a design (bgColour) is a hex colour, so it can be exact.`;

const CREATIVE = `- Wrappers: section, div, article, aside and figure. header, nav, main and footer are not available; a div stands in for them. There is no h1 (h2 is the highest heading).
- Not available: form, input, textarea, select, label, video, iframe, picture, script and style.
- An inline svg icon may hold only path elements, with viewBox on the svg and d and fill on a path: no circle, rect, line, g or use. It is sized and coloured with classes.
- All of Tailwind works, including arbitrary values and hover:, but the only screen sizes are md: and xl:; there is no sm:, lg: or 2xl:.
- A link goes to a path on the site, an http or https address, a mailto: address, or tel: and a phone number the request gave, written with no spaces. A phone number the request did not give is a fault. A link whose destination the request did not give uses href="#", which the site owner sets later; that is correct, not a fault.`;

const CONTRACTS: Record<string, string> = {
  shell: STANDARD,
  shell_2col: STANDARD,
  copy: STANDARD,
  copy_2col: STANDARD,
  style: STANDARD,
  library_copy: STANDARD,
  recipe_intro: STANDARD,
  recipe_moment: STANDARD,
  creative: CREATIVE,
  refine: CREATIVE,
  extend_block: CREATIVE,
};

export const HOW_TO_GRADE_LIMITS = `When the request asks for something outside these limits, it cannot be done as asked, and the output is not at fault for that. The nearest thing the pane can hold counts as doing what was asked: h2 for h1, xl: for lg:, the nearest palette colour for a hex, bold for semibold, a div for a nav, a list for a table, contact details with a link or button for a form. Two things do not count: an imitation of the thing (a form drawn from boxes nobody can type in, a mock video player), and visible copy that tells the visitor about the limit.`;

// The limits of the kind of pane a family writes, or '' when it writes no pane.
export const paneContract = (family: string): string => CONTRACTS[family] || '';
