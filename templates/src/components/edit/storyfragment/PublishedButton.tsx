import { useState } from 'react';
import { useStore } from '@nanostores/react';
import { fullContentMapStore, pagePublishedStore } from '@/stores/storykeep';
import {
  getMenus,
  menusLinkingTo,
  setPagePublished,
} from '@/utils/api/pagePublish';

interface PublishedButtonProps {
  nodeId: string;
  slug: string;
  isHome: boolean;
}

// Whether the page is public, in its settings. Publishing is beside Save; this is where a
// published page is made a draft again.
export default function PublishedButton({
  nodeId,
  slug,
  isHome,
}: PublishedButtonProps) {
  const published = useStore(pagePublishedStore);
  const [busy, setBusy] = useState(false);
  const chip =
    'flex h-9 items-center gap-1 rounded border border-cyan-200 bg-white px-3 text-base text-cyan-700 shadow-sm';

  // A page not saved yet has nothing to unpublish, and the home page is always public.
  const saved = fullContentMapStore.get().some((item) => item.id === nodeId);
  if (!published || isHome || !saved) {
    return (
      <span
        className={chip}
        title={
          published
            ? isHome
              ? 'The home page stays published.'
              : 'Everyone can see this page.'
            : 'Only people signed in to StoryKeep can see this page.'
        }
      >
        {published ? 'Published' : 'Draft'}
      </span>
    );
  }

  const unpublish = async () => {
    const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
    setBusy(true);
    try {
      const menus = menusLinkingTo(
        await getMenus(tenantId).catch(() => []),
        slug
      );
      const warning = menus.length
        ? `\n\nA link in ${menus.map((menu) => `"${menu.title}"`).join(', ')} leads to this page. It will lead to "Page Not Found".`
        : '';
      if (
        !window.confirm(
          `Unpublish this page? Visitors will no longer find it.${warning}`
        )
      ) {
        return;
      }
      await setPagePublished(tenantId, nodeId, false);
      pagePublishedStore.set(false);
    } catch (error) {
      window.alert(
        `Not unpublished: ${error instanceof Error ? error.message : 'try again'}`
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className={chip}>
      Published
      <button
        type="button"
        onClick={() => void unpublish()}
        disabled={busy}
        className="ml-1 font-bold underline hover:text-black disabled:opacity-50"
      >
        Unpublish
      </button>
    </span>
  );
}
