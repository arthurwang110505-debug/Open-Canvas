import {
  createEllipseElement,
  createGroupElement,
  createPathElement,
  createRectElement,
  type DesignElement,
  type GroupElement,
  type PathPoint,
} from '@opencanvas/document';

/**
 * Illustrations as editable groups of primitives.
 *
 * Canva's Elements library leans on flat vector illustrations — artwork you drop on a page and
 * recolour. OpenCanvas gets the same capability without a new element type: each illustration is
 * a small list of rects, ellipses and polygons drawn in a normalised 100 × 100 box, and
 * `buildIllustrationGroup` scales that box onto the page. The group moves, resizes, exports and
 * ungroups exactly like a chart, and every primitive stays individually editable afterwards.
 *
 * The spec is also the panel preview: `IllustrationPreview` renders the very same primitives as
 * SVG, so the tile, the canvas and the exported file can never disagree about the artwork.
 */

export type IllustrationKind =
  | 'mountain-sunrise'
  | 'palm-island'
  | 'sailboat'
  | 'hot-air-balloon'
  | 'rocket'
  | 'coffee-cup'
  | 'gift-box'
  | 'camera'
  | 'music-notes'
  | 'book-stack'
  | 'bicycle'
  | 'umbrella-rain'
  | 'rainbow'
  | 'potted-plant'
  | 'lightbulb'
  | 'tent-camping'
  | 'moon-stars'
  | 'ice-cream';

/** A rectangle in the 100 × 100 box; `r` is the corner radius in box units. */
export interface IllustrationRect {
  type: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  r?: number;
  stroke?: string;
  sw?: number;
}

/** An ellipse in the 100 × 100 box; `fill` may be `'none'` for an outline-only shape. */
export interface IllustrationEllipse {
  type: 'ellipse';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  fill: string;
  stroke?: string;
  sw?: number;
}

/** A polygon (closed by default) or polyline (`closed: false`) of box-coordinate points. */
export interface IllustrationPoly {
  type: 'poly';
  points: readonly (readonly [number, number])[];
  fill: string;
  stroke?: string;
  sw?: number;
  closed?: boolean;
}

export type IllustrationPrimitive = IllustrationRect | IllustrationEllipse | IllustrationPoly;

export interface IllustrationSpec {
  kind: IllustrationKind;
  label: string;
  keywords: string;
  description: string;
  primitives: readonly IllustrationPrimitive[];
}

/**
 * Points along an elliptical arc. Angles are degrees in screen coordinates (y grows down), the
 * range may run in either direction, and both endpoints are included.
 */
export function arcPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startDeg: number,
  endDeg: number,
  steps = 24,
): [number, number][] {
  const points: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = ((startDeg + ((endDeg - startDeg) * i) / steps) * Math.PI) / 180;
    points.push([cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)]);
  }
  return points;
}

/** A half-ring band (an annulus sector) — the rainbow is four of these. */
export function ringBandPoints(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startDeg: number,
  endDeg: number,
  steps = 20,
): [number, number][] {
  return [
    ...arcPoints(cx, cy, outerR, outerR, startDeg, endDeg, steps),
    ...arcPoints(cx, cy, innerR, innerR, startDeg, endDeg, steps).reverse(),
  ];
}

/** A four-point sparkle, used for stars. */
function sparklePoints(cx: number, cy: number, r: number): [number, number][] {
  const waist = r * 0.28;
  return [
    [cx, cy - r],
    [cx + waist, cy - waist],
    [cx + r, cy],
    [cx + waist, cy + waist],
    [cx, cy + r],
    [cx - waist, cy + waist],
    [cx - r, cy],
    [cx - waist, cy - waist],
  ];
}

/** Flat-design palette shared by every illustration so a page can hold several coherently. */
const P = {
  ink: '#1f2a44',
  violet: '#6d45e8',
  violetSoft: '#a78bfa',
  night: '#312e81',
  teal: '#0ea5a4',
  sky: '#38bdf8',
  skySoft: '#bfdbfe',
  blue: '#3b82f6',
  amber: '#f59e0b',
  gold: '#fbbf24',
  goldDark: '#d97706',
  orange: '#f97316',
  terracotta: '#fb923c',
  pink: '#ec4899',
  rose: '#fb7185',
  green: '#22c55e',
  greenDark: '#16a34a',
  greenSoft: '#86efac',
  emerald: '#10b981',
  red: '#ef4444',
  white: '#ffffff',
  cream: '#fef3c7',
  sand: '#fde68a',
  grey: '#e5e7eb',
  cloud: '#e2e8f0',
  cloudEdge: '#cbd5e1',
  slate: '#64748b',
  brown: '#92400e',
  brownDark: '#78350f',
} as const;

/**
 * The crescent moon: the left arc of one circle closed by the left arc of a second circle
 * shifted to the right, which is exactly how a crescent is cut.
 */
const MOON_CRESCENT: readonly [number, number][] = (() => {
  const outer = arcPoints(46, 48, 26, 26, -78.9, -281, 32);
  const inner = arcPoints(56, 48, 26, 26, 101.1, 258.9, 24);
  return [...outer, ...inner];
})();

export const ILLUSTRATION_SPECS: readonly IllustrationSpec[] = [
  {
    kind: 'mountain-sunrise',
    label: 'Mountain sunrise',
    keywords: 'mountain sunrise landscape nature hills sun peak',
    description: 'Two peaks, a sun and a meadow.',
    primitives: [
      { type: 'rect', x: 0, y: 84, w: 100, h: 16, fill: P.greenSoft },
      { type: 'ellipse', cx: 50, cy: 40, rx: 15, ry: 15, fill: P.gold },
      {
        type: 'poly',
        points: [
          [8, 84],
          [34, 46],
          [58, 84],
        ],
        fill: P.violetSoft,
      },
      {
        type: 'poly',
        points: [
          [34, 84],
          [64, 36],
          [94, 84],
        ],
        fill: P.violet,
      },
      {
        type: 'poly',
        points: [
          [57, 52],
          [64, 36],
          [72, 52],
          [66, 47],
          [61, 55],
        ],
        fill: P.white,
      },
    ],
  },
  {
    kind: 'palm-island',
    label: 'Palm island',
    keywords: 'palm island beach sea tropical summer vacation island',
    description: 'A palm on a sandbank in a blue sea.',
    primitives: [
      { type: 'rect', x: 0, y: 68, w: 100, h: 32, fill: P.sky },
      { type: 'ellipse', cx: 80, cy: 20, rx: 10, ry: 10, fill: P.gold },
      { type: 'ellipse', cx: 50, cy: 76, rx: 36, ry: 9, fill: P.sand },
      {
        type: 'poly',
        points: [
          [46, 70],
          [53, 70],
          [57, 40],
          [50, 40],
        ],
        fill: P.brown,
      },
      {
        type: 'poly',
        points: [
          [53, 40],
          [78, 32],
          [76, 44],
          [55, 46],
        ],
        fill: P.green,
      },
      {
        type: 'poly',
        points: [
          [50, 40],
          [24, 30],
          [27, 43],
          [48, 46],
        ],
        fill: P.emerald,
      },
      {
        type: 'poly',
        points: [
          [50, 40],
          [40, 20],
          [54, 16],
          [57, 38],
        ],
        fill: P.greenDark,
      },
      {
        type: 'poly',
        points: [
          [53, 42],
          [74, 52],
          [70, 58],
          [54, 48],
        ],
        fill: P.green,
      },
    ],
  },
  {
    kind: 'sailboat',
    label: 'Sailboat',
    keywords: 'sailboat boat sea sail ocean summer travel',
    description: 'A two-sail boat on calm water.',
    primitives: [
      { type: 'rect', x: 0, y: 72, w: 100, h: 28, fill: P.skySoft },
      {
        type: 'poly',
        points: [
          [0, 77],
          [20, 74],
          [40, 78],
          [60, 74],
          [80, 78],
          [100, 75],
        ],
        fill: 'none',
        stroke: P.sky,
        sw: 2,
        closed: false,
      },
      { type: 'rect', x: 49, y: 18, w: 3, h: 52, fill: P.ink },
      {
        type: 'poly',
        points: [
          [54, 20],
          [54, 68],
          [84, 68],
        ],
        fill: P.violet,
      },
      {
        type: 'poly',
        points: [
          [45, 32],
          [45, 68],
          [24, 68],
        ],
        fill: P.rose,
      },
      {
        type: 'poly',
        points: [
          [52, 12],
          [52, 20],
          [38, 16],
        ],
        fill: P.gold,
      },
      {
        type: 'poly',
        points: [
          [16, 68],
          [86, 68],
          [74, 82],
          [28, 82],
        ],
        fill: P.ink,
      },
    ],
  },
  {
    kind: 'hot-air-balloon',
    label: 'Hot air balloon',
    keywords: 'balloon hot air float sky travel adventure',
    description: 'A striped balloon with a wicker basket.',
    primitives: [
      { type: 'ellipse', cx: 50, cy: 36, rx: 25, ry: 29, fill: P.rose },
      {
        type: 'poly',
        points: [
          [43, 11],
          [57, 11],
          [54, 61],
          [46, 61],
        ],
        fill: P.gold,
      },
      {
        type: 'poly',
        points: [
          [45, 62],
          [47, 62],
          [48, 76],
          [46, 76],
        ],
        fill: P.slate,
      },
      {
        type: 'poly',
        points: [
          [55, 62],
          [57, 62],
          [54, 76],
          [52, 76],
        ],
        fill: P.slate,
      },
      { type: 'rect', x: 41, y: 76, w: 18, h: 13, fill: P.brown, r: 2 },
      { type: 'rect', x: 41, y: 81, w: 18, h: 3, fill: P.brownDark },
    ],
  },
  {
    kind: 'rocket',
    label: 'Rocket',
    keywords: 'rocket launch space science startup blast off',
    description: 'A cartoon rocket with a flame.',
    primitives: [
      {
        type: 'poly',
        points: [
          [43, 58],
          [57, 58],
          [50, 84],
        ],
        fill: P.gold,
      },
      {
        type: 'poly',
        points: [
          [46, 58],
          [54, 58],
          [50, 76],
        ],
        fill: P.orange,
      },
      {
        type: 'poly',
        points: [
          [50, 6],
          [63, 26],
          [63, 60],
          [37, 60],
          [37, 26],
        ],
        fill: P.white,
        stroke: P.ink,
        sw: 2.5,
      },
      {
        type: 'poly',
        points: [
          [50, 6],
          [63, 26],
          [37, 26],
        ],
        fill: P.red,
      },
      { type: 'ellipse', cx: 50, cy: 36, rx: 9, ry: 9, fill: P.sky, stroke: P.ink, sw: 2.5 },
      {
        type: 'poly',
        points: [
          [37, 48],
          [24, 70],
          [37, 62],
        ],
        fill: P.red,
      },
      {
        type: 'poly',
        points: [
          [63, 48],
          [76, 70],
          [63, 62],
        ],
        fill: P.red,
      },
    ],
  },
  {
    kind: 'coffee-cup',
    label: 'Coffee cup',
    keywords: 'coffee cup mug cafe morning espresso breakfast',
    description: 'A steaming cup on a saucer.',
    primitives: [
      { type: 'ellipse', cx: 46, cy: 82, rx: 32, ry: 7, fill: P.grey },
      { type: 'ellipse', cx: 70, cy: 54, rx: 10, ry: 12, fill: 'none', stroke: P.ink, sw: 3 },
      { type: 'rect', x: 28, y: 34, w: 38, h: 40, fill: P.white, r: 8, stroke: P.ink, sw: 3 },
      { type: 'ellipse', cx: 47, cy: 40, rx: 14, ry: 4.5, fill: P.brown },
      {
        type: 'poly',
        points: [
          [40, 26],
          [36, 20],
          [42, 14],
          [38, 8],
        ],
        fill: 'none',
        stroke: P.slate,
        sw: 2.5,
        closed: false,
      },
      {
        type: 'poly',
        points: [
          [56, 26],
          [52, 20],
          [58, 14],
          [54, 8],
        ],
        fill: 'none',
        stroke: P.slate,
        sw: 2.5,
        closed: false,
      },
    ],
  },
  {
    kind: 'gift-box',
    label: 'Gift box',
    keywords: 'gift box present ribbon birthday celebration surprise',
    description: 'A wrapped present with a bow.',
    primitives: [
      { type: 'rect', x: 24, y: 50, w: 52, h: 34, fill: P.violet, r: 3 },
      { type: 'rect', x: 18, y: 38, w: 64, h: 14, fill: P.violetSoft, r: 3 },
      { type: 'rect', x: 45, y: 38, w: 10, h: 46, fill: P.gold },
      { type: 'ellipse', cx: 41, cy: 31, rx: 9, ry: 6, fill: P.gold },
      { type: 'ellipse', cx: 59, cy: 31, rx: 9, ry: 6, fill: P.gold },
      { type: 'ellipse', cx: 50, cy: 32, rx: 5, ry: 5, fill: P.orange },
    ],
  },
  {
    kind: 'camera',
    label: 'Camera',
    keywords: 'camera photo photography lens picture vintage',
    description: 'A retro camera with a big lens.',
    primitives: [
      { type: 'rect', x: 16, y: 34, w: 68, h: 42, fill: P.ink, r: 7 },
      { type: 'rect', x: 39, y: 26, w: 22, h: 10, fill: P.ink, r: 3 },
      { type: 'ellipse', cx: 50, cy: 55, rx: 16, ry: 16, fill: P.slate },
      { type: 'ellipse', cx: 50, cy: 55, rx: 10, ry: 10, fill: P.sky },
      { type: 'ellipse', cx: 46, cy: 51, rx: 3.5, ry: 3.5, fill: P.white },
      { type: 'rect', x: 66, y: 39, w: 12, h: 5, fill: P.gold, r: 2 },
      { type: 'ellipse', cx: 26, cy: 42, rx: 4, ry: 4, fill: P.rose },
    ],
  },
  {
    kind: 'music-notes',
    label: 'Music notes',
    keywords: 'music notes melody song audio sound tune',
    description: 'Two beamed eighth notes.',
    primitives: [
      { type: 'ellipse', cx: 30, cy: 74, rx: 13, ry: 10, fill: P.teal },
      { type: 'ellipse', cx: 68, cy: 62, rx: 13, ry: 10, fill: P.violet },
      { type: 'rect', x: 39, y: 28, w: 4, h: 46, fill: P.ink },
      { type: 'rect', x: 77, y: 22, w: 4, h: 40, fill: P.ink },
      {
        type: 'poly',
        points: [
          [39, 28],
          [43, 28],
          [81, 22],
          [77, 22],
        ],
        fill: P.ink,
      },
    ],
  },
  {
    kind: 'book-stack',
    label: 'Book stack',
    keywords: 'books stack reading library education study school',
    description: 'Three stacked books with a bookmark.',
    primitives: [
      { type: 'rect', x: 20, y: 66, w: 60, h: 14, fill: P.violet, r: 2 },
      { type: 'rect', x: 24, y: 68, w: 52, h: 3, fill: P.white },
      { type: 'rect', x: 26, y: 52, w: 56, h: 14, fill: P.amber, r: 2 },
      { type: 'rect', x: 30, y: 54, w: 48, h: 3, fill: P.white },
      { type: 'rect', x: 22, y: 38, w: 52, h: 14, fill: P.teal, r: 2 },
      { type: 'rect', x: 26, y: 40, w: 44, h: 3, fill: P.white },
      { type: 'rect', x: 58, y: 38, w: 7, h: 22, fill: P.red },
    ],
  },
  {
    kind: 'bicycle',
    label: 'Bicycle',
    keywords: 'bicycle bike cycle ride wheel sport',
    description: 'A simple two-wheel bicycle.',
    primitives: [
      { type: 'ellipse', cx: 24, cy: 70, rx: 18, ry: 18, fill: 'none', stroke: P.ink, sw: 3.5 },
      { type: 'ellipse', cx: 76, cy: 70, rx: 18, ry: 18, fill: 'none', stroke: P.ink, sw: 3.5 },
      {
        type: 'poly',
        points: [
          [24, 70],
          [46, 70],
          [54, 44],
          [36, 44],
          [24, 70],
        ],
        fill: 'none',
        stroke: P.violet,
        sw: 3.5,
        closed: false,
      },
      {
        type: 'poly',
        points: [
          [54, 44],
          [76, 70],
        ],
        fill: 'none',
        stroke: P.violet,
        sw: 3.5,
        closed: false,
      },
      {
        type: 'poly',
        points: [
          [54, 44],
          [54, 34],
        ],
        fill: 'none',
        stroke: P.ink,
        sw: 3,
        closed: false,
      },
      { type: 'rect', x: 46, y: 30, w: 16, h: 4, fill: P.ink, r: 2 },
      { type: 'rect', x: 30, y: 38, w: 14, h: 5, fill: P.ink, r: 2 },
      { type: 'ellipse', cx: 46, cy: 70, rx: 5, ry: 5, fill: P.gold },
    ],
  },
  {
    kind: 'umbrella-rain',
    label: 'Umbrella in rain',
    keywords: 'umbrella rain weather storm wet forecast',
    description: 'An open umbrella with raindrops.',
    primitives: [
      {
        type: 'poly',
        points: arcPoints(50, 58, 40, 34, 180, 360, 24),
        fill: P.rose,
      },
      { type: 'ellipse', cx: 50, cy: 20, rx: 4, ry: 4, fill: P.rose },
      {
        type: 'poly',
        points: [
          [50, 58],
          [50, 76],
          [52, 82],
          [58, 85],
          [63, 82],
          [63, 76],
        ],
        fill: 'none',
        stroke: P.ink,
        sw: 3,
        closed: false,
      },
      { type: 'ellipse', cx: 20, cy: 72, rx: 3.5, ry: 4.5, fill: P.sky },
      { type: 'ellipse', cx: 82, cy: 68, rx: 3.5, ry: 4.5, fill: P.sky },
      { type: 'ellipse', cx: 32, cy: 88, rx: 3, ry: 4, fill: P.sky },
      { type: 'ellipse', cx: 70, cy: 90, rx: 3, ry: 4, fill: P.sky },
    ],
  },
  {
    kind: 'rainbow',
    label: 'Rainbow',
    keywords: 'rainbow arc color sky weather pride luck',
    description: 'Four arcs between two clouds.',
    primitives: [
      { type: 'poly', points: ringBandPoints(50, 74, 36, 30, 180, 360), fill: P.red },
      { type: 'poly', points: ringBandPoints(50, 74, 30, 24, 180, 360), fill: P.gold },
      { type: 'poly', points: ringBandPoints(50, 74, 24, 18, 180, 360), fill: P.green },
      { type: 'poly', points: ringBandPoints(50, 74, 18, 12, 180, 360), fill: P.violet },
      {
        type: 'ellipse',
        cx: 14,
        cy: 76,
        rx: 13,
        ry: 9,
        fill: P.white,
        stroke: P.cloudEdge,
        sw: 1.5,
      },
      {
        type: 'ellipse',
        cx: 26,
        cy: 70,
        rx: 11,
        ry: 9,
        fill: P.white,
        stroke: P.cloudEdge,
        sw: 1.5,
      },
      {
        type: 'ellipse',
        cx: 86,
        cy: 76,
        rx: 13,
        ry: 9,
        fill: P.white,
        stroke: P.cloudEdge,
        sw: 1.5,
      },
      {
        type: 'ellipse',
        cx: 74,
        cy: 70,
        rx: 11,
        ry: 9,
        fill: P.white,
        stroke: P.cloudEdge,
        sw: 1.5,
      },
    ],
  },
  {
    kind: 'potted-plant',
    label: 'Potted plant',
    keywords: 'plant pot flower nature green houseplant leaf indoor',
    description: 'A leafy plant in a terracotta pot.',
    primitives: [
      { type: 'rect', x: 34, y: 64, w: 32, h: 24, fill: P.orange },
      { type: 'rect', x: 30, y: 56, w: 40, h: 8, fill: P.terracotta, r: 2 },
      { type: 'ellipse', cx: 50, cy: 57, rx: 13, ry: 2.5, fill: P.brownDark },
      {
        type: 'poly',
        points: [
          [50, 57],
          [50, 30],
        ],
        fill: 'none',
        stroke: P.greenDark,
        sw: 3,
        closed: false,
      },
      { type: 'ellipse', cx: 36, cy: 44, rx: 13, ry: 7, fill: P.green },
      { type: 'ellipse', cx: 64, cy: 36, rx: 13, ry: 7, fill: P.emerald },
      { type: 'ellipse', cx: 50, cy: 24, rx: 9, ry: 7, fill: P.greenDark },
    ],
  },
  {
    kind: 'lightbulb',
    label: 'Lightbulb',
    keywords: 'lightbulb idea bright inspiration energy thinking',
    description: 'A glowing bulb with rays.',
    primitives: [
      {
        type: 'poly',
        points: [
          [50, 14],
          [50, 5],
        ],
        fill: 'none',
        stroke: P.gold,
        sw: 3,
        closed: false,
      },
      {
        type: 'poly',
        points: [
          [24, 24],
          [16, 17],
        ],
        fill: 'none',
        stroke: P.gold,
        sw: 3,
        closed: false,
      },
      {
        type: 'poly',
        points: [
          [76, 24],
          [84, 17],
        ],
        fill: 'none',
        stroke: P.gold,
        sw: 3,
        closed: false,
      },
      {
        type: 'poly',
        points: [
          [26, 56],
          [18, 63],
        ],
        fill: 'none',
        stroke: P.gold,
        sw: 3,
        closed: false,
      },
      {
        type: 'poly',
        points: [
          [74, 56],
          [82, 63],
        ],
        fill: 'none',
        stroke: P.gold,
        sw: 3,
        closed: false,
      },
      { type: 'ellipse', cx: 50, cy: 42, rx: 21, ry: 23, fill: P.cream, stroke: P.ink, sw: 2.5 },
      { type: 'rect', x: 42, y: 62, w: 16, h: 6, fill: P.slate, r: 1 },
      { type: 'rect', x: 42, y: 70, w: 16, h: 6, fill: P.slate, r: 1 },
      { type: 'rect', x: 44, y: 78, w: 12, h: 5, fill: P.ink, r: 2 },
      {
        type: 'poly',
        points: [
          [44, 46],
          [50, 38],
          [56, 46],
        ],
        fill: 'none',
        stroke: P.gold,
        sw: 2.5,
        closed: false,
      },
    ],
  },
  {
    kind: 'tent-camping',
    label: 'Camping tent',
    keywords: 'tent camping outdoor adventure forest hike nature',
    description: 'A tent on the grass with a flag.',
    primitives: [
      { type: 'rect', x: 0, y: 84, w: 100, h: 16, fill: P.greenSoft },
      { type: 'rect', x: 9, y: 66, w: 5, h: 18, fill: P.brown },
      { type: 'ellipse', cx: 12, cy: 58, rx: 10, ry: 12, fill: P.green },
      {
        type: 'poly',
        points: [
          [50, 24],
          [84, 84],
          [16, 84],
        ],
        fill: P.violet,
      },
      {
        type: 'poly',
        points: [
          [50, 40],
          [64, 84],
          [36, 84],
        ],
        fill: P.night,
      },
      { type: 'rect', x: 49, y: 10, w: 2, h: 16, fill: P.slate },
      {
        type: 'poly',
        points: [
          [51, 10],
          [66, 15],
          [51, 20],
        ],
        fill: P.gold,
      },
    ],
  },
  {
    kind: 'moon-stars',
    label: 'Moon and stars',
    keywords: 'moon stars night sky sleep dream crescent',
    description: 'A crescent moon with sparkles.',
    primitives: [
      { type: 'poly', points: MOON_CRESCENT, fill: P.gold },
      { type: 'poly', points: sparklePoints(20, 26, 6), fill: P.sand },
      { type: 'poly', points: sparklePoints(78, 66, 5), fill: P.sand },
      { type: 'poly', points: sparklePoints(72, 18, 4), fill: P.sand },
    ],
  },
  {
    kind: 'ice-cream',
    label: 'Ice cream',
    keywords: 'ice cream cone dessert summer sweet treat',
    description: 'Three scoops in a waffle cone.',
    primitives: [
      { type: 'ellipse', cx: 40, cy: 44, rx: 15, ry: 14, fill: P.cream },
      { type: 'ellipse', cx: 60, cy: 44, rx: 15, ry: 14, fill: P.brown },
      { type: 'ellipse', cx: 50, cy: 28, rx: 16, ry: 15, fill: P.rose },
      {
        type: 'poly',
        points: [
          [36, 56],
          [64, 56],
          [50, 92],
        ],
        fill: P.amber,
      },
      {
        type: 'poly',
        points: [
          [40, 62],
          [57, 74],
        ],
        fill: 'none',
        stroke: P.goldDark,
        sw: 1.5,
        closed: false,
      },
      {
        type: 'poly',
        points: [
          [60, 62],
          [43, 74],
        ],
        fill: 'none',
        stroke: P.goldDark,
        sw: 1.5,
        closed: false,
      },
      { type: 'ellipse', cx: 50, cy: 8, rx: 5, ry: 5, fill: P.red },
      {
        type: 'poly',
        points: [
          [51, 4],
          [56, 1],
        ],
        fill: 'none',
        stroke: P.greenDark,
        sw: 2,
        closed: false,
      },
    ],
  },
];

export const ILLUSTRATION_ITEMS: readonly {
  kind: IllustrationKind;
  label: string;
  keywords: string;
  description: string;
}[] = ILLUSTRATION_SPECS.map(({ kind, label, keywords, description }) => ({
  kind,
  label,
  keywords,
  description,
}));

const SPECS_BY_KIND = new Map(ILLUSTRATION_SPECS.map((spec) => [spec.kind, spec]));

export function getIllustrationSpec(kind: IllustrationKind): IllustrationSpec {
  const spec = SPECS_BY_KIND.get(kind);
  if (!spec) throw new Error(`Unknown illustration: ${kind}`);
  return spec;
}

export function matchIllustration(
  item: { kind: string; label: string; keywords: string },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (q.length === 0) return true;
  return item.label.toLowerCase().includes(q) || item.keywords.includes(q) || item.kind.includes(q);
}

function fillOf(color: string): { type: 'solid'; color: string } | { type: 'none' } {
  return color === 'none' ? { type: 'none' } : { type: 'solid', color };
}

function buildPrimitive(
  primitive: IllustrationPrimitive,
  origin: { x: number; y: number },
  scale: number,
): DesignElement {
  const px = (value: number) => Math.round(origin.x + value * scale);
  const py = (value: number) => Math.round(origin.y + value * scale);
  const size = (value: number) => Math.max(1, Math.round(value * scale));
  const strokeOf = (color: string | undefined, sw: number | undefined) =>
    color ? { color, width: Math.max(0.5, (sw ?? 1) * scale) } : undefined;

  if (primitive.type === 'rect') {
    const stroke = strokeOf(primitive.stroke, primitive.sw);
    return createRectElement({
      x: px(primitive.x),
      y: py(primitive.y),
      width: size(primitive.w),
      height: size(primitive.h),
      fill: fillOf(primitive.fill),
      ...(primitive.r ? { cornerRadius: size(primitive.r) } : {}),
      ...(stroke ? { stroke } : {}),
    });
  }
  if (primitive.type === 'ellipse') {
    const stroke = strokeOf(primitive.stroke, primitive.sw);
    return createEllipseElement({
      x: px(primitive.cx - primitive.rx),
      y: py(primitive.cy - primitive.ry),
      width: size(primitive.rx * 2),
      height: size(primitive.ry * 2),
      fill: fillOf(primitive.fill),
      ...(stroke ? { stroke } : {}),
    });
  }
  const points: PathPoint[] = primitive.points.map(([x, y]) => ({ x: px(x), y: py(y) }));
  const stroke = strokeOf(primitive.stroke, primitive.sw);
  const closed = primitive.closed ?? true;
  return createPathElement(points, {
    fill: fillOf(primitive.fill),
    // An unfilled path still needs an explicit stroke; without one the schema default
    // (width 4 in ink) would outline every filled polygon.
    stroke: stroke ?? { color: primitive.fill === 'none' ? '#111827' : primitive.fill, width: 0 },
    closed,
  });
}

/**
 * Builds an illustration group centred on `at` (or the page centre when omitted). Children are
 * created in page coordinates; `createGroupElement` re-bases them, exactly like the charts.
 */
export function buildIllustrationGroup(
  kind: IllustrationKind,
  pageSize: { width: number; height: number },
  at?: { x: number; y: number },
): GroupElement {
  const spec = getIllustrationSpec(kind);
  const side = Math.round(Math.min(pageSize.width, pageSize.height) * 0.5);
  const origin = at
    ? {
        x: Math.round(Math.min(Math.max(at.x - side / 2, 0), pageSize.width - side)),
        y: Math.round(Math.min(Math.max(at.y - side / 2, 0), pageSize.height - side)),
      }
    : {
        x: Math.round((pageSize.width - side) / 2),
        y: Math.round((pageSize.height - side) / 2),
      };
  const scale = side / 100;
  const children = spec.primitives.map((primitive) => buildPrimitive(primitive, origin, scale));
  return createGroupElement(children, { name: spec.label });
}
