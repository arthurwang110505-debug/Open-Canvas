import {
  CANVAS_PRESETS,
  createBlankDocument,
  createEllipseElement,
  createIconElement,
  createPathElement,
  createRectElement,
  createTextElement,
  type DesignDocument,
  type Fill,
  type Page,
  type PathPoint,
  type RectElement,
  type TextElement,
} from '@opencanvas/document';

export function presetSize(presetId: string): { width: number; height: number } {
  const preset = CANVAS_PRESETS.find((entry) => entry.id === presetId);
  if (!preset) throw new Error(`unknown preset ${presetId}`);
  return { width: preset.width, height: preset.height };
}

export interface TextOptions {
  /** Left edge, as a fraction of the page width. */
  x: number;
  /** Top edge, as a fraction of the page height. */
  y: number;
  /** Box width, as a fraction of the page width. */
  w: number;
  /** Font size as a fraction of the page's short side — so one layout fits every preset. */
  size: number;
  weight?: number;
  font?: string;
  color?: string;
  align?: 'left' | 'center' | 'right';
  lineHeight?: number;
  /** Letter spacing in ems (0.1 = a tenth of the font size). */
  tracking?: number;
  opacity?: number;
}

export interface RectOptions {
  x: number;
  y: number;
  w: number;
  h: number;
  /** A colour, or `'none'` for an outline-only shape. */
  fill?: string;
  radius?: number;
  stroke?: { color: string; width: number };
  opacity?: number;
  rotation?: number;
}

export interface PolygonOptions {
  fill?: string;
  stroke?: { color: string; width: number };
  opacity?: number;
}

/**
 * Average glyph advance as a share of the font size.
 *
 * Templates are built without a rasterizer, so widths are estimated. Half an em is deliberately
 * generous for the faces this catalogue ships: it over-estimates narrow display faces like Anton
 * rather than under-estimating and letting a headline run past its box.
 */
const AVERAGE_ADVANCE = 0.5;

/**
 * Conservative per-character advance for CTA labels, in ems.
 *
 * Measured against the shipped faces at semibold: mixed-case labels such as "Add to calendar"
 * and "Watch the tour" average ≈0.55 em, so 0.56 keeps the worst case inside the pill.
 */
const PILL_LABEL_ADVANCE = 0.56;

/** A fitted size never drops below this share of the size the layout asked for. */
const MIN_FIT_SCALE = 0.42;

/** Visual lines `content` needs at `fontSize`, using the estimated advance. */
function countLines(content: string, fontSize: number, width: number, tracking: number): number {
  const advance = fontSize * (AVERAGE_ADVANCE + tracking);
  if (advance <= 0 || width <= 0) return content.split('\n').length;
  let total = 0;
  for (const hardLine of content.split('\n')) {
    const words = hardLine.split(/\s+/).filter((word) => word.length > 0);
    if (words.length === 0) {
      total += 1;
      continue;
    }
    // Greedy wrapping, matching how the renderer breaks lines.
    let lines = 1;
    let used = 0;
    for (const word of words) {
      const wordWidth = word.length * advance;
      const spaced = used === 0 ? wordWidth : used + advance + wordWidth;
      if (used > 0 && spaced > width) {
        lines += 1;
        used = wordWidth;
      } else {
        used = spaced;
      }
    }
    total += lines;
  }
  return total;
}

/**
 * The largest size at or below `requested` that keeps `content` within the line budget the
 * layout reserved for it.
 *
 * Blueprints are written once and rendered into every preset, so a headline that fits an A4
 * poster can overrun a square post. Rather than let the text spill across whatever sits below,
 * the size steps down the way a designer would — but only as far as `MIN_FIT_SCALE`, so a
 * mis-slotted string shrinks to something legible instead of disappearing.
 */
function fitFontSize(
  content: string,
  requested: number,
  width: number,
  tracking: number,
  budget: number,
): number {
  if (countLines(content, requested, width, tracking) <= budget) return requested;
  const floor = Math.max(8, Math.round(requested * MIN_FIT_SCALE));
  let size = requested;
  while (size > floor) {
    size = Math.max(floor, Math.round(size * 0.94));
    if (countLines(content, size, width, tracking) <= budget) break;
  }
  return size;
}

/**
 * Draws in fractions of the page, so every blueprint works in any preset: `x`/`w` are shares of
 * the width, `y`/`h` shares of the height, and type size is a share of the short side.
 */
export class Frame {
  readonly page: Page;
  readonly width: number;
  readonly height: number;
  private readonly short: number;
  /**
   * Mirrors every horizontal placement left-to-right. Two cuts of one blueprint that share a
   * palette read as the same design at thumbnail size; flipping one of them changes the
   * composition itself, which colour and copy changes cannot do.
   */
  private readonly flip: boolean;

  constructor(document: DesignDocument, flip = false) {
    this.page = document.pages[0]!;
    this.width = document.size.width;
    this.height = document.size.height;
    this.short = Math.min(this.width, this.height);
    this.flip = flip;
  }

  static document(options: {
    templateId: string;
    name: string;
    presetId: string;
    flip?: boolean;
  }): {
    document: DesignDocument;
    frame: Frame;
  } {
    const { width, height } = presetSize(options.presetId);
    const document = createBlankDocument({
      width,
      height,
      name: options.name,
      templateId: options.templateId,
      source: 'template',
    });
    return { document, frame: new Frame(document, options.flip ?? false) };
  }

  /** Mirrors a horizontal span: `x` as a share of the width, `w` its span. */
  private mx(x: number, w: number): number {
    return this.flip ? 1 - x - w : x;
  }

  /** Mirrors a pixel x-position whose size is a share of the short side (circles, icons). */
  private mxPx(x: number, side: number): number {
    return this.flip ? this.width - x - side : x;
  }

  private mirrorAlign(align: 'left' | 'center' | 'right' | undefined): 'left' | 'center' | 'right' {
    const resolved = align ?? 'left';
    if (!this.flip || resolved === 'center') return resolved;
    return resolved === 'left' ? 'right' : 'left';
  }

  background(fill: string | Fill): void {
    this.page.background = typeof fill === 'string' ? { type: 'solid', color: fill } : fill;
  }

  /** Font size in page pixels for a fraction-of-short-side size. */
  px(size: number): number {
    return Math.max(8, Math.round(size * this.short));
  }

  text(content: string, options: TextOptions): TextElement {
    const lineHeight = options.lineHeight ?? 1.15;
    const tracking = options.tracking ?? 0;
    const width = Math.round(options.w * this.width);
    // The hard line breaks the author wrote are the space the layout set aside; anything beyond
    // them is an accident of this preset, so the size comes down to meet the budget.
    const budget = content.split('\n').length;
    const fontSize = fitFontSize(content, this.px(options.size), width, tracking, budget);
    // Height follows the lines actually drawn, so the box a user clicks matches the glyphs even
    // where the size hit its floor.
    const lines = countLines(content, fontSize, width, tracking);
    const element = createTextElement({
      x: Math.round(this.mx(options.x, options.w) * this.width),
      y: Math.round(options.y * this.height),
      width,
      height: Math.round(fontSize * lineHeight * lines + fontSize * 0.35),
      text: content,
      fontFamily: options.font ?? 'Inter',
      fontSize,
      fontWeight: options.weight ?? 400,
      color: options.color ?? '#111827',
      textAlign: this.mirrorAlign(options.align),
      lineHeight,
      letterSpacing: Math.round(tracking * fontSize),
      ...(options.opacity !== undefined ? { opacity: options.opacity } : {}),
    });
    this.page.elements.push(element);
    return element;
  }

  rect(options: RectOptions): RectElement {
    const element = createRectElement({
      x: Math.round(this.mx(options.x, options.w) * this.width),
      y: Math.round(options.y * this.height),
      width: Math.round(options.w * this.width),
      height: Math.round(options.h * this.height),
      fill:
        options.fill === 'none'
          ? { type: 'none' }
          : { type: 'solid', color: options.fill ?? '#111827' },
      cornerRadius: Math.round((options.radius ?? 0) * this.short),
      ...(options.stroke ? { stroke: options.stroke } : {}),
      ...(options.opacity !== undefined ? { opacity: options.opacity } : {}),
      ...(options.rotation !== undefined ? { rotation: options.rotation } : {}),
    });
    this.page.elements.push(element);
    return element;
  }

  /** A square in page pixels, so monograms and swatches do not stretch with the preset. */
  square(options: {
    x: number;
    y: number;
    size: number;
    /** A colour, or `'none'` for a ring. */
    fill?: string;
    radius?: number;
  }): void {
    this.rect({
      x: options.x,
      y: options.y,
      w: options.size,
      h: (options.size * this.width) / this.height,
      ...(options.fill ? { fill: options.fill } : {}),
      ...(options.radius !== undefined ? { radius: options.radius } : {}),
    });
  }

  circle(options: {
    x: number;
    y: number;
    size: number;
    /** A colour, or `'none'` for a ring. */
    fill?: string;
    stroke?: { color: string; width: number };
    opacity?: number;
    /** `size` is a share of the short side; circles stay circles. */
  }): void {
    const side = Math.round(options.size * this.short);
    this.page.elements.push(
      createEllipseElement({
        x: this.mxPx(Math.round(options.x * this.width), side),
        y: Math.round(options.y * this.height),
        width: side,
        height: side,
        fill:
          options.fill === 'none'
            ? { type: 'none' }
            : { type: 'solid', color: options.fill ?? '#111827' },
        ...(options.stroke ? { stroke: options.stroke } : {}),
        ...(options.opacity !== undefined ? { opacity: options.opacity } : {}),
      }),
    );
  }

  /** A polygon from points in page pixels (callers usually derive them from the frame). */
  polygon(points: readonly PathPoint[], options: PolygonOptions = {}): void {
    const mirrored = this.flip
      ? points.map((point) => ({ ...point, x: this.width - point.x }))
      : points;
    this.page.elements.push(
      createPathElement(mirrored, {
        fill: options.fill
          ? { type: 'solid', color: options.fill }
          : { type: 'solid', color: '#111827' },
        closed: true,
        ...(options.stroke ? { stroke: options.stroke } : {}),
        ...(options.opacity !== undefined ? { opacity: options.opacity } : {}),
      }),
    );
  }

  /** A straight rule between two fractions of the page. */
  rule(
    from: { x: number; y: number },
    to: { x: number; y: number },
    options: { color: string; width: number; opacity?: number } = {
      color: '#111827',
      width: 2,
    },
  ): void {
    this.page.elements.push(
      createPathElement(
        [
          {
            x: Math.round(this.mx(from.x, 0) * this.width),
            y: Math.round(from.y * this.height),
          },
          { x: Math.round(this.mx(to.x, 0) * this.width), y: Math.round(to.y * this.height) },
        ],
        {
          stroke: { color: options.color, width: options.width },
          fill: { type: 'none' },
          closed: false,
          ...(options.opacity !== undefined ? { opacity: options.opacity } : {}),
        },
      ),
    );
  }

  icon(
    iconId: string,
    options: { x: number; y: number; size: number; color?: string; strokeWidth?: number },
  ): void {
    const side = Math.round(options.size * this.short);
    this.page.elements.push(
      createIconElement({
        iconId,
        x: this.mxPx(Math.round(options.x * this.width), side),
        y: Math.round(options.y * this.height),
        width: side,
        height: side,
        color: options.color ?? '#111827',
        ...(options.strokeWidth !== undefined ? { strokeWidth: options.strokeWidth } : {}),
      }),
    );
  }

  /**
   * A filled pill with label text, used for calls to action.
   *
   * The label must stay inside the pill: a label that spills out is painted in the pill's text
   * colour against the page background, where it is either invisible or reads as a broken word.
   * Real metrics are unavailable at build time, so the label width is estimated with a
   * conservative advance (measured across the catalogue's body faces at semibold, mixed-case
   * labels run near 0.55 em per character) and the pill is widened to fit — growing only when
   * the authored width is too narrow, and only as far as the page allows. If even that is not
   * enough, the type steps down rather than letting letters leave the pill.
   */
  pill(
    label: string,
    options: {
      x: number;
      y: number;
      w: number;
      h: number;
      fill?: string;
      color?: string;
      size?: number;
      font?: string;
      weight?: number;
    },
  ): void {
    const pillHeight = (options.h * this.height) / this.short;
    const baseSize = options.size ?? pillHeight * 0.48;
    let sizePx = baseSize * this.short;
    const labelWidth = (px: number) => label.length * px * PILL_LABEL_ADVANCE;
    // Widen first (authoring keeps its type size); shrink only if the page edge says no.
    const widened = Math.min(
      Math.max(options.w, (labelWidth(sizePx) + sizePx) / this.width),
      0.96 - options.x,
    );
    while (labelWidth(sizePx) + sizePx > widened * this.width && sizePx > 10) {
      sizePx = Math.max(10, sizePx - Math.max(1, sizePx * 0.05));
    }
    const size = sizePx / this.short;
    this.rect({
      x: options.x,
      y: options.y,
      w: widened,
      h: options.h,
      fill: options.fill ?? '#111827',
      radius: options.h / 2,
    });
    // Font size as a share of page height, so the label can be centred on the pill.
    const sizeInHeight = (size * this.short) / this.height;
    this.text(label, {
      x: options.x,
      y: options.y + options.h / 2 - sizeInHeight * 0.62,
      w: widened,
      size,
      weight: options.weight ?? 600,
      ...(options.color ? { color: options.color } : {}),
      ...(options.font ? { font: options.font } : {}),
      align: 'center',
    });
  }
}
