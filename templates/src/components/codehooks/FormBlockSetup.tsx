import { useEffect, useRef, useState } from 'react';
import { getCtx } from '@/stores/nodes';
import { cloneDeep } from '@/utils/helpers';
import {
  buildFormBlockOptions,
  FORM_BLOCK_LIMITS,
  MAILING_LIST_HOOK,
  parseFormBlockOptions,
  type FormBlockOptions,
} from '@/utils/formBlocks';
import type { PaneNode } from '@/types/compositorTypes';

interface FormBlockSetupProps {
  hook: string;
  nodeId: string;
  params: Record<string, unknown> | null;
}

// The words of the mailing list or the contact form, written where the block is.
const FormBlockSetup = ({ hook, nodeId, params }: FormBlockSetupProps) => {
  const [options, setOptions] = useState<FormBlockOptions>(() =>
    parseFormBlockOptions(hook, params)
  );
  const isInitialMount = useRef(true);
  const isList = hook === MAILING_LIST_HOOK;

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
        codeHookPayload: { options: buildFormBlockOptions(options) },
      } as PaneNode,
    ]);
  }, [options]);

  const field = (key: keyof FormBlockOptions, label: string) => (
    <label className="block text-sm font-bold text-gray-700">
      {label}
      <input
        type="text"
        value={options[key]}
        maxLength={FORM_BLOCK_LIMITS[key]}
        onChange={(event) =>
          setOptions({ ...options, [key]: event.target.value })
        }
        className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-normal text-gray-900"
      />
    </label>
  );

  return (
    <div className="w-full space-y-4 bg-slate-50 p-6">
      <h2 className="text-xl font-bold text-gray-900">
        {isList ? 'Mailing list' : 'Contact form'}
      </h2>
      <p className="text-sm text-gray-600">
        {isList
          ? 'Asks for a first name and an email. Everyone who joins is in Analytics, under Total Leads.'
          : 'Asks for a name, an email and a message, and emails it to you.'}
      </p>
      {field('title', 'Heading')}
      {field('text', 'A line under it')}
      {field('button', 'Words on the button')}
    </div>
  );
};

export default FormBlockSetup;
