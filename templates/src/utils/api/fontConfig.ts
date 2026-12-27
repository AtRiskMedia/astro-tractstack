import { TractStackAPI, apiErrorMessage } from '../api';
import type { APIResponse } from '../api';
import { goBackendUrl } from '@/utils/goBackend';
import type { BrandFonts } from '@/types/tractstack';

export interface FontFace {
  file: string;
  weight: number;
  range?: string;
}

export interface FontFamily {
  id: string;
  name: string;
  generic: string;
  faces: FontFace[];
}

export interface FontPair {
  id: string;
  heading: string;
  headingWeight: number;
  text: string;
}

export interface FontOptions {
  chosen: BrandFonts | null;
  core: { pairs: FontPair[]; families: FontFamily[] };
  // Families this site found or uploaded.
  added: FontFamily[];
  canAdd: boolean;
}

export interface FoundFont {
  id: string;
  name: string;
  category: string;
  weights: number[];
}

export type FontChoice =
  | { pair: string }
  | { heading: string; text: string }
  | Record<string, never>;

function answered<T>(response: APIResponse, fallback: string): T {
  if (!response.success) throw new Error(apiErrorMessage(response, fallback));
  return response.data as T;
}

export async function getFontOptions(tenantId: string): Promise<FontOptions> {
  return answered(
    await new TractStackAPI(tenantId).get('/api/v1/config/fonts'),
    'Failed to load the fonts'
  );
}

export async function chooseFonts(
  tenantId: string,
  choice: FontChoice
): Promise<BrandFonts | null> {
  const response = await new TractStackAPI(tenantId).put(
    '/api/v1/config/fonts',
    choice
  );
  return answered<{ chosen: BrandFonts | null }>(
    response,
    'Failed to save the fonts'
  ).chosen;
}

export async function findFonts(
  tenantId: string,
  query: string
): Promise<FoundFont[]> {
  const response = await new TractStackAPI(tenantId).get(
    `/api/v1/config/fonts/find?q=${encodeURIComponent(query)}`
  );
  return answered<{ found: FoundFont[] }>(response, 'Failed to search').found;
}

export async function installFont(
  tenantId: string,
  id: string
): Promise<FontFamily> {
  const response = await new TractStackAPI(tenantId).post(
    '/api/v1/config/fonts/install',
    { id }
  );
  return answered<{ family: FontFamily }>(response, 'Failed to add the font')
    .family;
}

export async function removeFont(tenantId: string, id: string): Promise<void> {
  answered(
    await new TractStackAPI(tenantId).request(`/api/v1/config/fonts/${id}`, {
      method: 'DELETE',
    }),
    'Failed to remove the font'
  );
}

export async function uploadFont(
  tenantId: string,
  name: string,
  file: File
): Promise<FontFamily> {
  const form = new FormData();
  form.append('name', name);
  form.append('file', file);
  const response = await fetch(`${goBackendUrl()}/api/v1/config/fonts/upload`, {
    method: 'POST',
    headers: { 'X-Tenant-ID': tenantId },
    credentials: 'include',
    body: form,
  });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(answer.error || 'Failed to upload the font');
  }
  return answer.family as FontFamily;
}

// The @font-face rules that let a screen draw samples. A browser fetches a file only for
// a sample it draws.
export function sampleFaces(options: FontOptions, backend: string): string {
  const rules = (family: FontFamily, base: string) =>
    family.faces.map(
      (face) =>
        `@font-face{font-family:'sample-${family.id}';src:url('${base}/${face.file}') format('woff2');font-weight:${face.weight};font-display:swap;${face.range ? `unicode-range:${face.range};` : ''}}`
    );
  return [
    ...options.core.families.flatMap((family) =>
      rules(family, `${backend}/api/v1/fonts/core`)
    ),
    ...options.added.flatMap((family) => rules(family, '/media/fonts')),
  ].join('\n');
}
