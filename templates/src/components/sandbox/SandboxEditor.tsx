import { useEffect, useRef, useState } from 'react';
import custom from '@/custom/sandbox';
import {
  Compositor,
  type CompositorProps,
} from '@/components/compositor/Compositor';
import { getCtx } from '@/stores/nodes';
import { goBackendUrl } from '@/utils/goBackend';
import { editorNoticeStore, sandboxTokenStore } from '@/stores/storykeep';
import {
  press,
  PressError,
  renewSandboxToken,
  sandboxBuildStore,
  sandboxSaid,
} from '@/utils/press/api';
import { packPage } from '@/utils/press/pack';
import { unpack, type Suitcase, type Unpacked } from '@/utils/press/unpack';
import { pressWords } from '@/utils/press/words';
import { card, textLink } from '@/components/press/styles';
import type {
  LoadData,
  PaneNode,
  StoryFragmentNode,
  TractStackNode,
} from '@/types/compositorTypes';
import KeepThis from './KeepThis';
import SandboxBar from './SandboxBar';

const HINTED = 'sandbox-hinted';
const STACK = 'sandbox-stack';

type SandboxEditorProps = Omit<CompositorProps, 'nodes' | 'id' | 'ctx'> & {
  sandboxToken: string;
  // The key of the page to open.
  page: string;
  mayAsk: boolean;
};

// The sandbox's editor: a page of the visitor's own draft. Every change is kept with the
// draft as it is made; nothing here touches the site.
export default function SandboxEditor({
  page,
  mayAsk,
  ...props
}: SandboxEditorProps) {
  if (!sandboxTokenStore.get()) sandboxTokenStore.set(props.sandboxToken);
  const [draft, setDraft] = useState<{
    build: string;
    until: string;
    fontCss: string;
    kit: Suitcase;
    unpacked: Unpacked;
    index: number;
    nodes: LoadData;
  } | null>(null);
  const [error, setError] = useState('');
  const [state, setState] = useState<'' | 'keeping' | 'kept' | 'lost'>('');
  const [keeping, setKeeping] = useState(false);
  const last = useRef('');

  useEffect(() => {
    const stop = renewSandboxToken();
    (async () => {
      const { id } = await press('current');
      if (!id) return window.location.replace('/sandbox');
      const [view, kit] = await Promise.all([
        press('view', { id }),
        press<Suitcase>('suitcase', { id }),
      ]);
      const unpacked = unpack(kit, {
        takenSlugs: [],
        beliefs: [],
        emptyHome: null,
        blocks: props.availableCodeHooks,
        categories: {},
        hasMenu: true,
      });
      const index = Math.max(
        0,
        kit.pages.findIndex((item) => item.key === page)
      );
      const all = [...unpacked.ctx.allNodes.get().values()];
      const own = all.find(
        (node) => node.id === unpacked.pages[index].id
      ) as StoryFragmentNode;
      const panes = new Set(own.paneIds);
      const within = (id: string | null | undefined): boolean =>
        !!id &&
        (panes.has(id) ||
          within(unpacked.ctx.allNodes.get().get(id)?.parentId));
      sandboxBuildStore.set(id);
      setDraft({
        build: id,
        until: view.until,
        // Under names of its own: this site's fonts have the others.
        fontCss: String(view.fontCss)
          .replaceAll('Site-', 'Draft-')
          .replace(/url\('\//g, `url('${goBackendUrl()}/`),
        kit,
        unpacked,
        index,
        nodes: {
          // The editor finds a page's sections by the stack the page is in.
          tractstackNodes: [
            {
              id: STACK,
              nodeType: 'TractStack',
              parentId: null,
              title: 'Sandbox',
              slug: 'sandbox',
              socialImagePath: '',
            } as TractStackNode,
          ],
          storyfragmentNodes: [{ ...own, parentId: STACK }],
          paneNodes: all.filter((node) => panes.has(node.id)) as PaneNode[],
          childNodes: all.filter(
            (node) => !panes.has(node.id) && within(node.parentId)
          ),
        },
      });
      if (!sessionStorage.getItem(HINTED)) {
        sessionStorage.setItem(HINTED, '1');
        editorNoticeStore.set(
          'Click any words to change them. To have a section written another way, press its purple button: Change this section.'
        );
      }
    })().catch((err) =>
      setError(
        err instanceof PressError
          ? pressWords(err.code)
          : 'Your draft could not be opened. Reload the page.'
      )
    );
    return stop;
  }, []);

  const keep = async (): Promise<void> => {
    if (!draft) return;
    const packed = packPage(
      getCtx(),
      draft.unpacked.pages[draft.index].id,
      draft.kit,
      draft.unpacked
    );
    const now = JSON.stringify(packed);
    if (!last.current) {
      // As it was opened: nothing to keep yet.
      last.current = now;
      return;
    }
    if (now === last.current) return;
    setState('keeping');
    try {
      await press(
        'page',
        { id: draft.build, part: draft.kit.pages[draft.index].key },
        packed
      );
      last.current = now;
      setState('kept');
    } catch (err) {
      setState('lost');
      throw err;
    }
  };
  const latest = useRef(keep);
  latest.current = keep;

  useEffect(() => {
    if (!draft) return;
    const first = setTimeout(() => void latest.current(), 1500);
    const timer = setInterval(
      () => void latest.current().catch(() => {}),
      4000
    );
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [draft]);

  if (error)
    return (
      <p className={card} role="alert">
        {error}
      </p>
    );
  if (!draft) return <p className={card}>Opening your draft…</p>;

  const leave = async (to: string) => {
    try {
      await keep();
    } catch {
      if (!window.confirm('Your last change was not kept. Leave anyway?'))
        return;
    }
    window.location.href = to;
  };

  return (
    <>
      <SandboxBar
        until={draft.until}
        onKeep={() => {
          sandboxSaid('keep');
          setKeeping(true);
        }}
      >
        {draft.kit.pages.map((item, index) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={index === draft.index}
            onClick={() => void leave(`/sandbox?edit=${item.key}`)}
            className={`rounded-md px-3 py-1 text-sm font-bold ${index === draft.index ? 'bg-gray-100 text-gray-900' : 'text-gray-600 hover:text-gray-900'}`}
          >
            {item.home ? 'Home' : item.title}
          </button>
        ))}
        <button
          type="button"
          className={textLink}
          onClick={() => void leave('/sandbox')}
        >
          See the whole draft
        </button>
        <span className="text-sm text-gray-600" role="status">
          {state === 'keeping'
            ? 'Keeping…'
            : state === 'kept'
              ? 'Kept'
              : state === 'lost'
                ? 'Not kept: trying again'
                : ''}
        </span>
      </SandboxBar>
      {draft.fontCss && (
        <style
          dangerouslySetInnerHTML={{
            __html: `${draft.fontCss}#content,.site-fonts{--font-action:'Draft-Heading';--font-main:'Draft-Text'}`,
          }}
        />
      )}
      <Compositor
        {...props}
        id={draft.unpacked.pages[draft.index].id}
        nodes={draft.nodes}
        isSandboxMode={true}
      />
      <KeepThis
        buildId={draft.build}
        site={custom}
        mayAsk={mayAsk}
        open={keeping}
        onClose={() => setKeeping(false)}
        before={() => latest.current()}
      />
    </>
  );
}
