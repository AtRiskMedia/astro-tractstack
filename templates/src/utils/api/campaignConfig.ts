import { TractStackAPI, apiErrorMessage } from '../api';
import type { BeliefNode } from '@/types/tractstack';

export interface Campaign {
  id: string;
  name: string;
  // The link's ending, ?from=code. It never changes once the link exists.
  code: string;
  pageSlug: string;
  // The visitor question and answer whose sections the link opens; empty for none.
  beliefSlug: string;
  answer: string;
  archived: boolean;
  createdAt: string;
  // People who came by the link and did something on the site.
  visitors: number;
}

export type CampaignInput = Pick<
  Campaign,
  'name' | 'code' | 'pageSlug' | 'beliefSlug' | 'answer' | 'archived'
>;

// The ending a name suggests: "Lighting video, part 2" gives lighting-video-part-2.
export function codeFromName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '');
}

export function campaignLink(
  origin: string,
  homeSlug: string,
  pageSlug: string,
  code: string
): string {
  const path = pageSlug === homeSlug ? '' : pageSlug;
  return `${origin.replace(/\/$/, '')}/${path}?from=${code}`;
}

export async function getCampaigns(tenantId: string): Promise<Campaign[]> {
  const response = await new TractStackAPI(tenantId).get(
    '/api/v1/admin/campaigns'
  );
  if (!response.success) {
    throw new Error(apiErrorMessage(response, 'Failed to load campaigns'));
  }
  return (response.data.campaigns || []) as Campaign[];
}

export async function saveCampaign(
  tenantId: string,
  id: string | null,
  campaign: CampaignInput
): Promise<void> {
  const api = new TractStackAPI(tenantId);
  const response = id
    ? await api.put(`/api/v1/admin/campaigns/${id}`, campaign)
    : await api.post('/api/v1/admin/campaigns', campaign);
  if (!response.success) {
    throw new Error(apiErrorMessage(response, 'Failed to save the campaign'));
  }
}

// The visitor questions with answers to choose from, which a link can open.
export async function getQuestions(tenantId: string): Promise<BeliefNode[]> {
  const api = new TractStackAPI(tenantId);
  const ids = await api.get('/api/v1/nodes/beliefs');
  if (!ids.success) {
    throw new Error(apiErrorMessage(ids, 'Failed to load visitor questions'));
  }
  const beliefIds: string[] = ids.data.beliefIds || [];
  if (beliefIds.length === 0) return [];
  const response = await api.post('/api/v1/nodes/beliefs', { beliefIds });
  if (!response.success) {
    throw new Error(
      apiErrorMessage(response, 'Failed to load visitor questions')
    );
  }
  return ((response.data.beliefs || []) as BeliefNode[]).filter(
    (belief) => belief.scale === 'custom' && belief.customValues?.length
  );
}
