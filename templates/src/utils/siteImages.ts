import { drawSocialCard, type CardDesign } from '@/utils/socialCard';

// The small pictures a new site needs and nobody thinks of: the one on a browser tab, and
// the ones a shared link shows. Drawn from what the site has: its logo, name and colours.

async function opened(source: string): Promise<HTMLImageElement | null> {
  if (!source) return null;
  const image = new Image();
  image.src = source;
  try {
    await image.decode();
  } catch {
    return null;
  }
  return image.naturalWidth > 0 && image.naturalHeight > 0 ? image : null;
}

// Whether a logo can stand on a tab as it is: a wide one would be a line nobody can read.
export const fitsATab = (width: number, height: number): boolean =>
  width > 0 && height > 0 && width / height > 0.45 && width / height < 1.6;

// The letter that stands for a site without such a logo.
export const initialOf = (name: string): string =>
  (name.match(/[\p{L}\p{N}]/u)?.[0] || '').toUpperCase();

const SIDE = 192;

function square(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  return [canvas, canvas.getContext('2d')!];
}

// The picture on the browser tab, as a PNG, or '' when there is nothing to draw.
export async function tabIcon(
  logo: string,
  name: string,
  colours: { background: string; text: string }
): Promise<string> {
  const image = await opened(logo);
  if (image && fitsATab(image.naturalWidth, image.naturalHeight)) {
    const [canvas, ctx] = square();
    const scale = SIDE / Math.max(image.naturalWidth, image.naturalHeight);
    const [width, height] = [
      image.naturalWidth * scale,
      image.naturalHeight * scale,
    ];
    ctx.drawImage(
      image,
      (SIDE - width) / 2,
      (SIDE - height) / 2,
      width,
      height
    );
    return canvas.toDataURL('image/png');
  }
  const letter = initialOf(name);
  if (!letter) return '';
  const [canvas, ctx] = square();
  ctx.fillStyle = colours.background;
  ctx.fillRect(0, 0, SIDE, SIDE);
  ctx.fillStyle = colours.text;
  ctx.font = `bold ${SIDE * 0.66}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, SIDE / 2, SIDE * 0.54);
  return canvas.toDataURL('image/png');
}

// The logo as shared links want it: a PNG on the site's own background.
export async function sharedLogo(logo: string): Promise<string> {
  const image = await opened(logo);
  if (!image) return '';
  const canvas = document.createElement('canvas');
  const scale = Math.min(
    1,
    600 / Math.max(image.naturalWidth, image.naturalHeight)
  );
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

// A picture in the shape a shared link shows: 1200 by 630, filled.
export async function shareImage(source: string): Promise<string> {
  const image = await opened(source);
  if (!image) return '';
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [1200, 630];
  const scale = Math.max(1200 / image.naturalWidth, 630 / image.naturalHeight);
  const [width, height] = [
    image.naturalWidth * scale,
    image.naturalHeight * scale,
  ];
  // People stand in the upper part of a tall picture.
  canvas
    .getContext('2d')!
    .drawImage(
      image,
      (1200 - width) / 2,
      Math.min(0, (630 - height) / 4),
      width,
      height
    );
  return canvas.toDataURL('image/jpeg', 0.85);
}

// The site's own card, for a page with no picture: its name on its own colours.
export const siteCard = (
  title: string,
  colours: { background: string; text: string },
  logo = ''
): Promise<string> => {
  const design: CardDesign = { ...colours, logo: !!logo };
  return drawSocialCard(title, design, logo ? { logoUrl: logo } : {});
};
