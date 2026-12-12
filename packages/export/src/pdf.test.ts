import {
  createBlankDocument,
  createPage,
  createRectElement,
  createTextElement,
  err,
  ok,
} from '@opencanvas/document';
import { describe, expect, it, vi } from 'vitest';

import { renderDocumentToPdf } from './pdf';
import type { ExportError } from './types';

/** A real 1×1 transparent PNG so jsPDF's image parser has something valid to embed. */
const ONE_PIXEL_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function twoPageDocument() {
  const document = createBlankDocument({ id: 'doc_pdf', name: 'Deck', width: 400, height: 200 });
  document.pages = [
    document.pages[0] ?? createPage({ id: 'page_1' }),
    createPage({ id: 'page_2' }),
  ];
  document.pages[0]?.elements.push(createRectElement({ id: 'r1' }));
  return document;
}

describe('renderDocumentToPdf', () => {
  it('assembles one PDF page per document page', async () => {
    const rasterize = vi.fn().mockResolvedValue(ok(ONE_PIXEL_PNG));
    const result = await renderDocumentToPdf(twoPageDocument(), { rasterize, scale: 1 });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const bytes = result.value;
    expect(String.fromCharCode(...bytes.subarray(0, 5))).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(500);
    expect(rasterize).toHaveBeenCalledTimes(2);
    // jsPDF page objects are numbered "/Type /Page" entries; count them in the raw bytes.
    const raw = new TextDecoder('latin1').decode(bytes);
    expect(raw.match(/\/Type \/Page[^s]/g)).toHaveLength(2);
  });

  it('renders each page from the document model at the requested resolution', async () => {
    const svgByPage: string[] = [];
    const rasterize = vi.fn(
      (svg: string, size: { width: number; height: number }, scale?: number) => {
        svgByPage.push(svg);
        expect(size).toEqual({ width: 400, height: 200 });
        expect(scale).toBe(3);
        return Promise.resolve(ok(ONE_PIXEL_PNG));
      },
    );

    const result = await renderDocumentToPdf(twoPageDocument(), { rasterize, scale: 3 });
    expect(result.ok).toBe(true);
    expect(svgByPage).toHaveLength(2);
    expect(svgByPage[0]).toContain('viewBox="0 0 400 200"');
    expect(svgByPage[0]).toContain('<rect width="400" height="200"');
  });

  it('forwards a rendering failure', async () => {
    const failure: ExportError = { code: 'image-failed', message: 'no bytes' };
    const document = twoPageDocument();
    const result = await renderDocumentToPdf(document, {
      rasterize: vi.fn().mockResolvedValue(err(failure)),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toEqual(failure);
  });

  it('reports a document without pages', async () => {
    const document = twoPageDocument();
    document.pages = [];
    const result = await renderDocumentToPdf(document, { rasterize: vi.fn() });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('page-not-found');
  });

  it('reports an unexpected rasterizer crash instead of throwing', async () => {
    const result = await renderDocumentToPdf(twoPageDocument(), {
      rasterize: vi.fn().mockRejectedValue(new Error('canvas exploded')),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('pdf-failed');
    expect(result.error.message).toContain('canvas exploded');
  });
});

describe('link annotations', () => {
  it('adds a clickable URI annotation for each linked element', async () => {
    const document = createBlankDocument({ id: 'doc_links', name: 'Links', width: 400, height: 200 });
    document.pages[0]?.elements.push(
      { ...createRectElement({ id: 'linked', x: 50, y: 20, width: 100, height: 40 }), link: 'https://example.com' },
      createRectElement({ id: 'plain' }),
    );
    const rasterize = vi.fn().mockResolvedValue(ok(ONE_PIXEL_PNG));
    const result = await renderDocumentToPdf(document, { rasterize, scale: 1 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const raw = new TextDecoder('latin1').decode(result.value);
    expect(raw).toContain('/URI');
    expect(raw).toContain('https://example.com');
    // Exactly one link action: the plain rect adds none.
    expect(raw.match(/\/S \/URI/g)).toHaveLength(1);
  });
});

describe('vector text', () => {
  function textDocument() {
    const document = createBlankDocument({ id: 'doc_pdf_text', name: 'Text', width: 400, height: 200 });
    const plain = createTextElement({
      id: 'plain',
      x: 10,
      y: 10,
      width: 200,
      height: 40,
      text: 'Selectable hello',
      fontSize: 18,
      fontFamily: 'Helvetica',
    });
    const effected = createTextElement({
      id: 'effected',
      x: 10,
      y: 80,
      width: 200,
      height: 40,
      text: 'Effect world',
      fontSize: 18,
      fontFamily: 'Helvetica',
      shadow: { color: '#000000', offsetX: 1, offsetY: 1, blur: 2 },
    });
    document.pages[0]?.elements.push(plain, effected);
    return document;
  }

  it('draws plain text as real PDF text and keeps effect text in the raster only', async () => {
    const svgs: string[] = [];
    const rasterize = vi.fn((svg: string) => {
      svgs.push(svg);
      return Promise.resolve(ok(ONE_PIXEL_PNG));
    });

    const result = await renderDocumentToPdf(textDocument(), {
      rasterize,
      scale: 1,
      vectorText: {},
      compress: false,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // The raster carries the shadowed text but not the vectorised one — nothing paints twice.
    expect(svgs[0]).toContain('Effect world');
    expect(svgs[0]).not.toContain('Selectable hello');

    const raw = new TextDecoder('latin1').decode(result.value);
    expect(raw).toContain('(Selectable hello)');
    expect(raw).not.toContain('(Effect world)');
  });

  it('falls back to built-in faces when no resolver is given or the font fails', async () => {
    const rasterize = vi.fn(() => Promise.resolve(ok(ONE_PIXEL_PNG)));
    const failingResolver = vi.fn(() => Promise.reject(new Error('font server down')));

    for (const vectorText of [{}, { resolveFont: failingResolver }]) {
      const result = await renderDocumentToPdf(textDocument(), {
        rasterize,
        scale: 1,
        vectorText,
        compress: false,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const raw = new TextDecoder('latin1').decode(result.value);
      expect(raw).toContain('(Selectable hello)');
    }
    expect(failingResolver).toHaveBeenCalled();
  });
});

describe('print-ready output', () => {
  const mediaBox = /\/MediaBox\s*\[\s*0\s+0\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*\]/;

  it('adds a bleed margin around the trim area', async () => {
    const rasterize = vi.fn(() => Promise.resolve(ok(ONE_PIXEL_PNG)));
    const result = await renderDocumentToPdf(twoPageDocument(), {
      rasterize,
      scale: 1,
      printReady: { bleedPx: 12, cropMarks: false },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const raw = new TextDecoder('latin1').decode(result.value);
    const box = mediaBox.exec(raw);
    expect(box).not.toBeNull();
    // 400×200 trim + 12px bleed on both sides. jsPDF writes the MediaBox in PDF
    // points: 1px (1/96 in) = 75/96 pt, so the raw numbers are px × 75/96? No —
    // jsPDF's px unit maps 1px to 0.75pt, i.e. raw = px / 0.75.
    expect(Number(box?.[1])).toBeCloseTo(424 / 0.75, 3);
    expect(Number(box?.[2])).toBeCloseTo(224 / 0.75, 3);
  });

  it('draws crop marks at the trim corners outside the bleed', async () => {
    const rasterize = vi.fn(() => Promise.resolve(ok(ONE_PIXEL_PNG)));
    const result = await renderDocumentToPdf(twoPageDocument(), {
      rasterize,
      scale: 1,
      printReady: { bleedPx: 12 },
      compress: false,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const raw = new TextDecoder('latin1').decode(result.value);
    // 12px bleed + 12px marks margin per side.
    const box = mediaBox.exec(raw);
    expect(Number(box?.[1])).toBeCloseTo(448 / 0.75, 3);
    expect(Number(box?.[2])).toBeCloseTo(248 / 0.75, 3);
    // Eight marks (2 per corner × 4 corners) × two pages, each a move + a line.
    expect((raw.match(/ m\n/g) ?? []).length).toBeGreaterThanOrEqual(16);
    // The marks sit outside the bleed: the trim corner is at 24px, and jsPDF writes stream
    // coordinates in points (×1/0.75) with y measured from the page bottom (248px page).
    // Vertical mark starts at (24, 12)px → "32. 314.…"; horizontal at (12, 24)px → "16. 298.…".
    expect(raw).toContain('32. 314.');
    expect(raw).toContain('16. 298.');
  });
});
