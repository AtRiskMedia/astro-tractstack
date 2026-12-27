import { atom, map } from 'nanostores';
import { persistentAtom } from '@nanostores/persistent';
import { handleSettingsPanelMobile } from '@/utils/layout';
import { getCtx, ROOT_NODE_NAME } from '@/stores/nodes';
import type {
  FullContentMapItem,
  Theme,
  ArtpacksStore,
  BrandConfig,
} from '@/types/tractstack';
import type { SettingsPanelSignal, ViewportKey } from '@/types/compositorTypes';
import type {
  ElementStylesMemory,
  ParentStylesMemory,
  ButtonStylesMemory,
  PendingImageOperation,
  PendingImageOperationsStore,
  StoryFragmentTopicsData,
} from '@/types/nodeProps';

export const fullContentMapStore = atom<FullContentMapItem[]>([]);
// The Bookings dashboard's open tab.
export const bookingsActiveTabStore = atom<string>('dashboards');
export const hasArtpacksStore = map<ArtpacksStore>({});
export const urlParamsStore = atom<Record<string, string | boolean>>({});
export const canonicalURLStore = atom<string>('');
export const preferredThemeStore = atom<Theme>('light');

// Designs and copy can be written: the site has a key for a text service
// (HAS_LLM). Transcription asks HAS_AAI instead.
export const hasTextGenerationStore = atom<boolean>(false);
// The person editing is the site's main admin, the one who can add keys.
export const isMainAdminStore = atom<boolean>(false);
// One line for the author under the editor's tools, until it is dismissed.
export const editorNoticeStore = atom<string>('');
// Whether the page in the editor is published. Not part of its nodes: undo must not
// change what this says. Set when the editor opens a page, and by Publish and Unpublish.
export const pagePublishedStore = atom<boolean>(true);
export const codehookMapStore = atom<string[]>([]);

// The id of the page to make the home page at the next save (it follows a rename).
// Reset whenever the editor builds its tree.
export const pendingHomePageIdStore = atom<string | null>(null);

// Kept for one release: a site's own window from before 2.19.0 imports it. Nothing sets it.
export const saasModalOpenStore = atom<boolean>(false);
export const sandboxTokenStore = atom<string | null>(null);

export type ToolAddMode =
  | 'p'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'img'
  | 'yt'
  | 'bunny'
  | 'belief'
  | 'identify'
  | 'toggle';

export type HeaderPositionState = 'normal' | 'sticky';

export const viewportModeStore = atom<ViewportKey>('auto');
export const viewportKeyStore = map<{
  value: 'mobile' | 'tablet' | 'desktop';
}>({
  value: 'mobile',
});

export const isEditingStore = atom<boolean>(false);

export const showAnalyticsStore = atom<boolean>(false);

export const headerPositionStore = atom<HeaderPositionState>('normal');

export const settingsPanelOpenStore = atom<boolean>(false);
export const addPanelOpenStore = atom<boolean>(false);

export const mobileHeaderFadedStore = atom<boolean>(false);

export const canUndoStore = atom<boolean>(false);
export const canRedoStore = atom<boolean>(false);

export const toggleSettingsPanel = () => {
  const isOpen = !settingsPanelOpenStore.get();
  settingsPanelOpenStore.set(isOpen);
  handleSettingsPanelMobile(isOpen);
};
export const toggleAddPanel = () => {
  const isOpen = !addPanelOpenStore.get();
  addPanelOpenStore.set(isOpen);

  // If opening add panel, close settings panel
  if (isOpen && settingsPanelOpenStore.get()) {
    settingsPanelOpenStore.set(false);
    handleSettingsPanelMobile(false);
  }
};

const getViewportFromWidth = (
  width: number
): 'mobile' | 'tablet' | 'desktop' => {
  if (width >= 1368) return 'desktop';
  if (width >= 801) return 'tablet';
  return 'mobile';
};

export const setViewportMode = (mode: ViewportKey) => {
  viewportModeStore.set(mode);
  if (mode === 'auto') {
    const actualViewport = getViewportFromWidth(window.innerWidth);
    viewportKeyStore.setKey('value', actualViewport);
  } else {
    viewportKeyStore.setKey('value', mode);
  }

  // Notify root node to trigger coordinated re-render
  const ctx = getCtx();
  ctx.notifyNode(ROOT_NODE_NAME);
};

export const toggleShowAnalytics = () => {
  showAnalyticsStore.set(!showAnalyticsStore.get());
};

export const setHeaderPosition = (position: HeaderPositionState) => {
  headerPositionStore.set(position);
};

export const setMobileHeaderFaded = (faded: boolean) => {
  mobileHeaderFadedStore.set(faded);
};

export const setCanUndo = (canUndo: boolean) => {
  canUndoStore.set(canUndo);
};

export const setCanRedo = (canRedo: boolean) => {
  canRedoStore.set(canRedo);
};

// Reset to default state
export const resetStoryKeepState = () => {
  viewportModeStore.set('auto');
  showAnalyticsStore.set(false);
  headerPositionStore.set('normal');
  settingsPanelOpenStore.set(false);
  mobileHeaderFadedStore.set(false);
  canUndoStore.set(false);
  canRedoStore.set(false);
};

export const brandConfigStore = atom<BrandConfig | null>(null);

export const settingsPanelStore = atom<SettingsPanelSignal | null>(null);
export const stylePanelTargetMemoryStore = atom<Map<string, number>>(
  new Map<string, number>()
);
export const styleElementInfoStore = map<{
  markdownParentId: string | null;
  tagName: string | null;
  overrideNodeId: string | null;
  className: string | null;
}>({
  markdownParentId: null,
  tagName: null,
  overrideNodeId: null,
  className: null,
});

// Style Memory System (persistent across sessions)
export const elementStylesMemoryStore = persistentAtom<ElementStylesMemory>(
  'element-styles-memory:',
  {},
  {
    encode: JSON.stringify,
    decode: JSON.parse,
  }
);

export const parentStylesMemoryStore = persistentAtom<ParentStylesMemory>(
  'parent-styles-memory:',
  {
    parentClasses: [],
    bgColour: null,
  },
  {
    encode: JSON.stringify,
    decode: JSON.parse,
  }
);

export const buttonStylesMemoryStore = persistentAtom<ButtonStylesMemory>(
  'button-styles-memory:',
  {
    buttonClasses: {},
    buttonHoverClasses: {},
  },
  {
    encode: JSON.stringify,
    decode: JSON.parse,
  }
);

// Image Operations Management
export const pendingImageOperationsStore = map<PendingImageOperationsStore>({});

export const setPendingImageOperation = (
  storyFragmentId: string,
  operation: PendingImageOperation | null
) => {
  const current = pendingImageOperationsStore.get();
  pendingImageOperationsStore.set({
    ...current,
    [storyFragmentId]: operation,
  });
};

export const getPendingImageOperation = (
  storyFragmentId: string
): PendingImageOperation | null => {
  return pendingImageOperationsStore.get()[storyFragmentId] || null;
};

export const clearPendingImageOperation = (storyFragmentId: string) => {
  const current = pendingImageOperationsStore.get();
  const updated = { ...current };
  delete updated[storyFragmentId];
  pendingImageOperationsStore.set(updated);
};

export const clearAllPendingImageOperations = () => {
  pendingImageOperationsStore.set({});
};

// Topics Management
export const storyFragmentTopicsStore = map<{
  [storyFragmentId: string]: StoryFragmentTopicsData;
}>({});

// Admin & UI State Flags
export const isAdminStore = atom<boolean>(false);
export const viewportSetStore = atom<boolean>(false);

export const resetStyleElementInfo = () => {
  styleElementInfoStore.set({
    markdownParentId: null,
    tagName: null,
    overrideNodeId: null,
    className: null,
  });
};
