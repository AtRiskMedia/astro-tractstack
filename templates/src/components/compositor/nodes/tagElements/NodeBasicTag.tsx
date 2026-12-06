import {
  type JSX,
  type FocusEvent,
  type MouseEvent,
  type KeyboardEvent,
  type ClipboardEvent,
  type FormEvent,
  useEffect,
  useRef,
  useState,
  createElement,
} from 'react';
import { useStore } from '@nanostores/react';
import XMarkIcon from '@heroicons/react/24/outline/XMarkIcon';
import PaintBrushIcon from '@heroicons/react/24/outline/PaintBrushIcon';
import ChatBubbleBottomCenterTextIcon from '@heroicons/react/24/outline/ChatBubbleBottomCenterTextIcon';
import { getCtx } from '@/stores/nodes';
import {
  viewportKeyStore,
  isEditingStore,
  settingsPanelStore,
} from '@/stores/storykeep';
import TabIndicator from './TabIndicator';
import { RenderChildren } from '../RenderChildren';
import {
  processRichTextToNodes,
  sanitizeEditableHtml,
  editableTextRunsAtCaret,
  getTemplateNode,
  isAddressableNode,
  canEditText,
  getNodeDisplayMode,
} from '@/utils/compositor/nodesHelper';
import {
  noTypedShortcuts,
  recordTypedShortcut,
  type TypedShortcuts,
} from '@/utils/compositor/textShortcuts';
import { cloneDeep, classNames } from '@/utils/helpers';
import type { FlatNode } from '@/types/compositorTypes';
import type { NodeProps } from '@/types/nodeProps';

export type NodeTagProps = NodeProps & {
  tagName: keyof JSX.IntrinsicElements;
  style?: any;
};

type EditState = 'viewing' | 'editing';
const VERBOSE = false;

export const NodeBasicTag = (props: NodeTagProps) => {
  const nodeId = props.nodeId;
  const ctx = getCtx(props);
  const settingsPanel = useStore(settingsPanelStore);
  const Tag = ['em', 'strong', 'a', 'button', 'img'].includes(props.tagName)
    ? props.tagName
    : 'div';

  if (props.tagName === 'span') {
    const node = ctx.allNodes.get().get(props.nodeId);
    const children = ctx.parentNodes.get().get(props.nodeId);

    if (VERBOSE)
      console.log(
        '%c[NodeBasicTag] RENDERING SPAN',
        'color: purple; font-weight: bold;',
        {
          nodeId: props.nodeId,
          node: node ? cloneDeep(node) : 'NODE NOT FOUND',
          childrenIds: children ? cloneDeep(children) : 'CHILDREN NOT FOUND',
        }
      );
  }

  const [editState, setEditState] = useState<EditState>('viewing');
  const [showTabIndicator, setShowTabIndicator] = useState(false);
  const elementRef = useRef<HTMLElement | null>(null);
  const originalContentRef = useRef<string>('');
  // True from the start of an edit until it is committed or discarded.
  const isEditingRef = useRef(false);
  // The shortcuts the user closed while typing in this edit.
  const typedShortcutsRef = useRef<TypedShortcuts>(noTypedShortcuts());
  // Bumped to make React rebuild the editable element from the store.
  const [editKey, setEditKey] = useState(0);
  const cursorPositionRef = useRef<{ node: Node; offset: number } | null>(null);

  const { value: toolModeVal } = useStore(ctx.toolModeValStore);
  const toolAddMode = useStore(ctx.toolAddModeStore).value;

  // Get node data
  const node = ctx.allNodes.get().get(nodeId) as FlatNode;
  const children = ctx.getChildNodeIDs(nodeId);
  const isEditableMode = toolModeVal === 'text';
  const supportsEditing = canEditText(node, ctx);
  const isPlaceholder = node?.isPlaceholder === true;
  const isEmpty = elementRef.current?.textContent?.trim() === '';
  const isInline = getNodeDisplayMode(node, viewportKeyStore.get().value, ctx);

  const beginEdit = () => {
    // The same sanitised form the commit compares against, so leaving the
    // block without a change commits nothing.
    originalContentRef.current = elementRef.current
      ? sanitizeEditableHtml(elementRef.current)
      : '';
    typedShortcutsRef.current = noTypedShortcuts();
    isEditingRef.current = true;
    setEditState('editing');
  };

  // Auto-enter edit mode for new placeholder nodes
  useEffect(() => {
    if (
      isPlaceholder &&
      isEditableMode &&
      supportsEditing &&
      editState === 'viewing'
    ) {
      if (VERBOSE)
        console.log(
          `[NodeBasicTag] Auto-entering edit mode for placeholder nodeId: ${nodeId}`
        );
      beginEdit();
      if (elementRef.current) {
        elementRef.current.focus();
        const selection = window.getSelection();
        if (selection) {
          const range = document.createRange();
          const textNode =
            findFirstTextNode(elementRef.current) || elementRef.current;
          range.setStart(textNode, 0);
          range.collapse(true);
          selection.removeAllRanges();
          selection.addRange(range);
          if (VERBOSE)
            console.log(
              `[NodeBasicTag] Set cursor for nodeId: ${nodeId}, contentEditable: ${elementRef.current.contentEditable}, activeElement: ${document.activeElement === elementRef.current}`
            );
        } else {
          console.warn(
            `[NodeBasicTag] No selection available for nodeId: ${nodeId}`
          );
        }
      } else {
        console.warn(
          `[NodeBasicTag] elementRef not ready for nodeId: ${nodeId}`
        );
      }
    }
  }, [isPlaceholder, isEditableMode, supportsEditing, nodeId]);

  // Sync edit state with global store
  useEffect(() => {
    isEditingStore.set(editState === 'editing');
    return () => {
      if (editState === 'editing') {
        isEditingStore.set(false);
      }
    };
  }, [editState]);

  // Set edit lock when editing
  useEffect(() => {
    if (editState === 'editing') {
      ctx.setEditLock(nodeId);
      setShowTabIndicator(true);
    } else {
      if (ctx.isEditLocked(nodeId)) {
        ctx.clearEditLock();
      }
      setShowTabIndicator(false);
    }
  }, [editState, nodeId]);

  // Auto-delete empty placeholder on blur
  useEffect(() => {
    if (
      editState === 'viewing' &&
      isPlaceholder &&
      isEmpty &&
      !ctx.isEditLocked(nodeId)
    ) {
      const timer = setTimeout(() => {
        if (
          elementRef.current?.textContent?.trim() === '' &&
          !ctx.isEditLocked(nodeId)
        ) {
          if (VERBOSE)
            console.log(
              `[NodeBasicTag] Deleting empty placeholder nodeId: ${nodeId}`
            );
          // deleteNode records the removal as its own undo step.
          ctx.deleteNode(nodeId);
        }
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [editState, isPlaceholder, isEmpty, nodeId]);

  // Helper functions for text nodes
  const findFirstTextNode = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) return node;
    for (let i = 0; i < node.childNodes.length; i++) {
      const found = findFirstTextNode(node.childNodes[i]);
      if (found) return found;
    }
    return null;
  };

  const findLastTextNode = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) return node;
    for (let i = node.childNodes.length - 1; i >= 0; i--) {
      const found = findLastTextNode(node.childNodes[i]);
      if (found) return found;
    }
    return null;
  };

  // Restore cursor position
  const restoreCursorPosition = () => {
    if (!cursorPositionRef.current || !elementRef.current) return;

    const selection = window.getSelection();
    if (!selection) {
      console.warn(
        `[NodeBasicTag] No selection available for cursor restoration in nodeId: ${nodeId}`
      );
      return;
    }

    try {
      const range = document.createRange();
      const { node, offset } = cursorPositionRef.current;

      if (elementRef.current.contains(node)) {
        if (node.nodeType === Node.TEXT_NODE) {
          const maxOffset = node.textContent?.length || 0;
          range.setStart(node, Math.min(offset, maxOffset));
        } else {
          const maxOffset = node.childNodes.length;
          range.setStart(node, Math.min(offset, maxOffset));
        }
      } else {
        const textNode = findFirstTextNode(elementRef.current);
        if (textNode) {
          range.setStart(textNode, 0);
        } else {
          range.setStart(elementRef.current, 0);
        }
      }

      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      if (VERBOSE)
        console.log(`[NodeBasicTag] Cursor restored for nodeId: ${nodeId}`);
    } catch (e) {
      console.warn(
        `[NodeBasicTag] Cursor restoration failed for nodeId: ${nodeId}:`,
        e
      );
      if (elementRef.current) {
        elementRef.current.focus();
      }
    }

    cursorPositionRef.current = null;
  };

  // Apply cursor position when entering edit mode
  useEffect(() => {
    if (
      editState === 'editing' &&
      elementRef.current &&
      cursorPositionRef.current
    ) {
      requestAnimationFrame(() => {
        restoreCursorPosition();
      });
    }
  }, [editState]);

  // For formatting nodes <em> and <strong> and <span>
  if (['em', 'strong', 'span'].includes(props.tagName)) {
    const handleStyleClick = (e: MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      settingsPanelStore.set({
        action: 'style-element',
        nodeId: nodeId,
        expanded: true,
      });
    };
    const handleUnwrapClick = (e: MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      ctx.unwrapNode(nodeId);
    };
    const handleWordCarouselClick = (e: MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      settingsPanelStore.set({
        action: 'style-word-carousel',
        nodeId: nodeId,
        expanded: true,
      });
    };

    // A carousel replaces the span's text by its words, so a new one needs a
    // span that holds only text.
    const carouselBlocked =
      !node.wordCarouselPayload &&
      children.some(
        (id) => (ctx.allNodes.get().get(id) as FlatNode)?.tagName !== 'text'
      );

    let baseClasses = ctx.getNodeClasses(nodeId, viewportKeyStore.get().value);
    baseClasses += ' outline outline-1 outline-dotted outline-black';

    return createElement(
      Tag,
      {
        className: baseClasses,
        onClick: (e: MouseEvent) => {
          if (isEditableMode) {
            ctx.setClickedNodeId(nodeId);
          } else {
            ctx.setClickedNodeId(nodeId);
            e.stopPropagation();
          }
        },
        'data-node-id': nodeId,
        'data-tag': props.tagName,
        tabIndex: isEditableMode ? -1 : undefined,
        style: {
          position: 'relative',
          outlineOffset: '1px',
          display: isInline ? 'inline-block' : undefined,
        },
      },
      [
        <RenderChildren key="children" children={children} nodeProps={props} />,
        <span
          key={`toolbar-${nodeId}`}
          className="absolute z-10 flex select-none gap-x-1"
          data-attr="exclude"
          style={{ top: '-0.9rem', left: '0' }}
        >
          {props.tagName === 'span' && toolModeVal === `text` && (
            <button
              type="button"
              onClick={handleStyleClick}
              className="flex h-4 w-4 items-center justify-center rounded-full bg-blue-100 bg-opacity-90 text-blue-700 shadow-sm hover:bg-blue-300 focus:outline-none"
              aria-label="Style this"
              title="Style this"
              data-attr="exclude"
            >
              <PaintBrushIcon className="h-3 w-3" data-attr="exclude" />
            </button>
          )}
          {props.tagName === 'span' && toolModeVal === `insert` && (
            <button
              type="button"
              onClick={handleWordCarouselClick}
              disabled={carouselBlocked}
              className={classNames(
                'flex h-4 w-4 items-center justify-center rounded-full bg-opacity-50 shadow-sm focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
                node.wordCarouselPayload
                  ? 'bg-green-100 text-green-700 hover:bg-green-300'
                  : 'bg-gray-100 bg-opacity-90 text-gray-700 hover:bg-gray-300'
              )}
              aria-label="Word Carousel"
              title={
                carouselBlocked
                  ? 'A word carousel needs plain text'
                  : 'Word Carousel'
              }
              data-attr="exclude"
            >
              <ChatBubbleBottomCenterTextIcon
                className="h-3 w-3"
                data-attr="exclude"
              />
            </button>
          )}
          {props.tagName === 'span' && toolModeVal === `text` && (
            <button
              type="button"
              onClick={handleUnwrapClick}
              className="flex h-4 w-4 items-center justify-center rounded-full bg-gray-100 bg-opacity-90 text-gray-700 shadow-sm hover:bg-gray-300 focus:outline-none"
              aria-label="Remove formatting"
              title="Remove formatting"
              data-attr="exclude"
            >
              <XMarkIcon className="h-3.5 w-3.5" data-attr="exclude" />
            </button>
          )}
        </span>,
      ]
    );
  }

  // For interactive elements like <a> and <button>
  if (['a', 'button'].includes(props.tagName)) {
    return createElement(
      Tag,
      {
        className: ctx.getNodeClasses(nodeId, viewportKeyStore.get().value),
        onClick: (e: MouseEvent) => {
          if (isEditableMode) {
            ctx.setClickedNodeId(nodeId);
          } else {
            ctx.setClickedNodeId(nodeId);
            e.stopPropagation();
          }
        },
        'data-node-id': nodeId,
        'data-tag': props.tagName,
        tabIndex: isEditableMode ? -1 : undefined,
      },
      <RenderChildren children={children} nodeProps={props} />
    );
  }

  const startEditing = () => {
    if (
      !isEditableMode ||
      !supportsEditing ||
      editState === 'editing' ||
      !canEditText(node, ctx)
    )
      return;

    beginEdit();
    if (VERBOSE)
      console.log(`[NodeBasicTag] Started editing nodeId: ${nodeId}`);
  };

  const handleInsertSignal = (tagName: string, nodeId: string) => {
    setTimeout(() => {
      ctx.handleInsertSignal(tagName, nodeId);
    }, 50);
  };

  // Writes the block's text to the store when it changed. Enter, blur and Tab
  // all commit through here: one sanitiser, one parser, one undo step.
  const commitEdit = () => {
    const element = elementRef.current;
    if (!element) return;
    const currentContent = sanitizeEditableHtml(element);
    const typedShortcuts = typedShortcutsRef.current.typed;
    const isSameText = currentContent === originalContentRef.current;
    if (isSameText && typedShortcuts.length === 0) return;

    try {
      const originalNodes = ctx
        .getNodesRecursively(node)
        .filter(
          (childNode): childNode is FlatNode =>
            'tagName' in childNode &&
            ['a', 'button', 'span'].includes(childNode.tagName as string)
        ) as FlatNode[];

      const parsedNodes = processRichTextToNodes(
        // A new paragraph is drawn with one space to hold the cursor; it is
        // not part of what was typed.
        isPlaceholder
          ? currentContent.replace(/(&nbsp;| )$/, '')
          : currentContent,
        nodeId,
        originalNodes,
        handleInsertSignal,
        typedShortcuts
      );

      // The same text is a change only when retyping a closing delimiter
      // turned a pattern that was already there into formatting.
      if (
        isSameText &&
        !parsedNodes.some(
          (parsed) =>
            parsed.tagName !== 'text' && !ctx.allNodes.get().has(parsed.id)
        )
      )
        return;

      if (parsedNodes.length > 0) {
        ctx.replaceBlockChildren(nodeId, parsedNodes);
        originalContentRef.current = currentContent;
        // Typing changed DOM that React owns: rebuild the block from the store.
        setEditKey((key) => key + 1);
      }
    } catch (error) {
      console.error(
        `[NodeBasicTag] Error saving content for nodeId: ${nodeId}:`,
        error
      );
    }
  };

  const saveAndExit = () => {
    if (!isEditingRef.current) return;
    isEditingRef.current = false;
    const emptied = elementRef.current?.textContent?.trim() === '';

    commitEdit();
    setEditState('viewing');
    if (VERBOSE)
      console.log(`[NodeBasicTag] Exited editing for nodeId: ${nodeId}`);

    // A block left empty is deleted. deleteNode records the removal; it joins
    // this commit's undo step.
    if (emptied) ctx.deleteNode(nodeId);
  };

  const createNextParagraph = () => {
    if (!isEditingRef.current) return;
    isEditingRef.current = false;
    const emptied = elementRef.current?.textContent?.trim() === '';

    commitEdit();
    ctx.clearEditLock();
    setEditState('viewing');

    const templateNode = getTemplateNode('p');
    const newNode = {
      ...templateNode,
      isPlaceholder: true,
    };
    if (newNode?.nodes?.length) {
      const firstNode = newNode.nodes.at(0);
      if (firstNode && typeof firstNode.copy === 'string') {
        firstNode.copy = '';
      }
    }

    const newNodeId = ctx.addTemplateNode(nodeId, newNode, nodeId, 'after');
    // As on Enter, a block left empty is deleted, once the new paragraph has
    // taken its place.
    if (emptied) ctx.deleteNode(nodeId);

    if (newNodeId) {
      ctx.setEditLock(newNodeId);
      const attemptFocus = (attempts = 5, delay = 50) => {
        const newElement = document.querySelector(
          `[data-node-id="${newNodeId}"]`
        ) as HTMLElement;
        if (newElement) {
          if (newElement.contentEditable === 'true') {
            newElement.focus();
            const selection = window.getSelection();
            if (selection) {
              const range = document.createRange();
              const textNode = findFirstTextNode(newElement) || newElement;
              range.setStart(textNode, 0);
              range.collapse(true);
              selection.removeAllRanges();
              selection.addRange(range);
            }
            if (document.activeElement === newElement) {
              if (VERBOSE)
                console.log(
                  `[NodeBasicTag] Successfully focused nodeId: ${newNodeId}`
                );
            } else {
              console.warn(
                `[NodeBasicTag] Focus failed for nodeId: ${newNodeId}, contentEditable: ${newElement.contentEditable}, activeElement: ${document.activeElement?.getAttribute('data-node-id')}`
              );
            }
          } else if (attempts > 0) {
            if (VERBOSE)
              console.log(
                `[NodeBasicTag] Element ${newNodeId} not yet editable, retrying. Attempts left: ${attempts}`
              );
            setTimeout(() => attemptFocus(attempts - 1, delay), delay);
          } else {
            console.error(
              `[NodeBasicTag] Failed to focus nodeId: ${newNodeId}, not editable after retries`
            );
          }
        } else if (attempts > 0) {
          if (VERBOSE)
            console.log(
              `[NodeBasicTag] Element ${newNodeId} not found, retrying. Attempts left: ${attempts}`
            );
          setTimeout(() => attemptFocus(attempts - 1, delay), delay);
        } else {
          console.error(
            `[NodeBasicTag] Failed to find element for nodeId: ${newNodeId} after retries`
          );
        }
      };
      requestAnimationFrame(() => attemptFocus());
    }
  };

  // Event Handlers
  const handleFocus = () => {
    if (!supportsEditing) return;
    startEditing();
  };

  const handleBlur = (e: FocusEvent<HTMLElement>) => {
    const relatedTarget = e.relatedTarget as HTMLElement | null;
    if (VERBOSE)
      console.log(`[NodeBasicTag] Blur event, relatedTarget:`, e.relatedTarget);

    // Check if the focus moved to the Settings Panel or Toolbar
    const isSettingsControl = relatedTarget?.closest('#settingsControls');

    if (
      relatedTarget?.hasAttribute('data-tab-indicator') ||
      (relatedTarget && elementRef.current?.contains(relatedTarget)) ||
      isSettingsControl
    ) {
      return;
    }
    saveAndExit();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (editState !== 'editing') return;

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      saveAndExit();
    } else if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      createNextParagraph();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      // Nothing was committed: React rebuilds the block from the store.
      isEditingRef.current = false;
      setEditKey((key) => key + 1);
      setEditState('viewing');
    }
  };

  // A shortcut converts only when its closing delimiter is typed in this
  // edit: notice it here, convert it at the commit.
  const handleInput = (e: FormEvent<HTMLElement>) => {
    const { inputType, data } = e.nativeEvent as InputEvent;
    if (inputType !== 'insertText' && inputType !== 'insertCompositionText')
      return;
    if (!data || !/[*)\]]$/.test(data)) return;
    const selection = window.getSelection();
    const element = elementRef.current;
    if (!element || !selection?.isCollapsed || !selection.focusNode) return;
    const caret = editableTextRunsAtCaret(element, {
      node: selection.focusNode,
      offset: selection.focusOffset,
    });
    if (!caret) return;
    typedShortcutsRef.current = recordTypedShortcut(
      typedShortcutsRef.current,
      caret.runs,
      caret.caretRun,
      caret.caretOffset
    );
  };

  const handlePaste = (e: ClipboardEvent<HTMLElement>) => {
    if (editState !== 'editing') return;

    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    range.deleteContents();

    const textNode = document.createTextNode(text);
    range.insertNode(textNode);

    range.setStartAfter(textNode);
    range.setEndAfter(textNode);
    selection.removeAllRanges();
    selection.addRange(range);
  };

  const clickTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const handleClick = (e: MouseEvent) => {
    if (!canEditText(node, ctx)) {
      return;
    }
    if (
      isEditableMode &&
      (e.target instanceof HTMLAnchorElement ||
        e.target instanceof HTMLButtonElement)
    ) {
      e.preventDefault();
      e.stopPropagation();
    }

    // Clear any existing timeout
    if (clickTimeoutRef.current) {
      clearTimeout(clickTimeoutRef.current);
      clickTimeoutRef.current = null;
    }

    // Delay single-click behavior to see if double-click follows
    clickTimeoutRef.current = setTimeout(() => {
      if (!isAddressableNode(node, ctx)) return;
      if (isEditableMode && supportsEditing && editState === 'viewing') {
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
          const range = selection.getRangeAt(0);
          if (elementRef.current?.contains(range.commonAncestorContainer)) {
            cursorPositionRef.current = {
              node: range.startContainer,
              offset: range.startOffset,
            };
          } else if (elementRef.current) {
            const textNode =
              findLastTextNode(elementRef.current) ||
              findFirstTextNode(elementRef.current);
            if (textNode) {
              cursorPositionRef.current = {
                node: textNode,
                offset: textNode.textContent?.length || 0,
              };
            }
          }
        }
        startEditing();
        if (elementRef.current) {
          elementRef.current.contentEditable = 'true';
          elementRef.current.focus();
          requestAnimationFrame(() => {
            restoreCursorPosition();
            if (
              elementRef.current &&
              document.activeElement !== elementRef.current
            ) {
              console.warn(
                `[NodeBasicTag] Focus lost after click for nodeId: ${nodeId}, retrying`
              );
              elementRef.current.focus();
            }
          });
          setTimeout(() => {
            if (
              elementRef.current &&
              document.activeElement !== elementRef.current
            ) {
              elementRef.current.focus();
            }
          }, 0);
        }
      }
      ctx.setClickedNodeId(nodeId);
    }, 300); // Same as DOUBLE_CLICK_DELAY

    if (
      !(
        e.target instanceof HTMLAnchorElement ||
        e.target instanceof HTMLButtonElement
      )
    ) {
      e.stopPropagation();
    }
  };

  const handleDoubleClick = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    // Cancel the pending single-click behavior
    if (clickTimeoutRef.current) {
      clearTimeout(clickTimeoutRef.current);
      clickTimeoutRef.current = null;
    }

    // Trigger double-click behavior (style panels)
    ctx.setClickedNodeId(nodeId, true);
  };

  const baseClasses = ctx.getNodeClasses(nodeId, viewportKeyStore.get().value);
  let outlineClasses = '';
  if (settingsPanel?.nodeId === nodeId) {
    outlineClasses +=
      ' outline-4 outline-dotted outline-orange-400 outline-offset-2';
  }
  const editingClasses =
    editState === 'editing'
      ? 'outline-2 outline-cyan-500 outline-offset-2'
      : '';
  const className = `${baseClasses} ${outlineClasses} ${editingClasses}`.trim();

  return (
    <>
      {createElement(
        Tag,
        {
          key: editKey,
          ref: elementRef,
          className,
          contentEditable: editState === 'editing',
          suppressContentEditableWarning: true,
          onFocus: handleFocus,
          onBlur: handleBlur,
          onKeyDown: handleKeyDown,
          onInput: handleInput,
          onPaste: handlePaste,
          onClick: handleClick,
          onDoubleClick: handleDoubleClick,
          style: {
            userSelect:
              toolModeVal === 'insert' && toolAddMode === 'span'
                ? 'none'
                : undefined,
            cursor: isEditableMode && supportsEditing ? 'text' : 'default',
            minHeight: isPlaceholder ? '1.5em' : undefined,
            display: isInline ? 'inline-block' : undefined,
          },
          'data-node-id': nodeId,
          'data-placeholder': isPlaceholder,
          'data-tag': props.tagName,
        },
        <RenderChildren
          children={children}
          nodeProps={{
            ...props,
            nodeId: nodeId,
            isSelectableText: props.isSelectableText,
          }}
        />
      )}
      {showTabIndicator && editState === 'editing' && (
        <TabIndicator onTab={createNextParagraph} parentNodeId={nodeId} />
      )}
    </>
  );
};
