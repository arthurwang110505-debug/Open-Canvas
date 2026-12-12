import type { DesignElement, TextElement } from '@opencanvas/document';
import type { jsPDF } from 'jspdf';

import { TEXT_BASELINE_EM, wrapTextLines, type TextMeasurer } from './textLayout';

/**
 * Real (selectable) PDF text for the vector-text export.
 *
 * The PDF exporter paints every page as a raster image, which keeps effects and
 * gradients pixel-accurate but leaves text unselectable. This module draws the
 * plain text of a page again as native PDF text on top of the raster — with the
 * line wrapping and baseline math of the SVG renderer — after `svg.hideText` has
 * removed exactly those elements from the raster so nothing is painted twice.
 * Text using gradient fills, shadows, outlines or rotation stays rasterised.
 */

/** Everything jsPDF needs to pick a face for one text run. */
export interface PdfFontRequest {
  fontFamily: string;
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
}

/**
 * Returns TTF bytes for a font (jsPDF only embeds TrueType), or null to fall
 * back to one of PDF's built-in faces. Failures fall back the same way.
 */
export type PdfFontResolver = (request: PdfFontRequest) => Promise<Uint8Array | null>;

/** jsPDF style names. */
export type PdfFontStyle = 'normal' | 'italic' | 'bold' | 'bolditalic';

export function pdfFontStyle(request: PdfFontRequest): PdfFontStyle {
  const bold = request.fontWeight >= 600;
  if (request.fontStyle === 'italic') return bold ? 'bolditalic' : 'italic';
  return bold ? 'bold' : 'normal';
}

/**
 * PDF's built-in faces only cover three families; map anything else to the
 * closest one so documents still carry real text when a font cannot be embedded.
 */
export function builtinFontFamily(family: string): 'helvetica' | 'times' | 'courier' {
  const name = family.toLowerCase();
  if (/mono|courier|consol|code|menlo/.test(name)) return 'courier';
  if (/serif|times|georgia|garamond|cormorant|playfair|lora|merri|spectral/.test(name)) {
    return 'times';
  }
  return 'helvetica';
}

/**
 * True when the element's text can be drawn as plain PDF text. Anything the
 * raster renders with effects that PDF text cannot reproduce is left to the
 * raster layer.
 */
export function isVectorTextCandidate(element: TextElement): boolean {
  return (
    element.opacity === 1 &&
    element.rotation === 0 &&
    !element.gradientFill &&
    !element.shadow &&
    !(element.stroke && element.stroke.width > 0)
  );
}

/** Base64 for a byte array, chunked so large fonts cannot overflow the argument limit. */
function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    for (const byte of chunk) binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export interface VectorTextContext {
  /** Resolves document fonts to TTF bytes; omitted or failing means built-in faces. */
  resolveFont?: PdfFontResolver;
  /** Wraps text exactly like the SVG renderer. */
  measure?: TextMeasurer;
}

interface FontState {
  pdf: jsPDF;
  resolver?: PdfFontResolver;
  /** jsPDF font name per `${family}|${weight}|${style}` key. */
  registered: Map<string, string>;
}

async function ensureFont(
  state: FontState,
  request: PdfFontRequest,
): Promise<string> {
  const style = pdfFontStyle(request);
  const key = `${request.fontFamily}|${request.fontWeight}|${style}`;
  const cached = state.registered.get(key);
  if (cached) return cached;

  const name = builtinFontFamily(request.fontFamily);
  if (state.resolver) {
    try {
      const ttf = await state.resolver(request);
      if (ttf && ttf.length > 128) {
        // Register one jsPDF face per family+style; the family's TTF covers every
        // weight of a variable font, so the first registration wins for its style.
        const styleKey = `${request.fontFamily}|${style}`;
        const already = state.registered.get(styleKey);
        if (already) {
          state.registered.set(key, already);
          return already;
        }
        const safe = `oc-${styleKey.replace(/[^a-z0-9]+/gi, '-')}`;
        state.pdf.addFileToVFS(`${safe}.ttf`, bytesToBase64(ttf));
        state.pdf.addFont(`${safe}.ttf`, safe, style);
        state.registered.set(key, safe);
        state.registered.set(styleKey, safe);
        return safe;
      }
    } catch {
      // A font that cannot be resolved keeps the built-in fallback.
    }
  }
  state.registered.set(key, name);
  return name;
}

/**
 * Draws one page's plain text as native PDF text. `dx`/`dy` place the page
 * content inside the PDF (print-ready output adds a bleed/marks margin).
 * Elements inside groups are drawn at their group-offset positions; group
 * rotation is ignored — the same approximation as the link annotations.
 */
export async function drawPageVectorText(
  pdf: jsPDF,
  elements: readonly DesignElement[],
  context: VectorTextContext = {},
  dx = 0,
  dy = 0,
): Promise<void> {
  const state: FontState = { pdf, resolver: context.resolveFont, registered: new Map() };
  await drawElements(pdf, elements, context, state, dx, dy);
}

async function drawElements(
  pdf: jsPDF,
  elements: readonly DesignElement[],
  context: VectorTextContext,
  state: FontState,
  dx: number,
  dy: number,
): Promise<void> {
  for (const element of elements) {
    if (!element.visible) continue;
    if (element.type === 'text' && isVectorTextCandidate(element)) {
      await drawText(pdf, element, context, state, dx, dy);
    }
    if (element.type === 'group') {
      await drawElements(pdf, element.children, context, state, dx + element.x, dy + element.y);
    }
  }
}

async function drawText(
  pdf: jsPDF,
  element: TextElement,
  context: VectorTextContext,
  state: FontState,
  dx: number,
  dy: number,
): Promise<void> {
  const lines = wrapTextLines(element, context.measure);
  if (lines.length === 0) return;

  const request: PdfFontRequest = {
    fontFamily: element.fontFamily,
    fontWeight: element.fontWeight,
    fontStyle: element.fontStyle,
  };
  const name = await ensureFont(state, request);
  pdf.setFont(name, pdfFontStyle(request));
  pdf.setFontSize(element.fontSize);
  pdf.setTextColor(element.color);

  const align = element.textAlign === 'center' ? 'center' : element.textAlign === 'right' ? 'right' : 'left';
  const anchorX =
    element.textAlign === 'center'
      ? element.x + dx + element.width / 2
      : element.textAlign === 'right'
        ? element.x + dx + element.width
        : element.x + dx;
  const lineHeight = element.fontSize * element.lineHeight;
  for (const [index, line] of lines.entries()) {
    // Baseline math mirrors renderText's tspans exactly.
    const y = element.y + dy + element.fontSize * TEXT_BASELINE_EM + index * lineHeight;
    pdf.text(line, anchorX, y, {
      align,
      baseline: 'alphabetic',
      ...(element.letterSpacing !== 0 ? { charSpace: element.letterSpacing } : {}),
      ...(element.underline ? { underline: true } : {}),
    });
  }
}
