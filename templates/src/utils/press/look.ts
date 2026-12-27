import { getContrastRatio } from '@/utils/compositor/contrast';
import type { PressLook } from '@/utils/press/api';

const HEX = /^#?[0-9a-f]{6}$/i;
const bare = (colour: string) => colour.replace('#', '').toLowerCase();

export function mixed(a: string, b: string, share: number): string {
  const part = (colour: string, at: number) =>
    parseInt(bare(colour).slice(at, at + 2), 16);
  return [0, 2, 4]
    .map((at) =>
      Math.round(part(a, at) * (1 - share) + part(b, at) * share)
        .toString(16)
        .padStart(2, '0')
    )
    .join('');
}

const lightness = (colour: string) => getContrastRatio(colour, '000000');

// A look's colours as the site's eight, each in its fixed role (see brandThemes.ts): dark
// text, light paper, two bright ones, a darker background, a middle one, a dark one for
// use, and an off-white.
export function brandColours(palette: PressLook['palette']): string[] | null {
  if (!Object.values(palette).every((colour) => HEX.test(colour))) return null;
  const [ink, paper] = [palette.ink, palette.paper]
    .map(bare)
    .sort((a, b) => lightness(a) - lightness(b));
  const dark =
    getContrastRatio(ink, 'ffffff') >= 7 ? ink : mixed(ink, '000000', 0.7);
  const light =
    getContrastRatio(paper, dark) >= 9 ? paper : mixed(paper, 'ffffff', 0.85);
  const accents = [bare(palette.accent), bare(palette.second)];
  // The darker background carries light text.
  let deep = [...accents].sort((a, b) => lightness(a) - lightness(b))[0];
  for (let step = 0; step < 20 && getContrastRatio(deep, light) < 5; step++) {
    deep = mixed(deep, dark, 0.2);
  }
  const quiet = bare(palette.quiet);
  return [
    dark,
    light,
    ...accents,
    deep,
    mixed(dark, light, 0.62),
    mixed(dark, light, 0.15),
    getContrastRatio(quiet, dark) >= 9 ? quiet : mixed(light, dark, 0.08),
  ];
}

// A page's look as notes for a new section of it.
export const lookNotes = (look: PressLook): string =>
  [
    `This section joins a page that has a look. ${look.idea}`,
    `Palette, no other colours: ${Object.entries(look.palette)
      .map(([name, colour]) => `${name} ${colour}`)
      .join(', ')}.`,
    'Headings use the class font-action, everything else font-main.',
    ...(look.rules || []),
  ].join('\n- ');

export function lookOf(page: { meta?: Record<string, unknown> } | undefined) {
  const look = page?.meta?.look as PressLook | undefined;
  return look?.palette && Object.values(look.palette).every((c) => HEX.test(c))
    ? look
    : null;
}
