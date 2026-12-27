import type { AdvancedConfigUpdateRequest } from '@/types/tractstack';

// The services that can write designs and copy: the points that come with a hosted site,
// or the owner's own key.
export type TextServiceId = 'included' | KeyServiceId;
export type KeyServiceId = 'claude' | 'openai' | 'gemini' | 'aai';

// Offered only on a site that tractstack-saas set up. It has no key.
export const INCLUDED_SERVICE = {
  id: 'included' as const,
  name: 'Included with your site',
  about: 'Claude, on the points of your plan. Nothing to set up.',
};

export interface TextService {
  id: KeyServiceId;
  name: string;
  about: string;
  // Where the owner makes a key, and what the link says.
  keys: string;
  keysLabel: string;
  // What has to be there before a key works.
  first: string;
  note?: string;
  field: keyof AdvancedConfigUpdateRequest;
  // AssemblyAI's key also makes transcripts, so it is not taken away here.
  remove?: keyof AdvancedConfigUpdateRequest;
}

export const TEXT_SERVICES: TextService[] = [
  {
    id: 'claude',
    name: 'Claude',
    about: 'Our first choice. The fullest designs.',
    keys: 'https://platform.claude.com/settings/keys',
    keysLabel: 'Open your keys at Anthropic',
    first: 'Add a little credit.',
    field: 'CLAUDE_API_KEY',
    remove: 'REMOVE_CLAUDE_API_KEY',
  },
  {
    id: 'openai',
    name: 'ChatGPT',
    about: 'Through your OpenAI account. Plainer designs.',
    keys: 'https://platform.openai.com/api-keys',
    keysLabel: 'Open your keys at OpenAI',
    first: 'Add a little credit. A ChatGPT subscription does not include it.',
    field: 'OPENAI_API_KEY',
    remove: 'REMOVE_OPENAI_API_KEY',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    about: 'Through your Google account. Plainer designs.',
    keys: 'https://aistudio.google.com/api-keys',
    keysLabel: 'Open your keys at Google AI Studio',
    first: 'Add a little credit, or try the free tier, which has limits.',
    note: 'On the free tier, Google may use what is sent to improve its products.',
    field: 'GEMINI_API_KEY',
    remove: 'REMOVE_GEMINI_API_KEY',
  },
  {
    id: 'aai',
    name: 'AssemblyAI',
    about: 'Uses Claude, and also makes transcripts of your videos.',
    keys: 'https://www.assemblyai.com/dashboard/api-keys',
    keysLabel: 'Open your keys at AssemblyAI',
    first: 'Add a little credit.',
    field: 'AAI_API_KEY',
  },
];

// Whose account it is, in a message about the account.
export const accountName = (id: string): string =>
  ({
    claude: 'Claude',
    openai: 'OpenAI',
    gemini: 'Google',
    aai: 'AssemblyAI',
  })[id] || 'the text service';

// Dollars from the millionths the backend counts in.
export const dollars = (millionths: number): string =>
  millionths > 0 && millionths < 10_000
    ? 'under 1 cent'
    : `$${(millionths / 1_000_000).toFixed(2)}`;
