// The site's social card: the title card drawn for a page that has no share
// image of its own. One design for the whole site, set in Branding (SEO & Open
// Graph): a background colour, a text colour, and whether the site's Open
// Graph logo is drawn on it. The Page SEO panel and the Search & Share screen
// both draw with this file, so every card of a site looks the same.

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;
const TEXT_MARGIN = 80;
const LOGO_HEIGHT = 96;

export interface CardDesign {
  background: string;
  text: string;
  logo: boolean;
}

// What a card looked like before 2.17.0, and what it looks like until Branding
// says otherwise.
export const DEFAULT_CARD: CardDesign = {
  background: '#1f2937',
  text: '#ffffff',
  logo: false,
};

const isColour = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);

// The site's card design from its brand settings; the default for whatever is
// not set.
export function cardDesignOf(
  brand:
    | { OGCARD_BG?: string; OGCARD_TEXT?: string; OGCARD_LOGO?: string }
    | null
    | undefined
): CardDesign {
  return {
    background: isColour(brand?.OGCARD_BG)
      ? brand!.OGCARD_BG!
      : DEFAULT_CARD.background,
    text: isColour(brand?.OGCARD_TEXT)
      ? brand!.OGCARD_TEXT!
      : DEFAULT_CARD.text,
    logo: brand?.OGCARD_LOGO === 'true',
  };
}

// A long title is set smaller.
export function cardFontSize(title: string): number {
  if (title.length > 50) return 32;
  if (title.length > 30) return 40;
  if (title.length > 15) return 44;
  return 48;
}

// The title broken into lines no wider than maxWidth, by whole words. A word
// wider than the card gets a line of its own.
export function wrapTitle(
  title: string,
  maxWidth: number,
  widthOf: (text: string) => number
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of title.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (widthOf(candidate) <= maxWidth || !line) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// The font a card is drawn with: the site's own heading font when the browser
// has it loaded on this screen, else the system font. A canvas draws with a
// font only once it is loaded; naming one that is not gives the fallback
// silently, so it is asked for first.
export async function cardFontFamily(): Promise<string> {
  const system =
    "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  if (typeof document === 'undefined' || !document.fonts) return system;
  const probe = document.createElement('span');
  probe.className = 'font-action';
  // Inside the site's fonts, as a page is.
  const page = document.createElement('div');
  page.className = 'site-fonts';
  page.appendChild(probe);
  probe.style.position = 'absolute';
  probe.style.visibility = 'hidden';
  document.body.appendChild(page);
  const family = getComputedStyle(probe).fontFamily;
  page.remove();
  const first = family
    .split(',')[0]
    ?.trim()
    .replace(/^["']|["']$/g, '');
  if (!first) return system;
  try {
    await document.fonts.load(`bold 48px "${first}"`);
    if (document.fonts.check(`bold 48px "${first}"`)) {
      return `"${first}", ${system}`;
    }
  } catch {
    // The system font is used.
  }
  return system;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

/**
 * Draws a card and returns it as a PNG data URL, 1200 by 630. The logo, when
 * the design asks for one and it can be loaded, sits above the title; a logo
 * that cannot be loaded is left off and the card is still drawn.
 */
export async function drawSocialCard(
  title: string,
  design: CardDesign,
  options: { logoUrl?: string; fontFamily?: string } = {}
): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw the card.');

  ctx.fillStyle = design.background;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  const logo =
    design.logo && options.logoUrl ? await loadImage(options.logoUrl) : null;
  const logoBlock = logo ? LOGO_HEIGHT + 40 : 0;

  const fontSize = cardFontSize(title);
  const family = options.fontFamily || (await cardFontFamily());
  ctx.fillStyle = design.text;
  ctx.font = `bold ${fontSize}px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.2)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;

  const lines = wrapTitle(
    title,
    CARD_WIDTH - TEXT_MARGIN * 2,
    (text) => ctx.measureText(text).width
  );
  const lineHeight = fontSize * 1.2;
  const textHeight = lines.length * lineHeight;
  const top = (CARD_HEIGHT - (logoBlock + textHeight)) / 2;

  if (logo) {
    const width = Math.min(
      (logo.width / logo.height) * LOGO_HEIGHT,
      CARD_WIDTH - TEXT_MARGIN * 2
    );
    ctx.save();
    ctx.shadowColor = 'transparent';
    ctx.drawImage(logo, (CARD_WIDTH - width) / 2, top, width, LOGO_HEIGHT);
    ctx.restore();
  }
  lines.forEach((line, index) => {
    ctx.fillText(
      line,
      CARD_WIDTH / 2,
      top + logoBlock + lineHeight / 2 + index * lineHeight
    );
  });

  return canvas.toDataURL('image/png', 0.9);
}
