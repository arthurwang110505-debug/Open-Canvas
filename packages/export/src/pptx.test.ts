import { createBlankDocument, createPage, createRectElement, err, ok } from '@opencanvas/document';
import { describe, expect, it, vi } from 'vitest';

import { renderDocumentToPptx } from './pptx';
import type { ExportError } from './types';

/** A real 1×1 transparent PNG so the image pipeline has something valid to embed. */
const ONE_PIXEL_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function deck() {
  const document = createBlankDocument({ id: 'doc_pptx', name: 'Deck', width: 400, height: 200 });
  document.pages = [
    document.pages[0] ?? createPage({ id: 'page_1' }),
    createPage({ id: 'page_2', notes: 'Say hello to everyone' }),
  ];
  document.pages[0]?.elements.push(createRectElement({ id: 'r1' }));
  return document;
}

describe('renderDocumentToPptx', () => {
  it('builds a PowerPoint deck with one slide per page and notes on the notes pane', async () => {
    const rasterize = vi.fn(() => Promise.resolve(ok(ONE_PIXEL_PNG)));
    const result = await renderDocumentToPptx(deck(), { rasterize, scale: 2 });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const bytes = result.value;
    // A pptx file is a zip archive.
    expect(String.fromCharCode(...bytes.subarray(0, 2))).toBe('PK');
    const raw = new TextDecoder('latin1').decode(bytes);
    expect(raw).toContain('ppt/slides/slide1.xml');
    expect(raw).toContain('ppt/slides/slide2.xml');
    expect(raw).toContain('ppt/notesSlides/notesSlide2.xml');
    expect(rasterize).toHaveBeenCalledTimes(2);
    expect(rasterize).toHaveBeenCalledWith(expect.stringContaining('<svg'), { width: 400, height: 200 }, 2);
  });

  it('exports only the requested pages', async () => {
    const rasterize = vi.fn(() => Promise.resolve(ok(ONE_PIXEL_PNG)));
    const result = await renderDocumentToPptx(deck(), {
      rasterize,
      scale: 1,
      pageIds: ['page_2'],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const raw = new TextDecoder('latin1').decode(result.value);
    expect(raw).toContain('ppt/slides/slide1.xml');
    expect(raw).not.toContain('ppt/slides/slide2.xml');
    expect(rasterize).toHaveBeenCalledTimes(1);
  });

  it('reports a document without pages', async () => {
    const rasterize = vi.fn(() => Promise.resolve(ok(ONE_PIXEL_PNG)));
    const document = createBlankDocument({ id: 'doc_empty', name: 'Empty' });
    document.pages = [];
    const result = await renderDocumentToPptx(document, { rasterize });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('page-not-found');
  });

  it('forwards a rasterizer failure', async () => {
    const rasterize = vi.fn(() =>
      Promise.resolve(err<ExportError>({ code: 'raster-failed', message: 'no canvas here' })),
    );
    const result = await renderDocumentToPptx(deck(), { rasterize });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('raster-failed');
    expect(result.error.message).toBe('no canvas here');
  });
});
