import { err, ok, type DesignDocument, type Result } from '@opencanvas/document';
import PptxGenJS from 'pptxgenjs';

import { renderPageToSvg, type SvgPageOptions } from './svg';
import { describeCause, type ExportError } from './types';
import type { SvgRasterizer } from './raster';

export interface PptxOptions {
  /** Renders each page's SVG to a PNG data URL (browser implementation: `createSvgRasterizer`). */
  rasterize: SvgRasterizer;
  /** Raster resolution multiplier; 2 keeps slides crisp when zoomed. Default 2. */
  scale?: number;
  /** Defaults to every page, in document order. */
  pageIds?: readonly string[];
  /** Passed through to the SVG renderer (image resolution, text measuring, background). */
  svgOptions?: Omit<SvgPageOptions, 'pageId' | 'scale'>;
}

/** PPTX works in inches; the document is authored in px at 96 per inch. */
const PX_PER_INCH = 96;

/**
 * Assembles a PowerPoint deck from the document model (Canva "PPTX"): every page becomes one
 * slide at the document's exact proportions, with the page rendered at export resolution as the
 * slide artwork and the page's speaker notes in the notes pane. Slides are flattened — shapes
 * are not live PowerPoint objects — which is what keeps gradients, filters and fonts identical
 * to the design; text stays editable in the source document, not in PowerPoint.
 */
export async function renderDocumentToPptx(
  document: DesignDocument,
  options: PptxOptions,
): Promise<Result<Uint8Array<ArrayBuffer>, ExportError>> {
  const pageIds = options.pageIds ?? document.pages.map((page) => page.id);
  if (pageIds.length === 0) {
    return err({ code: 'page-not-found', message: 'The document has no pages to export.' });
  }

  const { width, height } = document.size;
  const widthIn = width / PX_PER_INCH;
  const heightIn = height / PX_PER_INCH;

  try {
    const pptx = new PptxGenJS();
    pptx.defineLayout({ name: 'oc-page', width: widthIn, height: heightIn });
    pptx.layout = 'oc-page';
    pptx.title = document.name;

    for (const pageId of pageIds) {
      const page = document.pages.find((candidate) => candidate.id === pageId);
      const svg = await renderPageToSvg(document, { ...options.svgOptions, pageId });
      if (!svg.ok) return svg;
      const raster = await options.rasterize(svg.value, { width, height }, options.scale ?? 2);
      if (!raster.ok) return raster;

      const slide = pptx.addSlide();
      // pptxgenjs wants `data: 'image/png;base64,...'` — without the `data:` scheme prefix.
      const data = raster.value.startsWith('data:')
        ? raster.value.slice('data:'.length)
        : raster.value;
      slide.addImage({ data, x: 0, y: 0, w: widthIn, h: heightIn });
      if (page?.notes) slide.addNotes(page.notes);
    }

    const output = await pptx.write({ outputType: 'arraybuffer' });
    return ok(new Uint8Array(output as ArrayBuffer));
  } catch (cause) {
    return err({
      code: 'pptx-failed',
      message: `The PowerPoint file could not be assembled: ${describeCause(cause)}`,
      cause,
    });
  }
}
