// The quick styles a link or button can be given: for each name in
// buttonStyleOptions, the [button classes, hover classes] pair at the same
// index in buttonStyleClasses.
export type ButtonStyle = Record<string, string[]>;
export type ButtonStylePair = [ButtonStyle, ButtonStyle];

export const buttonStyleOptions = [
  'Plain text inline',
  'Primary',
  'Primary inverse',
  'Dark',
  'Dark inverse',
];
export const buttonStyleClasses: ButtonStylePair[] = [
  // Plain text inline
  [
    {
      fontWEIGHT: ['bold'],
      textDECORATION: ['underline'],
      textUNDERLINEOFFSET: ['2'],
      textCOLOR: ['brand-5'],
    },
    {
      textUNDERLINEOFFSET: ['4'],
      textCOLOR: ['brand-1'],
    },
  ],
  // Primary Solid Button
  [
    {
      alignITEMS: ['center'],
      bgCOLOR: ['blue-600'],
      borderCOLOR: ['transparent'],
      display: ['inline-flex'],
      justifyCONTENT: ['center'],
      px: ['6'],
      py: ['3'],
      rounded: ['md'],
      textCOLOR: ['white'],
      textSIZE: ['base'],
      transition: ['colors'],
      transitionDURATION: ['200'],
    },
    {
      bgCOLOR: ['blue-700'],
    },
  ],
  // Secondary Outline Button
  [
    {
      alignITEMS: ['center'],
      bgCOLOR: ['transparent'],
      borderCOLOR: ['blue-600'],
      borderWIDTH: ['2'],
      display: ['inline-flex'],
      justifyCONTENT: ['center'],
      px: ['6'],
      py: ['3'],
      rounded: ['md'],
      textCOLOR: ['blue-600'],
      textSIZE: ['base'],
      transition: ['colors'],
      transitionDURATION: ['200'],
    },
    {
      bgCOLOR: ['blue-50'],
    },
  ],
  [
    {
      alignITEMS: ['center'],
      bgCOLOR: ['black'],
      borderCOLOR: ['transparent'],
      borderWIDTH: ['2'],
      display: ['inline-flex'],
      justifyCONTENT: ['center'],
      px: ['6'],
      py: ['3'],
      rounded: ['md'],
      textCOLOR: ['white'],
      textSIZE: ['base'],
      transition: ['colors'],
      transitionDURATION: ['200'],
    },
    {
      bgCOLOR: ['white'],
      textCOLOR: ['black'],
      borderCOLOR: ['black'],
      borderWIDTH: ['2'],
    },
  ],
  [
    {
      alignITEMS: ['center'],
      bgCOLOR: ['transparent'],
      borderCOLOR: ['black'],
      borderWIDTH: ['2'],
      display: ['inline-flex'],
      justifyCONTENT: ['center'],
      px: ['6'],
      py: ['3'],
      rounded: ['md'],
      textCOLOR: ['black'],
      textSIZE: ['base'],
      transition: ['colors'],
      transitionDURATION: ['200'],
    },
    {
      textCOLOR: ['myblack'],
      bgCOLOR: ['slate-100'],
    },
  ],
];
