// The two ready-made blocks that are forms, and the words an author can give each: a
// heading, a line under it, and the button's own words.

export const MAILING_LIST_HOOK = 'mailing-list';
export const CONTACT_FORM_HOOK = 'contact-form';

export interface FormBlockOptions {
  title: string;
  text: string;
  button: string;
}

export const FORM_BLOCK_LIMITS = { title: 120, text: 300, button: 40 } as const;

const STARTS: Record<string, FormBlockOptions> = {
  [MAILING_LIST_HOOK]: {
    title: 'Join the list',
    text: '',
    button: 'Join the list',
  },
  // A contact form made before 2.19.0 has no options and keeps its look.
  [CONTACT_FORM_HOOK]: { title: '', text: '', button: 'Send message' },
};

export const isFormBlock = (hook: string): boolean => hook in STARTS;

export function parseFormBlockOptions(
  hook: string,
  options: string | Record<string, unknown> | null | undefined
): FormBlockOptions {
  let given: Record<string, unknown> = {};
  if (typeof options === 'string') {
    try {
      const parsed = JSON.parse(options);
      if (parsed && typeof parsed === 'object') given = parsed;
    } catch {
      // Not options: the block starts as new.
    }
  } else if (options) {
    given = options;
  }
  const start = STARTS[hook] || STARTS[CONTACT_FORM_HOOK];
  const word = (key: keyof FormBlockOptions) =>
    typeof given[key] === 'string'
      ? (given[key] as string).slice(0, FORM_BLOCK_LIMITS[key])
      : start[key];
  return {
    title: word('title'),
    text: word('text'),
    // A button with no words cannot be pressed on purpose.
    button: word('button').trim() || start.button,
  };
}

export const buildFormBlockOptions = (options: FormBlockOptions): string =>
  JSON.stringify(options);
