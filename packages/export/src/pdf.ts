import {
  err,
  getElementBounds,
  ok,
  type DesignDocument,
  type DesignElement,
  type Fill,
  type Result,
} from '@opencanvas/document';
import { jsPDF } from 'jspdf';

import { drawPageVectorText, isVectorTextCandidate, type PdfFontResolver } from './pdfText';
import { renderPageToSvg, type SvgPageOptions } from './svg';
import { describeCause, type ExportError } from './types';
import type { TextMeasurer } from './textLayout';
import type { SvgRasterizer } from './raster';

/**
 * Print-ready output: a bleed margin around the trim area plus crop marks.
 * Colour stays RGB — OpenCanvas does not separate colour and the PDF must be
 * labelled as RGB in prepress workflows.
 */
export interface PrintReadyOptions {
  /** Bleed around each page in document px (1/96 in). Default 12 (~3mm). */
  bleedPx?: number;
  /** Draw crop marks at the trim corners. Default true. */
  cropMarks?: boolean;
}

export interface PdfOptions {
  /** Renders each page's SVG to a PNG data URL (browser implementation: `createSvgRasterizer`). */
  rasterize: SvgRasterizer;
  /** Raster resolution multiplier; 2 keeps text crisp at typical zoom. Default 2. */
  scale?: number;
  /** Defaults to every page, in document order. */
  pageIds?: readonly string[];
  /** Passed through to the SVG renderer (image resolution, text measuring, background). */
  svgOptions?: Omit<SvgPageOptions, 'pageId' | 'scale'>;
  /**
   * Draws plain text as native, selectable PDF text over the raster page (Canva-style
   * vector text). Text with gradient fills, shadows, outlines or rotation stays rasterised.
   * `resolveFont` returns TTF bytes for custom typefaces (jsPDF embeds TrueType only);
   * without it, text falls back to PDF's built-in faces.
   */
  vectorText?: {
    resolveFont?: PdfFontResolver;
    measure?: TextMeasurer;
  };
  /** Print-ready pages: bleed margin + crop marks around each page. */
  printReady?: PrintReadyOptions;
  /** Stream compression. Default true; tests disable it to inspect the text layer. */
  compress?: boolean;
}

/**
 * Clickable link annotations for every linked element (Canva "Link"). Coordinates are the
 * element's axis-aligned page box; inside a rotated group the link is placed at its untranslated
 * position — an approximation that keeps the common case (top-level linked buttons) exact.
 */
function addLinkAnnotations(
  pdf: jsPDF,
  elements: readonly DesignElement[],
  dx = 0,
  dy = 0,
): void {
  for (const element of elements) {
    if (!element.visible) continue;
    if (element.link) {
      const bounds = getElementBounds({
        x: element.x + dx,
        y: element.y + dy,
        width: element.width,
        height: element.height,
        rotation: element.rotation,
      });
      pdf.link(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top, {
        url: element.link,
      });
    }
    if (element.type === 'group') {
      addLinkAnnotations(pdf, element.children, dx + element.x, dy + element.y);
    }
  }
}

/** Solid page background colour, or white for gradient/multistop backgrounds. */
function pageBackground(fill: Fill): [number, number, number] {
  if (fill.type === 'solid') {
    const hex = fill.color.replace('#', '');
    const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
    const value = Number.parseInt(full.slice(0, 6), 16);
    if (Number.isFinite(value)) {
      return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
    }
  }
  return [255, 255, 255];
}

/** Standard crop marks: two short lines per trim corner, out in the marks margin. */
function addCropMarks(
  pdf: jsPDF,
  offset: number,
  marksMargin: number,
  width: number,
  height: number,
): void {
  if (marksMargin <= 0) return;
  const length = marksMargin * 0.7;
  pdf.setDrawColor(0, 0, 0);
  pdf.setLineWidth(0.25);
  const corners: [number, number][] = [
    [offset, offset],
    [offset + width, offset],
    [offset, offset + height],
    [offset + width, offset + height],
  ];
  for (const [cx, cy] of corners) {
    const xDir = cx === offset ? -1 : 1;
    const yDir = cy === offset ? -1 : 1;
    // Each trim corner gets two short marks in the margin outside the bleed: one pointing
    // along the trim's vertical edge, one along its horizontal edge.
    pdf.line(cx, cy + yDir * marksMargin, cx, cy + yDir * (marksMargin - length));
    pdf.line(cx + xDir * marksMargin, cy, cx + xDir * (marksMargin - length), cy);
  }
}

export async function renderDocumentToPdf(
  document: DesignDocument,
  options: PdfOptions,
): Promise<Result<Uint8Array<ArrayBuffer>, ExportError>> {
  const pageIds = options.pageIds ?? document.pages.map((page) => page.id);
  if (pageIds.length === 0) {
    return err({ code: 'page-not-found', message: 'The document has no pages to export.' });
  }

  const { width, height } = document.size;
  const orientation = width >= height ? 'landscape' : 'portrait';
  const bleed = options.printReady ? (options.printReady.bleedPx ?? 12) : 0;
  const marksMargin = options.printReady && options.printReady.cropMarks !== false ? bleed : 0;
  const offset = bleed + marksMargin;
  const format: [number, number] = [width + 2 * offset, height + 2 * offset];
  const vector = options.vectorText;
  const hideText = vector ? (element: Parameters<typeof isVectorTextCandidate>[0]) => isVectorTextCandidate(element) : undefined;
  let pdf: jsPDF | null = null;

  try {
    for (const [index, pageId] of pageIds.entries()) {
      const page = document.pages.find((candidate) => candidate.id === pageId);
      const svg = await renderPageToSvg(document, {
        ...options.svgOptions,
        ...(hideText ? { hideText } : {}),
        pageId,
      });
      if (!svg.ok) return svg;
      const raster = await options.rasterize(svg.value, { width, height }, options.scale ?? 2);
      if (!raster.ok) return raster;

      if (!pdf) {
        pdf = new jsPDF({
          orientation,
          unit: 'px',
          format,
          compress: options.compress ?? true,
        });
      } else {
        pdf.addPage(format, orientation);
      }

      if (offset > 0) {
        const [r, g, b] = pageBackground(page?.background ?? { type: 'solid', color: '#ffffff' });
        pdf.setFillColor(r, g, b);
        pdf.rect(0, 0, format[0], format[1], 'F');
      }
      pdf.addImage(
        raster.value,
        'PNG',
        offset,
        offset,
        width,
        height,
        `page-${String(index)}`,
        'FAST',
      );
      addLinkAnnotations(pdf, page?.elements ?? [], offset, offset);
      if (vector) {
        await drawPageVectorText(
          pdf,
          page?.elements ?? [],
          { resolveFont: vector.resolveFont, measure: vector.measure },
          offset,
          offset,
        );
      }
    }
    if (pdf && marksMargin > 0) {
      // Crop marks are identical on every page and can only be drawn once the PDF exists.
      for (let pageNo = 0; pageNo < pageIds.length; pageNo += 1) {
        pdf.setPage(pageNo + 1);
        addCropMarks(pdf, offset, marksMargin, width, height);
      }
    }
  } catch (cause) {
    return err({
      code: 'pdf-failed',
      message: `The PDF could not be assembled: ${describeCause(cause)}`,
      cause,
    });
  }

  if (!pdf) {
    return err({ code: 'pdf-failed', message: 'No page was rendered.' });
  }
  return ok(new Uint8Array(pdf.output('arraybuffer')));
}
