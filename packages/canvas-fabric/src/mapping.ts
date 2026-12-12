import {
  clampedCornerRadius,
  linearGradientCoords,
  type DesignElement,
  type EllipseElement,
  type Fill,
  type FrameElement,
  type FrameShape,
  type IconElement,
  type ImageElement,
  type ImageFilters,
  type ImageFit,
  type PathElement,
  type PathPoint,
  type RectElement,
  type TextElement,
  type ListStyle,
  type TextTransform,
} from '@opencanvas/document';
import { getIcon, ICON_VIEWBOX, iconShapeToPathData, type IconShape } from '@opencanvas/icons';

/**
 * Pure conversion helpers between the OpenCanvas geometry convention and Fabric.js.
 *
 * OpenCanvas: `x`/`y` is the top-left corner of the un-rotated element; `rotation` (degrees)
 * is applied around that corner — identical to SVG `translate(x y) rotate(r)`.
 *
 * Fabric 7: `left`/`top` is the element *center* (origin defaults to center/center) and
 * `angle` rotates around it. Both conventions describe the same rigid transform, so the
 * conversion is a rotation of the half-size vector.
 *
 * This module intentionally does not import Fabric so it stays trivially unit-testable.
 */

export interface Point {
  x: number;
  y: number;
}

export interface BoxGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

/** Fabric reports its own transform in these terms (see `util.qrDecompose`). */
export interface DecomposedTransform {
  translateX: number;
  translateY: number;
  angle: number;
  scaleX: number;
  scaleY: number;
}

const DEG_TO_RAD = Math.PI / 180;

/** Keeps document values tidy: Fabric emits long floating tails after every interaction. */
export function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function rotateVector(x: number, y: number, degrees: number): Point {
  const rad = degrees * DEG_TO_RAD;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

/** Center of a box expressed with the OpenCanvas (top-left + rotation) convention. */
export function topLeftToCenter(box: BoxGeometry): Point {
  const half = rotateVector(box.width / 2, box.height / 2, box.rotation);
  return { x: box.x + half.x, y: box.y + half.y };
}

/** Top-left corner for a box whose center, size and rotation are known. */
export function centerToTopLeft(
  center: Point,
  size: { width: number; height: number },
  rotation: number,
): Point {
  const half = rotateVector(size.width / 2, size.height / 2, rotation);
  return { x: center.x - half.x, y: center.y - half.y };
}

export function normalizeAngle(degrees: number): number {
  const normalized = degrees % 360;
  return normalized < 0 ? normalized + 360 : normalized;
}

/**
 * Converts the transform Fabric reports after an interaction (center, angle, scale) back
 * into document geometry. Scale is baked into width/height so the document never stores
 * Fabric-specific scale factors.
 */
export function geometryFromTransform(
  transform: DecomposedTransform,
  unscaledSize: { width: number; height: number },
  minimumSize = 1,
): BoxGeometry {
  const width = Math.max(minimumSize, unscaledSize.width * transform.scaleX);
  const height = Math.max(minimumSize, unscaledSize.height * transform.scaleY);
  const rotation = normalizeAngle(transform.angle);
  const topLeft = centerToTopLeft(
    { x: transform.translateX, y: transform.translateY },
    { width, height },
    rotation,
  );
  return {
    x: roundTo(topLeft.x),
    y: roundTo(topLeft.y),
    width: roundTo(width),
    height: roundTo(height),
    rotation: roundTo(rotation),
  };
}

// ---------------------------------------------------------------------------
// Element -> Fabric option objects
// ---------------------------------------------------------------------------

/**
 * Fabric multiplies `fontSize * lineHeight` by this constant when measuring lines
 * (`FabricText._fontSizeMult`). Dividing it out makes the document's `lineHeight` behave like
 * CSS `line-height`, which is what exporters implement.
 */
export const FABRIC_FONT_SIZE_MULT = 1.13;

/**
 * A fill as plain data, so this module never imports Fabric and stays unit-testable. The adapter
 * turns a gradient spec into a real `Gradient`; its coordinates are fractions of the shape's
 * bounding box, matching SVG's `objectBoundingBox` units exactly.
 */
export type FabricFill =
  | string
  | {
      type: 'linear';
      coords: { x1: number; y1: number; x2: number; y2: number };
      colorStops: { offset: number; color: string }[];
    }
  | {
      type: 'radial';
      coords: { x1: number; y1: number; r1: number; x2: number; y2: number; r2: number };
      colorStops: { offset: number; color: string }[];
    };

export function fillToFabric(fill: Fill): FabricFill {
  switch (fill.type) {
    case 'solid':
      return fill.color;
    case 'none':
      return '';
    case 'linear':
      return {
        type: 'linear',
        coords: linearGradientCoords(fill.angle),
        colorStops: fill.stops.map((stop) => ({ offset: stop.offset, color: stop.color })),
      };
    case 'radial':
      return {
        type: 'radial',
        coords: { x1: 0.5, y1: 0.5, r1: 0, x2: 0.5, y2: 0.5, r2: 0.5 },
        colorStops: fill.stops.map((stop) => ({ offset: stop.offset, color: stop.color })),
      };
  }
}

/** Identifies a fill's appearance, so the adapter can skip re-creating an identical gradient. */
export function fillSignature(fill: FabricFill): string {
  return typeof fill === 'string' ? `solid:${fill}` : JSON.stringify(fill);
}

export interface CommonFabricProps {
  left: number;
  top: number;
  angle: number;
  opacity: number;
  visible: boolean;
  scaleX: 1;
  scaleY: 1;
  lockMovementX: boolean;
  lockMovementY: boolean;
  lockRotation: boolean;
  lockScalingX: boolean;
  lockScalingY: boolean;
  hasControls: boolean;
}

export interface RectFabricProps extends CommonFabricProps {
  width: number;
  height: number;
  fill: FabricFill;
  stroke: string;
  strokeWidth: number;
  strokeUniform: true;
  rx: number;
  ry: number;
}

export interface EllipseFabricProps extends CommonFabricProps {
  rx: number;
  ry: number;
  fill: FabricFill;
  stroke: string;
  strokeWidth: number;
  strokeUniform: true;
}

/** Plain-data shadow for text; the adapter turns it into a Fabric `Shadow`. */
export interface TextShadowProps {
  color: string;
  offsetX: number;
  offsetY: number;
  blur: number;
}

export interface TextFabricProps extends CommonFabricProps {
  width: number;
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
  textAlign: 'left' | 'center' | 'right' | 'justify';
  lineHeight: number;
  charSpacing: number;
  underline: boolean;
  /** Display casing; the element keeps the text as typed and the renderer applies this. */
  textTransform: TextTransform;
  /** Marker drawn before each rendered line; the stored text is never prefixed. */
  listStyle: ListStyle;
  /** Solid color or gradient data (Canva gradient text); the adapter paints gradients. */
  fill: FabricFill;
  /** Outline around the glyphs; empty string means no outline. */
  stroke: string;
  strokeWidth: number;
  /** Drop shadow, or null when the text has none. */
  shadow: TextShadowProps | null;
  editable: boolean;
}

/**
 * Fabric draws an image as `drawImage(source, cropX, cropY, width, height)` and then applies
 * `scaleX`/`scaleY`, so every fit mode is expressed as a crop window plus a scale.
 */
export interface ImageFitProps {
  width: number;
  height: number;
  cropX: number;
  cropY: number;
  scaleX: number;
  scaleY: number;
}

export interface ImageFabricProps
  extends Omit<CommonFabricProps, 'scaleX' | 'scaleY'>, ImageFitProps {
  /** Images never draw a stroke; a non-zero default would inflate the bounding box. */
  strokeWidth: 0;
  flipX: boolean;
  flipY: boolean;
}

export interface PathFabricProps extends CommonFabricProps {
  path: string;
  stroke: string;
  strokeWidth: number;
  strokeUniform: true;
  strokeLineCap: 'round';
  strokeLineJoin: 'round';
  fill: FabricFill;
}

/**
 * An icon is drawn on a fixed 24×24 grid and mapped onto the element box with one scale, which is
 * exactly what the SVG exporter emits. Fabric describes that as a group of paths whose intrinsic
 * size is the grid plus `scaleX`/`scaleY`; see `iconPaths`.
 */
export interface IconFabricProps extends Omit<CommonFabricProps, 'scaleX' | 'scaleY'> {
  scaleX: number;
  scaleY: number;
}

/**
 * A frame is a mask plus an optional photo. The mask is the element's own shape, and the photo is
 * laid out with the same crop/scale maths as an image element, so a frame resized on the canvas
 * re-masks the photo instead of stretching it.
 */
export interface FrameFabricProps extends CommonFabricProps {
  width: number;
  height: number;
  shape: FrameShape;
  /** Effective corner radius, already clamped to half the shorter edge. */
  cornerRadius: number;
  /** Painted inside the mask: the whole element while the frame is empty. */
  fill: FabricFill;
  /** Photo layout, present only when the frame holds an image. */
  image?: ImageFitProps;
}

export type ElementFabricProps =
  | { kind: 'rect'; props: RectFabricProps }
  | { kind: 'ellipse'; props: EllipseFabricProps }
  | { kind: 'text'; props: TextFabricProps }
  | { kind: 'image'; props: ImageFabricProps }
  | { kind: 'path'; props: PathFabricProps }
  | { kind: 'icon'; props: IconFabricProps }
  | { kind: 'frame'; props: FrameFabricProps };

function commonProps(element: DesignElement): CommonFabricProps {
  const center = topLeftToCenter(element);
  return {
    left: center.x,
    top: center.y,
    angle: element.rotation,
    opacity: element.opacity,
    visible: element.visible,
    scaleX: 1,
    scaleY: 1,
    lockMovementX: element.locked,
    lockMovementY: element.locked,
    lockRotation: element.locked,
    lockScalingX: element.locked,
    lockScalingY: element.locked,
    hasControls: !element.locked,
  };
}

export function rectToFabricProps(element: RectElement): RectFabricProps {
  const radius = Math.min(element.cornerRadius, element.width / 2, element.height / 2);
  return {
    ...commonProps(element),
    width: element.width,
    height: element.height,
    fill: fillToFabric(element.fill),
    stroke: element.stroke?.color ?? '',
    strokeWidth: element.stroke?.width ?? 0,
    strokeUniform: true,
    rx: radius,
    ry: radius,
  };
}

export function pathPointsToData(points: readonly PathPoint[], closed: boolean): string {
  if (points.length === 0) return '';
  const [first, ...rest] = points;
  if (!first) return '';
  let d = `M ${first.x} ${first.y}`;
  for (const p of rest) d += ` L ${p.x} ${p.y}`;
  if (closed) d += ' Z';
  return d;
}

export function pathToFabricProps(element: PathElement): PathFabricProps {
  // Points are relative to element's top-left; Fabric Path with center origin needs them centered.
  // Shift so that path's center is at (0,0) in object space: subtract half width/height.
  const cx = element.width / 2;
  const cy = element.height / 2;
  const centered = element.points.map((p) => ({ x: p.x - cx, y: p.y - cy }));
  const d = pathPointsToData(centered, element.closed);
  return {
    ...commonProps(element),
    path: d,
    stroke: element.stroke.color,
    strokeWidth: element.stroke.width,
    strokeUniform: true,
    strokeLineCap: 'round',
    strokeLineJoin: 'round',
    fill: fillToFabric(element.fill),
  };
}

/**
 * One drawable path per catalogue shape, in grid units. `filled` marks the handful of shapes the
 * set draws solid (`fill="currentColor"`), so the caller can give them a fill instead of a stroke.
 */
export function iconPaths(element: IconElement): { d: string; filled: boolean }[] {
  const icon = getIcon(element.iconId);
  if (!icon) return [];
  return icon.shapes
    .map(([tag, attributes]: IconShape) => ({
      d: iconShapeToPathData([tag, attributes]),
      filled: attributes['fill'] === 'currentColor',
    }))
    .filter((path) => path.d.length > 0);
}

export function iconToFabricProps(element: IconElement): IconFabricProps {
  return {
    ...commonProps(element),
    // The element box is the grid scaled by these factors; `commonProps` centred it already.
    scaleX: element.width / ICON_VIEWBOX,
    scaleY: element.height / ICON_VIEWBOX,
  };
}

export function ellipseToFabricProps(element: EllipseElement): EllipseFabricProps {
  return {
    ...commonProps(element),
    rx: element.width / 2,
    ry: element.height / 2,
    fill: fillToFabric(element.fill),
    stroke: element.stroke?.color ?? '',
    strokeWidth: element.stroke?.width ?? 0,
    strokeUniform: true,
  };
}

export function textToFabricProps(element: TextElement): TextFabricProps {
  return {
    ...commonProps(element),
    width: element.width,
    text: element.text,
    fontFamily: element.fontFamily,
    fontSize: element.fontSize,
    fontWeight: element.fontWeight,
    fontStyle: element.fontStyle,
    textAlign: element.textAlign,
    lineHeight: element.lineHeight / FABRIC_FONT_SIZE_MULT,
    // Fabric expresses letter spacing in thousandths of an em.
    charSpacing: (element.letterSpacing / element.fontSize) * 1000,
    underline: element.underline,
    textTransform: element.textTransform,
    listStyle: element.listStyle,
    fill: element.gradientFill ? fillToFabric(element.gradientFill) : element.color,
    stroke: element.stroke?.color ?? '',
    strokeWidth: element.stroke?.width ?? 0,
    shadow: element.shadow
      ? {
          color: element.shadow.color,
          offsetX: element.shadow.offsetX,
          offsetY: element.shadow.offsetY,
          blur: element.shadow.blur,
        }
      : null,
    editable: !element.locked,
  };
}

export function imageCssFilter(filters: ImageFilters): string {
  const parts: string[] = [];
  if (filters.brightness !== 100) parts.push(`brightness(${filters.brightness}%)`);
  if (filters.contrast !== 100) parts.push(`contrast(${filters.contrast}%)`);
  if (filters.saturate !== 100) parts.push(`saturate(${filters.saturate}%)`);
  if (filters.grayscale) parts.push(`grayscale(${filters.grayscale}%)`);
  if (filters.sepia) parts.push(`sepia(${filters.sepia}%)`);
  if (filters.hueRotate) parts.push(`hue-rotate(${filters.hueRotate}deg)`);
  if (filters.blur) parts.push(`blur(${filters.blur}px)`);
  return parts.join(' ') || 'none';
}

/**
 * Computes the crop window and scale that place a `natural`-sized bitmap into `box`.
 *
 * - `cover`: scale uniformly until the box is filled, crop the overflow symmetrically.
 * - `fill`: stretch the whole bitmap to the box (non-uniform scale, no crop).
 * When `crop` is present (normalized 0-1 rect), it selects a sub-rect of the natural image
 * first; the fit is then applied inside that cropped region.
 */
export function computeImageFit(
  box: { width: number; height: number },
  natural: { width: number; height: number },
  fit: ImageFit,
  crop?: { x: number; y: number; width: number; height: number },
): ImageFitProps {
  // If a user crop is present, derive the effective natural size + offset
  let naturalWidth = Math.max(1, natural.width);
  let naturalHeight = Math.max(1, natural.height);
  let cropOffsetX = 0;
  let cropOffsetY = 0;
  if (crop) {
    const cw = Math.max(1, Math.round(naturalWidth * crop.width));
    const ch = Math.max(1, Math.round(naturalHeight * crop.height));
    cropOffsetX = Math.round(naturalWidth * crop.x);
    cropOffsetY = Math.round(naturalHeight * crop.y);
    naturalWidth = cw;
    naturalHeight = ch;
  }
  const boxWidth = Math.max(1, box.width);
  const boxHeight = Math.max(1, box.height);

  if (fit === 'fill') {
    return {
      width: naturalWidth,
      height: naturalHeight,
      cropX: cropOffsetX,
      cropY: cropOffsetY,
      scaleX: boxWidth / naturalWidth,
      scaleY: boxHeight / naturalHeight,
    };
  }

  const scale = Math.max(boxWidth / naturalWidth, boxHeight / naturalHeight);
  const visibleWidth = Math.min(naturalWidth, boxWidth / scale);
  const visibleHeight = Math.min(naturalHeight, boxHeight / scale);
  return {
    width: visibleWidth,
    height: visibleHeight,
    cropX: cropOffsetX + (naturalWidth - visibleWidth) / 2,
    cropY: cropOffsetY + (naturalHeight - visibleHeight) / 2,
    scaleX: scale,
    scaleY: scale,
  };
}

/** A rectangle of a bitmap, in the bitmap's own pixels. */
export interface CropWindow {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Smallest crop the document schema accepts, per axis (see `ImageCropSchema`). */
const MIN_CROP_FRACTION = 0.05;

/**
 * The part of the bitmap a frame shows right now, in natural pixels — the window a drag inside
 * the mask moves. `null` when there is nothing to pan: no photo, `fill` (the whole photo is
 * stretched into the mask) or a photo whose aspect ratio already matches the mask.
 */
export function frameCropWindow(
  element: FrameElement,
  natural: { width: number; height: number },
): CropWindow | null {
  if (!element.assetId || element.fit !== 'cover') return null;
  const naturalWidth = Math.max(1, natural.width);
  const naturalHeight = Math.max(1, natural.height);
  // `computeImageFit` reports the window in the bitmap's own pixels, already including any
  // user crop's origin.
  const fit = computeImageFit(element, natural, 'cover', element.crop);
  const window: CropWindow = {
    x: fit.cropX,
    y: fit.cropY,
    width: fit.width,
    height: fit.height,
  };
  if (window.width >= naturalWidth - 0.5 && window.height >= naturalHeight - 0.5) return null;
  return window;
}

/** Moves a crop window by `(dx, dy)` pixels, keeping it inside the bitmap. */
export function moveCropWindow(
  window: CropWindow,
  natural: { width: number; height: number },
  dx: number,
  dy: number,
): CropWindow {
  const naturalWidth = Math.max(1, natural.width);
  const naturalHeight = Math.max(1, natural.height);
  const width = Math.min(window.width, naturalWidth);
  const height = Math.min(window.height, naturalHeight);
  return {
    x: Math.min(Math.max(window.x + dx, 0), naturalWidth - width),
    y: Math.min(Math.max(window.y + dy, 0), naturalHeight - height),
    width,
    height,
  };
}

/**
 * A crop window as the normalized `crop` the document stores. Windows below the schema's minimum
 * are grown around their centre so the same area of the photo stays visible: the mask clips the
 * overlap anyway, and a slightly wider window only means `cover` trims it again.
 */
export function cropWindowToCrop(
  window: CropWindow,
  natural: { width: number; height: number },
): NonNullable<FrameElement['crop']> {
  const naturalWidth = Math.max(1, natural.width);
  const naturalHeight = Math.max(1, natural.height);
  const width = Math.min(Math.max(window.width / naturalWidth, MIN_CROP_FRACTION), 1);
  const height = Math.min(Math.max(window.height / naturalHeight, MIN_CROP_FRACTION), 1);
  const centerX = (window.x + window.width / 2) / naturalWidth;
  const centerY = (window.y + window.height / 2) / naturalHeight;
  const round = (value: number) => Math.round(value * 1e6) / 1e6;
  return {
    x: round(Math.min(Math.max(centerX - width / 2, 0), 1 - width)),
    y: round(Math.min(Math.max(centerY - height / 2, 0), 1 - height)),
    width: round(width),
    height: round(height),
  };
}

/**
 * The crop a frame shows after the photo is dragged `(dx, dy)` page pixels inside its mask: the
 * mask holds still and the window moves the opposite way. `null` when nothing can be panned.
 */
export function panFramePhoto(
  element: FrameElement,
  natural: { width: number; height: number },
  drag: { x: number; y: number },
): NonNullable<FrameElement['crop']> | null {
  const window = frameCropWindow(element, natural);
  if (!window) return null;
  // Page pixels -> bitmap pixels. `cover` scales both axes equally.
  const scale = computeImageFit(element, natural, 'cover', element.crop).scaleX || 1;
  const moved = moveCropWindow(window, natural, -drag.x / scale, -drag.y / scale);
  return cropWindowToCrop(moved, natural);
}

/** Whether a frame holds a photo with something to reveal, i.e. whether it can be panned. */
export function canPanFramePhoto(
  element: FrameElement,
  natural: { width: number; height: number },
): boolean {
  return frameCropWindow(element, natural) !== null;
}

/**
 * Props for an image element given the bitmap that is currently displayed for it. While the
 * real bitmap is still loading the adapter passes its placeholder size with `fit: 'fill'`
 * so the placeholder stretches over the whole box.
 */
export function imageToFabricProps(
  element: ImageElement,
  natural: { width: number; height: number },
  fit: ImageFit = element.fit,
): ImageFabricProps {
  const { scaleX: _sx, scaleY: _sy, ...common } = commonProps(element);
  return {
    ...common,
    strokeWidth: 0,
    flipX: element.flipH ?? false,
    flipY: element.flipV ?? false,
    ...computeImageFit(element, natural, fit, element.crop),
  };
}

/** Corner radius a frame draws with; the same clamp the rectangle renderer applies. */
export function frameRadius(element: {
  cornerRadius: number;
  width: number;
  height: number;
}): number {
  return clampedCornerRadius(element.cornerRadius, element.width, element.height);
}

export function frameToFabricProps(
  element: FrameElement,
  natural: { width: number; height: number } = { width: element.width, height: element.height },
  fit: ImageFit = element.fit,
): FrameFabricProps {
  return {
    ...commonProps(element),
    width: element.width,
    height: element.height,
    shape: element.shape,
    cornerRadius: frameRadius(element),
    fill: fillToFabric(element.fill),
    ...(element.assetId ? { image: computeImageFit(element, natural, fit, element.crop) } : {}),
  };
}

export interface ElementToFabricContext {
  /** Bitmap size used for image and frame elements (placeholder or decoded image). */
  imageSource: (element: ImageElement | FrameElement) => {
    natural: { width: number; height: number };
    fit: ImageFit;
  };
}

export function elementToFabricProps(
  element: DesignElement,
  context?: ElementToFabricContext,
): ElementFabricProps {
  switch (element.type) {
    case 'rect':
      return { kind: 'rect', props: rectToFabricProps(element) };
    case 'ellipse':
      return { kind: 'ellipse', props: ellipseToFabricProps(element) };
    case 'text':
      return { kind: 'text', props: textToFabricProps(element) };
    case 'image': {
      const source = context?.imageSource(element) ?? { natural: element, fit: 'fill' as const };
      return { kind: 'image', props: imageToFabricProps(element, source.natural, source.fit) };
    }
    case 'path':
      return { kind: 'path', props: pathToFabricProps(element) };
    case 'icon':
      return { kind: 'icon', props: iconToFabricProps(element) };
    case 'frame': {
      const source = context?.imageSource(element);
      return {
        kind: 'frame',
        props: source
          ? frameToFabricProps(element, source.natural, source.fit)
          : frameToFabricProps(element),
      };
    }
    case 'group':
      throw new Error(
        'Group elements are handled by FabricCanvasAdapter directly, not via elementToFabricProps.',
      );
  }
}

/**
 * Builds the document patch for an element after Fabric reports a transform. For text,
 * corner scaling changes the font size (as design tools do) instead of stretching glyphs.
 * For paths, points are scaled to match the new bounds.
 */
export function patchFromTransform(
  element: DesignElement,
  transform: DecomposedTransform,
  unscaledSize: { width: number; height: number },
): Partial<BoxGeometry> & { fontSize?: number; points?: PathPoint[] } {
  const geometry = geometryFromTransform(transform, unscaledSize);
  if (element.type === 'text') {
    const fontSize = roundTo(Math.max(1, element.fontSize * transform.scaleY));
    return { ...geometry, fontSize };
  }
  if (element.type === 'path') {
    const scaleX = transform.scaleX;
    const scaleY = transform.scaleY;
    // Points are relative to top-left; scaling stretches them from (0,0) origin.
    // For Fabric centered path, scaling is around center, but we approximate by scaling points.
    const points = element.points.map((p) => ({
      x: roundTo(p.x * scaleX),
      y: roundTo(p.y * scaleY),
    }));
    return { ...geometry, points };
  }
  return geometry;
}
