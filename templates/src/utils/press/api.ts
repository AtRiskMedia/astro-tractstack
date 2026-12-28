import { sandboxTokenStore } from '@/stores/storykeep';
import { atom } from 'nanostores';
import { goBackendUrl } from '@/utils/goBackend';

// First drafts, as the backend keeps them (internal/application/press). An admin or
// editor asks it directly; a visitor of the sandbox asks through the relay.

export interface PressLink {
  label: string;
  href: string;
}

// A path that is in the content: what it is made of, word for word.
export interface PressVisitor {
  key: string;
  name: string;
  came?: string;
  what?: string;
  found?: { words: string; from: string }[];
  items?: string[];
}

// The paths that were found, for their author to look at. needed: the draft waits for it.
export interface PressCheck {
  needed: boolean;
  offered: PressVisitor[];
  kept: string[];
  direction?: string;
}

export interface PressBrief {
  key: string;
  topic: string;
  notes: string;
  facts: string[] | null;
  pictures: string[] | null;
  // What the author asked for since, newest first.
  asked?: string[];
}

export interface PressMade {
  brief: string;
  kind: 'creative' | 'standard' | 'block';
  pane: any;
  made?: unknown;
  notes?: string[];
  edited: boolean;
}

export interface PressPane {
  key: string;
  // plain is a section made by hand in the editor, of the site's standard look.
  // people, news, events and questions are lists, shown by a block of the site.
  kind:
    | 'creative'
    | 'video'
    | 'mailing-list'
    | 'contact-form'
    | 'plain'
    | PressListKind;
  heading: string;
  visibleText: string[] | null;
  actions: PressLink[] | null;
  pictures: string[] | null;
  background: string;
  onDark: boolean;
  videoId: string;
  block?: { layout: string; band: string; limit: number; only: string[] };
  brief: PressBrief | null;
  draft: '' | 'running' | 'done' | 'failed';
  error?: string;
  reply?: { reply: string; vendor: string; model: string };
  tries?: number;
  made?: PressMade;
  has: boolean;
  edited: boolean;
  visitor?: string;
  answer?: string;
  loose?: boolean;
}

export const LIST_KINDS = ['people', 'news', 'events', 'questions'] as const;
export type PressListKind = (typeof LIST_KINDS)[number];

export const isListKind = (kind: string): kind is PressListKind =>
  LIST_KINDS.includes(kind as PressListKind);

// One person, notice, event, question or service, in the source's own words.
export interface PressItem {
  key: string;
  title: string;
  role?: string;
  group?: string;
  when?: string;
  date?: string;
  end?: string;
  place?: string;
  text?: string;
  picture?: string;
  link?: string;
  article?: boolean;
}

export type PressLists = Record<PressListKind | 'services', PressItem[]>;

export interface PressCardPage {
  key: string;
  name: string;
  slug: string;
  what: string;
  of?: string;
  on: boolean;
}

// A card that was dealt: a recipe for pages.
export interface PressDealt {
  recipe: string;
  on: boolean;
  why: string;
  pages: PressCardPage[];
  count?: number;
}

export interface PressPage {
  slug: string;
  // false while its sections are not known yet.
  planned?: boolean;
  title: string;
  description: string;
  panes: PressPane[];
}

export interface PressLook {
  idea: string;
  palette: {
    ink: string;
    paper: string;
    accent: string;
    second: string;
    quiet: string;
  };
  bands: string[] | null;
  fonts: string;
  rules: string[] | null;
}

export interface PressCard {
  name: string;
  oneLine: string;
  language: string;
  type: string;
  tension: string;
  gaps: string[] | null;
  facts: { id: string; fact: string; quote: string; from: string }[];
  visitors: PressVisitor[];
  logo: string;
}

export interface PressView {
  id: string;
  version: number;
  unchanged?: boolean;
  // dealt: the cards wait for their author.
  status: 'running' | 'dealt' | 'ready' | 'failed' | 'saved';
  source: { kind: string; address?: string };
  created: string;
  until: string;
  inUse: boolean;
  steps: Record<string, { state: string; error?: string }>;
  reading: string[] | null;
  // What is being learned, while nobody is known yet.
  found?: string[];
  deck?: { cards: PressDealt[] } | null;
  built?: boolean;
  // Left out when it has not changed since the version asked from.
  lists?: PressLists;
  counts?: Record<string, number>;
  slower: boolean;
  card: PressCard | null;
  look: PressLook | null;
  fontCss: string;
  menu: PressLink[] | null;
  footer: string;
  // What the site says of itself where no page does.
  about?: { slogan: string; description: string };
  whole: boolean;
  pages: PressPage[];
  candidate: boolean;
  check?: PressCheck;
  question: string;
  held: PressPane[];
  // Pages a person changed in the editor.
  edited: string[];
  pictures: string[];
  phrases: string[];
  stale: boolean;
  cost?: number;
}

export interface PressSource {
  kind: 'website' | 'youtube' | 'words' | 'answers';
  address?: string;
  words?: string;
  answers?: string[];
  videos?: string[];
  type?: string;
}

export interface PressPicture {
  id: string;
  type: string;
  width: number;
  height: number;
  alt: string;
  data: string;
}

// Every request there is about a build. The relay passes these and no others.
export const PRESS_CALLS = {
  begin: ['POST', '/api/v1/builds'],
  current: ['GET', '/api/v1/builds/current'],
  view: ['GET', '/api/v1/builds/:id?since=:since'],
  remove: ['DELETE', '/api/v1/builds/:id'],
  understanding: ['PUT', '/api/v1/builds/:id/understanding'],
  cards: ['PUT', '/api/v1/builds/:id/cards'],
  retry: ['POST', '/api/v1/builds/:id/retry'],
  saved: ['POST', '/api/v1/builds/:id/saved'],
  draft: ['POST', '/api/v1/builds/:id/panes/:part/draft'],
  keep: ['PUT', '/api/v1/builds/:id/panes/:part'],
  page: ['PUT', '/api/v1/builds/:id/pages/:part'],
  change: ['POST', '/api/v1/builds/:id/change'],
  paths: ['POST', '/api/v1/builds/:id/paths'],
  picture: ['GET', '/api/v1/builds/:id/pictures/:part?size=:size'],
  full: ['POST', '/api/v1/builds/:id/pictures/full'],
  suitcase: ['GET', '/api/v1/builds/:id/suitcase?release=:release'],
  said: ['POST', '/api/v1/sandbox/said'],
} as const satisfies Record<string, readonly [string, string]>;

export type PressCall = keyof typeof PRESS_CALLS;

export interface PressParts {
  id?: string;
  part?: string;
  since?: number;
  size?: 'full' | 'small';
  release?: string;
}

const PART = /^[A-Za-z0-9.+-]{0,100}$/;

// The method and path of a call, or null for one that is not asked properly.
export function pressPath(
  call: string,
  parts: PressParts = {}
): { method: string; path: string } | null {
  if (!Object.prototype.hasOwnProperty.call(PRESS_CALLS, call)) return null;
  const [method, template] = PRESS_CALLS[call as PressCall];
  let ok = true;
  const path = template.replace(/:([a-z]+)/g, (_, name: keyof PressParts) => {
    const value = String(parts[name] ?? '');
    const needed = name === 'id' || name === 'part';
    if (!PART.test(value) || (needed && !value)) ok = false;
    return encodeURIComponent(value);
  });
  return ok ? { method, path } : null;
}

// A refusal: its code is the backend's, and pressWords.ts has the words for it.
export class PressError extends Error {
  code: string;
  resets?: string;
  // The points a hosted site has, when they are too few, and the points a draft needs.
  left?: number;
  need?: number;
  constructor(code: string, resets?: string, left?: number, need?: number) {
    super(code);
    this.name = 'PressError';
    this.code = code;
    this.resets = resets;
    this.left = left;
    this.need = need;
  }
}

const tenantId = () =>
  window.TRACTSTACK_CONFIG?.tenantId ||
  import.meta.env.PUBLIC_TENANTID ||
  'default';

async function read(response: Response): Promise<any> {
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new PressError(
      body?.error || `Something went wrong (${response.status}). Try again.`,
      body?.resets,
      body?.left,
      body?.need
    );
  }
  return body;
}

export async function press<T = any>(
  call: PressCall,
  parts: PressParts = {},
  body?: unknown
): Promise<T> {
  const token = sandboxTokenStore.get();
  if (token) {
    const response = await fetch('/api/sandbox', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-ID': tenantId(),
        'X-Sandbox-Token': token,
      },
      credentials: 'include',
      body: JSON.stringify({ action: 'press', payload: { call, parts, body } }),
    });
    return read(response);
  }
  const request = pressPath(call, parts);
  if (!request) throw new PressError('That could not be asked.');
  return ask(request.path, request.method, body);
}

async function ask(path: string, method: string, body?: unknown): Promise<any> {
  const response = await fetch(`${goBackendUrl()}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Tenant-ID': tenantId() },
    credentials: 'include',
    ...(method !== 'GET' && {
      body: typeof body === 'string' ? body : JSON.stringify(body ?? {}),
    }),
  });
  return read(response);
}

// A draft made elsewhere. Only an account brings one, so the relay has no such call.
export const bringSuitcase = (file: string): Promise<{ id: string }> =>
  ask('/api/v1/suitcases', 'POST', file);

// Keeps the sandbox's token good while the page is open.
export function renewSandboxToken(): () => void {
  const renew = async () => {
    const token = sandboxTokenStore.get();
    if (!token) return;
    try {
      const response = await fetch('/api/sandbox', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Sandbox-Token': token,
        },
        credentials: 'include',
        body: JSON.stringify({ action: 'renew' }),
      });
      const answer = response.ok ? await response.json() : null;
      if (answer?.token) sandboxTokenStore.set(answer.token);
    } catch {
      // Asked again before long.
    }
  };
  const timer = setInterval(renew, 30 * 60 * 1000);
  const back = () => {
    if (document.visibilityState === 'visible') void renew();
  };
  document.addEventListener('visibilitychange', back);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', back);
  };
}

// The draft open in the sandbox's editor, or ''. Changes to its sections are counted by it.
export const sandboxBuildStore = atom('');

// The draft a hosted site was ordered with, taken in as a build. null when none waits.
export async function arrivedSuitcase(): Promise<{ id: string } | null> {
  try {
    return await ask('/api/v1/setup/suitcase', 'POST');
  } catch (error) {
    if (error instanceof PressError) return null;
    throw error;
  }
}

// Counts a step of the sandbox. It never holds anything up.
export function sandboxSaid(step: string): void {
  if (sandboxTokenStore.get()) void press('said', {}, { step }).catch(() => {});
}
