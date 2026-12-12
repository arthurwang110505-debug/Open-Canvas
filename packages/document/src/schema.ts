import { z } from 'zod';

import { CURRENT_SCHEMA_VERSION, DEFAULT_IMAGE_FILTERS, LIMITS, SUPPORTED_IMAGE_MIME_TYPES } from './constants';

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

export const IdSchema = z
  .string()
  .min(1)
  .max(LIMITS.maxIdLength)
  .regex(/^[A-Za-z0-9_-]+$/, 'Identifiers may only contain letters, digits, "_" and "-"');

/** `#rrggbb` or `#rrggbbaa`. Kept deliberately simple so every exporter can consume it. */
export const HexColorSchema = z
  .string()
  .regex(
    /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/,
    'Expected a hex color such as #1a2b3c or #1a2b3cff',
  );

export const SolidFillSchema = z.object({
  type: z.literal('solid'),
  color: HexColorSchema,
});

export const NoFillSchema = z.object({
  type: z.literal('none'),
});

export const GradientStopSchema = z.object({
  /** Position along the gradient, 0 = start, 1 = end. */
  offset: z.number().min(0).max(1),
  color: HexColorSchema,
});

/**
 * Stops must not run backwards: SVG clamps a decreasing offset to the previous stop, so an
 * out-of-order document would render differently in the browser and in an exported file.
 */
export const GradientStopsSchema = z
  .array(GradientStopSchema)
  .min(2)
  .max(8)
  .refine(
    (stops) => stops.every((stop, index) => index === 0 || stop.offset >= stops[index - 1]!.offset),
    {
      message: 'Gradient stops must be ordered by non-decreasing offset',
    },
  );

/**
 * A linear gradient across the filled box. `angle` is in CSS degrees: 0 points to the top,
 * 90 to the right, 180 (the default) to the bottom. Both the canvas adapter and the SVG
 * exporter derive their endpoints from `linearGradientCoords`, so they cannot disagree.
 */
export const LinearGradientFillSchema = z.object({
  type: z.literal('linear'),
  angle: z.number().min(0).max(360).default(180),
  stops: GradientStopsSchema,
});

/** A radial gradient centred on the filled box, with the outer stop at its edge. */
export const RadialGradientFillSchema = z.object({
  type: z.literal('radial'),
  stops: GradientStopsSchema,
});

export const FillSchema = z.discriminatedUnion('type', [
  SolidFillSchema,
  NoFillSchema,
  LinearGradientFillSchema,
  RadialGradientFillSchema,
]);

export const StrokeSchema = z.object({
  color: HexColorSchema,
  width: z.number().min(0).max(LIMITS.maxStrokeWidth),
});

const CoordinateSchema = z.number().min(-LIMITS.maxCoordinate).max(LIMITS.maxCoordinate);
const ElementDimensionSchema = z
  .number()
  .min(LIMITS.minElementDimension)
  .max(LIMITS.maxElementDimension);
const CanvasDimensionSchema = z
  .number()
  .int()
  .min(LIMITS.minCanvasDimension)
  .max(LIMITS.maxCanvasDimension);

// ---------------------------------------------------------------------------
// Elements — leaf schemas first so their inferred types are available
// ---------------------------------------------------------------------------

/**
 * Geometry convention (shared by every renderer and exporter):
 * `x`/`y` is the element's top-left corner in page coordinates *before* rotation,
 * and `rotation` (degrees, clockwise) is applied around that top-left origin.
 * This is exactly `transform="translate(x y) rotate(rotation)"` in SVG.
 */
/**
 * Entrance animations (Canva "Animate").
 *
 * An animation is presentation metadata, not geometry: it plays when a page is shown in Present
 * mode or through a shared link, and a still export (PNG/JPG/PDF/SVG) draws the element in its
 * final state. Keeping it optional means a document without animation is byte-identical to one
 * written before they existed.
 */
export const ElementAnimationTypeSchema = z.enum(['fade', 'rise', 'pop', 'pan', 'blur']);
export type ElementAnimationType = z.infer<typeof ElementAnimationTypeSchema>;

export const ElementAnimationSchema = z.object({
  type: ElementAnimationTypeSchema,
  /** Seconds the entrance takes. */
  duration: z.number().min(0.1).max(5).default(0.6),
  /** Seconds to wait after the page appears before this element enters. */
  delay: z.number().min(0).max(10).default(0),
});
export type ElementAnimation = z.infer<typeof ElementAnimationSchema>;

/**
 * A hyperlink attached to an element (Canva "Link"). Clicking the element in Present mode or in
 * an exported PDF opens it; SVG export wraps it in an `<a>`. Only web and email targets are
 * allowed so a document can never smuggle `javascript:` into a viewer.
 */
export const ElementLinkSchema = z
  .string()
  .min(1)
  .max(LIMITS.maxUrlLength)
  .regex(/^(?:https?:\/\/|mailto:)\S+$/i, 'Links must start with http://, https:// or mailto:');
export type ElementLink = z.infer<typeof ElementLinkSchema>;

const ElementBaseSchema = z.object({
  id: IdSchema,
  name: z.string().max(LIMITS.maxNameLength).optional(),
  x: CoordinateSchema,
  y: CoordinateSchema,
  width: ElementDimensionSchema,
  height: ElementDimensionSchema,
  rotation: z.number().min(-360).max(360).default(0),
  opacity: z.number().min(0).max(1).default(1),
  locked: z.boolean().default(false),
  visible: z.boolean().default(true),
  animation: ElementAnimationSchema.optional(),
  /** Clickable link (http/https/mailto). Absent means the element does nothing on click. */
  link: ElementLinkSchema.optional(),
});

export const RectElementSchema = ElementBaseSchema.extend({
  type: z.literal('rect'),
  fill: FillSchema,
  stroke: StrokeSchema.optional(),
  cornerRadius: z.number().min(0).max(LIMITS.maxElementDimension).default(0),
});

export const EllipseElementSchema = ElementBaseSchema.extend({
  type: z.literal('ellipse'),
  fill: FillSchema,
  stroke: StrokeSchema.optional(),
});

export const FontWeightSchema = z.number().int().min(100).max(900).multipleOf(100);
export const TextAlignSchema = z.enum(['left', 'center', 'right', 'justify']);
export const FontStyleSchema = z.enum(['normal', 'italic']);
/**
 * Display casing. The document keeps the text the author typed; renderers apply the transform,
 * so switching from uppercase back to none never loses their words (or their lowercase).
 */
export const TextTransformSchema = z.enum(['none', 'uppercase', 'lowercase', 'capitalize']);
/**
 * List decoration. Renderers draw the marker in front of each rendered line, so the stored text
 * stays clean and switching lists off leaves plain paragraphs behind.
 */
export const ListStyleSchema = z.enum(['none', 'bullet', 'number']);

/** Drop shadow behind text (Canva "Shadow"). Offsets/blur are in page pixels. */
export const TextShadowSchema = z.object({
  color: HexColorSchema,
  offsetX: z.number().min(-200).max(200).default(0),
  offsetY: z.number().min(-200).max(200).default(4),
  blur: z.number().min(0).max(100).default(8),
});

/** Gradient fills a text element may use instead of its solid `color`. */
export const TextGradientFillSchema = z.discriminatedUnion('type', [
  LinearGradientFillSchema,
  RadialGradientFillSchema,
]);

export const TextElementSchema = ElementBaseSchema.extend({
  type: z.literal('text'),
  text: z.string().max(LIMITS.maxTextLength),
  fontFamily: z.string().min(1).max(100),
  fontSize: z.number().min(LIMITS.minFontSize).max(LIMITS.maxFontSize),
  fontWeight: FontWeightSchema.default(400),
  fontStyle: FontStyleSchema.default('normal'),
  textAlign: TextAlignSchema.default('left'),
  /** Multiplier of the font size (1.2 = 120%). */
  lineHeight: z.number().min(0.5).max(5).default(1.2),
  /** Additional spacing between characters in pixels. */
  letterSpacing: z.number().min(-100).max(1000).default(0),
  underline: z.boolean().default(false),
  /** Applied at render time; the stored `text` stays exactly as typed. */
  textTransform: TextTransformSchema.default('none'),
  listStyle: ListStyleSchema.default('none'),
  color: HexColorSchema,
  /**
   * Optional gradient overriding `color` at render time (Canva "gradient text"). Kept beside
   * `color` rather than replacing it so a document without gradient text is byte-identical to
   * one written before it existed, and so flipping the gradient off restores the solid color.
   */
  gradientFill: TextGradientFillSchema.optional(),
  /** Outline around the glyphs (Canva "Outline"). Absent means no outline. */
  stroke: StrokeSchema.optional(),
  /** Drop shadow behind the text. Absent means no shadow. */
  shadow: TextShadowSchema.optional(),
});

export const ImageFitSchema = z.enum(['cover', 'fill']);

export const ImageFiltersSchema = z.object({
  brightness: z.number().min(0).max(300).default(100),
  contrast: z.number().min(0).max(300).default(100),
  saturate: z.number().min(0).max(300).default(100),
  blur: z.number().min(0).max(32).default(0),
  /** 0–100 desaturation (CSS `grayscale`). */
  grayscale: z.number().min(0).max(100).default(0),
  /** 0–100 sepia tone (CSS `sepia`). */
  sepia: z.number().min(0).max(100).default(0),
  /** Hue rotation in degrees (CSS `hue-rotate`). */
  hueRotate: z.number().min(0).max(360).default(0),
});

export const ImageCropSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().min(0.05).max(1),
  height: z.number().min(0.05).max(1),
});

/**
 * Images reference an asset record (see `ImageAssetSchema`); the bytes themselves live in an
 * asset store, never inside the document JSON.
 */
export const ImageElementSchema = ElementBaseSchema.extend({
  type: z.literal('image'),
  assetId: IdSchema,
  /** `cover` crops to fill the box (default); `fill` stretches to the box. */
  fit: ImageFitSchema.default('cover'),
  flipH: z.boolean().default(false),
  flipV: z.boolean().default(false),
  filters: ImageFiltersSchema.default(DEFAULT_IMAGE_FILTERS),
  crop: ImageCropSchema.optional(),
});

/**
 * An icon is vector data, not an image asset: the document stores which icon it is, and the
 * renderer looks the geometry up in `@opencanvas/icons`. That keeps documents small, makes colour
 * and stroke width live properties, and lets an icon scale without losing sharpness.
 */
export const IconElementSchema = ElementBaseSchema.extend({
  type: z.literal('icon'),
  /** Key in the bundled catalogue, e.g. `heart`. Unknown ids render as nothing (see below). */
  iconId: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Icon ids look like "heart" or "arrow-right"'),
  color: HexColorSchema.default('#111827'),
  /** Stroke width in the icon's own 24×24 units; scales with the element. */
  strokeWidth: z.number().min(0.25).max(6).default(2),
});

/**
 * A mask with a photo inside it. The element owns the box and the shape; the photo is an asset
 * reference, so a frame can be empty (a placeholder the user can drop a photo into) or filled
 * without changing its geometry. Because the mask is the element's own shape, resizing a frame
 * re-masks the photo instead of stretching it.
 */
export const FrameShapeSchema = z.enum(['rect', 'ellipse']);

export const FrameElementSchema = ElementBaseSchema.extend({
  type: z.literal('frame'),
  shape: FrameShapeSchema.default('rect'),
  /** Clamped to half the shorter edge when drawn, exactly like a rectangle's radius. */
  cornerRadius: z.number().min(0).max(LIMITS.maxElementDimension).default(0),
  /** Asset shown inside the mask; absent means an empty placeholder. */
  assetId: IdSchema.optional(),
  /** `cover` fills the mask and crops the overflow (default); `fill` stretches the photo. */
  fit: ImageFitSchema.default('cover'),
  crop: ImageCropSchema.optional(),
  /** Drawn inside the mask behind the photo — the whole element while it is empty. */
  fill: FillSchema.default({ type: 'solid', color: '#e5e7eb' }),
});

export const PathPointSchema = z.object({
  x: CoordinateSchema,
  y: CoordinateSchema,
});

export const PathElementSchema = ElementBaseSchema.extend({
  type: z.literal('path'),
  /** Points are relative to the element's (x,y) origin — same as group children. */
  points: z.array(PathPointSchema).min(2).max(LIMITS.maxPathPoints),
  stroke: StrokeSchema,
  fill: FillSchema.default({ type: 'none' }),
  closed: z.boolean().default(false),
});

// Leaf inferred types — needed before GroupElement interface
export type HexColor = z.infer<typeof HexColorSchema>;
export type SolidFill = z.infer<typeof SolidFillSchema>;
export type GradientStop = z.infer<typeof GradientStopSchema>;
export type LinearGradientFill = z.infer<typeof LinearGradientFillSchema>;
export type RadialGradientFill = z.infer<typeof RadialGradientFillSchema>;
export type GradientFill = LinearGradientFill | RadialGradientFill;
export type Fill = z.infer<typeof FillSchema>;
export type Stroke = z.infer<typeof StrokeSchema>;
export type FontWeight = z.infer<typeof FontWeightSchema>;
export type TextAlign = z.infer<typeof TextAlignSchema>;
export type FontStyle = z.infer<typeof FontStyleSchema>;
export type TextTransform = z.infer<typeof TextTransformSchema>;
export type ListStyle = z.infer<typeof ListStyleSchema>;
export type TextShadow = z.infer<typeof TextShadowSchema>;
export type TextGradientFill = z.infer<typeof TextGradientFillSchema>;

export type RectElement = z.infer<typeof RectElementSchema>;
export type EllipseElement = z.infer<typeof EllipseElementSchema>;
export type TextElement = z.infer<typeof TextElementSchema>;
export type ImageElement = z.infer<typeof ImageElementSchema>;
export type ImageFit = z.infer<typeof ImageFitSchema>;
export type ImageFilters = z.infer<typeof ImageFiltersSchema>;
export type ImageCrop = z.infer<typeof ImageCropSchema>;
export type PathPoint = z.infer<typeof PathPointSchema>;
export type PathElement = z.infer<typeof PathElementSchema>;
export type IconElement = z.infer<typeof IconElementSchema>;
export type FrameShape = z.infer<typeof FrameShapeSchema>;
export type FrameElement = z.infer<typeof FrameElementSchema>;

export interface GroupElement {
  id: string;
  name?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  locked: boolean;
  visible: boolean;
  animation?: ElementAnimation;
  link?: ElementLink;
  type: 'group';
  children: DesignElement[];
}
export type DesignElement =
  | RectElement
  | EllipseElement
  | TextElement
  | ImageElement
  | PathElement
  | IconElement
  | FrameElement
  | GroupElement;
export type ElementType = DesignElement['type'];

// Group — recursive container. Children are stored relative to the group's origin (x,y).
// Use a non-lazy object for the group itself so `discriminatedUnion` can recognise it;
// only the children array is lazy to allow nesting (group inside group).
export const GroupElementSchema = ElementBaseSchema.extend({
  type: z.literal('group'),
  children: z.array(z.lazy(() => ElementSchema)).max(LIMITS.maxElementsPerPage),
});

// `z.lazy` defers evaluation, so the self-reference in GroupElementSchema is safe.
export const ElementSchema: z.ZodType<DesignElement> = z.lazy(() =>
  z.discriminatedUnion('type', [
    RectElementSchema,
    EllipseElementSchema,
    TextElementSchema,
    ImageElementSchema,
    PathElementSchema,
    IconElementSchema,
    FrameElementSchema,
    GroupElementSchema,
  ]),
);

// ---------------------------------------------------------------------------
// Assets
// ---------------------------------------------------------------------------

/** Bytes are stored by the application (IndexedDB, cloud) under the asset id. */
export const LocalAssetSourceSchema = z.object({ type: z.literal('local') });

/** Bytes are fetched from a URL (templates shipped with the app, cloud storage). */
export const UrlAssetSourceSchema = z.object({
  type: z.literal('url'),
  url: z.string().min(1).max(LIMITS.maxUrlLength),
});

/**
 * Bytes ship with the app under a stable id (the bundled photo library). Documents reference the
 * id, so a project file stays small, the photo works offline, and a build that lacks the photo
 * renders it as missing instead of dropping the element.
 */
export const BundledAssetSourceSchema = z.object({
  type: z.literal('bundled'),
  photoId: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Photo ids look like "alpine-lake"'),
});

export const AssetSourceSchema = z.discriminatedUnion('type', [
  LocalAssetSourceSchema,
  UrlAssetSourceSchema,
  BundledAssetSourceSchema,
]);

export const ImageAssetSchema = z.object({
  id: IdSchema,
  kind: z.literal('image'),
  name: z.string().max(LIMITS.maxNameLength).optional(),
  mimeType: z.enum(SUPPORTED_IMAGE_MIME_TYPES),
  width: z.number().int().min(1).max(LIMITS.maxAssetDimension),
  height: z.number().int().min(1).max(LIMITS.maxAssetDimension),
  byteSize: z.number().int().min(0).max(LIMITS.maxAssetBytes).optional(),
  source: AssetSourceSchema,
  createdAt: z.iso.datetime(),
});

export const AssetSchema = ImageAssetSchema;

// ---------------------------------------------------------------------------
// Pages & document
// ---------------------------------------------------------------------------

export const PageGuideSchema = z.object({
  id: IdSchema,
  /** Horizontal guides use a page Y position; vertical guides use X. */
  axis: z.enum(['horizontal', 'vertical']),
  position: CoordinateSchema,
  kind: z.enum(['margin', 'bleed']).default('margin'),
});

/**
 * How a page appears when it comes on screen while presenting and in video export (Canva page
 * transitions — each slide carries its own entrance). `undefined` falls back to fade.
 */
export const PageTransitionSchema = z.enum(['none', 'fade', 'slide']);
export type PageTransition = z.infer<typeof PageTransitionSchema>;

export const PageSchema = z
  .object({
    id: IdSchema,
    name: z.string().max(LIMITS.maxNameLength).optional(),
    background: FillSchema.default({ type: 'solid', color: '#ffffff' }),
    /** Z-order is the array order: index 0 is the back-most element. */
    elements: z.array(ElementSchema).max(LIMITS.maxElementsPerPage),
    /** Editor-only overlays. Exporters deliberately ignore these non-printing guides. */
    guides: z.array(PageGuideSchema).max(LIMITS.maxGuidesPerPage).default([]),
    /** Speaker notes shown to the presenter only (Canva presenter view). Never exported as art. */
    notes: z.string().max(LIMITS.maxNotesLength).optional(),
    /**
     * Seconds this page stays on screen in Present autoplay and video export. Absent means the
     * computed default (long enough for its entrance animations to finish).
     */
    duration: z.number().min(0.5).max(120).optional(),
    /** How this page enters the screen (Present mode and video export). Absent means fade. */
    transition: PageTransitionSchema.optional(),
  })
  .superRefine((page, ctx) => {
    const ids = new Set<string>();
    page.guides.forEach((guide, index) => {
      if (ids.has(guide.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['guides', index, 'id'],
          message: `Duplicate guide id "${guide.id}"`,
        });
      }
      ids.add(guide.id);
    });
  });

export const DocumentSizeSchema = z.object({
  width: CanvasDimensionSchema,
  height: CanvasDimensionSchema,
});

export const DocumentMetadataSchema = z.object({
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  source: z.enum(['blank', 'template', 'ai', 'import']).default('blank'),
  templateId: z.string().max(LIMITS.maxNameLength).optional(),
});

export const DocumentSchema = z
  .object({
    schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
    id: IdSchema,
    name: z.string().min(1).max(LIMITS.maxNameLength),
    size: DocumentSizeSchema,
    pages: z.array(PageSchema).min(1).max(LIMITS.maxPages),
    /** Asset records keyed by asset id. Elements reference assets by id. */
    assets: z
      .record(IdSchema, AssetSchema)
      .default({})
      .refine((assets) => Object.keys(assets).length <= LIMITS.maxAssetsPerDocument, {
        message: `A document may reference at most ${LIMITS.maxAssetsPerDocument} assets`,
      })
      .refine((assets) => Object.entries(assets).every(([key, asset]) => key === asset.id), {
        message: 'Asset record keys must match the asset id',
      }),
    metadata: DocumentMetadataSchema,
  })
  .superRefine((doc, ctx) => {
    const pageIds = new Set<string>();
    const elementIds = new Set<string>();
    const walk = (
      elements: readonly unknown[],
      path: (string | number)[],
      check: (
        el: { id: string; type: string; assetId?: string; children?: readonly unknown[] },
        p: (string | number)[],
      ) => void,
    ) => {
      elements.forEach((elRaw, idx) => {
        const el = elRaw as {
          id: string;
          type: string;
          assetId?: string;
          children?: readonly unknown[];
        };
        const p = [...path, idx];
        check(el, p);
        if (el.type === 'group' && Array.isArray(el.children))
          walk(el.children, [...p, 'children'], check);
      });
    };
    doc.pages.forEach((page, pageIndex) => {
      if (pageIds.has(page.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['pages', pageIndex, 'id'],
          message: `Duplicate page id "${page.id}"`,
        });
      }
      pageIds.add(page.id);
      walk(page.elements, ['pages', pageIndex, 'elements'], (element, elementPath) => {
        if (elementIds.has(element.id)) {
          ctx.addIssue({
            code: 'custom',
            path: elementPath,
            message: `Duplicate element id "${element.id}"`,
          });
        }
        elementIds.add(element.id);
        // Frames hold a photo the same way images do, so the same check applies to both.
        const referenced =
          element.type === 'image'
            ? element.assetId
            : element.type === 'frame'
              ? element.assetId
              : undefined;
        if (referenced !== undefined && !(referenced in doc.assets)) {
          ctx.addIssue({
            code: 'custom',
            path: [...elementPath, 'assetId'] as (string | number)[],
            message: `Image references unknown asset "${referenced}"`,
          });
        }
      });
    });
  });

// ---------------------------------------------------------------------------
// Remaining inferred types
// ---------------------------------------------------------------------------

export type AssetSource = z.infer<typeof AssetSourceSchema>;
export type ImageAsset = z.infer<typeof ImageAssetSchema>;
export type Asset = z.infer<typeof AssetSchema>;

export type PageGuide = z.infer<typeof PageGuideSchema>;
export type Page = z.infer<typeof PageSchema>;
export type DocumentSize = z.infer<typeof DocumentSizeSchema>;
export type DocumentMetadata = z.infer<typeof DocumentMetadataSchema>;
export type DesignDocument = z.infer<typeof DocumentSchema>;

/** Input shapes accept omitted fields that have defaults (useful for templates and AI output). */
export type DesignElementInput = z.input<typeof ElementSchema>;
export type DesignDocumentInput = z.input<typeof DocumentSchema>;
