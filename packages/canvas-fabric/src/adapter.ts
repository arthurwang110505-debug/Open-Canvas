import type {
  Asset,
  DesignDocument,
  DesignElement,
  DocumentSize,
  IconElement,
  FrameElement,
  ImageElement,
  ImageFilters,
  ImageFit,
  ListStyle,
  Page,
  PageGuide,
  TextTransform,
} from '@opencanvas/document';
import { DEFAULT_IMAGE_FILTERS } from '@opencanvas/document';
import {
  grayscaleMatrix,
  hueRotateMatrix,
  sepiaMatrix,
} from './colorMatrices';
import {
  ActiveSelection,
  Canvas,
  Ellipse,
  FabricImage,
  Gradient,
  type FabricObject,
  type ImageSource,
  Group,
  InteractiveFabricObject,
  Path,
  Point,
  Rect,
  Shadow,
  Textbox,
  filters,
  util,
  type TMat2D,
} from 'fabric';
import { AligningGuidelines } from 'fabric/extensions';

import { ICON_VIEWBOX } from '@opencanvas/icons';

import { cropScale, visibleSourceRect, type CropLayout } from './crop';

import {
  canPanFramePhoto,
  cropWindowToCrop,
  elementToFabricProps,
  fillSignature,
  moveCropWindow,
  fillToFabric,
  frameRadius,
  iconPaths,
  iconToFabricProps,
  patchFromTransform,
  roundTo,
  topLeftToCenter,
  type BoxGeometry,
  type CropWindow,
  type FabricFill,
  type FrameFabricProps,
  type PathFabricProps,
} from './mapping';
import { PLACEHOLDER_SIZE, createPlaceholderBitmap } from './placeholder';
import { snapMovingBox } from './snapping';
import { DocumentTextbox } from './textbox';

export interface ElementGeometryChange {
  elementId: string;
  patch: Partial<BoxGeometry> & { fontSize?: number };
}

export interface CanvasAdapterCallbacks {
  /** Fired once per user interaction (drag, scale, rotate) with the resulting geometry. */
  onElementsModified: (changes: readonly ElementGeometryChange[]) => void;
  /** Fired when the user finishes inline text editing. */
  onTextCommitted: (elementId: string, text: string, measuredHeight: number) => void;
  /** Fired when auto-sized text changes height because of a property change. */
  onTextMeasured: (elementId: string, measuredHeight: number) => void;
  onSelectionChanged: (elementIds: readonly string[]) => void;
  /** Alt/Option-drag requests zero-offset copies before Fabric chooses its drag target. */
  onDuplicateRequested?: (elementIds: readonly string[]) => boolean;
  onZoomChanged: (zoom: number) => void;
  /**
   * A double click asked to adjust the photo inside a frame, or a click elsewhere left that mode.
   * `null` means "leave the mode"; the app owns the mode and pushes it back with
   * `setPhotoPanTarget`.
   */
  onPhotoPanChanged?: (elementId: string | null) => void;
  /** Fired once at the end of a drag that moved the photo inside its frame. */
  onPhotoPanned?: (elementId: string, crop: NonNullable<FrameElement['crop']>) => void;
  /** A double click asked to crop an image on the canvas. */
  onCropRequested?: (elementId: string) => void;
  /** Panning, zooming or fitting changed what part of the page is under the viewport. */
  onViewportChanged?: () => void;
  /** A pointer interaction (press, drag, release) started or ended. */
  onInteractionChanged?: (interacting: boolean) => void;
  /** Inline text editing started or ended, so chrome can step out of the way. */
  onTextEditingChanged?: (editing: boolean) => void;
  /**
   * Fired when an image element cannot be displayed: the asset record is missing, its bytes
   * are not available, or the browser failed to decode them. The element stays on the
   * canvas with an error placeholder so the user can still select and delete it.
   */
  onAssetError: (elementId: string, assetId: string, error: AssetLoadError) => void;
}

export interface AssetLoadError {
  code: 'asset-missing' | 'unavailable' | 'load-failed';
  message: string;
}

/** A rectangle in client (viewport) coordinates. */
export interface ViewportRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface CanvasScene {
  page: Page;
  size: DocumentSize;
  selectedIds: readonly string[];
  /** Asset records referenced by image elements on the page. */
  assets: DesignDocument['assets'];
}

/** The parts of Fabric's pointer events the adapter reads. */
interface PointerEventInfo {
  target?: FabricObject | undefined;
  scenePoint?: Point | undefined;
}

/** Maps an asset record to a URL the browser can load, or `null` when unavailable. */
export type AssetUrlResolver = (asset: Asset) => Promise<string | null>;

/** Loads a URL into something Fabric can draw. Injectable so tests can skip the network. */
export type ImageSourceLoader = (
  url: string,
  options: { signal: AbortSignal },
) => Promise<ImageSource>;

export interface CanvasAdapterOptions {
  accentColor?: string;
  /**
   * Resolves asset records to loadable URLs. Without a resolver images cannot be displayed:
   * every image element shows the error placeholder and reports `unavailable`.
   */
  resolveAssetUrl?: AssetUrlResolver;
  /** Defaults to Fabric's loader with anonymous CORS so exported canvases stay untainted. */
  loadImage?: ImageSourceLoader;
  /** Alignment guides and snapping while moving or scaling objects. Defaults to `true`. */
  snapping?: boolean;
}

/** Fabric's gradient classes are generic over their own type; either kind paints a shape. */
type AnyGradient = Gradient<'linear'> | Gradient<'radial'>;

/** Cache key for the page rectangle's paint; element ids cannot collide with it (no `$`). */
const PAGE_BACKGROUND_ID = '$page-background';

const DEFAULT_ACCENT = '#7a5cf9';
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 8;
const SNAP_MARGIN = 6;

type ElementObject = Rect | Ellipse | Textbox | FabricImage | Path | Group;

interface ImageEntry {
  assetId: string;
  status: 'loading' | 'ready' | 'error';
  /** Decoded bitmap size once the image is ready. */
  natural: { width: number; height: number } | null;
  /** Cached source also lets regrouping reuse an already decoded bitmap. */
  source: ImageSource | null;
  abort: AbortController | null;
}

interface ImageTarget {
  object: FabricImage;
  element: ImageElement | FrameElement;
}

class AssetLoadFailure extends Error {
  constructor(
    readonly code: AssetLoadError['code'],
    message: string,
  ) {
    super(message);
    this.name = 'AssetLoadFailure';
  }
}

/**
 * Fabric proxies text editing through a visually hidden <textarea> that has no accessible
 * name. Label it when editing starts so assistive technology (and automated accessibility
 * checks) can identify the field instead of reporting an unlabeled form control.
 */
function labelTextEditingField(target: unknown): void {
  const textarea = (target as { hiddenTextarea?: HTMLTextAreaElement | null } | null)
    ?.hiddenTextarea;
  if (textarea && !textarea.getAttribute('aria-label')) {
    textarea.setAttribute('aria-label', 'Edit text');
  }
}

const defaultImageLoader: ImageSourceLoader = (url, { signal }) =>
  util.loadImage(url, { signal, crossOrigin: 'anonymous' });

function buildFabricFilters(filtersConfig: ImageFilters): InstanceType<typeof filters.BaseFilter>[] {
  const out: InstanceType<typeof filters.BaseFilter>[] = [];
  if (filtersConfig.brightness !== 100) {
    const b = (filtersConfig.brightness - 100) / 100;
    out.push(new filters.Brightness({ brightness: Math.max(-1, Math.min(1, b)) }));
  }
  if (filtersConfig.contrast !== 100) {
    const c = (filtersConfig.contrast - 100) / 100;
    out.push(new filters.Contrast({ contrast: Math.max(-1, Math.min(1, c)) }));
  }
  if (filtersConfig.saturate !== 100) {
    const s = (filtersConfig.saturate - 100) / 100;
    out.push(new filters.Saturation({ saturation: Math.max(-1, Math.min(1, s)) }));
  }
  // grayscale/sepia/hueRotate are exact CSS-spec color matrices (see ./colorMatrices), so the
  // canvas transforms pixels exactly like the `filter:` shorthand in an exported SVG. They run
  // before blur to match the order in `imageCssFilter`.
  if (filtersConfig.grayscale) {
    out.push(
      new filters.ColorMatrix({ matrix: grayscaleMatrix(filtersConfig.grayscale / 100) as never }),
    );
  }
  if (filtersConfig.sepia) {
    out.push(
      new filters.ColorMatrix({ matrix: sepiaMatrix(filtersConfig.sepia / 100) as never }),
    );
  }
  if (filtersConfig.hueRotate) {
    out.push(
      new filters.ColorMatrix({ matrix: hueRotateMatrix(filtersConfig.hueRotate) as never }),
    );
  }
  if (filtersConfig.blur) {
    const blurVal = Math.min(1, filtersConfig.blur / 50);
    out.push(new filters.Blur({ blur: blurVal }));
  }
  return out;
}

function sourceSize(source: ImageSource): { width: number; height: number } {
  if (source instanceof HTMLImageElement) {
    return { width: source.naturalWidth, height: source.naturalHeight };
  }
  if (source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight };
  }
  return { width: source.width, height: source.height };
}

function applySelectionStyle(accent: string): void {
  // Static defaults apply to every object created afterwards.
  InteractiveFabricObject.ownDefaults = {
    ...InteractiveFabricObject.ownDefaults,
    transparentCorners: false,
    cornerColor: '#ffffff',
    cornerStrokeColor: accent,
    cornerStyle: 'circle',
    cornerSize: 10,
    touchCornerSize: 24,
    borderColor: accent,
    borderScaleFactor: 1.5,
    padding: 0,
    objectCaching: false,
  };
}

/**
 * Renders a document page with Fabric.js and translates user interactions back into
 * document-level change descriptions. It never mutates the document itself: every change
 * flows out through callbacks and comes back in through `render()`.
 *
 * Loop prevention: while `render()` applies state to Fabric, `applying` is true and all
 * Fabric event handlers return early, so programmatic updates never echo back as commands.
 */
export class FabricCanvasAdapter {
  private readonly canvas: Canvas;
  private readonly callbacks: CanvasAdapterCallbacks;
  private readonly objects = new Map<string, ElementObject>();
  /**
   * Which icon (and which colour/stroke) each icon group was built for. The geometry is baked into
   * its child paths, so a changed icon needs a new object rather than a property update.
   */
  private readonly iconSignatures = new WeakMap<FabricObject, string>();
  /** What a frame's object was built for; a change means the object must be rebuilt. */
  private readonly frameSignatures = new WeakMap<FabricObject, string>();
  /** Group children are immutable; a changed array means their Fabric objects must be rebuilt. */
  private readonly groupChildren = new WeakMap<Group, readonly DesignElement[]>();
  private readonly idsByObject = new WeakMap<FabricObject, string>();
  private readonly pageBackground: Rect;
  /** Cached gradients, keyed by element id (page background uses a reserved id). */
  private readonly gradients = new Map<string, { signature: string; gradient: AnyGradient }>();
  /** The paint currently applied to the page rectangle, so it is only rebuilt when it changes. */
  private pageBackgroundSignature = '';
  private readonly clip: Rect;
  private readonly accent: string;
  private readonly resolveAssetUrl: AssetUrlResolver | null;
  private readonly loadImage: ImageSourceLoader;
  private readonly images = new Map<string, ImageEntry>();
  /** Unlike `objects`, this also includes images and filled frames nested inside groups. */
  private readonly imageTargets = new Map<string, ImageTarget>();
  private readonly loadingBitmap = createPlaceholderBitmap('loading');
  private readonly errorBitmap = createPlaceholderBitmap('error');
  private guidelines: AligningGuidelines | null = null;
  private snapping = true;
  private pageGuides: readonly PageGuide[] = [];
  private elements = new Map<string, DesignElement>();
  private assets: DesignDocument['assets'] = {};
  private pageSize: DocumentSize = { width: 1, height: 1 };
  private applying = false;
  private disposed = false;
  private previewPath: Path | null = null;
  /** The frame whose photo is being adjusted; dragging inside it pans instead of moving. */
  private photoPanId: string | null = null;
  /** The image being cropped, and the live box the overlay has dragged it to. */
  private cropEdit: { elementId: string; layout: CropLayout | null } | null = null;
  private photoPan: {
    elementId: string;
    start: Point;
    window: CropWindow;
    natural: { width: number; height: number };
  } | null = null;

  constructor(
    element: HTMLCanvasElement,
    callbacks: CanvasAdapterCallbacks,
    options: CanvasAdapterOptions = {},
  ) {
    this.accent = options.accentColor ?? DEFAULT_ACCENT;
    applySelectionStyle(this.accent);
    this.callbacks = callbacks;
    this.resolveAssetUrl = options.resolveAssetUrl ?? null;
    this.loadImage = options.loadImage ?? defaultImageLoader;
    this.canvas = new Canvas(element, {
      preserveObjectStacking: true,
      selection: true,
      selectionColor: 'rgba(79, 70, 229, 0.08)',
      selectionBorderColor: options.accentColor ?? DEFAULT_ACCENT,
      selectionLineWidth: 1,
      uniformScaling: true,
      stopContextMenu: true,
      fireRightClick: false,
      renderOnAddRemove: false,
      enableRetinaScaling: true,
    });

    this.pageBackground = new Rect({
      left: 0,
      top: 0,
      width: 1,
      height: 1,
      fill: '#ffffff',
      strokeWidth: 0,
      selectable: false,
      evented: false,
      hoverCursor: 'default',
      excludeFromExport: true,
      objectCaching: false,
      shadow: new Shadow({
        color: 'rgba(15, 23, 42, 0.12)',
        blur: 24,
        offsetX: 0,
        offsetY: 8,
      }),
    });
    this.clip = new Rect({ left: 0, top: 0, width: 1, height: 1, strokeWidth: 0 });
    this.canvas.clipPath = this.clip;
    this.canvas.add(this.pageBackground);
    this.bindEvents();
    this.setSnapping(options.snapping ?? true);
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /** Resizes the drawing surface to the workspace container. */
  setViewportSize(width: number, height: number): void {
    if (this.disposed) return;
    this.canvas.setDimensions({ width: Math.max(1, width), height: Math.max(1, height) });
    this.canvas.requestRenderAll();
  }

  getViewportSize(): { width: number; height: number } {
    return { width: this.canvas.getWidth(), height: this.canvas.getHeight() };
  }

  getViewportTransform(): TMat2D {
    return this.canvas.viewportTransform;
  }

  getZoom(): number {
    return this.canvas.getZoom();
  }

  /** Zooms around a viewport point (defaults to the viewport center). */
  setZoom(zoom: number, focalPoint?: { x: number; y: number }): void {
    if (this.disposed) return;
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
    const focal = focalPoint ?? {
      x: this.canvas.getWidth() / 2,
      y: this.canvas.getHeight() / 2,
    };
    this.canvas.zoomToPoint(new Point(focal.x, focal.y), clamped);
    this.canvas.requestRenderAll();
    this.callbacks.onZoomChanged(clamped);
    this.callbacks.onViewportChanged?.();
  }

  panBy(deltaX: number, deltaY: number): void {
    if (this.disposed) return;
    this.canvas.relativePan(new Point(deltaX, deltaY));
    this.canvas.requestRenderAll();
    this.callbacks.onViewportChanged?.();
  }

  /**
   * Hands the viewport over to a touch gesture.
   *
   * A pinch nearly always starts with one finger already down, and that finger may have been
   * read as the start of a drag. Ending the transform first means the second finger landing
   * cannot smear an object across the page; `skipTargetFind` then keeps the canvas from
   * grabbing anything else until the fingers lift.
   */
  beginViewportGesture(): void {
    if (this.disposed) return;
    this.canvas.endCurrentTransform();
    this.canvas.skipTargetFind = true;
    this.canvas.selection = false;
  }

  endViewportGesture(): void {
    if (this.disposed) return;
    this.canvas.skipTargetFind = false;
    this.canvas.selection = true;
  }

  /**
   * Zoom and pan together, in one render.
   *
   * Applying them as two separate calls would paint twice per touch move and fire the viewport
   * callback twice, which is visible as a stutter on exactly the hardware this is for.
   */
  applyViewportGesture(gesture: {
    zoom: number;
    focus: { x: number; y: number };
    panX: number;
    panY: number;
  }): void {
    if (this.disposed) return;
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, gesture.zoom));
    this.canvas.zoomToPoint(new Point(gesture.focus.x, gesture.focus.y), clamped);
    if (gesture.panX !== 0 || gesture.panY !== 0) {
      this.canvas.relativePan(new Point(gesture.panX, gesture.panY));
    }
    this.canvas.requestRenderAll();
    this.callbacks.onZoomChanged(clamped);
    this.callbacks.onViewportChanged?.();
  }

  /**
   * Bounding box of the current selection in client coordinates (viewport pixels), or `null`
   * when nothing is selected. Used to anchor floating UI to the object rather than the screen.
   */
  getSelectionClientRect(): ViewportRect | null {
    if (this.disposed) return null;
    const active = this.canvas.getActiveObject();
    if (!active) return null;
    const host = this.canvas.getElement().getBoundingClientRect();
    const bounds = active.getBoundingRect();
    return {
      left: host.left + bounds.left,
      top: host.top + bounds.top,
      width: bounds.width,
      height: bounds.height,
    };
  }

  /** Fits and centers the page inside the viewport. */
  fitToViewport(padding = 48): void {
    if (this.disposed) return;
    const viewportWidth = this.canvas.getWidth();
    const viewportHeight = this.canvas.getHeight();
    const zoom = Math.min(
      MAX_ZOOM,
      Math.max(
        MIN_ZOOM,
        Math.min(
          Math.max(1, viewportWidth - padding * 2) / this.pageSize.width,
          Math.max(1, viewportHeight - padding * 2) / this.pageSize.height,
        ),
      ),
    );
    const transform: TMat2D = [
      zoom,
      0,
      0,
      zoom,
      (viewportWidth - this.pageSize.width * zoom) / 2,
      (viewportHeight - this.pageSize.height * zoom) / 2,
    ];
    this.canvas.setViewportTransform(transform);
    this.canvas.requestRenderAll();
    this.callbacks.onZoomChanged(zoom);
    this.callbacks.onViewportChanged?.();
  }

  /** Reconciles Fabric objects with the given page, preserving object identity by element id. */
  render(scene: CanvasScene): void {
    if (this.disposed) return;
    this.applying = true;
    try {
      this.assets = scene.assets;
      this.pageGuides = scene.page.guides;
      this.syncPage(scene);
      this.syncElements(scene.page.elements);
      this.syncOrder(scene.page.elements);
      this.syncSelection(scene.selectedIds);
      // A replaced object (new shape or newly filled frame) starts unlocked, so re-assert the mode.
      this.applyPhotoPanLocks();
      this.canvas.requestRenderAll();
    } finally {
      this.applying = false;
    }
    this.reportMeasuredTextHeights(scene.page.elements);
  }

  /** Starts inline editing for a text element (e.g. after inserting it). */
  beginTextEditing(elementId: string): boolean {
    const object = this.objects.get(elementId);
    if (!(object instanceof Textbox) || object.editable === false) return false;
    this.canvas.setActiveObject(object);
    object.enterEditing();
    object.selectAll();
    this.canvas.requestRenderAll();
    return true;
  }

  isEditingText(): boolean {
    const active = this.canvas.getActiveObject();
    return active instanceof Textbox && active.isEditing;
  }

  /**
   * Converts a point in CSS pixels relative to the browser viewport (e.g. `clientX/Y` of a
   * drop event) into page coordinates, taking zoom and pan into account.
   */
  clientToPage(clientX: number, clientY: number): { x: number; y: number } {
    const bounds = this.canvas.getElement().getBoundingClientRect();
    const local = new Point(clientX - bounds.left, clientY - bounds.top);
    const page = local.transform(util.invertTransform(this.canvas.viewportTransform));
    return { x: roundTo(page.x), y: roundTo(page.y) };
  }

  /** Converts a page point back into CSS pixels relative to the browser viewport. */
  pageToClient(x: number, y: number): { x: number; y: number } {
    const bounds = this.canvas.getElement().getBoundingClientRect();
    const point = new Point(x, y).transform(this.canvas.viewportTransform);
    return { x: bounds.left + point.x, y: bounds.top + point.y };
  }

  /** Toggles alignment guides and snapping to other objects and the page edges/center. */
  setSnapping(enabled: boolean): void {
    if (this.disposed) return;
    this.snapping = enabled;
    if (enabled && !this.guidelines) {
      this.guidelines = new AligningGuidelines(this.canvas, {
        margin: SNAP_MARGIN,
        width: 1,
        color: this.accent,
      });
    } else if (!enabled && this.guidelines) {
      this.guidelines.dispose();
      this.guidelines = null;
    }
  }

  isSnappingEnabled(): boolean {
    return this.guidelines !== null;
  }

  /** Load state of an image element (diagnostics, tests and the layers panel). */
  getImageStatus(elementId: string): ImageEntry['status'] | undefined {
    return this.images.get(elementId)?.status;
  }

  /** Shows a temporary freehand preview while the user is drawing. */
  setPreviewPath(
    points: readonly { x: number; y: number }[] | null,
    stroke: string,
    strokeWidth: number,
  ): void {
    if (this.disposed) return;
    if (this.previewPath) {
      this.canvas.remove(this.previewPath);
      this.previewPath = null;
    }
    if (!points || points.length < 2) {
      this.canvas.requestRenderAll();
      return;
    }
    // Build preview as a polyline in page coordinates — same as Path element but not persisted
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxY - minY);
    const rel = points.map((p) => ({ x: p.x - minX, y: p.y - minY }));
    const first = rel[0];
    if (!first) return;
    const center = { x: minX + w / 2, y: minY + h / 2 };
    // Top-left to center conversion without rotation
    const fabricCenter = { x: center.x, y: center.y }; // No rotation for preview
    // Use Path with center origin: shift points by -w/2, -h/2
    const cx = w / 2;
    const cy = h / 2;
    const centered = rel.map((p) => ({ x: p.x - cx, y: p.y - cy }));
    let centeredD = `M ${centered[0]?.x ?? 0} ${centered[0]?.y ?? 0}`;
    for (const p of centered.slice(1)) centeredD += ` L ${p.x} ${p.y}`;
    const preview = new Path(centeredD, {
      left: fabricCenter.x,
      top: fabricCenter.y,
      stroke,
      strokeWidth,
      fill: '',
      strokeLineCap: 'round',
      strokeLineJoin: 'round',
      selectable: false,
      evented: false,
      objectCaching: false,
    });
    this.previewPath = preview;
    this.canvas.add(preview);
    this.canvas.requestRenderAll();
  }

  /** Escape hatch for tests and advanced integrations. Prefer the typed API above. */
  getFabricCanvas(): Canvas {
    return this.canvas;
  }

  /**
   * Re-measures every text box, e.g. after web fonts finish loading, and reports heights
   * that changed as a result.
   */
  invalidateTextLayout(): void {
    if (this.disposed) return;
    for (const object of this.objects.values()) {
      if (object instanceof Textbox) {
        object.initDimensions();
        object.setCoords();
        object.dirty = true;
      }
    }
    this.canvas.requestRenderAll();
    this.reportMeasuredTextHeights(Array.from(this.elements.values()));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.previewPath) {
      this.canvas.remove(this.previewPath);
      this.previewPath = null;
    }
    for (const entry of this.images.values()) entry.abort?.abort();
    this.images.clear();
    this.imageTargets.clear();
    this.guidelines?.dispose();
    this.guidelines = null;
    this.objects.clear();
    // With no render pending, Fabric tears the DOM down synchronously, which keeps React
    // StrictMode's mount -> unmount -> mount cycle (and fast navigation) free of races.
    this.canvas.cancelRequestedRender();
    void this.canvas.dispose();
  }

  // ---------------------------------------------------------------------------
  // Reconciliation
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Fills
  // ---------------------------------------------------------------------------

  /**
   * Fabric gradients are objects, not values, so they are cached per element and rebuilt only
   * when the fill's appearance changes. Their coordinates are fractions of the object's bounding
   * box, which is exactly SVG's `objectBoundingBox` unit — the canvas and an exported file can
   * therefore be compared pixel for pixel.
   */
  private fillFor(id: string, fill: FabricFill): string | AnyGradient {
    if (typeof fill === 'string') {
      this.gradients.delete(id);
      return fill;
    }
    const signature = fillSignature(fill);
    const cached = this.gradients.get(id);
    if (cached?.signature === signature) return cached.gradient;
    const gradient: AnyGradient =
      fill.type === 'linear'
        ? new Gradient<'linear'>({
            type: 'linear',
            gradientUnits: 'percentage',
            coords: fill.coords,
            colorStops: fill.colorStops,
          })
        : new Gradient<'radial'>({
            type: 'radial',
            gradientUnits: 'percentage',
            coords: fill.coords,
            colorStops: fill.colorStops,
          });
    this.gradients.set(id, { signature, gradient });
    return gradient;
  }

  /** The paint a mapped `fill` calls for, gradient or plain colour. */
  private paint(id: string, fill: FabricFill): string | AnyGradient {
    return this.fillFor(id, fill);
  }

  private syncPage(scene: CanvasScene): void {
    const { width, height } = scene.size;
    this.pageSize = { width, height };
    // Center-origin objects: left/top is the page center.
    const background = fillToFabric(scene.page.background);
    // The page rectangle is painted even for `none` (white paper, not a transparent hole).
    const paint = background === '' ? '#ffffff' : this.paint(PAGE_BACKGROUND_ID, background);
    const signature = fillSignature(background);
    const props: Record<string, unknown> = { left: width / 2, top: height / 2, width, height };
    // Re-assigning an identical gradient every frame forces Fabric to repaint the whole page.
    if (signature !== this.pageBackgroundSignature) props['fill'] = paint;
    this.pageBackground.set(props);
    this.pageBackgroundSignature = signature;
    this.pageBackground.setCoords();
    this.clip.set({ left: width / 2, top: height / 2, width, height });
    this.clip.setCoords();
  }

  private syncElements(elements: readonly DesignElement[]): void {
    const seen = new Set<string>();
    const nextElements = new Map<string, DesignElement>();

    // Objects inside an ActiveSelection use group-relative coordinates, so the selection is
    // dropped before touching any object and rebuilt by `syncSelection`.
    if (this.canvas.getActiveObject() instanceof ActiveSelection) {
      this.canvas.discardActiveObject();
    }

    for (const element of elements) {
      seen.add(element.id);
      nextElements.set(element.id, element);
      const previous = this.elements.get(element.id);
      if (previous === element && this.objects.has(element.id)) continue;

      const existing = this.objects.get(element.id);
      const object =
        existing && this.objectMatchesElement(existing, element)
          ? existing
          : this.replaceObject(element, existing);
      this.applyElement(object, element);
    }

    for (const [id, object] of this.objects) {
      if (!seen.has(id)) {
        this.canvas.remove(object);
        this.objects.delete(id);
        this.gradients.delete(id);
      }
    }
    this.elements = nextElements;

    // Grouping and ungrouping keeps element ids but moves them between `objects` and a Group's
    // children. Clean up only images that left the page entirely; deleting by top-level id here
    // would abort the newly regrouped object's load.
    const retainedImageIds = new Set<string>();
    const collectImageIds = (list: readonly DesignElement[]) => {
      for (const element of list) {
        if (element.type === 'image' || (element.type === 'frame' && element.assetId)) {
          retainedImageIds.add(element.id);
        }
        if (element.type === 'group') collectImageIds(element.children);
      }
    };
    collectImageIds(elements);
    for (const id of this.imageTargets.keys()) {
      if (!retainedImageIds.has(id)) this.forgetImage(id);
    }
  }

  /**
   * Whether an existing Fabric object can be updated in place. Type alone is not enough for icons
   * (their geometry is baked into child paths) or for groups (an icon is also a `Group`).
   */
  private objectMatchesElement(object: ElementObject, element: DesignElement): boolean {
    if (!objectMatchesType(object, element.type)) return false;
    const icon = this.iconSignatures.get(object);
    if (element.type === 'icon') return icon === iconSignature(element);
    const frame = this.frameSignatures.get(object);
    // A frame switches between a shape and an image object when a photo is added or removed.
    if (element.type === 'frame') return frame === frameSignature(element);
    if (element.type === 'group') {
      return (
        icon === undefined &&
        frame === undefined &&
        object instanceof Group &&
        this.groupChildren.get(object) === element.children
      );
    }
    return icon === undefined && frame === undefined;
  }

  private replaceObject(
    element: DesignElement,
    existing: ElementObject | undefined,
  ): ElementObject {
    if (existing) this.canvas.remove(existing);
    const object = this.createObject(element);
    this.objects.set(element.id, object);
    this.idsByObject.set(object, element.id);
    this.canvas.add(object);
    return object;
  }

  private createObject(element: DesignElement): ElementObject {
    if (element.type === 'group') {
      return this.createGroupObject(element);
    }
    // Icons carry their own shape data, so they are built before the generic property mapping
    // (which narrows the element type for the renderers below).
    if (element.type === 'icon') {
      return this.createIconObject(element);
    }
    // Frames are a mask plus an optional photo, so they are built before the generic mapping too.
    if (element.type === 'frame') {
      const object = this.buildFrameObject(element);
      this.frameSignatures.set(object, frameSignature(element));
      return object;
    }
    const mapped = elementToFabricProps(element, this.fabricContext);
    switch (mapped.kind) {
      case 'rect':
        return new Rect({ ...mapped.props, fill: this.paint(element.id, mapped.props.fill) });
      case 'ellipse':
        return new Ellipse({ ...mapped.props, fill: this.paint(element.id, mapped.props.fill) });
      case 'text':
        return new DocumentTextbox(mapped.props.text, {
          ...mapped.props,
          fill: this.paint(element.id, mapped.props.fill),
          shadow: mapped.props.shadow ? new Shadow(mapped.props.shadow) : null,
          splitByGrapheme: false,
        });
      case 'image':
        return new FabricImage(this.loadingBitmap, mapped.props);
      case 'path': {
        const { path, fill, ...rest } = mapped.props;
        return new Path(path, { ...rest, fill: this.paint(element.id, fill) });
      }
      case 'icon':
        throw new Error('Icon elements are built before property mapping.');
      case 'frame':
        // Handled above: a frame owns a mask that the generic property mapping cannot express.
        throw new Error('Frame elements are built before property mapping.');
    }
  }

  /**
   * A filled frame is an image whose visible area is masked by the frame's shape; an empty frame
   * is the same shape painted with its fill. The mask is expressed in the object's own units and
   * scaled with it, which keeps the crop correct through resizes.
   */
  private buildFrameObject(element: FrameElement): ElementObject {
    const mapped = elementToFabricProps(element, this.fabricContext);
    if (mapped.kind !== 'frame') throw new Error('expected frame props');
    return this.buildFrame(mapped.props, element);
  }

  private buildFrame(props: FrameFabricProps, element: FrameElement): ElementObject {
    const { shape, cornerRadius, fill, image, width, height, ...common } = props;
    if (image) {
      const object = new FabricImage(this.loadingBitmap, {
        ...common,
        ...image,
      });
      object.clipPath = frameClip(element, image.scaleX, image.scaleY);
      return object;
    }
    const paint = fill === '' ? 'transparent' : this.paint(element.id, fill);
    if (shape === 'ellipse') {
      return new Ellipse({ ...common, rx: width / 2, ry: height / 2, fill: paint });
    }
    return new Rect({
      ...common,
      width,
      height,
      rx: cornerRadius,
      ry: cornerRadius,
      fill: paint,
    });
  }

  /** Applies a frame's mask, photo layout and fill to an existing object. */
  private applyFrame(object: ElementObject, element: FrameElement): void {
    const mapped = elementToFabricProps(element, this.fabricContext);
    if (mapped.kind !== 'frame') return;
    const { shape: _shape, cornerRadius: _r, fill, image, width, height, ...common } = mapped.props;
    if (object instanceof FabricImage && image) {
      this.ensureImageLoading(object, element);
      // Images paint their own pixels; the fill is only visible through the mask before load.
      applyProps(object, { ...common, ...image });
      object.set({ clipPath: frameClip(element, image.scaleX, image.scaleY) });
      object.setCoords();
      return;
    }
    const props: Record<string, unknown> = { ...common };
    if (object instanceof Rect) {
      props['width'] = width;
      props['height'] = height;
      props['rx'] = mapped.props.cornerRadius;
      props['ry'] = mapped.props.cornerRadius;
      props['fill'] = this.paint(element.id, fill);
    } else if (object instanceof Ellipse) {
      props['rx'] = width / 2;
      props['ry'] = height / 2;
      props['fill'] = this.paint(element.id, fill);
    }
    applyProps(object, props);
  }

  // ---------------------------------------------------------------------------
  // Cropping an image on the canvas
  // ---------------------------------------------------------------------------

  /**
   * Shows a photo uncropped while its crop is edited. Normally an image's Fabric object is
   * exactly the visible window; here it becomes the whole bitmap drawn at the crop scale, so the
   * part a handle would reveal is already on screen (the DOM overlay dims what is outside the
   * box). The document is not touched until the crop commits.
   */
  beginCropEdit(elementId: string): boolean {
    if (this.disposed) return false;
    this.endCropEdit();
    const object = this.objects.get(elementId);
    const element = this.elements.get(elementId);
    if (!(object instanceof FabricImage) || element?.type !== 'image') return false;
    if (!this.images.get(elementId)?.natural) return false;
    this.cropEdit = { elementId, layout: null };
    // The overlay owns the pointer while cropping, so the canvas must not fight it for it.
    object.set({ selectable: false, evented: false, hasControls: false, hasBorders: false });
    this.renderCropView();
    this.canvas.requestRenderAll();
    return true;
  }

  /** Live geometry from the overlay's drag; nothing is committed until the crop is applied. */
  previewCrop(layout: CropLayout): void {
    if (!this.cropEdit) return;
    this.cropEdit.layout = layout;
    this.renderCropView();
    this.canvas.requestRenderAll();
  }

  /** Leaves crop mode and renders the element as the document describes it again. */
  endCropEdit(): void {
    const session = this.cropEdit;
    if (!session) return;
    this.cropEdit = null;
    const object = this.objects.get(session.elementId);
    const element = this.elements.get(session.elementId);
    if (object && element) {
      this.applying = true;
      try {
        object.set({ selectable: !element.locked, evented: !element.locked });
        this.applyElement(object, element);
        object.setCoords();
      } finally {
        this.applying = false;
      }
    }
    this.canvas.requestRenderAll();
  }

  private renderCropView(): void {
    const session = this.cropEdit;
    if (!session) return;
    const object = this.objects.get(session.elementId);
    const element = this.elements.get(session.elementId);
    const natural = this.images.get(session.elementId)?.natural;
    if (!(object instanceof FabricImage) || element?.type !== 'image' || !natural) return;

    const layout = session.layout;
    const box = layout?.box ?? {
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height,
    };
    const crop = layout ? layout.crop : element.crop;
    const shown = { ...element, ...box, crop };
    const scale = cropScale(shown, natural);
    const visible = visibleSourceRect(shown, natural);

    // The bitmap turns around its own centre, while the box turns around the element's centre.
    // Offsetting by the rotated vector between the two centres keeps the visible window exactly
    // on the box, whatever the element's angle.
    const radians = (element.rotation * Math.PI) / 180;
    const dx = (visible.x + visible.width / 2 - natural.width / 2) * scale;
    const dy = (visible.y + visible.height / 2 - natural.height / 2) * scale;
    const offsetX = dx * Math.cos(radians) - dy * Math.sin(radians);
    const offsetY = dx * Math.sin(radians) + dy * Math.cos(radians);
    const boxCentre = {
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    };

    object.set({
      left: boxCentre.x - offsetX,
      top: boxCentre.y - offsetY,
      width: natural.width,
      height: natural.height,
      cropX: 0,
      cropY: 0,
      scaleX: scale,
      scaleY: scale,
      angle: element.rotation,
      opacity: element.opacity,
      visible: element.visible,
      flipX: element.flipH ?? false,
      flipY: element.flipV ?? false,
      strokeWidth: 0,
    });
    object.setCoords();
  }

  // ---------------------------------------------------------------------------
  // Adjusting the photo inside a frame
  // ---------------------------------------------------------------------------

  /**
   * Puts a filled frame into "adjust photo" mode: the frame and its mask stay put and dragging
   * inside it moves the photo instead. The mode belongs to the app, so this only mirrors it.
   */
  setPhotoPanTarget(elementId: string | null): void {
    if (this.photoPanId === elementId) return;
    const previous = this.photoPanId === null ? undefined : this.objects.get(this.photoPanId);
    this.photoPanId = elementId;
    this.photoPan = null;
    if (previous) this.restoreObjectLocks(previous);
    this.applyPhotoPanLocks();
    this.canvas.requestRenderAll();
  }

  private applyPhotoPanLocks(): void {
    if (!this.photoPanId) return;
    const object = this.objects.get(this.photoPanId);
    if (!object) return;
    // Fabric's drag handler checks these locks on every move, so the frame itself cannot move
    // while the photo pans; handles would only resize the mask in the middle of the gesture.
    object.set({
      lockMovementX: true,
      lockMovementY: true,
      lockRotation: true,
      lockScalingX: true,
      lockScalingY: true,
      hasControls: false,
    });
    object.setCoords();
  }

  /** Gives an object back the locks its element asks for. */
  private restoreObjectLocks(object: ElementObject): void {
    const id = this.idsByObject.get(object);
    const locked = (id === undefined ? undefined : this.elements.get(id))?.locked ?? false;
    object.set({
      lockMovementX: locked,
      lockMovementY: locked,
      lockRotation: locked,
      lockScalingX: locked,
      lockScalingY: locked,
      hasControls: !locked,
    });
    object.setCoords();
  }

  private startPhotoPan(event: PointerEventInfo): void {
    const elementId = this.photoPanId;
    if (!elementId) return;
    const object = this.objects.get(elementId);
    if (event.target !== object || !(object instanceof FabricImage)) {
      // Pressing anywhere else leaves the mode, like closing a crop tool.
      this.callbacks.onPhotoPanChanged?.(null);
      return;
    }
    const natural = this.images.get(elementId)?.natural;
    if (!natural) return;
    this.photoPan = {
      elementId,
      start: event.scenePoint ?? new Point(0, 0),
      window: { x: object.cropX, y: object.cropY, width: object.width, height: object.height },
      natural,
    };
  }

  private continuePhotoPan(event: PointerEventInfo): void {
    const pan = this.photoPan;
    const point = event.scenePoint;
    if (!pan || !point) return;
    const object = this.objects.get(pan.elementId);
    if (!(object instanceof FabricImage)) return;
    // The photo follows the pointer, so the visible window moves the other way. `cover` scales
    // both axes equally, which is why one factor converts page pixels to bitmap pixels.
    const scale = object.scaleX || 1;
    const moved = moveCropWindow(
      pan.window,
      pan.natural,
      -(point.x - pan.start.x) / scale,
      -(point.y - pan.start.y) / scale,
    );
    object.set({ cropX: moved.x, cropY: moved.y });
    this.canvas.requestRenderAll();
  }

  private finishPhotoPan(): void {
    const pan = this.photoPan;
    this.photoPan = null;
    if (!pan) return;
    const object = this.objects.get(pan.elementId);
    if (!(object instanceof FabricImage)) return;
    const window = {
      x: object.cropX,
      y: object.cropY,
      width: object.width,
      height: object.height,
    };
    if (window.x === pan.window.x && window.y === pan.window.y) return;
    this.callbacks.onPhotoPanned?.(pan.elementId, cropWindowToCrop(window, pan.natural));
  }

  /**
   * A double click on a filled frame opens adjust-photo mode; on an image it opens crop mode.
   * Anything else is left alone, so a double click on text keeps entering text editing.
   */
  private requestDoubleClickAction(event: PointerEventInfo): void {
    const target = event.target;
    if (!target) return;
    const elementId = this.idsByObject.get(target);
    if (!elementId) return;
    const element = this.elements.get(elementId);
    if (!element || element.locked) return;
    if (element.type === 'image') {
      this.callbacks.onCropRequested?.(elementId);
      return;
    }
    if (element.type !== 'frame') return;
    const natural = this.images.get(elementId)?.natural;
    if (!natural || !canPanFramePhoto(element, natural)) return;
    this.callbacks.onPhotoPanChanged?.(elementId);
  }

  /**
   * Builds the icon as one group of paths in grid units, scaled onto the element box. An invisible
   * 24×24 frame is included so the group's intrinsic size is exactly the grid: that keeps
   * `geometryFromTransform` (and therefore every resize) exact, and makes the canvas transform
   * identical to the exporter's `scale(width / 24, height / 24)`.
   */
  private createIconObject(element: IconElement): Group {
    const props = iconToFabricProps(element);
    const children: FabricObject[] = iconPaths(element).map(({ d, filled }) => {
      return new Path(d, {
        fill: filled ? element.color : 'none',
        stroke: filled ? undefined : element.color,
        strokeWidth: element.strokeWidth,
        strokeLineCap: 'round',
        strokeLineJoin: 'round',
        selectable: false,
        evented: false,
        hasControls: false,
        hasBorders: false,
      });
    });
    children.push(
      new Rect({
        width: ICON_VIEWBOX,
        height: ICON_VIEWBOX,
        // Fabric positions a grouped child by its centre, so the frame sits at (12, 12) — the
        // middle of the grid — and the group's box ends up exactly 24×24.
        left: ICON_VIEWBOX / 2,
        top: ICON_VIEWBOX / 2,
        fill: 'transparent',
        strokeWidth: 0,
        selectable: false,
        evented: false,
        hasControls: false,
        hasBorders: false,
      }),
    );
    const group = new Group(children, {
      ...props,
      selectable: !element.locked,
      evented: !element.locked,
      subTargetCheck: false,
    });
    this.iconSignatures.set(group, iconSignature(element));
    return group;
  }

  private createGroupObject(group: DesignElement & { type: 'group' }): Group {
    const groupCenter = topLeftToCenter(group);
    const childObjects: FabricObject[] = group.children.map((child) => {
      // Use the same recursive factory as top-level elements. In particular, grouped images and
      // filled frames are real FabricImage objects with the same crop, mask and filters.
      const object = this.createObject(child);
      const childCenter = topLeftToCenter({
        x: group.x + child.x,
        y: group.y + child.y,
        width: child.width,
        height: child.height,
        rotation: child.rotation,
      });
      object.set({
        // Fabric Group positions children relative to the group's centre.
        left: childCenter.x - groupCenter.x,
        top: childCenter.y - groupCenter.y,
        // Children are manipulated through the group, never as independent canvas objects.
        selectable: false,
        evented: false,
        hasControls: false,
        hasBorders: false,
      });
      if (
        object instanceof FabricImage &&
        (child.type === 'image' || (child.type === 'frame' && child.assetId))
      ) {
        this.ensureImageLoading(object, child);
      }
      return object;
    });

    const object = new Group(childObjects, {
      left: groupCenter.x,
      top: groupCenter.y,
      angle: group.rotation,
      opacity: group.opacity,
      visible: group.visible,
      selectable: !group.locked,
      evented: !group.locked,
      hasControls: !group.locked,
      lockMovementX: group.locked,
      lockMovementY: group.locked,
      lockRotation: group.locked,
      lockScalingX: group.locked,
      lockScalingY: group.locked,
      subTargetCheck: false,
    });
    this.groupChildren.set(object, group.children);
    return object;
  }

  private readonly fabricContext = {
    imageSource: (
      element: ImageElement | FrameElement,
    ): { natural: { width: number; height: number }; fit: ImageFit } => {
      const entry = this.images.get(element.id);
      if (entry?.status === 'ready' && entry.natural && entry.assetId === element.assetId) {
        return { natural: entry.natural, fit: element.fit };
      }
      return { natural: { width: PLACEHOLDER_SIZE, height: PLACEHOLDER_SIZE }, fit: 'fill' };
    },
  };

  private applyElement(object: ElementObject, element: DesignElement): void {
    // A crop edit shows the photo uncropped; a page render must not undo that view.
    if (this.cropEdit?.elementId === element.id) {
      this.renderCropView();
      return;
    }
    if (element.type === 'frame') {
      this.applyFrame(object, element);
      return;
    }
    if (element.type === 'group' && object instanceof Group) {
      const center = topLeftToCenter(element);
      const props: Record<string, unknown> = {
        left: center.x,
        top: center.y,
        angle: element.rotation,
        opacity: element.opacity,
        visible: element.visible,
        selectable: !element.locked,
        evented: !element.locked,
        hasControls: !element.locked,
        lockMovementX: element.locked,
        lockMovementY: element.locked,
        lockRotation: element.locked,
        lockScalingX: element.locked,
        lockScalingY: element.locked,
      };
      let changed = false;
      for (const [key, value] of Object.entries(props)) {
        if (object.get(key) !== value) {
          object.set(key, value);
          changed = true;
        }
      }
      if (changed) object.setCoords();
      return;
    }
    if (element.type === 'path' && object instanceof Path) {
      const mapped = elementToFabricProps(element, this.fabricContext);
      // Path's `path` is the SVG data — set separately
      const { path, fill, ...rest } = (mapped as { kind: 'path'; props: PathFabricProps }).props;
      const props: Record<string, unknown> = {
        ...rest,
        path,
        fill: this.paint(element.id, fill),
      };
      // Fabric Path stores path as array internally, but constructor uses string; updating path
      // requires setting `path` property and re-calculating dimensions.
      if ((object as unknown as { path: unknown }).path !== path) {
        (object as unknown as { set: (k: string, v: unknown) => void }).set('path', path);
        (object as unknown as { set: (k: string, v: unknown) => void }).set('pathOffset', {
          x: 0,
          y: 0,
        });
      }
      let changed = false;
      for (const [key, value] of Object.entries(props)) {
        if (key === 'path') continue;
        if (object.get(key) !== value) {
          object.set(key, value);
          changed = true;
        }
      }
      if (changed || object.get('path') !== path) object.setCoords();
      return;
    }
    if (element.type === 'image' && object instanceof FabricImage) {
      this.ensureImageLoading(object, element);
      // Apply flip/filters; FabricImage uses flipX/flipY from mapping, but filters need applyFilters()
      const f = element.filters ?? DEFAULT_IMAGE_FILTERS;
      const desired = buildFabricFilters(f);
      const cur = (object as unknown as { filters: unknown[] }).filters as unknown[] | undefined;
      // Compare serialized filters, not just type names: several distinct filters share the
      // `ColorMatrix` type (grayscale/sepia/hueRotate are all matrices with different values).
      const fingerprint = (list: unknown[] | undefined) =>
        JSON.stringify(
          (list ?? []).map(
            (entry) =>
              (entry as { toObject?: () => unknown }).toObject?.() ??
              (entry as { type?: string }).type ??
              entry,
          ),
        );
      const same = fingerprint(cur) === fingerprint(desired);
      if (!same) {
        (object as unknown as { filters: unknown[] }).filters = desired as unknown[];
        try {
          (object as unknown as { applyFilters: () => void }).applyFilters();
        } catch {
          // filter backend may not be ready (e.g. in tests without node-canvas) — ignore
        }
      }
    }
    // Groups have no mapping; non-group elements go through the standard path
    if (element.type === 'group') return;
    const mapped = elementToFabricProps(element, this.fabricContext);
    const props: Record<string, unknown> = { ...mapped.props };
    // Shapes, text and paths may be gradient-filled; the mapped fill is data, the canvas needs
    // an object. (Images carry no fill; frames and groups were handled above.)
    if (
      (element.type === 'rect' ||
        element.type === 'ellipse' ||
        element.type === 'text' ||
        element.type === 'path') &&
      'fill' in props
    ) {
      props['fill'] = this.paint(element.id, props['fill'] as FabricFill);
    }
    // Text shadows are plain data in the mapping; Fabric needs a Shadow instance.
    if (element.type === 'text' && 'shadow' in props) {
      const shadow = props['shadow'] as {
        color: string;
        offsetX: number;
        offsetY: number;
        blur: number;
      } | null;
      props['shadow'] = shadow ? new Shadow(shadow) : null;
    }
    // Never overwrite text the user is currently typing; it is committed on exit.
    if (object instanceof Textbox && object.isEditing) {
      delete props['text'];
    }
    let changed = false;
    for (const [key, value] of Object.entries(props)) {
      // Casing changes the measured lines, so it needs a re-split rather than a plain assignment.
      if (key === 'textTransform' && object instanceof DocumentTextbox) {
        changed = object.setTextTransform(value as TextTransform) || changed;
        continue;
      }
      if (key === 'listStyle' && object instanceof DocumentTextbox) {
        changed = object.setListStyle(value as ListStyle) || changed;
        continue;
      }
      // Shadow instances never compare equal by identity; compare their fields instead.
      if (key === 'shadow') {
        const current = object.get('shadow') as
          { color: string; offsetX: number; offsetY: number; blur: number } | null | undefined;
        const desired = value as {
          color: string;
          offsetX: number;
          offsetY: number;
          blur: number;
        } | null;
        const same =
          (current === null || current === undefined) && (desired === null || desired === undefined)
            ? true
            : current?.color === desired?.color &&
              current?.offsetX === desired?.offsetX &&
              current?.offsetY === desired?.offsetY &&
              current?.blur === desired?.blur;
        if (!same) {
          object.set(key, value);
          changed = true;
        }
        continue;
      }
      if (object.get(key) !== value) {
        object.set(key, value);
        changed = true;
      }
    }
    if (changed) object.setCoords();
  }

  private syncOrder(elements: readonly DesignElement[]): void {
    // Index 0 is always the page background.
    elements.forEach((element, index) => {
      const object = this.objects.get(element.id);
      if (!object) return;
      const current = this.canvas.getObjects().indexOf(object);
      if (current !== index + 1) this.canvas.moveObjectTo(object, index + 1);
    });
  }

  private syncSelection(selectedIds: readonly string[]): void {
    const desired = selectedIds
      .map((id) => this.objects.get(id))
      .filter((object): object is ElementObject => object?.visible === true);
    const current = this.currentSelectionIds();
    const same =
      desired.length === current.length &&
      desired.every((object, index) => this.idsByObject.get(object) === current[index]);
    if (same) return;

    if (desired.length === 0) {
      this.canvas.discardActiveObject();
    } else if (desired.length === 1 && desired[0]) {
      this.canvas.setActiveObject(desired[0]);
    } else {
      const selection = new ActiveSelection(desired, { canvas: this.canvas });
      this.canvas.setActiveObject(selection);
    }
  }

  private currentSelectionIds(): string[] {
    return this.canvas
      .getActiveObjects()
      .map((object) => this.idsByObject.get(object))
      .filter((id): id is string => id !== undefined);
  }

  private reportMeasuredTextHeights(elements: readonly DesignElement[]): void {
    for (const element of elements) {
      if (element.type !== 'text') continue;
      const object = this.objects.get(element.id);
      if (!(object instanceof Textbox) || object.isEditing) continue;
      const measured = roundTo(object.height);
      if (Number.isFinite(measured) && measured >= 1 && Math.abs(measured - element.height) > 0.5) {
        this.callbacks.onTextMeasured(element.id, measured);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Image assets
  // ---------------------------------------------------------------------------

  private forgetImage(elementId: string): void {
    const entry = this.images.get(elementId);
    entry?.abort?.abort();
    this.images.delete(elementId);
    this.imageTargets.delete(elementId);
  }

  /**
   * Starts loading the element's asset unless the same asset is already loading or shown.
   * A failed load is not retried until the element points at a different asset, so a
   * broken file does not trigger a request on every render.
   */
  private ensureImageLoading(object: FabricImage, element: ImageElement | FrameElement): void {
    this.imageTargets.set(element.id, { object, element });
    const current = this.images.get(element.id);
    if (current && current.assetId === element.assetId) {
      // Regrouping creates a new Fabric object for the same document element. Reuse the decoded
      // source instead of leaving that object on the loading placeholder or fetching it again.
      if (current.source && object.getElement() !== current.source) {
        object.setElement(current.source);
      }
      return;
    }
    current?.abort?.abort();

    const asset = element.assetId === undefined ? undefined : this.assets[element.assetId];
    if (!asset) {
      this.images.set(element.id, {
        assetId: element.assetId ?? '',
        status: 'error',
        natural: null,
        source: this.errorBitmap,
        abort: null,
      });
      object.setElement(this.errorBitmap);
      const assetId = element.assetId ?? '';
      this.callbacks.onAssetError(element.id, assetId, {
        code: 'asset-missing',
        message: `The image asset "${assetId}" is not part of this document.`,
      });
      return;
    }

    const controller = new AbortController();
    this.images.set(element.id, {
      assetId: asset.id,
      status: 'loading',
      natural: null,
      source: null,
      abort: controller,
    });
    if (object.getElement() !== this.loadingBitmap) object.setElement(this.loadingBitmap);
    void this.loadAsset(element.id, asset, controller);
  }

  private async loadAsset(
    elementId: string,
    asset: Asset,
    controller: AbortController,
  ): Promise<void> {
    const isCurrent = () =>
      !this.disposed &&
      !controller.signal.aborted &&
      this.images.get(elementId)?.abort === controller;
    try {
      if (!this.resolveAssetUrl) {
        throw new AssetLoadFailure(
          'unavailable',
          'No asset resolver is configured for this canvas, so images cannot be displayed.',
        );
      }
      const url = await this.resolveAssetUrl(asset);
      if (!isCurrent()) return;
      if (url === null) {
        throw new AssetLoadFailure(
          'unavailable',
          `The file for "${asset.name ?? asset.id}" is not available in this browser.`,
        );
      }
      const source = await this.loadImage(url, { signal: controller.signal });
      if (!isCurrent()) return;
      const natural = sourceSize(source);
      if (!(natural.width >= 1 && natural.height >= 1)) {
        throw new AssetLoadFailure(
          'load-failed',
          `The image "${asset.name ?? asset.id}" decoded to an empty bitmap.`,
        );
      }
      this.finishImageLoad(elementId, { status: 'ready', natural }, source);
    } catch (cause) {
      if (!isCurrent()) return;
      const error: AssetLoadError =
        cause instanceof AssetLoadFailure
          ? { code: cause.code, message: cause.message }
          : {
              code: 'load-failed',
              message: `Could not load the image "${asset.name ?? asset.id}": ${
                cause instanceof Error ? cause.message : String(cause)
              }`,
            };
      this.finishImageLoad(elementId, { status: 'error', natural: null }, this.errorBitmap);
      this.callbacks.onAssetError(elementId, asset.id, error);
    }
  }

  private finishImageLoad(
    elementId: string,
    outcome: Pick<ImageEntry, 'status' | 'natural'>,
    source: ImageSource,
  ): void {
    const entry = this.images.get(elementId);
    if (!entry) return;
    entry.status = outcome.status;
    entry.natural = outcome.natural;
    entry.source = source;
    entry.abort = null;
    const target = this.imageTargets.get(elementId);
    if (!target) return;
    const { object, element } = target;
    this.applying = true;
    try {
      // Applying image fit updates crop and scale, but a nested object must keep its position
      // relative to the parent Group rather than adopting page-level coordinates.
      const { left, top } = object;
      object.setElement(source);
      this.applyElement(object, element);
      object.set({ left, top });
      object.setCoords();
      if (object.group) {
        object.group.set('dirty', true);
        object.group.setCoords();
      }
    } finally {
      this.applying = false;
    }
    this.canvas.requestRenderAll();
  }

  // ---------------------------------------------------------------------------
  // Fabric events -> callbacks
  // ---------------------------------------------------------------------------

  private snapMovingTarget(target: FabricObject | undefined): void {
    if (this.applying || !this.snapping || !target || this.photoPanId || this.cropEdit) return;
    const targets = target instanceof ActiveSelection ? target.getObjects() : [target];
    const movingIds = new Set(
      targets
        .map((object) => this.idsByObject.get(object))
        .filter((id): id is string => id !== undefined),
    );
    const moving = target.getBoundingRect();
    const others = [];
    for (const [id, object] of this.objects) {
      if (movingIds.has(id) || !object.visible) continue;
      others.push(object.getBoundingRect());
    }
    const { dx, dy } = snapMovingBox(
      moving,
      others,
      this.pageGuides,
      SNAP_MARGIN / this.canvas.getZoom(),
    );
    if (dx === 0 && dy === 0) return;
    target.set({ left: target.left + dx, top: target.top + dy });
    target.setCoords();
    this.canvas.requestRenderAll();
  }

  private startDuplicateDrag(event: {
    e: { altKey: boolean; button?: number };
    target?: FabricObject | undefined;
    viewportPoint: Point;
  }): void {
    if (
      this.applying ||
      !event.e.altKey ||
      (event.e.button ?? 0) !== 0 ||
      this.photoPanId ||
      this.cropEdit ||
      this.isEditingText() ||
      !this.callbacks.onDuplicateRequested
    ) {
      return;
    }
    const target = event.target;
    // Alt on a handle keeps Fabric's usual centred-transform meaning; only body drags duplicate.
    if (!target || target.findControl(event.viewportPoint, false)) return;
    const targets = target instanceof ActiveSelection ? target.getObjects() : [target];
    const ids: string[] = [];
    for (const object of targets) {
      const id = this.idsByObject.get(object);
      const element = id === undefined ? undefined : this.elements.get(id);
      if (!id || !element || element.locked) return;
      ids.push(id);
    }
    if (ids.length > 0 && this.callbacks.onDuplicateRequested(ids)) {
      // Fabric cached the original target before `mouse:down:before`. Re-resolve it so the new
      // zero-offset copy, now selected and on top, becomes the object transformed by this drag.
      this.canvas._resetTransformEventData();
    }
  }

  private bindEvents(): void {
    this.canvas.on('mouse:down:before', (event) => this.startDuplicateDrag(event));
    this.canvas.on('object:moving', (event) => this.snapMovingTarget(event.target));

    this.canvas.on('object:modified', (event) => {
      if (this.applying) return;
      const target = event.target;
      const targets = target instanceof ActiveSelection ? target.getObjects() : [target];
      const changes: ElementGeometryChange[] = [];
      for (const object of targets) {
        const id = this.idsByObject.get(object);
        const element = id === undefined ? undefined : this.elements.get(id);
        if (!id || !element) continue;
        // calcTransformMatrix() yields the absolute transform even inside a selection group.
        const decomposed = util.qrDecompose(object.calcTransformMatrix());
        changes.push({
          elementId: id,
          patch: patchFromTransform(element, decomposed, {
            width: object.width,
            height: object.height,
          }),
        });
      }
      if (changes.length > 0) this.callbacks.onElementsModified(changes);
    });

    const emitSelection = () => {
      if (this.applying) return;
      this.callbacks.onSelectionChanged(this.currentSelectionIds());
    };
    this.canvas.on('selection:created', emitSelection);
    this.canvas.on('selection:updated', emitSelection);
    this.canvas.on('selection:cleared', emitSelection);

    this.canvas.on('text:editing:entered', (event) => {
      labelTextEditingField(event.target);
      this.callbacks.onTextEditingChanged?.(true);
    });

    this.canvas.on('text:editing:exited', (event) => {
      this.callbacks.onTextEditingChanged?.(false);
      if (this.applying) return;
      const id = this.idsByObject.get(event.target);
      if (!id) return;
      this.callbacks.onTextCommitted(id, event.target.text, roundTo(event.target.height));
    });

    this.canvas.on('mouse:down', (event) => {
      this.callbacks.onInteractionChanged?.(true);
      this.startPhotoPan(event);
    });
    this.canvas.on('mouse:move', (event) => {
      this.continuePhotoPan(event);
    });
    this.canvas.on('mouse:up', () => {
      this.callbacks.onInteractionChanged?.(false);
      this.callbacks.onViewportChanged?.();
      this.finishPhotoPan();
    });
    this.canvas.on('mouse:dblclick', (event) => {
      this.requestDoubleClickAction(event);
    });

    this.canvas.on('mouse:wheel', (event) => {
      const wheel = event.e;
      wheel.preventDefault();
      wheel.stopPropagation();
      if (wheel.ctrlKey || wheel.metaKey) {
        const factor = Math.exp(-wheel.deltaY * 0.0015);
        this.setZoom(this.canvas.getZoom() * factor, { x: wheel.offsetX, y: wheel.offsetY });
      } else {
        this.panBy(-wheel.deltaX, -wheel.deltaY);
      }
    });
  }
}

function objectMatchesType(object: ElementObject, type: DesignElement['type']): boolean {
  switch (type) {
    case 'rect':
      return object instanceof Rect;
    case 'ellipse':
      return object instanceof Ellipse;
    case 'text':
      return object instanceof Textbox;
    case 'image':
      return object instanceof FabricImage;
    case 'path':
      return object instanceof Path;
    case 'icon':
      // An icon is a group of paths; `iconSignatures` tells it apart from a group element.
      return object instanceof Group;
    case 'group':
      return object instanceof Group;
    case 'frame':
      // Whatever a frame currently is: a placeholder shape or an image under a mask.
      return object instanceof Rect || object instanceof Ellipse || object instanceof FabricImage;
  }
}

/**
 * The mask for a frame's photo, in the object's own units. Fabric draws a non-absolute clip path
 * centred on the object, so the mask is centred on `(0, 0)`; expressing it in object units means
 * it scales with the photo when the frame is resized on the canvas.
 */
function frameClip(element: FrameElement, scaleX: number, scaleY: number): Rect | Ellipse {
  const sx = Math.abs(scaleX) || 1;
  const sy = Math.abs(scaleY) || 1;
  const width = element.width / sx;
  const height = element.height / sy;
  const common = {
    left: 0,
    top: 0,
    originX: 'center' as const,
    originY: 'center' as const,
    absolutePositioned: false,
  };
  if (element.shape === 'ellipse') {
    return new Ellipse({ ...common, rx: width / 2, ry: height / 2 });
  }
  const radius = frameRadius(element);
  return new Rect({ ...common, width, height, rx: radius / sx, ry: radius / sy });
}

/** Applies a plain property bag, reporting whether anything actually changed. */
function applyProps(object: FabricObject, props: Record<string, unknown>): boolean {
  let changed = false;
  for (const [key, value] of Object.entries(props)) {
    if (object.get(key) !== value) {
      object.set(key, value);
      changed = true;
    }
  }
  if (changed) object.setCoords();
  return changed;
}

/** What a frame's Fabric object was built for: its shape and whether it holds a photo. */
function frameSignature(element: FrameElement): string {
  return `${element.shape}\u0000${element.assetId ?? ''}`;
}

/** Everything baked into an icon's child paths, so a change to any of it means a rebuild. */
function iconSignature(element: { iconId: string; color: string; strokeWidth: number }): string {
  return `${element.iconId}\u0000${element.color}\u0000${element.strokeWidth}`;
}
