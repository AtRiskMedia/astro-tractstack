import { useState, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import InformationCircleIcon from '@heroicons/react/24/outline/InformationCircleIcon';
import { getCtx } from '@/stores/nodes';
import { fullContentMapStore } from '@/stores/storykeep';
import ActionBuilderField from '@/components/form/ActionBuilderField';
import { lispLexer } from '@/utils/actions/lispLexer';
import { preParseAction } from '@/utils/actions/preParse_Action';
import { labelOf } from '@/utils/compositor/htmlAst';
import type { BasePanelProps, PaneNode } from '@/types/compositorTypes';

const CreativeLinkPanel = ({ node, childId }: BasePanelProps) => {
  if (!node) return null;
  const pane = node as unknown as PaneNode;
  const assetMeta = pane?.htmlAst?.editableElements?.[childId || ''];
  const contentMap = useStore(fullContentMapStore);
  const ctx = getCtx();

  const [actionLisp, setActionLisp] = useState('');
  const [error, setError] = useState<string | null>(null);

  // The link's or button's words, when they are one piece of text. The
  // editor's record of the element holds no text, so it is read from the tree.
  const storedLabel = pane?.htmlAst?.tree
    ? labelOf(pane.htmlAst.tree, childId || '')
    : null;
  const [label, setLabel] = useState(storedLabel ?? '');
  useEffect(() => {
    setLabel(storedLabel ?? '');
  }, [storedLabel, childId]);

  // Stored when the field is left or Enter is pressed, not on every key: each
  // change is one step of undo and one redraw of the pane.
  const commitLabel = () => {
    if (storedLabel === null) return;
    if (label.trim() === '') {
      setLabel(storedLabel);
      return;
    }
    if (!ctx.updateCreativeLabel(node.id, childId || '', label)) return;
    // The canvas does not draw a pane again when its tree changes, so the
    // element on the page is given the new words here, as it is given a new
    // address below.
    const el = document.querySelector(`[data-ast-id="${childId}"]`);
    const words = el
      ? Array.from(el.childNodes).find((n) => n.nodeType === Node.TEXT_NODE)
      : null;
    if (words) words.textContent = label;
  };

  const isAnchor = assetMeta?.tagName === 'a';
  const restriction = isAnchor ? 'navigation' : 'action';

  useEffect(() => {
    if (assetMeta) {
      let initialValue = assetMeta.buttonPayload?.callbackPayload || '';

      // A link that only has an address is shown as the navigation it is. The
      // action has to be in the shape the builder reads, (goto (url ...));
      // before 2.17.0 it was written (goto url ...) and the builder showed no
      // target. "#" is a link not set yet, so it shows none.
      if (
        !initialValue &&
        isAnchor &&
        assetMeta.href &&
        assetMeta.href !== '#'
      ) {
        initialValue = `(goto (url ${assetMeta.href}))`;
      }

      setActionLisp(initialValue);
    }
  }, [assetMeta, isAnchor]);

  if (!pane || !assetMeta) return null;

  const handleUpdate = async (newValue: string) => {
    setActionLisp(newValue);
    setError(null);

    const el = document.querySelector(
      `[data-ast-id="${childId}"]`
    ) as HTMLElement;
    if (el) {
      if (isAnchor) {
        try {
          const config = (window as any).TRACTSTACK_CONFIG || {};
          const lexed = lispLexer(newValue);
          const resolvedHref = preParseAction(
            lexed,
            pane.slug,
            !!pane.isContextPane,
            config
          );
          if (resolvedHref) {
            (el as HTMLAnchorElement).href = resolvedHref;
          }
        } catch (e) {
          console.warn('Live DOM href resolution failed:', e);
        }
      } else {
        el.setAttribute('data-callback', newValue);
      }
    }

    try {
      await ctx.updateCreativeAsset(node.id, childId || '', {
        tagName: assetMeta.tagName,
        buttonPayload: {
          ...assetMeta.buttonPayload,
          callbackPayload: newValue,
        },
      });
    } catch (e) {
      // Not stored (the CSS compile failed): the element on the page goes back
      // to what the pane holds.
      const stored = (ctx.allNodes.get().get(node.id) as PaneNode)?.htmlAst
        ?.editableElements?.[childId || ''];
      if (el && stored) {
        if (isAnchor) {
          (el as HTMLAnchorElement).href = stored.href || '';
        } else {
          el.setAttribute(
            'data-callback',
            stored.buttonPayload?.callbackPayload || ''
          );
        }
      }
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h3 className="text-lg font-bold text-mydarkgrey">
          {isAnchor ? 'Link Destination' : 'Button Action'}
        </h3>
        <p className="text-xs text-gray-500">
          {isAnchor
            ? 'Configure where this link takes the user.'
            : 'Configure what happens when this button is clicked.'}
        </p>
      </div>

      <div className="space-y-4">
        {storedLabel !== null && (
          <div className="space-y-1">
            <label
              htmlFor="creative-link-label"
              className="block text-sm font-bold text-gray-700"
            >
              Label
            </label>
            <input
              id="creative-link-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              onBlur={commitLabel}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitLabel();
                }
              }}
              className="block w-full rounded-md border-0 px-2.5 py-1.5 text-sm text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 focus:ring-2 focus:ring-inset focus:ring-cyan-600"
            />
            <p className="text-xs text-gray-500">
              {isAnchor ? 'The words of the link.' : 'The words on the button.'}
            </p>
          </div>
        )}

        <ActionBuilderField
          value={actionLisp}
          onChange={handleUpdate}
          contentMap={contentMap}
          label={isAnchor ? 'Destination' : 'Interaction'}
          restriction={restriction}
        />

        {error && (
          <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="flex items-start gap-2 rounded-md bg-blue-50 p-3 text-xs text-blue-800">
          <InformationCircleIcon className="mt-0.5 h-4 w-4 flex-shrink-0 text-blue-600" />
          <p>
            This element is semantically locked as a{' '}
            <strong>{isAnchor ? 'Link (<a>)' : 'Button (<button>)'}</strong>. To
            change its type (e.g. turn a link into a button), use the "Refine
            Design" tool.
          </p>
        </div>
      </div>
    </div>
  );
};

export default CreativeLinkPanel;
