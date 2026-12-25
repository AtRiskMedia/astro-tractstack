import {
  classNameFor,
  tailwindClasses,
  tailwindCoreLayoutClasses,
} from './tailwindClasses';
import type { TupleValue, ViewportKey } from '@/types/compositorTypes';

const tailwindModifier = ['', 'md:', 'xl:'];
const tailwindCoreModifier = ['', 'md:', 'xl:'];

const stripViewportPrefixes = (classes: string[]): string[] => {
  return classes.map((classStr) =>
    classStr
      .split(' ')
      .map((cls) => cls.replace(/^(xs:|md:|xl:)/, ''))
      .join(' ')
  );
};

const mergeWithCascade = (
  baseStyles: Partial<Record<ViewportKey, Record<string, string>>>,
  overrideStyles: Partial<Record<ViewportKey, Record<string, string>>>,
  viewport: ViewportKey
): Record<string, string> => {
  // Skip 'auto' viewport as it's handled elsewhere
  if (viewport === 'auto') {
    return {};
  }

  const viewportOrder: ViewportKey[] = ['mobile', 'tablet', 'desktop'];
  const viewportIndex = viewportOrder.indexOf(viewport);
  let result: Record<string, string> = {};

  // First, cascade the base styles
  for (let i = 0; i <= viewportIndex; i++) {
    const currentViewport = viewportOrder[i];
    if (baseStyles[currentViewport]) {
      result = { ...result, ...baseStyles[currentViewport] };
    }
  }

  // Then, cascade the override styles
  for (let i = 0; i <= viewportIndex; i++) {
    const currentViewport = viewportOrder[i];
    if (overrideStyles[currentViewport]) {
      result = { ...result, ...overrideStyles[currentViewport] };
    }
  }

  return result;
};

// The class for one stored key and value at one screen size. The name itself
// comes from classNameFor, the table's one function; this adds the screen size
// and reads the two ways an old pane says "on".
const reduceClassName = (
  selector: string,
  v: TupleValue,
  viewportIndex: number
): string => {
  if (!selector) return '';
  const modifier =
    viewportIndex === -1
      ? tailwindCoreLayoutClasses.includes(selector)
        ? tailwindCoreModifier[0]
        : ''
      : tailwindModifier[viewportIndex];

  if (typeof v === 'boolean')
    console.log(
      `DEPRECATED STYLE FOUND in classNamesPayload`,
      selector,
      v,
      viewportIndex
    );
  if (v === false || v === null || v === undefined) return '';
  if (v === true || v === 'true') {
    const def = tailwindClasses[selector];
    const name = def && !def.useKeyAsClass ? def.className : selector;
    const prefix = def?.prefix || '';
    return `${modifier}${name.startsWith(prefix) ? name : `${prefix}${name}`}`;
  }
  if (typeof v === 'string' && v.trim() === '') return '';
  if (typeof v === 'string' || typeof v === 'number') {
    return `${modifier}${classNameFor(selector, String(v))}`;
  }
  return '';
};

export const processClassesForViewports = (
  classes: {
    mobile: Record<string, string>;
    tablet: Record<string, string>;
    desktop: Record<string, string>;
  },
  override: {
    mobile?: Record<string, string>;
    tablet?: Record<string, string>;
    desktop?: Record<string, string>;
  },
  count: number = 1
): [string[], string[], string[], string[]] => {
  const processForViewport = (viewport: ViewportKey): string[] => {
    const results: string[] = [];
    //const viewportOrder: ViewportKey[] = ["mobile", "tablet", "desktop"];
    //const viewportIndex = viewportOrder.indexOf(viewport);

    for (let i = 0; i < count; i++) {
      // Get cascaded styles for this viewport
      const cascadedStyles = mergeWithCascade(
        classes,
        override as Record<ViewportKey, Record<string, string>>,
        viewport
      );

      const classesForViewport: string[] = [];
      for (const [selector, value] of Object.entries(cascadedStyles)) {
        classesForViewport.push(reduceClassName(selector, value, -1));
      }

      results.push(
        classesForViewport.length > 0 ? classesForViewport.join(' ') : ' '
      );
    }
    return results;
  };

  const mobile = processForViewport('mobile');
  const tablet = processForViewport('tablet');
  const desktop = processForViewport('desktop');

  // Generate the 'all' classes with proper viewport prefixes
  const all = mobile.map((_, index) => {
    const mobileClasses = mobile[index].split(' ');
    const tabletClasses = tablet[index].split(' ');
    const desktopClasses = desktop[index].split(' ');

    const combinedClasses = new Set(mobileClasses);

    tabletClasses.forEach((cls) => {
      const baseClass = cls.replace(/(xs:|md:|xl:)/g, '');
      if (cls.length > 0 && !mobileClasses.includes(baseClass)) {
        combinedClasses.add(`md:${baseClass}`);
      }
    });

    desktopClasses.forEach((cls) => {
      const baseClass = cls.replace(/(xs:|md:|xl:)/g, '');
      if (
        cls.length > 0 &&
        !mobileClasses.includes(baseClass) &&
        !tabletClasses.includes(baseClass)
      ) {
        combinedClasses.add(`xl:${baseClass}`);
      }
    });

    return Array.from(combinedClasses).join(' ');
  });
  return [
    all,
    stripViewportPrefixes(mobile),
    stripViewportPrefixes(tablet),
    stripViewportPrefixes(desktop),
  ];
};
