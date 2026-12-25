import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  classNameFor,
  classNamesRead,
  isOfferedKey,
  isOfferedValue,
  tailwindClasses,
} from '@/utils/compositor/tailwindClasses';
import { processClassesForViewports } from '@/utils/compositor/reduceNodesClassNames';
import { classesWithCss } from './helpers/tailwind';
import {
  ALLOWED_TAGS,
  buildButtonClassLookup,
  buildResponsiveClassLookup,
} from '@/utils/compositor/aiPaneParser';

// What a standard pane can hold, as the parser itself decides it. The counts
// pin the size of the class table: a change to the table changes them, and the
// prompt rules that describe the table are then due a look.
// These three change whenever a value is added to the table or taken out of
// what it offers.
const OFFERED_KEYS = 112;
const RESPONSIVE_SIZE = 16536;
const OFFERED_CLASSES = 5502;

describe('standard pane vocabulary', () => {
  const responsive = buildResponsiveClassLookup();
  const button = buildButtonClassLookup();

  it('has a class table of the expected size', () => {
    // No key is ever removed: a stored pane may hold a value for it.
    expect(Object.keys(tailwindClasses).length).toBe(152);
    expect(Object.keys(tailwindClasses).filter(isOfferedKey).length).toBe(
      OFFERED_KEYS
    );
    expect(responsive.size).toBe(RESPONSIVE_SIZE);
  });

  it('accepts unprefixed, md: and xl: and nothing else', () => {
    for (const cls of ['mt-4', 'md:mt-4', 'xl:mt-4']) {
      expect(responsive.has(cls)).toBe(true);
    }
    for (const cls of ['sm:mt-4', 'lg:mt-4', '2xl:mt-4']) {
      expect(responsive.has(cls)).toBe(false);
    }
  });

  it('cannot express what the prompt rules say it cannot', () => {
    const notExpressible = [
      'font-semibold',
      'font-extrabold',
      'bg-white/10',
      'ring-inset',
      'backdrop-blur',
      'divide-y',
      'transition',
      'text-[2.5rem]',
      // Not classes at all, though the table listed them until 2.17.0.
      'p-auto',
      'space-x-auto',
      'max-w-screen-lg',
      '-mt-auto',
      '-m-0',
      // Real classes the editor's stylesheet does not hold, so not offered.
      'cursor-pointer',
      'animate-pulse',
      'backdrop-blur-sm',
      'skew-x-3',
      'divide-gray-200',
      'border-myblue',
      '-scroll-m-4',
    ];
    for (const cls of notExpressible) {
      expect(responsive.has(cls), cls).toBe(false);
    }
  });

  it('knows button classes without a breakpoint', () => {
    expect(button.has('bg-indigo-600')).toBe(true);
    expect(button.has('md:bg-indigo-600')).toBe(false);
  });

  it('keeps exactly these tags', () => {
    expect([...ALLOWED_TAGS].sort()).toEqual(
      [
        'a',
        'button',
        'em',
        'h2',
        'h3',
        'h4',
        'li',
        'ol',
        'p',
        'span',
        'strong',
        'ul',
      ].sort()
    );
  });

  // Every value the editor offers is a real class the editor can draw: it
  // compiles with the site's own Tailwind settings, and the editor's prebuilt
  // stylesheet holds it for phones, tablet and desktop. A value added to the
  // table that fails either is offered by the editor and drawn by nothing.
  it('offers only classes that exist and that the editor can draw', async () => {
    const sheet = readFileSync(
      resolve(process.cwd(), 'templates/css/storykeep.css'),
      'utf-8'
    );
    const inSheet = (cls: string) => {
      const selector = '.' + cls.replace(/[^a-zA-Z0-9_-]/g, (c) => '\\' + c);
      for (
        let at = sheet.indexOf(selector);
        at !== -1;
        at = sheet.indexOf(selector, at + 1)
      ) {
        // The whole class, not the start of a longer one.
        if (!/[a-zA-Z0-9_\\/-]/.test(sheet[at + selector.length] || '')) {
          return true;
        }
      }
      return false;
    };

    const offered: string[] = [];
    for (const key of Object.keys(tailwindClasses)) {
      for (const { name, value } of classNamesRead(key)) {
        // The old names are read and never written; only what is written is
        // drawn.
        if (name === classNameFor(key, value)) offered.push(name);
      }
    }
    expect(offered.length).toBe(OFFERED_CLASSES);

    const compiled = await classesWithCss(offered);
    expect(offered.filter((cls) => !compiled.has(cls))).toEqual([]);

    const missing: string[] = [];
    for (const cls of offered) {
      for (const size of ['', 'md:', 'xl:']) {
        if (!inSheet(size + cls)) missing.push(size + cls);
      }
    }
    expect(missing).toEqual([]);
  }, 120000);

  it('reads back every class it writes, as the same key and value', () => {
    for (const key of Object.keys(tailwindClasses)) {
      const def = tailwindClasses[key];
      const values = [
        ...def.values,
        ...(def.allowNegative ? def.values.map((v) => `-${v}`) : []),
      ].filter((value) => isOfferedValue(key, value));
      for (const value of values) {
        const cls = classNameFor(key, value);
        expect(responsive.get(cls), cls).toEqual({
          key,
          value,
          viewport: 'mobile',
        });
        expect(responsive.get(`xl:${cls}`), cls).toEqual({
          key,
          value,
          viewport: 'desktop',
        });
        expect(button.get(cls), cls).toEqual({ key, value });
      }
    }
  });

  it('writes the class that draws, for a value offered or not', () => {
    const classesOf = (mobile: Record<string, string>) =>
      processClassesForViewports({ mobile, tablet: {}, desktop: {} }, {})[0][0];

    // The ten values whose class is not the prefix and the value.
    expect(
      classesOf({
        borderWIDTH: '1',
        borderT_WIDTH: '1',
        borderR_WIDTH: '1',
        borderB_WIDTH: '1',
        borderL_WIDTH: '1',
        flexGROW: '1',
        flexSHRINK: '1',
        outlineSTYLE: 'solid',
        bgREPEAT: 'round',
      })
    ).toBe(
      'border border-t border-r border-b border-l grow shrink outline bg-repeat-round'
    );
    expect(classesOf({ bgREPEAT: 'space', borderWIDTH: '2' })).toBe(
      'bg-repeat-space border-2'
    );

    // A pane stored before 2.17.0 with values that are no longer offered is
    // written as it always was.
    expect(
      classesOf({
        skew: '-3',
        cursor: 'pointer',
        translate: '1/2',
        divideCOLOR: 'gray-200',
        maxW: 'screen-lg',
        mt: '-4',
        ml: '!2',
      })
    ).toBe(
      '-skew-x-3 cursor-pointer translate-x-1/2 divide-gray-200 max-w-screen-lg -mt-4 -ml-2'
    );
    expect(classesOf({ animate: 'pulse', filter: 'none' })).toBe(
      'motion-safe:animate-pulse filter-none'
    );
    // And per screen size.
    expect(
      processClassesForViewports(
        {
          mobile: { borderWIDTH: '0' },
          tablet: {},
          desktop: { borderWIDTH: '1' },
        },
        {}
      )[0][0]
    ).toBe('border-0 xl:border');
  });
});
