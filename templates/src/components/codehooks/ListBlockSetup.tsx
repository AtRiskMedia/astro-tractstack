import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildListOptions,
  EVENTS_LIST_HOOK,
  LIST_BLOCKS,
  LIST_WHENS,
  NEWS_LIST_HOOK,
  parseListOptions,
  QUESTIONS_LIST_HOOK,
  type ListBand,
  type ListHook,
  type ListOptions,
} from '@/constants/listBlocks';
import { getCtx } from '@/stores/nodes';
import { fullContentMapStore, sandboxTokenStore } from '@/stores/storykeep';
import { TractStackAPI } from '@/utils/api';
import { makeListCategories, siteCategories } from '@/utils/api/listCategories';
import { cloneDeep } from '@/utils/helpers';
import { listItem, type ListNode, type ListPage } from '@/utils/listBlocks';
import ListBlock from './ListBlock';
import type { PaneNode } from '@/types/compositorTypes';

interface ListBlockSetupProps {
  hook: ListHook;
  nodeId: string;
  params: Record<string, unknown> | null;
}

const BAND_NAMES: Record<ListBand, string> = {
  light: 'Light',
  soft: 'Soft',
  dark: 'Dark',
  deep: 'Deep',
};
const WHEN_NAMES = {
  upcoming: 'Coming up',
  past: 'Past',
  all: 'Both',
} as const;
const BLURBS: Record<ListHook, string> = {
  'people-list': 'Shows your people, lowest weight first.',
  'news-list':
    'Shows your notices, and every page with the topic "news", newest first.',
  'events-list':
    'Shows your events, soonest first. One that is over leaves by itself.',
  'questions-list': 'Shows your questions and answers, lowest weight first.',
};

const input =
  'mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-normal text-gray-900';
const label = 'block text-sm font-bold text-gray-700';

// Setting up People, News, Events or Questions, with the block as visitors will see it.
const ListBlockSetup = ({ hook, nodeId, params }: ListBlockSetupProps) => {
  const block = LIST_BLOCKS[hook];
  const [options, setOptions] = useState<ListOptions>(() =>
    parseListOptions(hook, params)
  );
  const [nodes, setNodes] = useState<ListNode[] | null>(null);
  const [hasCategory, setHasCategory] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isInitialMount = useRef(true);
  const inSandbox = !!sandboxTokenStore.get();
  const tenantId = () => window.TRACTSTACK_CONFIG?.tenantId || 'default';
  const [now] = useState(() => Math.floor(Date.now() / 1000));

  // Every change is written to the pane at once, so nothing is lost when the page is
  // saved straight after.
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    const ctx = getCtx();
    const pane = cloneDeep(ctx.allNodes.get().get(nodeId)) as PaneNode;
    if (!pane) return;
    ctx.modifyNodes([
      {
        ...pane,
        codeHookTarget: hook,
        codeHookPayload: {
          options: buildListOptions(hook, {
            ...options,
            // The owner's dates are said in the time zone they were written in.
            tz:
              options.tz === 'UTC'
                ? Intl.DateTimeFormat().resolvedOptions().timeZone
                : options.tz,
          }),
        },
      } as PaneNode,
    ]);
  }, [options]);

  useEffect(() => {
    if (inSandbox) {
      setNodes([]);
      return;
    }
    let gone = false;
    new TractStackAPI(tenantId())
      .post<{ resources?: ListNode[] }>('/api/v1/nodes/resources', {
        categories: [options.category],
      })
      .then((answer) => {
        if (gone) return;
        setNodes(answer.data?.resources || []);
        if (!answer.success) setError('Your list could not be read.');
      });
    siteCategories(tenantId())
      .then((categories) => {
        if (!gone) setHasCategory(!!categories[options.category]);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [options.category]);

  const set = (change: Partial<ListOptions>) =>
    setOptions({ ...options, ...change });

  const items = useMemo(() => (nodes || []).map(listItem), [nodes]);
  const groups = [...new Set(items.map((item) => item.group))].filter(Boolean);
  const pages = fullContentMapStore.get() as ListPage[];
  const unanswered =
    hook === QUESTIONS_LIST_HOOK
      ? items.filter((item) => !item.text).length
      : 0;

  const make = async () => {
    setBusy(true);
    setError('');
    try {
      await makeListCategories(tenantId(), [hook]);
      setHasCategory(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  const choice = <T extends string>(
    legend: string,
    value: T,
    choices: { id: T; name: string }[],
    change: (id: T) => void
  ) => (
    <fieldset>
      <legend className={label}>{legend}</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {choices.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            onClick={() => change(id)}
            className={`rounded-md border px-3 py-2 text-sm font-bold ${
              value === id
                ? 'border-cyan-600 bg-cyan-600 text-white'
                : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
            }`}
          >
            {name}
          </button>
        ))}
      </div>
    </fieldset>
  );

  const content = (
    <a
      href="/storykeep/pages"
      target="_blank"
      rel="noopener"
      className="font-bold text-cyan-700 underline"
    >
      Content
    </a>
  );

  return (
    <div className="w-full bg-slate-50">
      <div className="space-y-4 p-6">
        <div>
          <h2 className="text-xl font-bold text-gray-900">{block.name}</h2>
          <p className="mt-1 text-sm text-gray-600">{BLURBS[hook]}</p>
        </div>

        {hasCategory === false && nodes && (
          <div className="rounded-md border border-gray-200 bg-white p-4 text-sm text-gray-800">
            <p>
              {items.length === 0
                ? `This site has no list called "${options.category}" yet. The block shows what is in it.`
                : `The "${options.category}" list has ${items.length} in it, and no fields to change them by.`}
            </p>
            {options.category === block.category && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void make()}
                className="mt-3 rounded-md bg-cyan-600 px-3 py-2 text-sm font-bold text-white hover:bg-cyan-700 disabled:opacity-50"
              >
                {busy ? 'Making it…' : `Make the ${block.name} list`}
              </button>
            )}
          </div>
        )}
        {hasCategory && nodes && (
          <p className="text-sm text-gray-600">
            {items.length === 0
              ? `Your list is empty. Add each ${block.one} in `
              : `${items.length} in your list. Change them in `}
            {content}, under {options.category}.
            {unanswered > 0 &&
              ` ${unanswered === 1 ? 'One has' : `${unanswered} have`} no answer yet, and ${unanswered === 1 ? 'is' : 'are'} not shown.`}
          </p>
        )}
        {error && (
          <p className="text-sm font-bold text-red-600" role="alert">
            {error}
          </p>
        )}

        <label className={label}>
          Heading
          <input
            type="text"
            value={options.title}
            maxLength={120}
            onChange={(event) => set({ title: event.target.value })}
            className={input}
          />
        </label>
        {choice('Layout', options.layout, block.layouts, (layout) =>
          set({ layout })
        )}
        {choice(
          'Colours',
          options.band,
          (Object.keys(BAND_NAMES) as ListBand[]).map((id) => ({
            id,
            name: BAND_NAMES[id],
          })),
          (band) => set({ band })
        )}
        {hook === EVENTS_LIST_HOOK &&
          choice(
            'Which events',
            options.when,
            LIST_WHENS.map((id) => ({ id, name: WHEN_NAMES[id] })),
            (when) => set({ when })
          )}
        <div className="flex flex-wrap gap-4">
          {hook !== QUESTIONS_LIST_HOOK && (
            <label className={label}>
              How many
              <select
                value={options.limit}
                onChange={(event) => set({ limit: Number(event.target.value) })}
                className={input}
              >
                {[...new Set([0, 1, 2, 3, 4, 6, 9, 12, 24, options.limit])]
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? 'All of them' : n}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {(groups.length > 1 || options.group) && (
            <label className={label}>
              Group
              <select
                value={options.group}
                onChange={(event) => set({ group: event.target.value })}
                className={input}
              >
                <option value="">Every group</option>
                {[...new Set([...groups, options.group])]
                  .filter(Boolean)
                  .map((group) => (
                    <option key={group} value={group}>
                      {group}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </div>
        {hook !== NEWS_LIST_HOOK && items.length > 0 && (
          <details
            className="rounded-md border border-gray-200 bg-white p-3"
            open={options.slugs.length > 0}
          >
            <summary className="cursor-pointer text-sm font-bold text-gray-700">
              Only some of them
              {options.slugs.length > 0 && ` (${options.slugs.length})`}
            </summary>
            <p className="mt-2 text-sm text-gray-600">
              Shown in the order you choose them. With none chosen, all are
              shown.
            </p>
            <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
              {items.map((item) => {
                const at = options.slugs.indexOf(item.slug);
                return (
                  <li key={item.slug}>
                    <label className="flex items-center gap-2 text-sm text-gray-800">
                      <input
                        type="checkbox"
                        checked={at >= 0}
                        onChange={() =>
                          set({
                            slugs:
                              at >= 0
                                ? options.slugs.filter(
                                    (slug) => slug !== item.slug
                                  )
                                : [...options.slugs, item.slug],
                          })
                        }
                      />
                      {item.title}
                      {at >= 0 && (
                        <span className="text-gray-500">{at + 1}</span>
                      )}
                    </label>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </div>

      {nodes && (
        // As visitors see it. Nothing in it is pressed here.
        <div inert className="site-fonts border-t border-gray-200">
          <ListBlock
            hook={hook}
            options={buildListOptions(hook, {
              ...options,
              tz:
                options.tz === 'UTC'
                  ? Intl.DateTimeFormat().resolvedOptions().timeZone
                  : options.tz,
            })}
            items={nodes}
            articles={pages}
            now={now}
          />
        </div>
      )}
    </div>
  );
};

export default ListBlockSetup;
