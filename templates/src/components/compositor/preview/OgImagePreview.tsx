import { useEffect, useState } from 'react';
import { brandConfigStore, setPendingImageOperation } from '@/stores/storykeep';
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  cardDesignOf,
  drawSocialCard,
} from '@/utils/socialCard';

const OG_IMAGE_WIDTH = CARD_WIDTH;
const OG_IMAGE_HEIGHT = CARD_HEIGHT;
const OG_ASPECT_RATIO = OG_IMAGE_WIDTH / OG_IMAGE_HEIGHT;

interface OgImagePreviewProps {
  nodeId: string;
  title: string;
  socialImagePath: string | null;
}

// The page's share image, or, for a page that has none, the card that will be
// made for it: its title in the site's social card design (Branding > SEO &
// Open Graph). Until 2.17.0 each page picked its own two colours here; every
// card of a site is now drawn the same way (utils/socialCard.ts). What is shown
// is the drawn card itself, so the logo and the font are the ones it is saved
// with.
const OgImagePreview = ({
  nodeId,
  title,
  socialImagePath,
}: OgImagePreviewProps) => {
  const brand = brandConfigStore.get();
  const design = cardDesignOf(brand);
  const logoUrl = design.logo ? brand?.OGLOGO || '' : '';
  const textColor = design.text;
  const bgColor = design.background;
  const [card, setCard] = useState<{ title: string; data: string } | null>(
    null
  );

  const generateCanvasImage = async () => {
    if (socialImagePath || !title) {
      setCard(null);
      return;
    }
    let base64Data: string;
    try {
      base64Data = await drawSocialCard(title, design, { logoUrl });
    } catch {
      setCard(null);
      return;
    }
    setCard({ title, data: base64Data });

    // Add to pending operations
    setPendingImageOperation(nodeId, {
      type: 'upload',
      data: base64Data,
      path: `/images/og/${nodeId}-generated-${Date.now()}.png`,
      filename: `${nodeId}-generated-${Date.now()}.png`,
    });
  };

  // Generate image when the title or the site's design changes
  useEffect(() => {
    generateCanvasImage();
  }, [title, textColor, bgColor, logoUrl, socialImagePath, nodeId]);

  const previewWidth = 480;
  const previewHeight = previewWidth / OG_ASPECT_RATIO;

  return (
    <div className="w-full space-y-6">
      <div className="flex w-full flex-col space-y-4">
        <div
          className="relative overflow-hidden rounded-md border border-gray-300"
          style={{
            width: `${previewWidth}px`,
            height: `${previewHeight}px`,
          }}
        >
          {socialImagePath ? (
            <img
              src={socialImagePath}
              alt="Open Graph preview"
              className="h-full w-full object-cover"
            />
          ) : card && card.title === title ? (
            <img
              src={card.data}
              alt="The social card that will be made for this page"
              className="h-full w-full object-cover"
            />
          ) : (
            <div
              className="flex h-full w-full items-center justify-center px-8 text-center text-sm"
              style={{ backgroundColor: bgColor, color: textColor }}
            >
              {title ? '' : 'Your page title will appear here'}
            </div>
          )}
        </div>

        <p className="mt-2 text-xs text-gray-500">
          Images must be exactly {OG_IMAGE_WIDTH}x{OG_IMAGE_HEIGHT} pixels (JPG
          or PNG)
        </p>
      </div>

      <div className="mt-2 text-sm text-gray-600">
        <p>
          The Open Graph image will be shown when your page is shared on social
          media.
        </p>
        {!socialImagePath && (
          <p className="mt-1">
            An image will be automatically generated using your page title and
            the site&apos;s social card design, which is set in Branding under
            SEO &amp; Open Graph.
          </p>
        )}
      </div>
    </div>
  );
};

export default OgImagePreview;
