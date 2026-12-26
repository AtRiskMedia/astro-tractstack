import { PRODUCT_SERVICE_BOUND_FIELD } from '@/stores/commerce';
import {
  BUNNY_VIDEO_CATEGORY,
  BUNNY_VIDEO_SCHEMA,
} from '@/constants/bunnyVideo';
import {
  YOUTUBE_PLAYLIST_CATEGORY,
  YOUTUBE_PLAYLIST_SCHEMA,
  YOUTUBE_VIDEO_CATEGORY,
  YOUTUBE_VIDEO_SCHEMA,
} from '@/constants/youtubeVideo';
import type { FieldDefinition, KnownResourcesConfig } from '@/types/tractstack';

type Fields = Record<string, FieldDefinition>;

const SERVICE_FIELDS: Fields = {
  gid: { type: 'string', optional: true },
  group: { type: 'string', optional: true },
  allowRemote: { type: 'boolean', optional: false, defaultValue: false },
  remoteOnly: { type: 'boolean', optional: false, defaultValue: false },
  bookingLengthMinutes: {
    type: 'number',
    optional: false,
    minNumber: 15,
    maxNumber: 120,
    defaultValue: 15,
  },
};

const PRODUCT_FIELDS: Fields = {
  gid: { type: 'string', optional: false },
  allowMultiple: { type: 'boolean', optional: false },
  group: { type: 'string', optional: true },
  sharedServiceFee: { type: 'boolean', optional: false, defaultValue: false },
  shopifyData: { type: 'string', optional: false },
  shopifyImage: { type: 'string', optional: true, defaultValue: '{}' },
};

// What each feature keeps in StoryKeep, as a resource type.
const FEATURE_TYPES: Record<string, Fields> = {
  service: SERVICE_FIELDS,
  product: PRODUCT_FIELDS,
  [BUNNY_VIDEO_CATEGORY]: BUNNY_VIDEO_SCHEMA,
  [YOUTUBE_VIDEO_CATEGORY]: YOUTUBE_VIDEO_SCHEMA,
  [YOUTUBE_PLAYLIST_CATEGORY]: YOUTUBE_PLAYLIST_SCHEMA,
};

// The site's resource types with a feature's added. Once there are both, a product can be
// bound to a service, whichever came first.
export function withResourceType(
  known: KnownResourcesConfig,
  category: string
): KnownResourcesConfig {
  const types = { ...known, [category]: { ...FEATURE_TYPES[category] } };
  if (types.product && types.service) {
    types.product = {
      ...types.product,
      serviceBound: PRODUCT_SERVICE_BOUND_FIELD,
    };
  }
  return types;
}
