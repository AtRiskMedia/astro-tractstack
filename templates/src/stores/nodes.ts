import { atom, map } from 'nanostores';
import { ulid } from 'ulid';
import { processClassesForViewports } from '@/utils/compositor/reduceNodesClassNames';
import { NotificationSystem } from '@/stores/notificationSystem';
import { cloneDeep, isDeepEqual } from '@/utils/helpers';
import { handleClickEventDefault } from '@/utils/compositor/handleClickEvent';
import allowInsert from '@/utils/compositor/allowInsert';
import { reservedSlugs } from '@/constants';
import {
  NodesHistory,
  PatchOp,
  VERBOSE as VERBOSE_HISTORY,
} from '@/stores/nodesHistory';
import {
  insertAt,
  placeNodeInContext,
  removeFromArray,
} from '@/utils/compositor/nodesHelper';
import {
  labelOf,
  rehydrateEditedChildren,
  registerForTree,
  regenerateCreativePane,
  extractFileIdsFromAst,
  withLabel,
  withoutStoredLinkGuards,
} from '@/utils/compositor/htmlAst';
import { servedNodes } from '@/utils/compositor/creativeIngest';
import { withMade } from '@/utils/compositor/paneMade';
import { MarkdownGenerator } from '@/utils/compositor/nodesMarkdownGenerator';
import { unwrapPlan } from '@/utils/compositor/unwrapPlan';
import {
  isContextPaneNode,
  hasButtonPayload,
  hasTagName,
  isDefined,
  isValidTag,
  isGridLayoutNode,
  toTag,
} from '@/utils/compositor/typeGuards';
import { startLoadingAnimation } from '@/utils/helpers';
import {
  computeStriping,
  parseStriping,
  STRIPING_META_KEY,
  type PaneStripe,
  type StripePaneInput,
} from '@/utils/compositor/striping';
import { lispLexer } from '@/utils/actions/lispLexer';
import { preParseAction } from '@/utils/actions/preParse_Action';
import { settingsPanelStore, pendingHomePageIdStore } from '@/stores/storykeep';
import {
  PaneAddMode,
  StoryFragmentMode,
  ContextPaneMode,
} from '@/types/compositorTypes';
import type {
  HtmlAstNode,
  EditableElementMetadata,
  PanelState,
  BaseNode,
  FlatNode,
  ImpressionNode,
  GridLayoutNode,
  MarkdownPaneFragmentNode,
  MenuNode,
  NodeType,
  BgImageNode,
  PaneNode,
  StoryFragmentNode,
  Tag,
  TemplateGridLayout,
  TemplateMarkdown,
  TemplateNode,
  TemplatePane,
  ToolModeVal,
  ToolAddMode,
  TractStackNode,
  VideoMoment,
  ViewportKey,
  OgImageParams,
  VisualBreakNode,
  BeliefDatum,
  LoadData,
  ArtpackImageNode,
} from '@/types/compositorTypes';
import type { NodeProps, WidgetProps } from '@/types/nodeProps';
import type { CSSProperties } from 'react';
import type { SelectionRange } from '@/stores/selection';
import type { CompositorProps } from '@/components/compositor/Compositor';

// A private deep copy of one pane, every node below it and their child lists.
export type PaneSnapshot = {
  paneId: string;
  nodes: BaseNode[];
  children: [string, string[]][];
};

const blockedClickNodes = new Set<string>(['em', 'strong', 'span']);
export const ROOT_NODE_NAME = 'root';
export const UNDO_REDO_HISTORY_CAPACITY = 500;

function strippedStyles(obj: Record<string, string[]>) {
  return Object.fromEntries(
    Object.entries(obj).map(([key, value]) => [key, value[0]])
  );
}
function addHoverPrefix(str: string): string {
  return str
    .split(' ')
    .map((word) => `hover:${word}`)
    .join(' ');
}

export class NodesContext {
  constructor() {}

  notifications = new NotificationSystem<BaseNode>();
  allNodes = atom<Map<string, BaseNode>>(new Map<string, BaseNode>());
  parentNodes = atom<Map<string, string[]>>(new Map<string, string[]>());
  hasTitle = atom<boolean>(false);
  hasPanes = atom<boolean>(false);
  isTemplate = atom<boolean>(false);
  rootNodeId = atom<string>('');
  clickedNodeId = atom<string>('');
  ghostTextActiveId = atom<string>('');
  clickedParentLayer = atom<number | null>(null);
  activePaneMode = atom<PanelState>({
    paneId: '',
    mode: '',
    panel: '',
  });
  editingNodeId = atom<string | null>(null);
  history = new NodesHistory(this, UNDO_REDO_HISTORY_CAPACITY);

  toolModeValStore = map<{ value: ToolModeVal }>({
    value: 'text',
  });
  toolAddModeStore = map<{ value: ToolAddMode }>({
    value: 'p',
  });

  /**
   * Sets an edit lock on a specific node to prevent re-renders during editing
   * @param nodeId - The node ID to lock, or null to clear the lock
   */
  setEditLock(nodeId: string | null): void {
    this.editingNodeId.set(nodeId);
  }

  /**
   * Checks if a specific node is currently edit-locked
   * @param nodeId - The node ID to check
   * @returns true if the node is locked for editing
   */
  isEditLocked(nodeId: string): boolean {
    return this.editingNodeId.get() === nodeId;
  }

  /**
   * Clears the current edit lock
   */
  clearEditLock(): void {
    this.editingNodeId.set(null);
  }

  /**
   * Cleanup method to handle orphaned edit locks
   */
  cleanupEditState(): void {
    const editingId = this.editingNodeId.get();
    if (editingId) {
      // Check if the node still exists
      const node = this.allNodes.get().get(editingId);
      if (!node) {
        this.clearEditLock();
      }
    }
  }

  notifyNode(nodeId: string, payload?: BaseNode) {
    // Skip notification if this node is edit-locked
    if (this.isEditLocked(nodeId)) {
      // Still notify parent nodes as they may need updates
      const node = this.allNodes.get().get(nodeId);
      if (node && node.parentId) {
        const parentNodeToNotify = this.nodeToNotify(nodeId, node.nodeType);
        if (parentNodeToNotify && parentNodeToNotify !== nodeId) {
          this.notifyNode(parentNodeToNotify, payload);
        }
      }
      return;
    }
    // Original notifyNode implementation
    let notifyNodeId = nodeId;
    if (notifyNodeId === this.rootNodeId.get()) {
      notifyNodeId = ROOT_NODE_NAME;
    }
    if (nodeId === `root`) startLoadingAnimation();
    this.updateHasPanesStatus();
    this.notifications.notify(notifyNodeId, payload);
    // A striped page's panes take their colour from their place: when the
    // page is told to draw again, so are they.
    if (notifyNodeId === ROOT_NODE_NAME) {
      // The root is the page itself, or the tractstack the page hangs under.
      const rootId = this.rootNodeId.get();
      for (const id of [rootId, ...this.getChildNodeIDs(rootId)]) {
        this.notifyStripedPanes(id);
      }
    } else if (
      this.allNodes.get().get(notifyNodeId)?.nodeType === 'StoryFragment'
    ) {
      this.notifyStripedPanes(notifyNodeId);
    }
  }

  // --- Page meta and striping ---------------------------------------------

  // Tells every pane of a page to draw again, when the page is striped (or
  // always, with `always`).
  private notifyStripedPanes(pageId: string, always = false) {
    const page = this.allNodes.get().get(pageId) as
      | StoryFragmentNode
      | undefined;
    if (!page || page.nodeType !== 'StoryFragment') return;
    if (!always && !parseStriping(page.meta?.[STRIPING_META_KEY])) return;
    for (const paneId of page.paneIds || []) {
      this.notifications.notify(paneId);
    }
  }

  // Sets one key of a page's meta, or removes it with null. One undo step
  // that marks the page changed; the key is remembered so the save sends it.
  // Nothing when the value is what the page already has.
  setPageMeta(pageId: string, key: string, value: unknown | null) {
    const page = this.allNodes.get().get(pageId) as
      | StoryFragmentNode
      | undefined;
    if (!page || page.nodeType !== 'StoryFragment') return;
    const current = page.meta?.[key];
    if (value === null ? current === undefined : isDeepEqual(current, value)) {
      return;
    }

    const before = cloneDeep(page);
    const meta = { ...(page.meta || {}) };
    if (value === null) delete meta[key];
    else meta[key] = cloneDeep(value);
    const after = cloneDeep({
      ...page,
      meta,
      metaChanged: Array.from(new Set([...(page.metaChanged || []), key])),
      isChanged: true,
    }) as StoryFragmentNode;
    if (Object.keys(meta).length === 0) delete after.meta;

    const install = (ctx: NodesContext, node: StoryFragmentNode) => {
      const current = ctx.allNodes.get().get(pageId) as
        | StoryFragmentNode
        | undefined;
      if (!current) return;
      // Only the meta is put back: the page's panes and settings may have
      // changed in other steps.
      const next = { ...current, isChanged: true } as StoryFragmentNode;
      if (node.meta) next.meta = cloneDeep(node.meta);
      else delete next.meta;
      next.metaChanged = Array.from(
        new Set([...(current.metaChanged || []), key])
      );
      const newNodes = new Map(ctx.allNodes.get());
      newNodes.set(pageId, next);
      ctx.allNodes.set(newNodes);
      ctx.notifyNode(pageId);
      ctx.notifyStripedPanes(pageId, true);
    };

    install(this, after);
    if (this.isTemplate.get()) return;
    this.history.addPatch({
      op: PatchOp.REPLACE,
      undo: (ctx) => install(ctx, before),
      redo: (ctx) => install(ctx, after),
    });
  }

  // The page a pane is on in this context, if it is on one.
  private pageOfPane(paneId: string): StoryFragmentNode | undefined {
    const pane = this.allNodes.get().get(paneId);
    if (!pane?.parentId) return undefined;
    const page = this.allNodes.get().get(pane.parentId);
    return page?.nodeType === 'StoryFragment'
      ? (page as StoryFragmentNode)
      : undefined;
  }

  // What the striping rule needs to know about each pane of a page, in order.
  getStripeInputs(pageId: string): StripePaneInput[] {
    const allNodes = this.allNodes.get();
    const page = allNodes.get(pageId) as StoryFragmentNode | undefined;
    if (!page || page.nodeType !== 'StoryFragment') return [];
    return (page.paneIds || []).map((id) => {
      const pane = allNodes.get(id) as PaneNode | undefined;
      const breakNode = this.getChildNodeIDs(id)
        .map((childId) => allNodes.get(childId))
        .find(
          (child) =>
            child?.nodeType === 'BgPane' &&
            (child as VisualBreakNode).type === 'visual-break'
        ) as VisualBreakNode | undefined;
      const input: StripePaneInput = { id };
      if (pane?.bgColour) input.ownColour = pane.bgColour;
      if (breakNode) {
        input.isBreak = true;
        input.breakVariant =
          breakNode.breakDesktop?.image ||
          breakNode.breakTablet?.image ||
          breakNode.breakMobile?.image ||
          '';
      }
      return input;
    });
  }

  // What striping gives a pane: nothing when its page is not striped, or it
  // is on no page.
  getPaneStripe(paneId: string): PaneStripe | undefined {
    const page = this.pageOfPane(paneId);
    if (!page) return undefined;
    const pair = parseStriping(page.meta?.[STRIPING_META_KEY]);
    if (!pair) return undefined;
    return computeStriping(this.getStripeInputs(page.id), pair)[paneId];
  }

  // The text colours used in a pane: every textCOLOR of its class maps, on
  // any tag, node or viewport, as stored (a Tailwind colour name or a hex).
  getPaneTextColours(paneId: string): string[] {
    const allNodes = this.allNodes.get();
    const found = new Set<string>();
    const collect = (viewports: unknown) => {
      if (!viewports || typeof viewports !== 'object') return;
      Object.values(viewports as Record<string, unknown>).forEach((classes) => {
        const colour = (classes as Record<string, unknown> | undefined)
          ?.textCOLOR;
        if (typeof colour === 'string' && colour) found.add(colour);
      });
    };
    for (const id of this.paneSubtreeIds(paneId)) {
      const node = allNodes.get(id) as
        | (BaseNode & {
            defaultClasses?: Record<string, unknown>;
            overrideClasses?: unknown;
          })
        | undefined;
      if (!node) continue;
      if (node.defaultClasses) {
        Object.values(node.defaultClasses).forEach(collect);
      }
      collect(node.overrideClasses);
    }
    return [...found];
  }

  // The panes of a page that have a colour of their own: a stored bgColour,
  // or for a break a stored shape colour.
  getPanesWithOwnColour(pageId: string): string[] {
    const allNodes = this.allNodes.get();
    const page = allNodes.get(pageId) as StoryFragmentNode | undefined;
    if (!page || page.nodeType !== 'StoryFragment') return [];
    return (page.paneIds || []).filter((id) => {
      const pane = allNodes.get(id) as PaneNode | undefined;
      if (pane?.bgColour) return true;
      return this.getChildNodeIDs(id).some((childId) => {
        const child = allNodes.get(childId) as VisualBreakNode | undefined;
        return (
          child?.nodeType === 'BgPane' &&
          child.type === 'visual-break' &&
          !!(
            child.breakDesktop?.svgFill ||
            child.breakTablet?.svgFill ||
            child.breakMobile?.svgFill
          )
        );
      });
    });
  }

  // Reset pane colours: removes the own colour of the given panes (and the
  // stored colours of those that are breaks), so each shows what its page
  // gives it. One undo step.
  resetPaneColours(paneIds: string[]) {
    const allNodes = this.allNodes.get();
    const changed: BaseNode[] = [];
    for (const id of new Set(paneIds)) {
      const pane = allNodes.get(id) as PaneNode | undefined;
      if (!pane || pane.nodeType !== 'Pane') continue;
      const cleared = cloneDeep(pane);
      delete cleared.bgColour;
      changed.push(cleared);
      for (const childId of this.getChildNodeIDs(id)) {
        const child = allNodes.get(childId) as VisualBreakNode | undefined;
        if (child?.nodeType !== 'BgPane' || child.type !== 'visual-break') {
          continue;
        }
        const clearedBreak = cloneDeep(child);
        if (clearedBreak.breakDesktop) clearedBreak.breakDesktop.svgFill = '';
        if (clearedBreak.breakTablet) clearedBreak.breakTablet.svgFill = '';
        if (clearedBreak.breakMobile) clearedBreak.breakMobile.svgFill = '';
        changed.push(clearedBreak);
      }
    }
    if (changed.length > 0) this.modifyNodes(changed);
  }

  // Whether a page is striped.
  isPageStriped(pageId: string): boolean {
    const page = this.allNodes.get().get(pageId) as
      | StoryFragmentNode
      | undefined;
    return !!page && !!parseStriping(page.meta?.[STRIPING_META_KEY]);
  }

  getPanelMode(nodeId: string, panel: string): string {
    const activeMode = this.activePaneMode.get();
    if (activeMode.panel === panel && activeMode.paneId === nodeId) {
      return activeMode.mode;
    }
    return '';
  }

  setPanelMode(nodeId: string, panel: string, mode: string) {
    this.closeAllPanelsExcept(nodeId, panel);
    this.activePaneMode.set({
      paneId: nodeId,
      panel: panel,
      mode: mode,
    });
  }

  getPaneAddMode(nodeId: string): PaneAddMode {
    const mode = this.getPanelMode(nodeId, 'add');
    return mode ? (mode as PaneAddMode) : PaneAddMode.DEFAULT;
  }

  setPaneAddMode(nodeId: string, mode: PaneAddMode) {
    this.setPanelMode(nodeId, 'add', mode);
  }

  getContextPaneMode(nodeId: string): ContextPaneMode {
    const mode = this.getPanelMode(nodeId, 'context');
    return mode ? (mode as ContextPaneMode) : ContextPaneMode.DEFAULT;
  }

  setContextPaneMode(nodeId: string, mode: ContextPaneMode) {
    this.setPanelMode(nodeId, 'context', mode);
  }

  getStoryFragmentMode(nodeId: string): StoryFragmentMode {
    const mode = this.getPanelMode(nodeId, 'storyfragment');
    return mode ? (mode as StoryFragmentMode) : StoryFragmentMode.DEFAULT;
  }

  setStoryFragmentMode(nodeId: string, mode: StoryFragmentMode) {
    this.setPanelMode(nodeId, 'storyfragment', mode);
  }

  closeAllPanels() {
    this.activePaneMode.set({
      paneId: '',
      panel: '',
      mode: '',
    });
  }

  closeAllPanelsExcept(nodeId: string, panel: string) {
    if (panel === 'styles-memory') {
      return;
    }
    const currentPanel = this.activePaneMode.get();
    if (currentPanel.paneId !== nodeId || currentPanel.panel !== panel) {
      settingsPanelStore.set(null);
    }
  }

  ogImageParamsStore = map<Record<string, OgImageParams>>({});

  getOgImageParams(nodeId: string): OgImageParams {
    const params = this.ogImageParamsStore.get()[nodeId];
    return (
      params || {
        textColor: '#fcfcfc',
        bgColor: '#10120d',
        fontSize: undefined,
      }
    );
  }

  setOgImageParams(nodeId: string, params: Partial<OgImageParams>): void {
    const currentParams = this.getOgImageParams(nodeId);
    this.ogImageParamsStore.setKey(nodeId, {
      ...currentParams,
      ...params,
    });
  }

  updateHasPanesStatus() {
    const allNodes = this.allNodes.get();
    const storyFragments = Array.from(allNodes.values()).filter(
      (node) => node.nodeType === 'StoryFragment'
    );
    const hasPanes = storyFragments.some(
      (node) => 'paneIds' in node && (node.paneIds as string[]).length > 0
    );
    this.hasPanes.set(hasPanes);
  }

  // Clears the changed flag of the given nodes in one new map: no history, no notify.
  // The save calls it once the whole save has succeeded.
  cleanNodes(nodeIds: string[]) {
    const current = this.allNodes.get();
    const newNodes = new Map(current);
    for (const nodeId of nodeIds) {
      const node = current.get(nodeId);
      if (!node || !node.isChanged) continue;
      const cleanedNode = { ...node };
      delete cleanedNode.isChanged;
      // A saved page or pane has sent its changed meta keys.
      if (cleanedNode.nodeType === 'StoryFragment') {
        delete (cleanedNode as StoryFragmentNode).metaChanged;
      }
      if (cleanedNode.nodeType === 'Pane') {
        delete (cleanedNode as PaneNode).metaChanged;
      }
      newNodes.set(nodeId, cleanedNode);
    }
    this.allNodes.set(newNodes);
  }

  getDirtyNodes(): BaseNode[] {
    const allNodes = Array.from(this.allNodes.get().values());
    return allNodes.filter(
      (node): node is BaseNode => 'isChanged' in node && node.isChanged === true
    );
  }

  clearUndoHistory() {
    this.history.clearHistory();
  }

  // The ids of a pane and of every node below it, following the child lists.
  private paneSubtreeIds(paneId: string): string[] {
    const parentNodes = this.parentNodes.get();
    const ids = new Set<string>();
    const queue = [paneId];
    while (queue.length > 0) {
      const id = queue.shift()!;
      if (ids.has(id)) continue;
      ids.add(id);
      queue.push(...(parentNodes.get(id) || []));
    }
    return [...ids];
  }

  // Deep copy of a pane for a history patch: taken before an action, handed
  // back to restorePane by its undo.
  snapshotPane(paneId: string): PaneSnapshot {
    const allNodes = this.allNodes.get();
    const parentNodes = this.parentNodes.get();
    const nodes: BaseNode[] = [];
    const children: [string, string[]][] = [];
    for (const id of this.paneSubtreeIds(paneId)) {
      const node = allNodes.get(id);
      if (node) nodes.push(node);
      const list = parentNodes.get(id);
      if (list) children.push([id, list]);
    }
    return cloneDeep({ paneId, nodes, children });
  }

  // Puts a pane back as the snapshot holds it: removes what is below the pane
  // now (nodes the action made included) and installs fresh copies, so the
  // stored snapshot never becomes live and can be restored again.
  restorePane(snapshot: PaneSnapshot) {
    const fresh = cloneDeep(snapshot);
    const allNodes = new Map(this.allNodes.get());
    const parentNodes = new Map(this.parentNodes.get());
    const removed = new Set(this.paneSubtreeIds(snapshot.paneId));
    for (const id of removed) {
      allNodes.delete(id);
      parentNodes.delete(id);
    }
    for (const node of fresh.nodes) {
      allNodes.set(node.id, node);
    }
    for (const [id, list] of fresh.children) {
      parentNodes.set(id, list);
    }
    this.allNodes.set(allNodes);
    this.parentNodes.set(parentNodes);
  }

  // Runs a change to one pane (its settings, or anything below it) as one
  // undo step that marks the pane changed. The change itself records nothing:
  // the step holds the pane before and after it, so undo and redo put back
  // the same nodes with the same ids.
  private changePane(paneId: string, change: () => void) {
    const before = this.snapshotPane(paneId);
    change();
    this.touchPanes([paneId]);

    if (this.isTemplate.get()) return;
    const after = this.snapshotPane(paneId);
    const replay = (ctx: NodesContext, snapshot: PaneSnapshot) => {
      ctx.restorePane(snapshot);
      ctx.touchPanes([paneId]);
    };
    if (VERBOSE_HISTORY) console.log('[Nodes] Action: changePane', { paneId });
    this.history.addPatch({
      op: PatchOp.REPLACE,
      undo: (ctx) => replay(ctx, before),
      redo: (ctx) => replay(ctx, after),
    });
  }

  getChildNodeIDs(parentNodeId: string): string[] {
    const returnVal = this.parentNodes.get()?.get(parentNodeId) || [];
    return returnVal;
  }

  setClickedParentLayer(layer: number | null) {
    this.clickedParentLayer.set(layer);
  }

  handleEraseEvent(nodeId: string) {
    const node = this.allNodes.get().get(nodeId) as FlatNode;
    if (!node) return;
    switch (node.nodeType) {
      case `Pane`: {
        const storyfragmentNodeId = this.getClosestNodeTypeFromId(
          nodeId,
          'StoryFragment'
        );
        const storyfragmentNode = cloneDeep(
          this.allNodes.get().get(storyfragmentNodeId)
        ) as StoryFragmentNode;
        this.modifyNodes([{ ...storyfragmentNode }]);
        break;
      }
      case `TagElement`: {
        const paneNodeId = this.getClosestNodeTypeFromId(nodeId, 'Pane');
        const paneNode = cloneDeep(
          this.allNodes.get().get(paneNodeId)
        ) as PaneNode;
        this.modifyNodes([{ ...paneNode }]);
        break;
      }
      default:
    }
  }

  handleClickEvent(dblClick: boolean = false) {
    const toolModeVal = this.toolModeValStore.get().value;
    const node = this.allNodes.get().get(this.clickedNodeId.get()) as FlatNode;
    if (!node) return;

    // click handler based on toolModeVal
    switch (toolModeVal) {
      case `text`:
        if (
          dblClick &&
          node.nodeType === 'TagElement' &&
          'tagName' in node &&
          (node.tagName === 'a' || node.tagName === 'button')
        ) {
          handleClickEventDefault(
            node,
            dblClick,
            this.clickedParentLayer.get()
          );
        }
        if (dblClick && ![`Markdown`].includes(node.nodeType)) {
          handleClickEventDefault(
            node,
            dblClick,
            this.clickedParentLayer.get()
          );
        }
        break;
      default:
    }
    // reset on parentLayer
    this.setClickedParentLayer(null);
  }

  // Wraps the selected words in a link. Resolves with the link's id, or null
  // when the selection cannot be wrapped (nothing changes then).
  public async wrapRangeInAnchor(
    range: SelectionRange
  ): Promise<string | null> {
    const wrapper: FlatNode = {
      id: `a-${ulid()}`,
      nodeType: 'TagElement',
      parentId: range.lcaNodeId,
      tagName: 'a',
      href: '#',
      overrideClasses: {},
    };
    return this.wrapRange(range, () => wrapper);
  }

  /**
   * Wraps the nodes of a word selection in a new element, as one undo step.
   * The splits and the wrap are computed on copies of the maps and written
   * only when every part succeeded: a selection that cannot be wrapped
   * changes nothing and records nothing. Ids are made once, so a redo puts
   * back the same nodes.
   */
  private wrapRange(
    range: SelectionRange,
    makeWrapper: (wrapped: FlatNode[]) => FlatNode
  ): Promise<string | null> {
    const { startNodeId, endNodeId, lcaNodeId, blockNodeId } = range;
    if (!startNodeId || !endNodeId || !lcaNodeId || !blockNodeId) {
      return Promise.resolve(null);
    }

    const allNodes = new Map(this.allNodes.get());
    const parentNodes = new Map(this.parentNodes.get());

    // The first and the last node to wrap, after the splits.
    let firstId: string | null;
    let lastId: string | null;
    if (startNodeId === endNodeId) {
      const head = this._splitTextNode(
        allNodes,
        parentNodes,
        endNodeId,
        range.endCharOffset
      ).left;
      firstId = head
        ? this._splitTextNode(
            allNodes,
            parentNodes,
            head,
            range.startCharOffset
          ).right
        : null;
      lastId = firstId;
    } else {
      lastId = this._splitTextNode(
        allNodes,
        parentNodes,
        endNodeId,
        range.endCharOffset
      ).left;
      firstId = this._splitTextNode(
        allNodes,
        parentNodes,
        startNodeId,
        range.startCharOffset
      ).right;
    }

    const siblings = parentNodes.get(lcaNodeId) || [];
    const firstIndex = firstId ? siblings.indexOf(firstId) : -1;
    const lastIndex = lastId ? siblings.indexOf(lastId) : -1;
    if (firstIndex === -1 || lastIndex < firstIndex) {
      return Promise.resolve(null);
    }

    const wrappedIds = siblings.slice(firstIndex, lastIndex + 1);
    const wrapped = wrappedIds.map((id) => allNodes.get(id) as FlatNode);
    const wrapper = makeWrapper(wrapped);
    allNodes.set(wrapper.id, wrapper);
    for (const node of wrapped) {
      allNodes.set(node.id, { ...node, parentId: wrapper.id });
    }
    parentNodes.set(wrapper.id, wrappedIds);
    parentNodes.set(lcaNodeId, [
      ...siblings.slice(0, firstIndex),
      wrapper.id,
      ...siblings.slice(lastIndex + 1),
    ]);

    this.changePane(this.getClosestNodeTypeFromId(blockNodeId, 'Pane'), () => {
      this.allNodes.set(allNodes);
      this.parentNodes.set(parentNodes);
    });

    return new Promise((resolve) => setTimeout(() => resolve(wrapper.id), 310));
  }

  applyShellToPane(paneId: string, template: TemplatePane) {
    const allNodesMap = this.allNodes.get();
    const originalPane = allNodesMap.get(paneId);
    if (!originalPane) return;

    const nodesToUpdate: BaseNode[] = [];

    let paneNode = cloneDeep(originalPane) as PaneNode;
    if (template.bgColour) {
      paneNode.bgColour = template.bgColour;
    }
    if (template.htmlAst) {
      paneNode.htmlAst = template.htmlAst;
    }
    // The step that made the template says what made it: that goes to the
    // front of the pane's own history (Re-Style, Re-Color).
    const made = template.meta?.made?.[0];
    if (made) paneNode = withMade(paneNode, made);
    // A section of a first draft keeps what it was made from, with what was asked now.
    if (template.meta?.brief) {
      paneNode = {
        ...paneNode,
        meta: { ...paneNode.meta, brief: template.meta.brief },
        metaChanged: Array.from(
          new Set([...(paneNode.metaChanged || []), 'brief'])
        ),
      };
    }
    nodesToUpdate.push(paneNode);

    const childrenIds = this.getChildNodeIDs(paneId);

    const gridNodeRaw = childrenIds
      .map((id) => allNodesMap.get(id))
      .find((n) => n?.nodeType === 'GridLayoutNode');

    if (gridNodeRaw && template.gridLayout) {
      const gridLayoutNode = cloneDeep(gridNodeRaw) as GridLayoutNode;

      if (template.gridLayout.parentClasses) {
        gridLayoutNode.parentClasses = template.gridLayout.parentClasses;
      }
      if (template.gridLayout.defaultClasses) {
        gridLayoutNode.defaultClasses = template.gridLayout.defaultClasses;
      }
      nodesToUpdate.push(gridLayoutNode);

      if (
        template.gridLayout.nodes &&
        Array.isArray(template.gridLayout.nodes)
      ) {
        const columnIds = this.getChildNodeIDs(gridLayoutNode.id);

        columnIds.forEach((colId, index) => {
          const templateCol = template.gridLayout!.nodes![index];
          const colNodeRaw = allNodesMap.get(colId);
          if (templateCol && colNodeRaw) {
            const liveColNode = cloneDeep(
              colNodeRaw
            ) as MarkdownPaneFragmentNode;
            liveColNode.gridClasses = templateCol.gridClasses;
            nodesToUpdate.push(liveColNode);
          }
        });
      }
    } else {
      const markdownNodes = childrenIds
        .map((id) => allNodesMap.get(id))
        .filter(
          (n) => n?.nodeType === 'Markdown'
        ) as MarkdownPaneFragmentNode[];

      if (markdownNodes.length > 0 && template.markdown) {
        const primaryMarkdown = cloneDeep(markdownNodes[0]);

        if (template.markdown.parentClasses) {
          primaryMarkdown.parentClasses = template.markdown.parentClasses;
        }
        if (template.markdown.defaultClasses) {
          primaryMarkdown.defaultClasses = template.markdown.defaultClasses;
        }
        nodesToUpdate.push(primaryMarkdown);
      }
    }

    // Force a fresh history entry for this operation
    this.modifyNodes(nodesToUpdate, { merge: false });
  }

  // The running creative-pane asset edit of each pane. A pane takes one at a
  // time, each from the pane the one before it left, so an edit whose compile
  // answers late cannot overwrite a newer one.
  private creativeAssetEdits = new Map<string, Promise<void>>();

  /**
   * Changes an image, link or button of a creative pane and recompiles its CSS.
   * Rejects when the compile fails; the pane is then left as it was.
   */
  updateCreativeAsset(
    paneId: string,
    astId: string,
    updates: Partial<EditableElementMetadata>
  ): Promise<void> {
    const previous = this.creativeAssetEdits.get(paneId) ?? Promise.resolve();
    const edit = previous
      .catch(() => {})
      .then(() => this.applyCreativeAsset(paneId, astId, updates));
    this.creativeAssetEdits.set(paneId, edit);
    const forget = () => {
      if (this.creativeAssetEdits.get(paneId) === edit)
        this.creativeAssetEdits.delete(paneId);
    };
    edit.then(forget, forget);
    return edit;
  }

  private async applyCreativeAsset(
    paneId: string,
    astId: string,
    updates: Partial<EditableElementMetadata>
  ) {
    for (;;) {
      const originalPane = this.allNodes.get().get(paneId);
      if (!originalPane || originalPane.nodeType !== 'Pane') return;
      const basePayload = (originalPane as PaneNode).htmlAst;
      if (!basePayload) return;

      if (updates.tagName === 'a' && updates.buttonPayload?.callbackPayload) {
        try {
          const config = (window as any).TRACTSTACK_CONFIG || {};
          const lexed = lispLexer(updates.buttonPayload.callbackPayload);

          const resolvedHref = preParseAction(
            lexed,
            (originalPane as PaneNode).slug,
            !!(originalPane as PaneNode).isContextPane,
            config
          );

          if (resolvedHref) {
            updates.href = resolvedHref;
          }
        } catch (e) {
          console.warn('[Nodes] Failed to resolve href from ActionLisp:', e);
        }
      }

      const newHtmlAst = await regenerateCreativePane(
        basePayload,
        astId,
        updates
      );

      // The pane's text was edited while the CSS compiled: start again from it.
      const currentPane = this.allNodes.get().get(paneId) as
        | PaneNode
        | undefined;
      if (currentPane?.htmlAst !== basePayload) continue;

      const paneNode = cloneDeep(currentPane) as PaneNode;
      paneNode.htmlAst = newHtmlAst;
      this.modifyNodes([paneNode]);
      return;
    }
  }

  /**
   * Changes the words of a link or button in a creative pane. Only the text
   * inside its node changes: no attribute, no CSS, no record of the editor's.
   * It goes through the store's normal change path, so undo and the
   * unsaved-work guard cover it. Answers false when nothing was changed.
   */
  updateCreativeLabel(paneId: string, astId: string, label: string): boolean {
    const originalPane = this.allNodes.get().get(paneId);
    if (!originalPane || originalPane.nodeType !== 'Pane') return false;
    const htmlAst = (originalPane as PaneNode).htmlAst;
    if (!htmlAst || labelOf(htmlAst.tree, astId) === label) return false;
    const tree = withLabel(htmlAst.tree, astId, label);
    if (!tree) return false;
    const paneNode = cloneDeep(originalPane) as PaneNode;
    paneNode.htmlAst = { ...paneNode.htmlAst!, tree };
    this.modifyNodes([paneNode], { merge: false });
    return true;
  }

  /**
   * Saves a text edit in a creative pane: the children of one text element.
   * htmlContent is the element's HTML with the editor's own marks taken off
   * (editedHtmlOf). An element that was there before keeps its attributes as
   * the pane holds them; the editor's records are brought in line with the
   * tree; a click guard an older build stored on a link is removed.
   *
   * Pasted rich text can bring in anything, so the new children are then put
   * to the backend's check and replaced by what the live page serves, as at
   * ingest. That second step changes the pane only when the page would remove
   * something, and only if the pane has not been edited again meanwhile.
   *
   * Answers the tags of the links, buttons and images the edit removed, for
   * the canvas to tell the user.
   */
  updateCreativePane(
    paneId: string,
    containerId: string,
    htmlContent: string
  ): string[] {
    const originalPane = this.allNodes.get().get(paneId);
    if (!originalPane || originalPane.nodeType !== 'Pane') return [];

    const paneNode = cloneDeep(originalPane) as PaneNode;
    if (!('htmlAst' in paneNode) || !paneNode.htmlAst) return [];

    const find = (nodes: HtmlAstNode[]): HtmlAstNode | null => {
      for (const node of nodes) {
        if (node.id === containerId) return node;
        const inner = node.children ? find(node.children) : null;
        if (inner) return inner;
      }
      return null;
    };

    const container = find(paneNode.htmlAst.tree);
    if (!container) return [];
    const { children, editableElements, removed } = rehydrateEditedChildren(
      htmlContent,
      container
    );
    container.children = children;
    paneNode.htmlAst.tree = withoutStoredLinkGuards(paneNode.htmlAst.tree);
    paneNode.htmlAst.editableElements = registerForTree(
      paneNode.htmlAst.tree,
      paneNode.htmlAst.editableElements,
      editableElements
    );
    this.modifyNodes([paneNode], { merge: false });

    const saved = (this.allNodes.get().get(paneId) as PaneNode | undefined)
      ?.htmlAst;
    void servedNodes([{ tag: container.tag, children }]).then((served) => {
      const kept = served?.length === 1 ? served[0].children || [] : null;
      // The backend leaves out an empty list of children; that is no change.
      const plain = (nodes: HtmlAstNode[]) =>
        JSON.stringify(nodes, (key, value) =>
          key === 'children' && Array.isArray(value) && value.length === 0
            ? undefined
            : value
        );
      if (!kept || plain(kept) === plain(children)) return;
      const current = this.allNodes.get().get(paneId) as PaneNode | undefined;
      if (!current?.htmlAst || current.htmlAst !== saved) return;
      const next = cloneDeep(current) as PaneNode;
      const target = find(next.htmlAst!.tree);
      if (!target) return;
      target.children = kept;
      next.htmlAst!.editableElements = registerForTree(
        next.htmlAst!.tree,
        next.htmlAst!.editableElements
      );
      this.modifyNodes([next], { merge: false });
    });
    return removed;
  }

  /**
   * Splits a text node in two at a character offset, in the given maps
   * (copies the caller owns; nothing live is touched). The left part keeps
   * the node's id and the right part is a new node after it. At offset 0 the
   * whole node is the right part and at its end the whole node is the left
   * part: no empty text node is made. A node that is not text gives neither.
   */
  private _splitTextNode(
    allNodes: Map<string, BaseNode>,
    parentNodes: Map<string, string[]>,
    nodeId: string,
    offset: number
  ): { left: string | null; right: string | null } {
    const node = allNodes.get(nodeId) as FlatNode | undefined;
    if (!node || node.tagName !== 'text' || typeof node.copy !== 'string') {
      return { left: null, right: null };
    }
    if (offset <= 0) return { left: null, right: nodeId };
    if (offset >= node.copy.length) return { left: nodeId, right: null };

    const right: FlatNode = {
      id: ulid(),
      nodeType: 'TagElement',
      parentId: node.parentId,
      tagName: 'text',
      copy: node.copy.substring(offset),
    };
    allNodes.set(nodeId, {
      ...node,
      copy: node.copy.substring(0, offset),
    } as FlatNode);
    allNodes.set(right.id, right);
    const siblings = parentNodes.get(node.parentId!) || [];
    parentNodes.set(
      node.parentId!,
      insertAt(siblings, right.id, siblings.indexOf(nodeId) + 1)
    );
    return { left: nodeId, right: right.id };
  }

  /**
   * Wraps the selected words in a new formatting element, as one undo step.
   *
   * @param range - The selection range state.
   * @param tagName - The tag name for the wrapper element (e.g., 'span').
   * @param options - wordCarousel: the span is made as a Word Carousel of the
   *   wrapped text, in the same history step.
   * @returns A Promise that resolves with the new wrapper node's ID, or null.
   */
  public async wrapRangeInSpan(
    range: SelectionRange,
    tagName: 'span',
    options?: { wordCarousel?: boolean }
  ): Promise<string | null> {
    const wrapperId = ulid();
    return this.wrapRange(range, (wrapped) => {
      const wrapper: FlatNode = {
        id: wrapperId,
        nodeType: 'TagElement',
        parentId: range.lcaNodeId,
        tagName,
      };
      if (options?.wordCarousel) {
        const initialText = wrapped.map((node) => node.copy || '').join('');
        wrapper.wordCarouselPayload = {
          words: initialText ? [initialText] : [],
          speed: 2,
        };
      }
      return wrapper;
    });
  }

  private clickTimer: number | null = null;
  private DOUBLE_CLICK_DELAY = 300;
  private isProcessingDoubleClick = false;
  private lastProcessedTime = 0;

  setClickedNodeId(nodeId: string, dblClick: boolean = false) {
    //settingsPanelStore.set(null);
    const now = Date.now();
    // Prevent processing if we're too close to the last event
    if (now - this.lastProcessedTime < 50 || this.isProcessingDoubleClick)
      return;
    let node = this.allNodes.get().get(nodeId) as FlatNode;
    if (node && 'tagName' in node) {
      while (node.parentId !== null && blockedClickNodes.has(node.tagName)) {
        node = this.allNodes.get().get(node.parentId) as FlatNode;
      }
      if (!node) return;
    }

    // Handle double click
    if (dblClick) {
      if (this.clickTimer) {
        window.clearTimeout(this.clickTimer);
        this.clickTimer = null;
      }
      this.isProcessingDoubleClick = true;
      this.clickedNodeId.set(node.id);
      this.lastProcessedTime = now;
      window.setTimeout(() => {
        this.isProcessingDoubleClick = false;
      }, 100);
      this.handleClickEvent(true);
      return;
    }

    // Handle single click with delay for potential double click
    if (this.clickTimer) {
      window.clearTimeout(this.clickTimer);
    }
    this.clickTimer = window.setTimeout(() => {
      if (!this.isProcessingDoubleClick) {
        this.clickTimer = null;
        this.clickedNodeId.set(node.id);
        this.lastProcessedTime = Date.now();
        this.handleClickEvent(false);
      }
    }, this.DOUBLE_CLICK_DELAY);
  }

  // New empty containers, never .clear(): a save still running, or a history
  // patch, may hold the old ones.
  clearAll() {
    this.allNodes.set(new Map<string, BaseNode>());
    this.parentNodes.set(new Map<string, string[]>());
    this.rootNodeId.set('');
    this.notifications.clear();
  }

  buildNodesTreeFromRowDataMadeNodes(nodes: LoadData | null) {
    if (nodes !== null) {
      this.clearAll();
      // Undo history and the editing state belong to the tree that was just
      // dropped: every way into the editor rebuilds here.
      this.history.clearHistory();
      this.editingNodeId.set(null);
      this.clickedNodeId.set('');
      this.clickedParentLayer.set(null);
      this.ghostTextActiveId.set('');
      this.hasTitle.set(false);
      // A home page chosen in an earlier editor and never saved does not carry over.
      pendingHomePageIdStore.set(null);
      //if (nodes?.fileNodes) this.addNodes(nodes.fileNodes);
      if (nodes?.menuNodes) this.addNodes(nodes.menuNodes);
      //if (nodes?.resourceNodes) this.addNodes(nodes.resourceNodes);
      if (nodes?.tractstackNodes) this.addNodes(nodes.tractstackNodes);
      // IMPORTANT!
      // pane nodes have to be added BEFORE StoryFragment nodes so they can register in this.allNodes
      if (nodes?.paneNodes) this.addNodes(nodes.paneNodes);
      // add childNodes after panes
      if (nodes?.childNodes) this.addNodes(nodes.childNodes);
      // then storyfragment nodes will link pane nodes from above
      // then add storyfragmentNodes
      if (nodes?.storyfragmentNodes) this.addNodes(nodes.storyfragmentNodes);

      this.dropForeignChildEntries();
      this.updateHasPanesStatus();
    }
  }

  // A node stored under two parents (a block saved in two panes) has one copy
  // here, the last one loaded. It stays only in the list of the parent that
  // copy names; the other pane drops it at its next save.
  private dropForeignChildEntries() {
    const allNodes = this.allNodes.get();
    let healed: Map<string, string[]> | null = null;
    for (const [parentId, children] of this.parentNodes.get()) {
      const kept = children.filter((id) => {
        const node = allNodes.get(id);
        if (!node || node.parentId === parentId) return true;
        console.warn(
          `[Nodes] ${id} is stored in pane ${this.paneOf(parentId)} and in pane ${this.paneOf(node.parentId || '')}; the editor keeps it in the second.`
        );
        return false;
      });
      if (kept.length !== children.length) {
        healed ??= new Map(this.parentNodes.get());
        healed.set(parentId, kept);
      }
    }
    if (healed) this.parentNodes.set(healed);
  }

  // The pane a node belongs to; the node itself when it is a pane.
  private paneOf(nodeId: string): string {
    const node = this.allNodes.get().get(nodeId);
    if (node?.nodeType === 'Pane') return nodeId;
    return this.getClosestNodeTypeFromId(nodeId, 'Pane');
  }

  // Marks the panes changed without recording (that is what makes Save
  // appear) and re-renders them. Moves and deletes call it forward, in undo
  // and in redo, so a pane an undo touched is saved again.
  private touchPanes(paneIds: string[]) {
    for (const paneId of new Set(paneIds)) {
      const paneNode = this.allNodes.get().get(paneId);
      if (!paneNode || paneNode.nodeType !== 'Pane') continue;
      if (!paneNode.isChanged) {
        this.modifyNodes([{ ...paneNode }], {
          notify: false,
          recordHistory: false,
        });
      }
      this.notifyNode(paneId);
    }
  }

  linkChildToParent(
    nodeId: string,
    parentId: string,
    specificIndex: number = -1
  ) {
    const parentNodes = new Map(this.parentNodes.get());
    const children = parentNodes.get(parentId) || [];
    parentNodes.set(
      parentId,
      insertAt(
        children,
        nodeId,
        specificIndex === -1 ? children.length : specificIndex
      )
    );
    this.parentNodes.set(parentNodes);
  }

  addNode(data: BaseNode) {
    this.addNodes([data]);
  }

  // Adds the nodes through one new Map per store and a new array per child
  // list it touches: nothing that was live is changed in place. A list never
  // holds an id twice: an id that comes again takes the last place, where the
  // backend renders a repeated id.
  addNodes(nodes: BaseNode[]) {
    if (nodes.length === 0) return;
    const allNodes = new Map(this.allNodes.get());
    const parentNodes = new Map(this.parentNodes.get());
    // Child lists this call has already replaced with its own array.
    const ownLists = new Set<string>();
    const link = (nodeId: string, parentId: string) => {
      if (ownLists.has(parentId)) {
        const children = parentNodes.get(parentId)!;
        const at = children.indexOf(nodeId);
        if (at !== -1) children.splice(at, 1);
        children.push(nodeId);
      } else {
        parentNodes.set(parentId, [
          ...removeFromArray(parentNodes.get(parentId) || [], nodeId),
          nodeId,
        ]);
        ownLists.add(parentId);
      }
    };

    for (const data of nodes) {
      allNodes.set(data.id, data);

      // root node
      if (data.parentId === null) {
        if (this.rootNodeId.get().length === 0) this.rootNodeId.set(data.id);
        continue;
      }

      // if storyfragment then iterate over its paneIDs
      if (data.nodeType === 'StoryFragment') {
        const storyFragment = data as StoryFragmentNode;
        link(data.id, data.parentId);

        storyFragment.paneIds.forEach((paneId: string) => {
          // pane should already exist by now, tell it where it belongs to
          const pane = allNodes.get(paneId);
          if (pane && pane.parentId !== data.id) {
            allNodes.set(paneId, { ...pane, parentId: data.id });
          }
          link(paneId, data.id);
        });
        // skip panes, they get linked along with story fragment
      } else if (data.nodeType !== 'Pane') {
        link(data.id, data.parentId);
      }
    }

    this.allNodes.set(allNodes);
    this.parentNodes.set(parentNodes);
    this.updateHasPanesStatus();
  }

  allowInsert(
    nodeId: string,
    tagNameStr: string
  ): {
    allowInsertBefore: boolean;
    allowInsertAfter: boolean;
  } {
    const node = this.allNodes.get().get(nodeId);
    if (!isDefined(node) || !hasTagName(node)) {
      return { allowInsertBefore: false, allowInsertAfter: false };
    }
    const markdownId = this.getClosestNodeTypeFromId(nodeId, 'Markdown');
    const tagNameIds = this.getChildNodeIDs(markdownId);
    const tagNames = tagNameIds
      .map((id) => {
        const name = this.getNodeTagName(id);
        return toTag(name);
      })
      .filter((name): name is Tag => name !== null);

    const offset = tagNameIds.indexOf(nodeId);
    const tagName = toTag(tagNameStr);

    if (!tagName || !isValidTag(node.tagName)) {
      return { allowInsertBefore: false, allowInsertAfter: false };
    }

    const allowInsertBefore =
      offset > -1
        ? allowInsert(
            node,
            node.tagName as Tag,
            tagName,
            offset ? tagNames[offset - 1] : undefined
          )
        : allowInsert(node, node.tagName as Tag, tagName);

    const allowInsertAfter =
      tagNames.length > offset
        ? allowInsert(node, node.tagName as Tag, tagName, tagNames[offset + 1])
        : allowInsert(node, node.tagName as Tag, tagName);
    return { allowInsertBefore, allowInsertAfter };
  }

  allowInsertLi(
    nodeId: string,
    tagNameStr: string
  ): {
    allowInsertBefore: boolean;
    allowInsertAfter: boolean;
  } {
    const node = this.allNodes.get().get(nodeId);
    if (!isDefined(node) || !hasTagName(node) || !node.parentId) {
      return { allowInsertBefore: false, allowInsertAfter: false };
    }

    const tagNameIds = this.getChildNodeIDs(node.parentId);
    const tagNames = tagNameIds
      .map((id) => {
        const name = this.getNodeTagName(id);
        return toTag(name);
      })
      .filter((name): name is Tag => name !== null);

    const offset = tagNameIds.indexOf(nodeId);
    const tagName = toTag(tagNameStr);

    if (!tagName || !isValidTag(node.tagName)) {
      return { allowInsertBefore: false, allowInsertAfter: false };
    }

    const allowInsertBefore =
      offset > 0
        ? allowInsert(node, node.tagName as Tag, tagName, tagNames[offset - 1])
        : allowInsert(node, node.tagName as Tag, tagName);

    const allowInsertAfter =
      tagNames.length < offset
        ? allowInsert(node, node.tagName as Tag, tagName, tagNames[offset + 1])
        : allowInsert(node, node.tagName as Tag, tagName);

    return { allowInsertBefore, allowInsertAfter };
  }

  getClosestNodeTypeFromId(startNodeId: string, nodeType: NodeType): string {
    const node = this.allNodes.get().get(startNodeId);
    if (!node || node.nodeType === 'Root') return '';

    const parentId = node.parentId || '';
    const parentNode = this.allNodes.get().get(parentId);
    if (parentNode && parentNode.nodeType === nodeType) {
      return parentId;
    } else {
      return this.getClosestNodeTypeFromId(parentId, nodeType);
    }
  }

  getChildNodeByTagNames(startNodeId: string, tagNames: string[]): string {
    const node = this.allNodes.get().get(startNodeId);
    if (!node || node.nodeType === 'Root') return '';

    let firstChildId = '';
    if ('tagName' in node && tagNames.includes(node.tagName as string)) {
      firstChildId = node.id;
      return firstChildId;
    }
    this.getChildNodeIDs(node.id).forEach((childId) => {
      const foundId = this.getChildNodeByTagNames(childId, tagNames);
      if (foundId.length > 0 && firstChildId.length === 0) {
        firstChildId = foundId;
      }
    });
    return firstChildId;
  }

  getParentNodeByTagNames(startNodeId: string, tagNames: string[]): string {
    const node = this.allNodes.get().get(startNodeId);
    if (!node || node.nodeType === 'Root') return '';

    const parentId = node.parentId || '';
    const parentNode = this.allNodes.get().get(parentId);
    if (
      parentNode &&
      'tagName' in parentNode &&
      tagNames.includes(parentNode.tagName as string)
    ) {
      return parentId;
    } else {
      return this.getParentNodeByTagNames(parentId, tagNames);
    }
  }

  getNodeSlug(nodeId: string): string {
    const node = this.allNodes.get().get(nodeId);
    if (!node || !(`slug` in node) || typeof node.slug !== `string`) return '';
    return node.slug;
  }

  getNodeTagName(nodeId: string): string {
    const node = this.allNodes.get().get(nodeId);
    if (!node || !(`tagName` in node) || typeof node.tagName !== `string`)
      return '';
    return node.tagName;
  }

  getIsContextPane(nodeId: string): boolean {
    const node = this.allNodes.get().get(nodeId);
    if (!node || !(`isContextPane` in node)) return false;
    return !!node.isContextPane;
  }

  getMenuNodeById(id: string): MenuNode | null {
    const node = this.allNodes.get().get(id);
    return node?.nodeType === 'Menu' ? (node as MenuNode) : null;
  }

  getTractStackNodeById(id: string): TractStackNode | null {
    const node = this.allNodes.get().get(id);
    return node?.nodeType === 'TractStack' ? (node as TractStackNode) : null;
  }

  getStoryFragmentNodeBySlug(slug: string): StoryFragmentNode | null {
    const nodes = Array.from(this.allNodes.get().values());
    return (
      nodes.find(
        (node): node is StoryFragmentNode =>
          node.nodeType === 'StoryFragment' &&
          'slug' in node &&
          node.slug === slug
      ) || null
    );
  }

  getContextPaneNodeBySlug(slug: string): PaneNode | null {
    const nodes = Array.from(this.allNodes.get().values());
    return (
      nodes.find(
        (node): node is PaneNode =>
          node.nodeType === 'Pane' &&
          'slug' in node &&
          node.slug === slug &&
          'isContextPane' in node &&
          node.isContextPane === true
      ) || null
    );
  }

  getImpressionNodesForPanes(paneIds: string[]): ImpressionNode[] {
    const nodes = Array.from(this.allNodes.get().values());
    return nodes.filter(
      (node): node is ImpressionNode =>
        node.nodeType === 'Impression' &&
        typeof node.parentId === `string` &&
        paneIds.includes(node.parentId)
    );
  }

  getPaneSlug(nodeId: string): string | null {
    const node = this.allNodes.get().get(nodeId);
    if (!node || node.nodeType !== 'Pane') {
      return null;
    }
    if (!('slug' in node) || typeof node.slug !== 'string') {
      return null;
    }
    return node.slug;
  }

  getNodeCodeHookPayload(
    nodeId: string
  ): { target: string; params?: Record<string, string> } | null {
    const node = this.allNodes.get().get(nodeId);
    const target =
      node && 'codeHookTarget' in node
        ? (node.codeHookTarget as string)
        : undefined;
    const payload =
      node && 'codeHookPayload' in node
        ? (node.codeHookPayload as Record<string, string>)
        : undefined;

    if (target) {
      return {
        target: target,
        ...(payload && { params: payload }),
      };
    }
    return null;
  }

  getPaneIsDecorative(nodeId: string): boolean {
    const paneNode = this.allNodes.get().get(nodeId) as PaneNode;
    if (paneNode.nodeType !== 'Pane') {
      return false;
    }
    if (paneNode.isDecorative) return true;
    return false;
  }

  getPaneBeliefs(
    nodeId: string
  ): { heldBeliefs: BeliefDatum; withheldBeliefs: BeliefDatum } | null {
    const paneNode = this.allNodes.get().get(nodeId) as PaneNode;
    if (paneNode.nodeType !== 'Pane') {
      return null;
    }

    const beliefs: { heldBeliefs: BeliefDatum; withheldBeliefs: BeliefDatum } =
      {
        heldBeliefs: {},
        withheldBeliefs: {},
      };
    let anyBeliefs = false;
    if ('heldBeliefs' in paneNode) {
      beliefs.heldBeliefs = paneNode.heldBeliefs as BeliefDatum;
      anyBeliefs = true;
    }
    if ('withheldBeliefs' in paneNode) {
      beliefs.withheldBeliefs = paneNode.withheldBeliefs as BeliefDatum;
      anyBeliefs = true;
    }

    return anyBeliefs ? beliefs : null;
  }

  getNodeClasses(
    nodeId: string,
    viewport: ViewportKey,
    depth: number = 0
  ): string {
    const isPreview = this.rootNodeId.get() === `tmp`;
    const node = this.allNodes.get().get(nodeId);
    if (!node) return '';

    switch (node.nodeType) {
      case 'GridLayoutNode': {
        const gridNode = node as GridLayoutNode;
        if (gridNode.parentClasses) {
          const [all, mobile, tablet, desktop] = processClassesForViewports(
            gridNode.parentClasses[depth],
            {}, // No override classes for GridLayout parent case
            1
          );

          if (isPreview) return desktop[0];
          switch (viewport) {
            case 'desktop':
              return desktop[0];
            case 'tablet':
              return tablet[0];
            case 'mobile':
              return mobile[0];
            default:
              return all[0];
          }
        }
        break;
      }

      case 'Markdown':
        {
          const markdownFragment = node as MarkdownPaneFragmentNode;
          if (markdownFragment.parentClasses) {
            const [all, mobile, tablet, desktop] = processClassesForViewports(
              markdownFragment.parentClasses[depth],
              {}, // No override classes for Markdown parent case
              1
            );

            if (isPreview) return desktop[0];
            switch (viewport) {
              case 'desktop':
                return desktop[0];
              case 'tablet':
                return tablet[0];
              case 'mobile':
                return mobile[0];
              default:
                return all[0];
            }
          }
          // Fallback to existing parentCss if needed
          if ('parentCss' in markdownFragment) {
            return (<string[]>markdownFragment.parentCss)[depth];
          }
        }
        break;

      case 'TagElement': {
        const getButtonClasses = (node: FlatNode) => {
          return {
            mobile: strippedStyles(node.buttonPayload?.buttonClasses || {}),
            tablet: {},
            desktop: {},
          };
        };

        const getHoverClasses = (node: FlatNode) => {
          return {
            mobile: strippedStyles(
              node.buttonPayload?.buttonHoverClasses || {}
            ),
            tablet: {},
            desktop: {},
          };
        };

        if (hasButtonPayload(node)) {
          const [classesPayload] = processClassesForViewports(
            getButtonClasses(node),
            {},
            1
          );
          const [classesHoverPayload] = processClassesForViewports(
            getHoverClasses(node),
            {},
            1
          );
          return `${classesPayload?.length ? classesPayload[0] : ``} ${
            classesHoverPayload?.length
              ? addHoverPrefix(classesHoverPayload[0])
              : ``
          }`;
        }

        if ('tagName' in node && node.tagName === 'span') {
          const spanNode = node as FlatNode;
          const [all, mobile, tablet, desktop] = processClassesForViewports(
            { mobile: {}, tablet: {}, desktop: {} },
            spanNode.overrideClasses || {},
            1
          );
          const getClassString = (classes: string[]): string =>
            classes && classes.length > 0 ? classes[0] : '';

          if (isPreview) return getClassString(desktop);
          switch (viewport) {
            case 'desktop':
              return getClassString(desktop);
            case 'tablet':
              return getClassString(tablet);
            case 'mobile':
              return getClassString(mobile);
            default:
              return getClassString(all);
          }
        }

        // Begin Default Class Lookup Logic
        const markdownParentId = this.getClosestNodeTypeFromId(
          nodeId,
          'Markdown'
        );
        if (!markdownParentId) break;

        const markdownParentNode = this.allNodes
          .get()
          .get(markdownParentId) as MarkdownPaneFragmentNode;
        if (!markdownParentNode) break;

        const tagNameStr = (node as FlatNode).tagName as string;

        // By default, assume the markdown node is the source of styles.
        let styleSourceNode: MarkdownPaneFragmentNode | GridLayoutNode =
          markdownParentNode;
        let styles = styleSourceNode.defaultClasses?.[tagNameStr];

        // If the markdown node has no styles for this tag, check for a GridLayout grandparent.
        // This handles the case where the MarkdownNode is a column.
        if (!styles || Object.keys(styles.mobile).length === 0) {
          const grandparent = markdownParentNode.parentId
            ? this.allNodes.get().get(markdownParentNode.parentId)
            : null;

          if (grandparent && isGridLayoutNode(grandparent)) {
            styleSourceNode = grandparent;
            styles = styleSourceNode.defaultClasses?.[tagNameStr];
          }
        }

        const baseStyles =
          styles && styles.mobile
            ? styles
            : { mobile: {}, tablet: {}, desktop: {} };

        const [all, mobile, tablet, desktop] = processClassesForViewports(
          baseStyles,
          (node as FlatNode)?.overrideClasses || {},
          1
        );

        if (isPreview) return desktop[0];
        switch (viewport) {
          case 'desktop':
            return desktop[0];
          case 'tablet':
            return tablet[0];
          case 'mobile':
            return mobile[0];
          default:
            return all[0];
        }
      }

      case 'StoryFragment': {
        const storyFragment = node as StoryFragmentNode;
        return typeof storyFragment?.tailwindBgColour === `string`
          ? `bg-${storyFragment?.tailwindBgColour}`
          : ``;
      }
    }
    return '';
  }

  nodeToNotify(nodeId: string, nodeType: string) {
    switch (nodeType) {
      case `StoryFragment`:
        return `root`;
      case `Pane`:
        if (this.getIsContextPane(nodeId)) return `root`;
        return this.getClosestNodeTypeFromId(nodeId, 'StoryFragment');
      case `TagElement`:
      case `BgPane`:
      case `Markdown`:
      case `Impression`:
        return this.getClosestNodeTypeFromId(nodeId, 'Pane');
      case `Menu`:
        // do nothing
        break;
      default:
        console.warn(`nodeToNotify missed on`, nodeType);
    }
  }

  modifyNodes(
    newData: BaseNode[],
    options?: {
      notify?: boolean;
      recordHistory?: boolean;
      merge?: boolean;
    }
  ) {
    const undoList: ((ctx: NodesContext) => void)[] = [];
    const redoList: ((ctx: NodesContext) => void)[] = [];
    const shouldNotify = options?.notify ?? true;
    const shouldRecordHistory =
      (options?.recordHistory ?? true) && !this.isTemplate.get();

    for (const incomingNode of newData) {
      // Centralized persistence flag: Always mark modified nodes as changed
      const node = { ...incomingNode, isChanged: true };

      const currentNodeData = this.allNodes.get().get(node.id) as BaseNode;
      if (!currentNodeData) continue;

      if (isDeepEqual(currentNodeData, node)) continue;

      if (VERBOSE_HISTORY) {
        console.log(`[Nodes] Modifying ${node.nodeType} (${node.id})`, node);
      }

      // History keeps its own deep copies and hands out fresh ones, so
      // nothing it stores is ever a live node.
      const before = shouldRecordHistory ? cloneDeep(currentNodeData) : null;
      const after = shouldRecordHistory ? cloneDeep(node) : null;

      const newNodes = new Map(this.allNodes.get());
      newNodes.set(node.id, node);
      this.allNodes.set(newNodes);

      // Check if we need to dirty parents (bubbling changes up)
      switch (node.nodeType) {
        case 'GridLayoutNode':
        case 'TagElement':
        case 'BgPane':
        case 'Markdown': {
          const nodesToDirty: BaseNode[] = [];
          const paneNodeId = this.getClosestNodeTypeFromId(node.id, 'Pane');

          if (paneNodeId) {
            const paneNode = this.allNodes.get().get(paneNodeId);
            if (paneNode && !paneNode.isChanged) {
              nodesToDirty.push({ ...paneNode });
            }
          }

          if (node.parentId) {
            const parentNode = this.allNodes.get().get(node.parentId);
            if (
              parentNode &&
              parentNode.nodeType === 'GridLayoutNode' &&
              !parentNode.isChanged
            ) {
              if (!nodesToDirty.some((n) => n.id === parentNode.id)) {
                nodesToDirty.push({ ...parentNode });
              }
            }
          }

          if (nodesToDirty.length > 0) {
            this.modifyNodes(nodesToDirty, {
              notify: false,
              recordHistory: false,
            });
          }
          break;
        }
      }

      if (before && after) {
        undoList.push((ctx: NodesContext) => {
          const newNodes = new Map(ctx.allNodes.get());
          newNodes.set(node.id, cloneDeep(before));
          ctx.allNodes.set(newNodes);
          if (shouldNotify) {
            ctx.notifyNode(node.id);
          }
        });
        redoList.push((ctx: NodesContext) => {
          const newNodes = new Map(ctx.allNodes.get());
          newNodes.set(node.id, cloneDeep(after));
          ctx.allNodes.set(newNodes);
          if (shouldNotify) {
            ctx.notifyNode(node.id);
          }
        });
      }

      if (shouldNotify) {
        this.notifyNode(node.id);
        const parentNodeToNotify = this.nodeToNotify(node.id, node.nodeType);
        if (parentNodeToNotify && parentNodeToNotify !== node.id) {
          this.notifyNode(parentNodeToNotify);
        } else this.notifyNode('root');
      }
    }

    if (undoList.length > 0) {
      this.history.addPatch(
        {
          op: PatchOp.REPLACE,
          undo: (ctx) => {
            undoList.forEach((fn) => fn(ctx));
          },
          redo: (ctx) => {
            redoList.forEach((fn) => fn(ctx));
          },
        },
        { merge: options?.merge }
      );
    }
  }

  getNodeStringStyles(nodeId: string): string {
    const node = this.allNodes.get().get(nodeId);
    return this.getStringBgColorStyle(node);
  }

  getNodeCSSPropertiesStyles(nodeId: string): CSSProperties {
    const node = this.allNodes.get().get(nodeId);
    return this.getPaneBgColorStyle(node);
  }

  getPaneBgColorStyle(node: BaseNode | undefined): CSSProperties {
    if (!node) return {};

    switch (node?.nodeType) {
      case 'Pane': {
        const pane = node as PaneNode;
        // A pane's own colour; without one, the stripe its page gives it.
        if (pane.bgColour) {
          return { backgroundColor: pane.bgColour };
        }
        const stripe = this.getPaneStripe(pane.id);
        if (stripe) {
          return { backgroundColor: stripe.background };
        }
        if ('bgColour' in pane) {
          return { backgroundColor: <string>pane.bgColour };
        }
      }
    }
    return {};
  }

  getStringBgColorStyle(node: BaseNode | undefined): string {
    if (!node) return '';
    switch (node?.nodeType) {
      case 'Pane': {
        const pane = node as PaneNode;
        if (pane.bgColour) {
          return `background-color: ${pane.bgColour}`;
        }
        const stripe = this.getPaneStripe(pane.id);
        if (stripe) {
          return `background-color: ${stripe.background}`;
        }
        if ('bgColour' in pane) {
          return `background-color: ${<string>pane.bgColour}`;
        }
      }
    }
    return '';
  }

  // A context page is one pane, so a template fills that pane instead of
  // adding another: everything below it is replaced and the page keeps its
  // own identity (id, title, slug, dates). One undo step.
  private fillContextPane(owner: PaneNode, pane: TemplatePane): string {
    const ownerId = owner.id;
    const duplicatedPane = {
      ...cloneDeep(pane),
      id: ownerId,
      parentId: owner.parentId,
      title: owner.title,
      slug: owner.slug,
      created: owner.created,
      changed: owner.changed,
      isContextPane: true,
    } as TemplatePane;

    if (pane.htmlAst) {
      duplicatedPane.htmlAst = pane.htmlAst;
    } else {
      delete duplicatedPane.htmlAst;
    }

    // Track all nodes that need to be added
    // Call the new helper to process markdown, gridLayout, and bgPane
    const allNodes: BaseNode[] = this._processPaneTemplate(
      duplicatedPane,
      ownerId
    );

    if (duplicatedPane.bgPane) {
      delete duplicatedPane.bgPane;
    }
    if (duplicatedPane.markdown) {
      delete duplicatedPane.markdown;
    }
    if (duplicatedPane.gridLayout) {
      delete duplicatedPane.gridLayout;
    }

    this.changePane(ownerId, () => {
      this.deleteChildren(ownerId);
      this.addNodes([duplicatedPane as PaneNode, ...allNodes]);
    });

    return ownerId;
  }

  addTemplatePane(
    ownerId: string,
    pane: TemplatePane,
    insertPaneId?: string,
    location?: 'before' | 'after',
    // keepColour: on a striped page the pane keeps the colour it comes with.
    options?: { keepColour?: boolean }
  ) {
    const ownerNode = this.allNodes.get().get(ownerId);
    if (ownerNode && isContextPaneNode(ownerNode)) {
      return this.fillContextPane(ownerNode, pane);
    }
    if (
      ownerNode?.nodeType !== 'StoryFragment' &&
      ownerNode?.nodeType !== 'Root' &&
      ownerNode?.nodeType !== 'File' &&
      ownerNode?.nodeType !== 'TractStack'
    ) {
      return;
    }
    const duplicatedPane = cloneDeep(pane) as TemplatePane;
    const duplicatedPaneId = pane?.id || ulid();
    duplicatedPane.id = duplicatedPaneId;
    duplicatedPane.parentId = ownerNode.id;

    // A pane added to a striped page comes in with no colour of its own, and
    // a break with no stored colours: its place gives it its colours.
    if (
      !options?.keepColour &&
      ownerNode.nodeType === 'StoryFragment' &&
      this.isPageStriped(ownerNode.id)
    ) {
      delete duplicatedPane.bgColour;
      if (
        duplicatedPane.bgPane &&
        duplicatedPane.bgPane.type === 'visual-break'
      ) {
        const bgPane = duplicatedPane.bgPane;
        if (bgPane.breakDesktop) bgPane.breakDesktop.svgFill = '';
        if (bgPane.breakTablet) bgPane.breakTablet.svgFill = '';
        if (bgPane.breakMobile) bgPane.breakMobile.svgFill = '';
      }
    }

    if (this.rootNodeId.get() !== 'tmp') {
      if (
        ownerNode.nodeType === 'StoryFragment' &&
        'slug' in ownerNode &&
        'title' in ownerNode &&
        typeof ownerNode.title === `string` &&
        duplicatedPane.slug === '' &&
        duplicatedPane.title === ''
      ) {
        duplicatedPane.slug = `${ownerNode.slug}-${duplicatedPaneId.slice(-4)}`;
        duplicatedPane.title = `${ownerNode.title.slice(0, 20)}-${duplicatedPaneId.slice(-4)}`;
      }
    }

    // Call the new helper to process markdown, gridLayout, and bgPane
    const allNodes: BaseNode[] = this._processPaneTemplate(
      duplicatedPane,
      duplicatedPaneId
    );

    if (duplicatedPane.bgPane) {
      delete duplicatedPane.bgPane;
    }
    if (duplicatedPane.markdown) {
      delete duplicatedPane.markdown;
    }
    if (duplicatedPane.gridLayout) {
      delete duplicatedPane.gridLayout;
    }

    const storyFragmentNode = ownerNode as StoryFragmentNode;
    let specificIdx = -1;
    let elIdx = -1;
    // Whether this call put the pane into the storyfragment's paneIds.
    let insertedIntoPaneIds = false;
    // The storyfragment with the new pane in its paneIds: a copy, written
    // through modifyNodes once the pane exists.
    let updatedFragment: StoryFragmentNode | null = null;

    if (
      insertPaneId &&
      location &&
      storyFragmentNode?.nodeType === 'StoryFragment'
    ) {
      insertedIntoPaneIds = true;
      updatedFragment = cloneDeep(storyFragmentNode);
      specificIdx = updatedFragment.paneIds.indexOf(insertPaneId);
      elIdx = specificIdx;
      if (elIdx === -1) {
        updatedFragment.paneIds.push(duplicatedPane.id);
      } else {
        if (location === 'before') {
          updatedFragment.paneIds.splice(elIdx, 0, duplicatedPane.id);
          specificIdx = Math.max(0, specificIdx - 1);
        } else {
          updatedFragment.paneIds.splice(elIdx + 1, 0, duplicatedPane.id);
          specificIdx = Math.min(
            specificIdx + 1,
            updatedFragment.paneIds.length
          );
        }
      }
    }

    duplicatedPane.isChanged = true;
    this.addNode(duplicatedPane as PaneNode);
    this.linkChildToParent(
      duplicatedPane.id,
      duplicatedPane.parentId,
      specificIdx
    );
    this.addNodes(allNodes);
    if (updatedFragment) {
      this.modifyNodes([updatedFragment], {
        notify: false,
        recordHistory: false,
      });
    }
    this.notifyNode(ownerId);

    // Combine the pane and all its child nodes for the history patch
    const nodesToHistory = [duplicatedPane as BaseNode, ...allNodes];

    if (!this.isTemplate.get()) {
      if (VERBOSE_HISTORY)
        console.log('[Nodes] Action: addTemplatePane', {
          id: duplicatedPane.id,
          slug: duplicatedPane.slug,
        });
      this.history.addPatch({
        op: PatchOp.ADD,
        undo: (ctx) => {
          // Delete all nodes created (pane + children)
          ctx.deleteNodes(nodesToHistory);

          // Read the storyfragment as it is now: the object captured at
          // insert time is stale once the storyfragment has been replaced
          // in the map (a title change, a pane delete).
          const storyFragment = ctx.allNodes.get().get(ownerId) as
            | StoryFragmentNode
            | undefined;
          if (
            storyFragment?.nodeType === 'StoryFragment' &&
            Array.isArray(storyFragment.paneIds) &&
            storyFragment.paneIds.includes(duplicatedPane.id)
          ) {
            const updatedFragment = cloneDeep(storyFragment);
            updatedFragment.paneIds = updatedFragment.paneIds.filter(
              (id: string) => id !== duplicatedPane.id
            );
            ctx.modifyNodes([updatedFragment], { recordHistory: false });
          }
        },
        redo: (ctx) => {
          // Add all nodes back (pane + children)
          ctx.addNodes(nodesToHistory);

          // As in undo: read the storyfragment as it is now.
          const storyFragment = ctx.allNodes.get().get(ownerId) as
            | StoryFragmentNode
            | undefined;
          if (
            insertedIntoPaneIds &&
            storyFragment?.nodeType === 'StoryFragment' &&
            Array.isArray(storyFragment.paneIds) &&
            !storyFragment.paneIds.includes(duplicatedPane.id)
          ) {
            const updatedFragment = cloneDeep(storyFragment);
            if (elIdx === -1) {
              updatedFragment.paneIds.push(duplicatedPane.id);
            } else if (location === 'before') {
              updatedFragment.paneIds.splice(elIdx, 0, duplicatedPane.id);
            } else {
              updatedFragment.paneIds.splice(elIdx + 1, 0, duplicatedPane.id);
            }
            ctx.modifyNodes([updatedFragment], { recordHistory: false });
          }

          ctx.linkChildToParent(
            duplicatedPane.id,
            duplicatedPane.parentId,
            specificIdx
          );
        },
      });
    }

    return duplicatedPaneId;
  }

  handleInsertSignal(tagName: string, nodeId: string) {
    switch (tagName) {
      case `a`:
        settingsPanelStore.set({
          action: `style-link`,
          nodeId: nodeId,
          expanded: true,
        });
        break;
      case `img`:
        settingsPanelStore.set({
          action: `style-image`,
          nodeId: nodeId,
          expanded: true,
        });
        break;
      case `code`:
        settingsPanelStore.set({
          action: `style-widget`,
          nodeId: nodeId,
          expanded: true,
        });
        break;
    }
    this.toolModeValStore.set({ value: 'text' });
    this.notifyNode('root');
  }

  addTemplateImpressionNode(targetId: string, node: ImpressionNode) {
    const targetNode = this.allNodes.get().get(targetId) as BaseNode;
    if (!targetNode || targetNode.nodeType !== 'Pane') {
      return;
    }
    const duplicatedNodes = cloneDeep(node) as TemplateNode;
    const flattenedNodes = this.setupTemplateNodeRecursively(
      duplicatedNodes,
      targetId
    );
    this.addNodes(flattenedNodes);
    if (!this.isTemplate.get()) {
      if (VERBOSE_HISTORY)
        console.log('[Nodes] Action: addTemplateImpressionNode', {
          targetId,
          nodeCount: flattenedNodes.length,
        });
      this.history.addPatch({
        op: PatchOp.ADD,
        undo: (ctx) => ctx.deleteNodes(flattenedNodes),
        redo: (ctx) => ctx.addNodes(flattenedNodes),
      });
    }
  }

  addTemplateNode(
    targetId: string,
    node: TemplateNode,
    insertNodeId?: string,
    location?: 'before' | 'after'
  ): string | null {
    let targetNode = this.allNodes.get().get(targetId) as BaseNode;

    // 1. VALIDATE TARGET NODE
    // Allow Pane, Markdown, or TagElement as valid targets.
    if (
      !targetNode ||
      (targetNode.nodeType !== 'Pane' &&
        targetNode.nodeType !== 'Markdown' &&
        targetNode.nodeType !== 'TagElement')
    ) {
      console.error('addTemplateNode received an invalid targetId.');
      return null;
    }

    // 2. PREPARE PARENT AND STATE VARIABLES
    let parentId =
      targetNode.nodeType === 'Markdown' || targetNode.nodeType === 'Pane'
        ? targetId
        : this.getClosestNodeTypeFromId(targetId, 'Markdown');
    const paneNodeId = this.getClosestNodeTypeFromId(targetId, 'Pane');
    const originalPaneNode = this.allNodes.get().get(paneNodeId)
      ? cloneDeep(this.allNodes.get().get(paneNodeId) as PaneNode)
      : null;

    let autoCreatedMarkdownNode: MarkdownPaneFragmentNode | null = null;

    if (targetNode.nodeType === 'Pane') {
      // Create a minimal markdown node to act as the container
      const newMarkdownNode: MarkdownPaneFragmentNode = {
        id: ulid(),
        nodeType: 'Markdown',
        parentId: targetId,
        type: 'markdown',
        markdownId: ulid(),
        defaultClasses: {},
      };

      autoCreatedMarkdownNode = newMarkdownNode;

      // Add the new markdown node to the state
      this.addNode(newMarkdownNode);

      // Update the parentId to be this new markdown node for the next step
      parentId = newMarkdownNode.id;
    }

    // 4. PREPARE THE NEW ELEMENT NODES
    const duplicatedNodes = cloneDeep(node) as TemplateNode;
    let flattenedNodes: TemplateNode[] = [];

    if (['img', 'code'].includes(duplicatedNodes.tagName)) {
      // An image or a widget always comes in a list of its own.
      const ulNode: TemplateNode = {
        id: ulid(),
        nodeType: 'TagElement',
        tagName: 'ul',
        parentId: parentId,
      };
      const liNode: TemplateNode = {
        id: ulid(),
        nodeType: 'TagElement',
        tagName: 'li',
        tagNameCustom: duplicatedNodes.tagName,
        parentId: ulNode.id,
      };
      duplicatedNodes.parentId = liNode.id;
      flattenedNodes = [
        ulNode,
        liNode,
        ...this.setupTemplateNodeRecursively(duplicatedNodes, liNode.id),
      ];
    } else {
      flattenedNodes = this.setupTemplateNodeRecursively(
        duplicatedNodes,
        parentId
      );
    }

    // 5. PERFORM REMAINING STATE MUTATIONS
    if (originalPaneNode) {
      this.modifyNodes([{ ...originalPaneNode }], {
        notify: false,
        recordHistory: false,
      });
    }

    this.addNodes(flattenedNodes);

    const newTopLevelNodes = flattenedNodes.filter(
      (n) => n.parentId === parentId
    );
    const newTopLevelIds = newTopLevelNodes.map((n) => n.id);

    // The reference is the block that holds the element the user pointed at:
    // a list item stands for its list, so the new block lands next to it.
    let referenceId = insertNodeId;
    while (referenceId) {
      const referenceNode = this.allNodes.get().get(referenceId);
      if (!referenceNode || referenceNode.parentId === parentId) break;
      referenceId = referenceNode.parentId || undefined;
    }

    const parentNodesMap = new Map(this.parentNodes.get());
    const parentChildren = parentNodesMap.get(parentId);

    if (referenceId && location && parentChildren) {
      const insertIndex = parentChildren.indexOf(referenceId);
      if (insertIndex !== -1) {
        const currentChildren = parentChildren.filter(
          (id) => !newTopLevelIds.includes(id)
        );
        if (location === 'before') {
          currentChildren.splice(insertIndex, 0, ...newTopLevelIds);
        } else {
          currentChildren.splice(insertIndex + 1, 0, ...newTopLevelIds);
        }
        parentNodesMap.set(parentId, currentChildren);
        this.parentNodes.set(parentNodesMap);
      }
    }

    // 6. RECORD THE ENTIRE ATOMIC OPERATION in a single history patch.
    if (!this.isTemplate.get()) {
      if (VERBOSE_HISTORY)
        console.log('[Nodes] Action: addTemplateNode', {
          targetId,
          nodeCount: flattenedNodes.length,
        });
      this.history.addPatch({
        op: PatchOp.ADD,
        undo: (ctx) => {
          // Undo all changes: delete the element and the auto-created markdown node (if it exists)
          ctx.deleteNodes(flattenedNodes);
          if (autoCreatedMarkdownNode) {
            ctx.deleteNodes([autoCreatedMarkdownNode]);
          }
          if (originalPaneNode) {
            const newNodes = new Map(ctx.allNodes.get());
            newNodes.set(originalPaneNode.id, originalPaneNode);
            ctx.allNodes.set(newNodes);
          }
          if (paneNodeId) ctx.notifyNode(paneNodeId);
        },
        redo: (ctx) => {
          // Redo all changes in the correct order
          if (originalPaneNode) {
            ctx.modifyNodes([{ ...originalPaneNode }], {
              notify: false,
              recordHistory: false,
            });
          }
          if (autoCreatedMarkdownNode) {
            ctx.addNode(autoCreatedMarkdownNode);
          }
          ctx.addNodes(flattenedNodes);

          // Re-apply insertion logic
          const parentNodesMap = new Map(ctx.parentNodes.get());
          const parentChildren = parentNodesMap.get(parentId);
          if (referenceId && location && parentChildren) {
            const insertIndex = parentChildren.indexOf(referenceId);
            if (insertIndex !== -1) {
              const currentChildren = parentChildren.filter(
                (id) => !newTopLevelIds.includes(id)
              );
              if (location === 'before') {
                currentChildren.splice(insertIndex, 0, ...newTopLevelIds);
              } else {
                currentChildren.splice(insertIndex + 1, 0, ...newTopLevelIds);
              }
              parentNodesMap.set(parentId, currentChildren);
              ctx.parentNodes.set(parentNodesMap);
            }
          }
          if (paneNodeId) ctx.notifyNode(paneNodeId);
        },
      });
    }

    // 7. SEND A SINGLE NOTIFICATION to update the UI.
    if (paneNodeId) {
      this.notifyNode(paneNodeId);
    }

    return flattenedNodes.length > 0 ? flattenedNodes[0].id : null;
  }

  setupTemplateNodeRecursively(node: TemplateNode, parentId: string) {
    let result: TemplateNode[] = [];
    if (!node) return result;

    node.id = ulid();
    node.parentId = parentId;
    const thisNode = cloneDeep(node);
    delete thisNode.nodes;
    result.push(thisNode);
    if ('nodes' in node && node.nodes) {
      for (let i = 0; i < node.nodes.length; ++i) {
        result = result.concat(
          this.setupTemplateNodeRecursively(node.nodes[i], node.id)
        );
      }
    }
    return result;
  }

  deleteChildren(nodeId: string): BaseNode[] {
    const node = this.allNodes.get().get(nodeId);
    if (!node) return [];

    const children = this.getNodesRecursively(node).reverse();
    children.shift();
    const deletedNodes = this.deleteNodes(children);
    this.notifyNode(node.id || '');
    return deletedNodes;
  }

  deleteNode(nodeId: string) {
    // Get the original node
    const originalNode = this.allNodes.get().get(nodeId) as FlatNode;
    if (!originalNode) {
      return;
    }

    // Track if we're redirecting deletion
    let targetNodeId = nodeId;
    let targetNode = originalNode;

    // Case 1: Node is an LI - check if it's the last one in a list
    if (
      originalNode.nodeType === 'TagElement' &&
      'tagName' in originalNode &&
      originalNode.tagName === 'li' &&
      originalNode.parentId
    ) {
      const listNode = this.allNodes
        .get()
        .get(originalNode.parentId) as FlatNode;

      if (
        listNode &&
        'tagName' in listNode &&
        (listNode.tagName === 'ul' || listNode.tagName === 'ol')
      ) {
        // Check if this LI is the last/only one
        const listChildren = this.getChildNodeIDs(listNode.id);
        const isLastLi =
          listChildren.length === 1 && listChildren[0] === nodeId;

        if (isLastLi) {
          // Redirect deletion to the list
          targetNodeId = listNode.id;
          targetNode = listNode;
        }
      }
    }

    // Case 2: Node is an image or code inside an LI
    else if (
      originalNode.nodeType === 'TagElement' &&
      'tagName' in originalNode &&
      (originalNode.tagName === 'img' || originalNode.tagName === 'code')
    ) {
      // Find parent LI
      const liParentId = this.getParentNodeByTagNames(nodeId, ['li']);

      if (liParentId) {
        const liNode = this.allNodes.get().get(liParentId) as FlatNode;

        // Check if this is the only child of the LI
        const liChildren = this.getChildNodeIDs(liParentId);

        // Calculate if content is the only significant child
        // (there might be text nodes with whitespace)
        const significantChildrenCount = liChildren.filter((childId) => {
          const child = this.allNodes.get().get(childId) as FlatNode;
          if (!child) return false;

          // Skip text nodes with only whitespace
          if (
            child.tagName === 'text' &&
            (!child.copy || child.copy.trim() === '')
          ) {
            return false;
          }
          return true;
        }).length;

        const isOnlySignificantChild = significantChildrenCount === 1;

        if (isOnlySignificantChild && liNode?.parentId) {
          // Find list container (UL/OL)
          const listNode = this.allNodes.get().get(liNode.parentId) as FlatNode;

          if (
            listNode &&
            'tagName' in listNode &&
            (listNode.tagName === 'ul' || listNode.tagName === 'ol')
          ) {
            // Check if this LI is the last/only one
            const listChildren = this.getChildNodeIDs(listNode.id);
            const isLastLi =
              listChildren.length === 1 && listChildren[0] === liParentId;

            if (isLastLi) {
              // Redirect deletion to the list
              targetNodeId = listNode.id;
              targetNode = listNode;
            } else {
              // Redirect to the LI instead
              targetNodeId = liParentId;
              targetNode = liNode;
            }
          }
        }
      }
    }

    // Continue with normal deletion logic using the target node
    const parentId = targetNode.parentId;
    const toDelete = this.getNodesRecursively(targetNode).reverse();
    const closestMarkdownId = this.getClosestNodeTypeFromId(
      targetNode.id,
      'Markdown'
    );
    // Where the node sits among its siblings: undo puts it back there.
    const siblingIdx =
      parentId !== null
        ? this.getChildNodeIDs(parentId).indexOf(targetNodeId)
        : -1;
    // The pane an element belongs to; marked changed here, in undo and in redo.
    const elementPaneId =
      targetNode.nodeType === 'TagElement' && parentId !== null
        ? this.getClosestNodeTypeFromId(closestMarkdownId, 'Pane')
        : '';

    this.deleteNodes(toDelete);
    let paneIdx: number = -1;

    // Process based on node type
    if (parentId !== null) {
      if (targetNode.nodeType === 'Pane') {
        const storyFragment = this.allNodes
          .get()
          .get(parentId) as StoryFragmentNode;
        if (storyFragment) {
          // Use modifyNodes to ensure StoryFragment is marked dirty (isChanged: true)
          // We disable history recording here because we create a specific REMOVE patch below
          paneIdx = storyFragment.paneIds.indexOf(targetNodeId);
          if (paneIdx !== -1) {
            this.modifyNodes(
              [
                {
                  ...storyFragment,
                  paneIds: removeFromArray(storyFragment.paneIds, targetNodeId),
                } as StoryFragmentNode,
              ],
              { recordHistory: false }
            );
          }
        }
      } else if (elementPaneId) {
        // The patch below is the action's one undo step: nothing recorded here.
        this.touchPanes([elementPaneId]);
      }
    } else {
      if (targetNodeId === this.rootNodeId.get()) {
        this.rootNodeId.set('');
      }
    }

    this.notifyNode(ROOT_NODE_NAME);

    if (!this.isTemplate.get()) {
      if (VERBOSE_HISTORY)
        console.log('[Nodes] Action: deleteNode', {
          targetNodeId,
          deletedCount: toDelete.length,
        });
      this.history.addPatch({
        op: PatchOp.REMOVE,
        undo: (ctx) => {
          ctx.addNodes(toDelete);
          if (parentId !== null && siblingIdx !== -1) {
            // addNodes appends (and does not link a pane): back to its place.
            ctx.linkChildToParent(targetNodeId, parentId, siblingIdx);
          }
          if (targetNode.nodeType === 'Pane' && parentId !== null) {
            const storyFragment = ctx.allNodes
              .get()
              .get(parentId) as StoryFragmentNode;
            if (storyFragment && paneIdx !== -1) {
              ctx.modifyNodes(
                [
                  {
                    ...storyFragment,
                    paneIds: insertAt(
                      storyFragment.paneIds,
                      targetNodeId,
                      paneIdx
                    ),
                  } as StoryFragmentNode,
                ],
                { recordHistory: false }
              );
            }
          }
          if (elementPaneId) ctx.touchPanes([elementPaneId]);
        },
        redo: (ctx) => {
          ctx.deleteNodes(toDelete);
          if (targetNode.nodeType === 'Pane' && parentId !== null) {
            const storyFragment = ctx.allNodes
              .get()
              .get(parentId) as StoryFragmentNode;
            if (storyFragment && paneIdx !== -1) {
              ctx.modifyNodes(
                [
                  {
                    ...storyFragment,
                    paneIds: removeFromArray(
                      storyFragment.paneIds,
                      targetNodeId
                    ),
                  } as StoryFragmentNode,
                ],
                { recordHistory: false }
              );
            }
          }
          if (elementPaneId) ctx.touchPanes([elementPaneId]);
        },
      });
    }
  }

  getNodesRecursively(node: BaseNode | undefined): BaseNode[] {
    let nodes: BaseNode[] = [];
    if (!node) return nodes;

    this.getChildNodeIDs(node.id).forEach((id) => {
      const collectedNodes = this.getNodesRecursively(
        this.allNodes.get().get(id)
      );
      nodes = collectedNodes.concat(nodes);
    });

    nodes.push(node);
    return nodes;
  }

  moveNode(nodeId: string, location: 'before' | 'after') {
    const node = this.allNodes.get().get(nodeId);
    if (!node || node.nodeType === 'Root') return;

    if (node.parentId) {
      const children = this.getChildNodeIDs(node.parentId);
      const idx = children.indexOf(nodeId);
      if (idx !== -1) {
        const newPosNodeId = children.at(
          location === 'before'
            ? Math.max(idx - 1, 0)
            : Math.min(idx + 1, children.length - 1)
        );
        if (newPosNodeId) {
          this.moveNodeTo(nodeId, newPosNodeId, location);
        }
      }
    }
  }

  // The node a move concerns. An image or a widget stands for its list item,
  // and a list item that is alone in its list stands for the list, as
  // deleteNode treats them: a lone image and its list are one block.
  private moveUnitId(nodeId: string): string {
    const allNodes = this.allNodes.get();
    let node = allNodes.get(nodeId) as FlatNode | undefined;
    if (!node || node.nodeType !== 'TagElement') return nodeId;
    if (node.tagName === 'img' || node.tagName === 'code') {
      const parent = allNodes.get(node.parentId || '') as FlatNode | undefined;
      if (parent?.nodeType === 'TagElement' && parent.tagName === 'li') {
        node = parent;
      }
    }
    if (node.tagName === 'li') {
      const list = allNodes.get(node.parentId || '') as FlatNode | undefined;
      if (
        list?.nodeType === 'TagElement' &&
        (list.tagName === 'ul' || list.tagName === 'ol') &&
        this.getChildNodeIDs(list.id).length === 1
      ) {
        node = list;
      }
    }
    return node.id;
  }

  // What a move unit is, by where it sits: a pane, a block (a direct child of
  // a Markdown), an item of a list, or a link or button inside text.
  private moveKind(
    nodeId: string
  ): 'pane' | 'block' | 'item' | 'inline' | null {
    const allNodes = this.allNodes.get();
    const node = allNodes.get(nodeId) as FlatNode | undefined;
    if (!node) return null;
    if (node.nodeType === 'Pane') return 'pane';
    if (node.nodeType !== 'TagElement') return null;
    const parent = allNodes.get(node.parentId || '') as FlatNode | undefined;
    if (!parent) return null;
    if (parent.nodeType === 'Markdown') return 'block';
    if (parent.nodeType !== 'TagElement') return null;
    if (node.tagName === 'li') {
      return parent.tagName === 'ul' || parent.tagName === 'ol' ? 'item' : null;
    }
    if (node.tagName === 'a' || node.tagName === 'button') return 'inline';
    return null;
  }

  // Whether the node may be put before or after the target: only next to its
  // own kind, and never next to itself or to anything inside itself. The drag
  // asks while hovering; moveNodeTo asks again.
  canMoveNodeTo(nodeId: string, targetId: string): boolean {
    const allNodes = this.allNodes.get();
    if (!allNodes.has(nodeId) || !allNodes.has(targetId)) return false;
    const unitId = this.moveUnitId(nodeId);
    const kind = this.moveKind(unitId);
    if (!kind || kind !== this.moveKind(this.moveUnitId(targetId)))
      return false;
    for (
      let id: string | null = this.moveUnitId(targetId);
      id;
      id = allNodes.get(id)?.parentId ?? null
    ) {
      if (id === unitId) return false;
    }
    return true;
  }

  moveNodeTo(
    nodeId: string,
    insertNodeId: string,
    location: 'before' | 'after'
  ) {
    if (!this.canMoveNodeTo(nodeId, insertNodeId)) return;

    const unitId = this.moveUnitId(nodeId);
    const targetId = this.moveUnitId(insertNodeId);
    const node = this.allNodes.get().get(unitId) as BaseNode;
    const targetNode = this.allNodes.get().get(targetId) as BaseNode;
    const isPane = node.nodeType === 'Pane';
    const offset = location === 'before' ? 0 : 1;

    // Everything undo and redo need, captured before anything changes.
    const oldParentId = node.parentId || '';
    const newParentId = targetNode.parentId || '';
    const oldIndex = this.getChildNodeIDs(oldParentId).indexOf(unitId);
    const newIndex =
      removeFromArray(this.getChildNodeIDs(newParentId), unitId).indexOf(
        targetId
      ) + offset;
    const touchedPaneIds = isPane
      ? []
      : [this.paneOf(oldParentId), this.paneOf(newParentId)];

    // A pane also has its place in the page's paneIds.
    let oldPaneIds: string[] | null = null;
    let newPaneIds: string[] | null = null;
    if (isPane) {
      const storyFragment = this.allNodes
        .get()
        .get(oldParentId) as StoryFragmentNode;
      if (storyFragment?.nodeType === 'StoryFragment') {
        oldPaneIds = [...storyFragment.paneIds];
        newPaneIds = insertAt(
          oldPaneIds,
          unitId,
          removeFromArray(oldPaneIds, unitId).indexOf(targetId) + offset
        );
      }
    }
    // Writes the page's paneIds (and marks the page changed) without
    // recording: the patch below is the action's one undo step.
    const writePaneIds = (ctx: NodesContext, paneIds: string[] | null) => {
      const storyFragment = ctx.allNodes
        .get()
        .get(oldParentId) as StoryFragmentNode;
      if (!paneIds || !storyFragment) return;
      const updatedFragment: StoryFragmentNode = {
        ...storyFragment,
        paneIds: [...paneIds],
      };
      ctx.modifyNodes([updatedFragment], { recordHistory: false });
    };

    const apply = (ctx: NodesContext) => {
      placeNodeInContext(ctx, unitId, oldParentId, newParentId, newIndex);
      writePaneIds(ctx, newPaneIds);
      ctx.touchPanes(touchedPaneIds);
    };
    const revert = (ctx: NodesContext) => {
      placeNodeInContext(ctx, unitId, newParentId, oldParentId, oldIndex);
      writePaneIds(ctx, oldPaneIds);
      ctx.touchPanes(touchedPaneIds);
    };

    apply(this);

    if (!this.isTemplate.get()) {
      if (VERBOSE_HISTORY)
        console.log('[Nodes] Action: moveNodeTo', {
          nodeId,
          insertNodeId,
          location,
        });
      this.history.addPatch({
        op: PatchOp.REPLACE,
        undo: revert,
        redo: apply,
      });
    }
  }

  getPaneImageFileIds(paneId: string): string[] {
    const paneNode = this.allNodes.get().get(paneId);
    if (!paneNode || paneNode.nodeType !== 'Pane') return [];
    const pane = paneNode as PaneNode;

    // 1. Extract from Creative AST (if present)
    let creativeFileIds: string[] = [];
    if (pane.htmlAst) {
      creativeFileIds = extractFileIdsFromAst(pane.htmlAst);
    }

    // 2. Extract from Standard Nodes (TagElement, BgPane)
    const allNodes = this.getNodesRecursively(paneNode);

    const embeddedFileIds = allNodes
      .filter(
        (node): node is FlatNode =>
          node.nodeType === 'TagElement' &&
          'tagName' in node &&
          node.tagName === 'img' &&
          'fileId' in node &&
          typeof node.fileId === 'string'
      )
      .map((node) => node.fileId)
      .filter((id): id is string => id !== undefined);

    const bgFileIds = allNodes
      .filter(
        (node): node is any =>
          node.nodeType === 'BgPane' &&
          'type' in node &&
          node.type === 'background-image' &&
          'fileId' in node &&
          typeof node.fileId === 'string'
      )
      .map((node) => node.fileId)
      .filter((id): id is string => id !== undefined);

    // 3. Merge unique IDs
    return Array.from(
      new Set([...embeddedFileIds, ...bgFileIds, ...creativeFileIds])
    );
  }

  getPaneImagesMap(): Record<string, string[]> {
    const paneNodes = Array.from(this.allNodes.get().values()).filter(
      (node): node is PaneNode => node.nodeType === 'Pane'
    );
    const result: Record<string, string[]> = {};
    paneNodes.forEach((pane) => {
      const fileIds = this.getPaneImageFileIds(pane.id);
      if (fileIds.length > 0) {
        result[pane.id] = fileIds;
      }
    });
    return result;
  }

  // Puts a pane that is already stored (Re-use Pane), with everything below
  // it, next to a pane of the page. One undo step: undo takes it off the page
  // and out of the store again.
  insertStoredPane(
    storyfragmentId: string,
    paneNode: PaneNode,
    childNodes: BaseNode[],
    referencePaneId: string,
    location: 'before' | 'after'
  ) {
    const paneId = paneNode.id;
    const pageOf = (ctx: NodesContext) =>
      ctx.allNodes.get().get(storyfragmentId) as StoryFragmentNode;
    const writePaneIds = (ctx: NodesContext, paneIds: string[]) =>
      ctx.modifyNodes([{ ...pageOf(ctx), paneIds } as StoryFragmentNode], {
        recordHistory: false,
      });

    const paneIds = pageOf(this).paneIds;
    // The reference can have been deleted while the pane was being fetched.
    const reference = paneIds.indexOf(referencePaneId);
    const index =
      reference === -1
        ? paneIds.length
        : location === 'before'
          ? reference
          : reference + 1;

    const place = (ctx: NodesContext) => {
      ctx.linkChildToParent(paneId, storyfragmentId, index);
      writePaneIds(ctx, insertAt(pageOf(ctx).paneIds, paneId, index));
    };

    this.addNodes([{ ...paneNode, parentId: storyfragmentId }, ...childNodes]);
    place(this);

    if (this.isTemplate.get()) return;
    const added = this.snapshotPane(paneId);
    this.history.addPatch({
      op: PatchOp.ADD,
      undo: (ctx) => {
        ctx.deleteNodes(
          ctx.getNodesRecursively(ctx.allNodes.get().get(paneId)).reverse()
        );
        writePaneIds(ctx, removeFromArray(pageOf(ctx).paneIds, paneId));
      },
      redo: (ctx) => {
        ctx.restorePane(added);
        place(ctx);
      },
    });
  }

  isSlugValid(
    slug: string,
    currentNodeId?: string
  ): { isValid: boolean; error?: string } {
    // Early validation for empty slugs
    if (!slug || slug.length < 3) {
      return { isValid: false, error: 'Slug must be at least 3 characters' };
    }
    // Check against reserved slugs
    if (reservedSlugs.includes(slug)) {
      return {
        isValid: false,
        error: 'This URL is reserved and cannot be used',
      };
    }
    // Check if slug contains only valid characters (alphanumeric, hyphens)
    const validSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
    if (!validSlugPattern.test(slug)) {
      return {
        isValid: false,
        error: 'Slug can only contain lowercase letters, numbers, and hyphens',
      };
    }
    // Check for duplicate slugs
    const nodes = Array.from(this.allNodes.get().values());
    const duplicateNode = nodes.find(
      (node) =>
        (node.nodeType === 'StoryFragment' || node.nodeType === 'Pane') &&
        'slug' in node &&
        node.slug === slug &&
        node.id !== currentNodeId
    );
    if (duplicateNode) {
      return {
        isValid: false,
        error: `This URL is already in use by ${duplicateNode.nodeType === 'Pane' ? 'pane' : 'page'}: ${(duplicateNode as PaneNode).title}`,
      };
    }
    return { isValid: true };
  }

  generateValidSlug(title: string, currentNodeId?: string): string {
    // Convert title to lowercase and replace spaces/special chars with hyphens
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    // If the base slug is already valid and unique, use it
    if (this.isSlugValid(slug, currentNodeId)) {
      return slug;
    }
    // Otherwise, append numbers until we find a unique slug
    let counter = 1;
    let newSlug = slug;
    while (!this.isSlugValid(newSlug, currentNodeId)) {
      newSlug = `${slug}-${counter}`;
      counter++;
    }
    return newSlug;
  }

  isBunnyVideoNode(node: BaseNode): boolean {
    if (node.nodeType === 'TagElement' && 'tagName' in node) {
      const flatNode = node as FlatNode;
      return (
        flatNode.tagName === 'code' &&
        'codeHookParams' in flatNode &&
        Array.isArray(flatNode.codeHookParams) &&
        typeof flatNode.copy === 'string' &&
        flatNode.copy.includes('bunny(')
      );
    }
    return false;
  }

  getBunnyVideoUrl(nodeId: string): string | string[] | null {
    const node = this.allNodes.get().get(nodeId);
    if (!node) return null;

    if (node.nodeType === 'TagElement' && 'codeHookParams' in node) {
      const flatNode = node as FlatNode;
      if (
        Array.isArray(flatNode.codeHookParams) &&
        flatNode.codeHookParams.length > 0
      ) {
        return flatNode.codeHookParams[0];
      }
    }

    return null;
  }

  // Every inline Bunny video of the page, once per video id, with the
  // chapters set on its widget (the first widget's, when a video is repeated).
  getAllBunnyVideoInfo(): {
    url: string;
    title: string;
    videoId: string;
    chapters: VideoMoment[];
  }[] {
    const results: {
      url: string;
      title: string;
      videoId: string;
      chapters: VideoMoment[];
    }[] = [];
    const processedVideoIds = new Set<string>();
    const allNodes = Array.from(this.allNodes.get().values());
    const BUNNY_EMBED_BASE_URL = 'https://player.mediadelivery.net/embed/';

    // Process inline bunny widgets (which use ID/GUID fragments)
    const codeNodes = allNodes.filter(
      (node) =>
        node.nodeType === 'TagElement' &&
        'tagName' in node &&
        node.tagName === 'code' &&
        'codeHookParams' in node &&
        'copy' in node &&
        typeof node.copy === 'string' &&
        node.copy.includes('bunny(')
    ) as FlatNode[];

    for (const codeNode of codeNodes) {
      if (
        Array.isArray(codeNode.codeHookParams) &&
        codeNode.codeHookParams.length > 0
      ) {
        const videoId = String(codeNode.codeHookParams[0] || '');
        const title = String(codeNode.codeHookParams[1] || 'Untitled Video');

        if (videoId && /^\d+\/[a-f0-9\-]{36}$/.test(videoId)) {
          if (!processedVideoIds.has(videoId)) {
            let chapters: VideoMoment[] = [];
            try {
              const parsed = JSON.parse(
                String(codeNode.codeHookParams[2] || '[]')
              );
              if (Array.isArray(parsed)) {
                chapters = parsed.filter(
                  (chapter): chapter is VideoMoment =>
                    !!chapter &&
                    typeof chapter.title === 'string' &&
                    typeof chapter.startTime === 'number' &&
                    Number.isFinite(chapter.startTime) &&
                    chapter.startTime >= 0
                );
              }
            } catch {
              chapters = [];
            }
            results.push({
              url: `${BUNNY_EMBED_BASE_URL}${videoId}`,
              title,
              videoId,
              chapters,
            });
            processedVideoIds.add(videoId);
          }
        }
      }
    }
    return results;
  }

  mapNodeHierarchy(nodes: TemplateNode[]) {
    const nodeMap: Record<string, any> = {};

    // First pass - create entries for all nodes
    nodes.forEach((node) => {
      nodeMap[node.id] = {
        id: node.id,
        nodeType: node.nodeType,
        tagName: node.tagName || 'N/A',
        parentId: node.parentId,
        children: [],
      };
    });

    // Second pass - build the hierarchy
    nodes.forEach((node) => {
      if (node.parentId && nodeMap[node.parentId]) {
        nodeMap[node.parentId].children.push(nodeMap[node.id]);
      }
    });

    // Return only the root nodes (those whose parents aren't in our node set)
    return nodes
      .filter((node) => !node.parentId || !nodeMap[node.parentId])
      .map((node) => nodeMap[node.id]);
  }

  /**
   * "Remove formatting": takes a formatting node away and leaves everything
   * it held (text, links, nested formatting) in its place, as one undo step.
   * @param nodeId - The ID of the formatting node to unwrap.
   */
  unwrapNode(nodeId: string) {
    const plan = unwrapPlan(
      this.allNodes.get(),
      this.parentNodes.get(),
      nodeId
    );
    if (!plan) {
      console.warn('unwrapNode: Node or parent not found.');
      return;
    }

    this.changePane(this.getClosestNodeTypeFromId(nodeId, 'Pane'), () => {
      const allNodes = new Map(this.allNodes.get());
      const parentNodes = new Map(this.parentNodes.get());
      for (const id of plan.remove) {
        allNodes.delete(id);
        parentNodes.delete(id);
      }
      for (const node of plan.set) {
        allNodes.set(node.id, node);
      }
      parentNodes.set(plan.parentId, plan.children);
      this.allNodes.set(allNodes);
      this.parentNodes.set(parentNodes);
    });
  }

  /**
   * Restyles a pane from a design: the design's content (which already holds
   * the pane's copy) replaces everything below the pane, and its background
   * colour and shape replace the pane's. One undo step.
   */
  restylePane(paneId: string, template: TemplatePane) {
    const pane = this.allNodes.get().get(paneId) as PaneNode | undefined;
    if (!pane) return;
    const { markdown, gridLayout, bgPane } = cloneDeep(template);
    const newNodes: BaseNode[] = [];
    if (markdown) {
      newNodes.push({ ...markdown, parentId: paneId } as BaseNode);
      newNodes.push(...(markdown.nodes || []));
    }
    if (gridLayout) {
      newNodes.push({ ...gridLayout, parentId: paneId } as BaseNode);
      for (const column of gridLayout.nodes || []) {
        newNodes.push({ ...column, parentId: gridLayout.id } as BaseNode);
        newNodes.push(...(column.nodes || []));
      }
    }
    if (bgPane) newNodes.push({ ...bgPane, parentId: paneId } as BaseNode);

    // A template a model wrote says what made it; that goes to the front of
    // the pane's history. A design from the library carries none.
    const made = template.meta?.made?.[0];
    const base = made ? withMade(pane, made) : pane;

    this.changePane(paneId, () => {
      this.deleteChildren(paneId);
      this.addNodes(newNodes);
      this.modifyNodes(
        [
          {
            ...base,
            bgColour: template.bgColour,
            isDecorative: template.isDecorative,
            heightOffsetDesktop: template.heightOffsetDesktop,
            heightOffsetMobile: template.heightOffsetMobile,
            heightOffsetTablet: template.heightOffsetTablet,
            heightRatioDesktop: template.heightRatioDesktop,
            heightRatioMobile: template.heightRatioMobile,
            heightRatioTablet: template.heightRatioTablet,
          } as PaneNode,
        ],
        { recordHistory: false }
      );
    });
  }

  // Gives a pane this background in place of any it has, as one undo step.
  replaceBackground(
    paneId: string,
    background: BgImageNode | ArtpackImageNode
  ) {
    this.changePane(paneId, () => {
      const allNodes = this.allNodes.get();
      this.deleteNodes(
        this.getChildNodeIDs(paneId)
          .map((id) => allNodes.get(id))
          .filter((node): node is BaseNode => node?.nodeType === 'BgPane')
      );
      this.addNode(background);
    });
  }

  // Sets a Word Carousel's words and speed. The span's text is the first
  // word, exactly as typed. One undo step; nothing when nothing changed.
  setWordCarousel(nodeId: string, words: string[], speed: number) {
    const span = this.allNodes.get().get(nodeId) as FlatNode | undefined;
    if (!span) return;
    const wordCarouselPayload = { words, speed };
    const text = this.getChildNodeIDs(nodeId)
      .map((id) => (this.allNodes.get().get(id) as FlatNode)?.copy || '')
      .join('');
    const replaceText = words.length > 0 && text !== words[0];
    if (
      !replaceText &&
      span.wordCarouselPayload &&
      isDeepEqual(span.wordCarouselPayload, wordCarouselPayload)
    )
      return;

    this.changePane(this.getClosestNodeTypeFromId(nodeId, 'Pane'), () => {
      if (replaceText) {
        this.deleteChildren(nodeId);
        this.addNode({
          id: ulid(),
          nodeType: 'TagElement',
          tagName: 'text',
          parentId: nodeId,
          copy: words[0],
        } as FlatNode);
      }
      this.modifyNodes([{ ...span, wordCarouselPayload } as FlatNode], {
        recordHistory: false,
      });
    });
  }

  /**
   * A block's text as committed from the editor: its children are replaced by
   * the parsed nodes, in one undo step. A second commit on the same block
   * within two seconds joins that step (the patch's key).
   */
  replaceBlockChildren(nodeId: string, newNodes: FlatNode[]) {
    const block = this.allNodes.get().get(nodeId) as FlatNode | undefined;
    if (!block) return;
    const paneId = this.getClosestNodeTypeFromId(nodeId, 'Pane');
    // A placeholder that got text is a block like any other.
    const committed: FlatNode = block.isPlaceholder
      ? { ...block, isPlaceholder: false }
      : block;
    const install = (
      ctx: NodesContext,
      children: BaseNode[],
      self: FlatNode
    ) => {
      ctx.deleteChildren(nodeId);
      ctx.addNodes(children);
      if (ctx.allNodes.get().get(nodeId) !== self) {
        const allNodes = new Map(ctx.allNodes.get());
        allNodes.set(nodeId, self);
        ctx.allNodes.set(allNodes);
      }
      ctx.touchPanes([paneId]);
    };

    // The children as deleteChildren lists them: each parent before its own.
    const originalChildren = this.getNodesRecursively(block).reverse().slice(1);
    install(this, newNodes, committed);

    if (!this.isTemplate.get()) {
      this.history.addPatch(
        {
          op: PatchOp.REPLACE,
          undo: (ctx) => install(ctx, originalChildren, block),
          redo: (ctx) => install(ctx, newNodes, committed),
        },
        { key: `text:${nodeId}` }
      );
    }
  }

  // Removes the nodes through one new Map per store and a new array per
  // child list it touches: nothing that was live is changed in place.
  private deleteNodes(nodesList: BaseNode[]): BaseNode[] {
    const deletedNodes: BaseNode[] = [];
    const allNodes = new Map(this.allNodes.get());
    const parentNodes = new Map(this.parentNodes.get());
    // Child lists this call has already replaced with its own array.
    const ownLists = new Set<string>();

    nodesList.forEach((node) => {
      if (!node) return;

      // Remove node
      if (allNodes.delete(node.id)) {
        deletedNodes.push(node);
      }

      // Remove parent link
      if (node.parentId !== null) {
        let children = parentNodes.get(node.parentId);
        if (children) {
          if (!ownLists.has(node.parentId)) {
            children = [...children];
            parentNodes.set(node.parentId, children);
            ownLists.add(node.parentId);
          }
          const index = children.indexOf(node.id);
          if (index !== -1) children.splice(index, 1);
        }
      }
    });

    this.allNodes.set(allNodes);
    this.parentNodes.set(parentNodes);
    return deletedNodes;
  }

  /**
   * Processes a TemplatePane's content (markdown, grid, or bgPane) and
   * returns a flat list of all nodes to be added to the store.
   * This is a de-duplicated helper used by addTemplatePane and fillContextPane.
   * @param paneTemplate - The TemplatePane object to process.
   * @param newPaneId - The ID of the parent Pane node.
   * @returns An array of BaseNode objects to be added to allNodes.
   */
  private _processPaneTemplate(
    paneTemplate: TemplatePane,
    newPaneId: string
  ): BaseNode[] {
    if (paneTemplate.htmlAst) {
      // No nodes when in htmlAst mode
      return [];
    }

    let allNodes: BaseNode[] = [];

    // 1. Process Markdown Content
    if (paneTemplate.markdown) {
      const duplicatedMarkdown = cloneDeep(
        paneTemplate.markdown
      ) as TemplateMarkdown;
      duplicatedMarkdown.id = paneTemplate.markdown.id || ulid();
      duplicatedMarkdown.markdownId =
        paneTemplate.markdown.markdownId || ulid();
      duplicatedMarkdown.parentId = newPaneId;

      let markdownNodes: TemplateNode[] = [];
      if (duplicatedMarkdown.markdownBody) {
        const markdownGen = new MarkdownGenerator(this);
        markdownNodes = markdownGen.markdownToFlatNodes(
          duplicatedMarkdown.markdownBody,
          duplicatedMarkdown.id
        ) as TemplateNode[];
        allNodes = [...allNodes, duplicatedMarkdown, ...markdownNodes];
      } else if (
        typeof duplicatedMarkdown !== `undefined` &&
        typeof duplicatedMarkdown.id === `string`
      ) {
        // Create a map to track the original node ID to its duplicated node ID
        const oldToNewIdMap = new Map<string, string>();
        // First pass: Clone nodes and generate new IDs
        const nodesClone =
          duplicatedMarkdown.nodes?.map((originalNode) => {
            const newNode = cloneDeep(originalNode);
            newNode.id = ulid();
            oldToNewIdMap.set(originalNode.id, newNode.id);
            return newNode;
          }) || [];
        // Second pass: Update parent IDs using the mapping
        nodesClone.forEach((node) => {
          // Special case for direct children of markdown
          if (node.parentId === paneTemplate.markdown?.id) {
            node.parentId = duplicatedMarkdown.id;
          } else {
            // For all other nodes, use the mapping to find the new parent ID
            const newParentId = oldToNewIdMap.get(node.parentId || '');
            if (newParentId) {
              node.parentId = newParentId;
            }
          }
          markdownNodes.push(node);
        });
        allNodes = [...allNodes, duplicatedMarkdown, ...markdownNodes];
      }

      // 2. Process GridLayout Content
    } else if (paneTemplate.gridLayout) {
      const duplicatedGrid = cloneDeep(
        paneTemplate.gridLayout
      ) as TemplateGridLayout;
      duplicatedGrid.id = paneTemplate.gridLayout.id || ulid();
      duplicatedGrid.parentId = newPaneId;
      allNodes.push(duplicatedGrid as GridLayoutNode);

      // Map for all nodes within the grid
      const oldToNewIdMap = new Map<string, string>();

      // First pass: Collect all column nodes and their descendant nodes
      const allOriginalNodes: TemplateNode[] = [];
      const columnNodes: TemplateMarkdown[] = [];

      // Instantiate generator for column markdown parsing
      const markdownGen = new MarkdownGenerator(this);

      duplicatedGrid.nodes?.forEach((originalColumn) => {
        const newColumn = cloneDeep(originalColumn);
        newColumn.id = ulid();
        newColumn.markdownId = ulid();
        oldToNewIdMap.set(originalColumn.id, newColumn.id);
        columnNodes.push(newColumn);

        if (originalColumn.markdownBody) {
          const columnContentNodes = markdownGen.markdownToFlatNodes(
            originalColumn.markdownBody,
            newColumn.id
          ) as TemplateNode[];
          // Add generated nodes directly to allNodes
          allNodes.push(...columnContentNodes);
        } else {
          // Standard flow: collect existing nodes for remapping
          originalColumn.nodes?.forEach((colNode) => {
            allOriginalNodes.push(colNode);
          });
        }
      });

      // Second pass: Clone all descendant nodes (only those from the standard flow)
      const allClonedDescendants = allOriginalNodes.map((originalNode) => {
        const newNode = cloneDeep(originalNode);
        newNode.id = ulid();
        oldToNewIdMap.set(originalNode.id, newNode.id);
        return newNode;
      });

      // Third pass: Re-map parent IDs for columns
      columnNodes.forEach((col) => {
        col.parentId = duplicatedGrid.id;
        allNodes.push(col as MarkdownPaneFragmentNode);
      });

      // Fourth pass: Re-map parent IDs for all descendants
      allClonedDescendants.forEach((node) => {
        const newParentId = oldToNewIdMap.get(node.parentId || '');
        if (newParentId) {
          node.parentId = newParentId;
        }
        allNodes.push(node);
      });
    }

    // 3. Process Background Pane
    if (paneTemplate.bgPane) {
      const bgPaneId = ulid();

      if (paneTemplate.bgPane.type === 'visual-break') {
        const visualBreakPane = paneTemplate.bgPane as VisualBreakNode;
        const bgPaneNode: VisualBreakNode = {
          id: bgPaneId,
          nodeType: 'BgPane',
          parentId: newPaneId,
          type: 'visual-break',
          breakDesktop: visualBreakPane.breakDesktop,
          breakTablet: visualBreakPane.breakTablet,
          breakMobile: visualBreakPane.breakMobile,
        };
        allNodes.push(bgPaneNode);
      } else if (paneTemplate.bgPane.type === 'background-image') {
        const bgImagePane = paneTemplate.bgPane as BgImageNode;
        const bgPaneNode: BgImageNode = {
          ...bgImagePane,
          id: bgPaneId,
          nodeType: 'BgPane',
          parentId: newPaneId,
        };
        allNodes.push(bgPaneNode);
      } else if (paneTemplate.bgPane.type === 'artpack-image') {
        const artpackBgPane = paneTemplate.bgPane as ArtpackImageNode;
        const bgPaneNode: ArtpackImageNode = {
          id: bgPaneId,
          nodeType: 'BgPane',
          parentId: newPaneId,
          type: 'artpack-image',
          collection: artpackBgPane.collection,
          image: artpackBgPane.image,
          src: artpackBgPane.src,
          srcSet: artpackBgPane.srcSet,
          alt: artpackBgPane.alt || `Artpack image`,
          objectFit: artpackBgPane.objectFit || 'cover',
        };
        allNodes.push(bgPaneNode);
      }
    }

    return allNodes;
  }
}

export const globalCtx: NodesContext = new NodesContext();

export const getCtx = (
  props?: NodeProps | CompositorProps | WidgetProps
): NodesContext => {
  return props?.ctx || globalCtx;
};

// What "unsaved" means in the page editor: a node changed since the last
// full save, or a home page switch not yet saved. Save, the mark on Visit
// Page and the leave prompt all read this.
export const hasUnsavedEditorChanges = (): boolean =>
  globalCtx.getDirtyNodes().length > 0 || pendingHomePageIdStore.get() !== null;
