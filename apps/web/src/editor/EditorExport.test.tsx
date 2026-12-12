import {
  createBlankDocument,
  createImageAsset,
  createImageElement,
  createIconElement,
  createPage,
  createRectElement,
  createTextElement,
  err,
  ok,
  type DesignDocument,
} from '@opencanvas/document';
import type { EmbeddedFontFace, ExportError } from '@opencanvas/export';
import { MemoryAssetBlobStore } from '@opencanvas/storage';
import { TooltipProvider } from '@opencanvas/ui';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { EditorPage } from './EditorPage';
import { activateSidebarTab, openPropertiesPanel } from './testHelpers';
import type { ExportServices } from './export/ExportServices';

const fixedDate = new Date('2026-05-06T07:08:09.000Z');

/** A real 1×1 transparent PNG so the PDF assembler receives something it can parse. */
const ONE_PIXEL_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** A real 1×1 JPEG so the JPG export path receives a JPEG data URL. */
const ONE_PIXEL_JPEG =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AvwH/2Q==';

/** Opens the Download dialog, picks a format, and confirms, like a user would. */
async function exportFormat(
  user: ReturnType<typeof userEvent.setup>,
  format: 'PNG' | 'SVG' | 'PDF',
) {
  await user.click(screen.getByRole('button', { name: 'Download' }));
  const dialog = await screen.findByRole('dialog', { name: 'Download design' });
  if (format !== 'PNG') {
    await user.click(within(dialog).getByRole('radio', { name: new RegExp(format) }));
  }
  await user.click(within(dialog).getByRole('button', { name: `Download ${format}` }));
}

/** One fake face is enough: the embedder has its own tests, exports only pass it through. */
const EMBEDDED_INTER: EmbeddedFontFace = {
  family: 'Inter',
  weight: '100 900',
  style: 'normal',
  data: 'QUFB',
};

interface Harness {
  user: ReturnType<typeof userEvent.setup>;
  downloads: { blob: Blob; filename: string }[];
  rasterize: ReturnType<typeof vi.fn>;
  resolveFontFaces: ReturnType<typeof vi.fn>;
}

function renderEditor(
  document: DesignDocument,
  options: {
    rasterizeResult?: 'ok' | 'failed';
    blobStore?: MemoryAssetBlobStore;
    fontFailure?: boolean;
  } = {},
): Harness {
  const downloads: { blob: Blob; filename: string }[] = [];
  const failure: ExportError = { code: 'raster-failed', message: 'No 2D context in this browser.' };
  const rasterize = vi.fn((_svg: string, _size: unknown, _scale: unknown, format?: string) =>
    Promise.resolve(
      options.rasterizeResult === 'failed'
        ? err(failure)
        : ok(format === 'jpeg' ? ONE_PIXEL_JPEG : ONE_PIXEL_PNG),
    ),
  );
  const resolveFontFaces = vi.fn(() =>
    options.fontFailure
      ? Promise.reject(new Error('The font "Inter" could not be embedded: HTTP 404'))
      : Promise.resolve([EMBEDDED_INTER]),
  );
  const services: Partial<ExportServices> = {
    rasterize,
    download: (blob, filename) => downloads.push({ blob, filename }),
    resolveFontFaces,
  };
  const user = userEvent.setup();
  render(
    <TooltipProvider>
      <EditorPage
        document={document}
        exportServices={services}
        assetServices={options.blobStore ? { blobStore: options.blobStore } : undefined}
      />
    </TooltipProvider>,
  );
  return { user, downloads, rasterize, resolveFontFaces };
}

function designWithRectangle(): DesignDocument {
  const document = createBlankDocument({ id: 'doc_export', name: 'Poster', now: fixedDate });
  document.pages[0]?.elements.push(
    createRectElement({ id: 'r1', x: 40, y: 50, width: 200, height: 100 }),
  );
  return document;
}

describe('exporting a design', () => {
  it('explains format, page scope, and output size before downloading', async () => {
    const { user } = renderEditor(designWithRectangle());

    await user.click(screen.getByRole('button', { name: 'Download' }));
    const dialog = await screen.findByRole('dialog', { name: 'Download design' });

    // PNG is the default: the current page at 2× of the 1080px design.
    expect(within(dialog).getByText('Poster.png')).toBeInTheDocument();
    expect(
      within(dialog).getByText('2160 × 2160 px · page 1 of 1 (current page only)'),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('radio', { name: /SVG/ }));
    expect(within(dialog).getByText(/vector · current page only/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('radio', { name: /PDF/ }));
    expect(within(dialog).getByRole('radio', { name: 'All pages (1)' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(dialog).getByText(/rendered at 2× · selectable text/)).toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: /Selectable text/ })).toBeChecked();
    expect(
      within(dialog).getByRole('checkbox', { name: /Print-ready/ }),
    ).not.toBeChecked();

    // Choosing a larger size updates the stated output dimensions immediately.
    await user.click(within(dialog).getByRole('radio', { name: /PNG/ }));
    await user.click(within(dialog).getByRole('radio', { name: /3×/ }));
    expect(
      within(dialog).getByText('3240 × 3240 px · page 1 of 1 (current page only)'),
    ).toBeInTheDocument();
  });

  it('rasterizes at the size chosen in the dialog', async () => {
    const { user, downloads, rasterize } = renderEditor(designWithRectangle());

    await user.click(screen.getByRole('button', { name: 'Download' }));
    const dialog = await screen.findByRole('dialog', { name: 'Download design' });
    await user.click(within(dialog).getByRole('radio', { name: /3×/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Download PNG' }));

    expect(rasterize).toHaveBeenCalledTimes(1);
    const [, , scale] = rasterize.mock.calls[0] as [
      string,
      { width: number; height: number },
      number,
    ];
    expect(scale).toBe(3);
    expect(downloads[0]?.filename).toBe('Poster.png');
    // Success closes the dialog again.
    expect(screen.queryByRole('dialog', { name: 'Download design' })).not.toBeInTheDocument();
  });

  it('can download a PDF with only the current page', async () => {
    const document = designWithRectangle();
    document.pages.push(createPage({ id: 'page_2' }));
    const { user, downloads, rasterize } = renderEditor(document);

    await user.click(screen.getByRole('button', { name: 'Download' }));
    const dialog = await screen.findByRole('dialog', { name: 'Download design' });
    await user.click(within(dialog).getByRole('radio', { name: /PDF/ }));
    await user.click(within(dialog).getByRole('radio', { name: 'Current page only' }));
    await user.click(within(dialog).getByRole('button', { name: 'Download PDF' }));

    expect(rasterize).toHaveBeenCalledTimes(1);
    expect(downloads[0]?.filename).toBe('Poster.pdf');
  });

  it('downloads an SVG rendered from the document model', async () => {
    const { user, downloads } = renderEditor(designWithRectangle());

    await exportFormat(user, 'SVG');

    const [download] = downloads;
    expect(download?.filename).toBe('Poster.svg');
    expect(download?.blob.type).toBe('image/svg+xml;charset=utf-8');
    const svg = await download?.blob.text();
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('viewBox="0 0 1080 1080"');
    expect(svg).toContain('<g transform="translate(40 50)">');
    expect(svg).toContain('<rect width="200" height="100"');
    expect(await screen.findByText('Poster.svg was downloaded.')).toBeInTheDocument();
  });

  it('rasterizes at 2× for PNG and hands over an image blob', async () => {
    const { user, downloads, rasterize } = renderEditor(designWithRectangle());

    await exportFormat(user, 'PNG');

    expect(rasterize).toHaveBeenCalledTimes(1);
    const [svg, size, scale] = rasterize.mock.calls[0] as [
      string,
      { width: number; height: number },
      number,
    ];
    expect(svg).toContain('<svg');
    expect(size).toEqual({ width: 1080, height: 1080 });
    expect(scale).toBe(2);

    const [download] = downloads;
    expect(download?.filename).toBe('Poster.png');
    expect(download?.blob.type).toBe('image/png');
    expect(download?.blob.size).toBeGreaterThan(0);
  });

  it('rasterizes a JPG at the chosen size and hands over a JPEG blob', async () => {
    const { user, downloads, rasterize } = renderEditor(designWithRectangle());

    await user.click(screen.getByRole('button', { name: 'Download' }));
    const dialog = await screen.findByRole('dialog', { name: 'Download design' });
    await user.click(within(dialog).getByRole('radio', { name: /JPG/ }));
    expect(within(dialog).getByText('Poster.jpg')).toBeInTheDocument();
    expect(
      within(dialog).getByText('2160 × 2160 px · page 1 of 1 (current page only)'),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Download JPG' }));

    expect(rasterize).toHaveBeenCalledTimes(1);
    const [, , scale, format] = rasterize.mock.calls[0] as [string, unknown, number, string];
    expect(scale).toBe(2);
    expect(format).toBe('jpeg');

    const [download] = downloads;
    expect(download?.filename).toBe('Poster.jpg');
    expect(download?.blob.type).toBe('image/jpeg');
    expect(download?.blob.size).toBeGreaterThan(0);
  });

  it('exports a transparent PNG without the page background', async () => {
    const { user, downloads, rasterize } = renderEditor(designWithRectangle());

    await user.click(screen.getByRole('button', { name: 'Download' }));
    const dialog = await screen.findByRole('dialog', { name: 'Download design' });
    await user.click(within(dialog).getByRole('checkbox', { name: /Transparent background/ }));
    expect(
      within(dialog).getByText(
        '2160 × 2160 px · page 1 of 1 (current page only) · transparent background',
      ),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Download PNG' }));

    expect(rasterize).toHaveBeenCalledTimes(1);
    const [svg, , , format] = rasterize.mock.calls[0] as [string, unknown, unknown, string];
    expect(format).toBe('png');
    // The page background rect is omitted, so the PNG carries no background color.
    expect(svg).not.toContain('<rect width="1080" height="1080"');

    const [download] = downloads;
    expect(download?.filename).toBe('Poster.png');
    expect(download?.blob.type).toBe('image/png');
  });

  it('assembles a PDF from the document pages', async () => {
    const { user, downloads, rasterize } = renderEditor(designWithRectangle());

    await exportFormat(user, 'PDF');

    const [download] = downloads;
    if (!download) throw new Error('expected a download');
    expect(download.filename).toBe('Poster.pdf');
    expect(download.blob.type).toBe('application/pdf');
    const bytes = new Uint8Array(await download.blob.arrayBuffer());
    expect(String.fromCharCode(...bytes.subarray(0, 5))).toBe('%PDF-');
    expect(rasterize).toHaveBeenCalledTimes(1);
  });

  it('reports a rasterizer failure instead of downloading a broken file', async () => {
    const { user, downloads } = renderEditor(designWithRectangle(), { rasterizeResult: 'failed' });

    await exportFormat(user, 'PNG');

    // The dialog stays open with the reason, so the user can retry or change format.
    const dialog = screen.getByRole('dialog', { name: 'Download design' });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('No 2D context in this browser.');
    expect(screen.getByText('Export failed')).toBeInTheDocument();
    expect(downloads).toEqual([]);
  });

  it('exports an icon as vector paths, not as an image', async () => {
    const document = createBlankDocument({ id: 'doc_icon', name: 'Badge', now: fixedDate });
    document.pages[0]?.elements.push(
      createIconElement({
        id: 'i1',
        x: 100,
        y: 100,
        iconId: 'heart',
        color: '#ef4444',
        width: 96,
        height: 96,
      }),
    );
    const { user, downloads } = renderEditor(document);

    await exportFormat(user, 'SVG');

    const svg = await downloads[0]?.blob.text();
    expect(svg).toContain('<g transform="scale(4 4)">');
    expect(svg).toContain('stroke="#ef4444"');
    expect(svg).not.toContain('<image');
  });

  it('embeds the fonts the page uses so the file keeps its typeface', async () => {
    const document = createBlankDocument({ id: 'doc_font', name: 'Menu', now: fixedDate });
    document.pages[0]?.elements.push(
      createTextElement({ id: 't1', x: 20, y: 20, text: 'Dinner', fontFamily: 'Playfair Display' }),
    );
    const { user, downloads, resolveFontFaces } = renderEditor(document);

    await exportFormat(user, 'SVG');

    expect(resolveFontFaces).toHaveBeenCalledWith([
      { family: 'Playfair Display', weight: 400, style: 'normal' },
    ]);
    const svg = await downloads[0]?.blob.text();
    expect(svg).toContain('<defs>');
    expect(svg).toContain('@font-face { font-family: &quot;Inter&quot;');
    expect(svg).toContain('data:font/woff2;base64,QUFB');
  });

  it('reports a font that cannot be embedded instead of exporting a fallback', async () => {
    const { user, downloads } = renderEditor(designWithRectangle(), { fontFailure: true });

    await exportFormat(user, 'SVG');

    // The reason shows in the dialog (and in the notification toast behind it).
    const dialog = screen.getByRole('dialog', { name: 'Download design' });
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'The font "Inter" could not be embedded: HTTP 404',
    );
    expect(downloads).toEqual([]);
  });

  it('embeds image assets from the blob store as data URLs', async () => {
    const document = createBlankDocument({ id: 'doc_image', name: 'Flyer', now: fixedDate });
    const asset = createImageAsset({
      id: 'asset_1',
      name: 'logo.png',
      mimeType: 'image/png',
      width: 4,
      height: 4,
      now: fixedDate,
    });
    document.assets[asset.id] = asset;
    document.pages[0]?.elements.push(
      createImageElement({ id: 'i1', assetId: asset.id, width: 100, height: 100 }),
    );
    const blobStore = new MemoryAssetBlobStore();
    await blobStore.put(asset.id, new Blob(['logo-bytes'], { type: 'image/png' }));

    const { user, downloads } = renderEditor(document, { blobStore });
    await exportFormat(user, 'SVG');

    const svg = await downloads[0]?.blob.text();
    expect(svg).toContain('preserveAspectRatio="xMidYMid slice"');
    expect(svg).toContain(`href="data:image/png;base64,${btoa('logo-bytes')}"`);
  });

  it('inlines a bundled photo so the export does not depend on the app path', async () => {
    const document = createBlankDocument({ id: 'doc_photo', name: 'Photo', now: fixedDate });
    const asset = createImageAsset({
      id: 'asset_photo',
      name: 'Alpine lake',
      mimeType: 'image/webp',
      width: 1408,
      height: 768,
      source: { type: 'bundled', photoId: 'alpine-lake' },
      now: fixedDate,
    });
    document.assets[asset.id] = asset;
    document.pages[0]?.elements.push(
      createImageElement({ id: 'i1', assetId: asset.id, width: 200, height: 109 }),
    );
    // The photo is served by the app, so the exporter has to fetch the file to inline it.
    const fetchMock = vi.fn(() =>
      Promise.resolve({
        ok: true,
        blob: () => Promise.resolve(new Blob(['photo-bytes'], { type: 'image/webp' })),
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    try {
      const { user, downloads } = renderEditor(document);
      await exportFormat(user, 'SVG');

      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('alpine-lake'));
      const svg = await downloads[0]?.blob.text();
      expect(svg).toContain(`href="data:image/webp;base64,${btoa('photo-bytes')}"`);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reports a photo this build does not include', async () => {
    const document = createBlankDocument({
      id: 'doc_photo_missing',
      name: 'Photo',
      now: fixedDate,
    });
    const asset = createImageAsset({
      id: 'asset_photo',
      name: 'Removed photo',
      mimeType: 'image/webp',
      width: 1408,
      height: 768,
      source: { type: 'bundled', photoId: 'gone-photo' },
      now: fixedDate,
    });
    document.assets[asset.id] = asset;
    document.pages[0]?.elements.push(createImageElement({ id: 'i1', assetId: asset.id }));

    const { user, downloads } = renderEditor(document);
    await exportFormat(user, 'SVG');

    const dialog = screen.getByRole('dialog', { name: 'Download design' });
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'The image "Removed photo" could not be embedded: the photo it uses is not part of this version of OpenCanvas',
    );
    expect(downloads).toEqual([]);
  });

  it('reports an image whose bytes are gone', async () => {
    const document = createBlankDocument({ id: 'doc_gone', name: 'Flyer', now: fixedDate });
    const asset = createImageAsset({
      id: 'asset_1',
      name: 'logo.png',
      mimeType: 'image/png',
      width: 4,
      height: 4,
      now: fixedDate,
    });
    document.assets[asset.id] = asset;
    document.pages[0]?.elements.push(createImageElement({ id: 'i1', assetId: asset.id }));

    const { user, downloads } = renderEditor(document, { blobStore: new MemoryAssetBlobStore() });
    await exportFormat(user, 'SVG');

    const dialog = screen.getByRole('dialog', { name: 'Download design' });
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'The image "logo.png" could not be embedded: its image data',
    );
    expect(screen.getByText('Export failed')).toBeInTheDocument();
    expect(downloads).toEqual([]);
  });

  it('exports what is on the canvas, including elements added in this session', async () => {
    const document = createBlankDocument({ id: 'doc_live', name: 'Live', now: fixedDate });
    const { user, downloads } = renderEditor(document);

    await activateSidebarTab(user, 'Elements');
    await user.click(screen.getByRole('button', { name: 'Rectangle' }));
    const properties = openPropertiesPanel();
    expect(within(properties).getByRole('heading', { name: 'Rectangle' })).toBeInTheDocument();

    await exportFormat(user, 'SVG');
    const svg = await downloads[0]?.blob.text();
    expect(svg).toContain('<rect width="324" height="324"');
  });

  it('sanitizes the design name for the file system', async () => {
    const document = createBlankDocument({
      id: 'doc_name',
      name: 'Poster: spring/summer?',
      now: fixedDate,
    });
    const { user, downloads } = renderEditor(document);

    await exportFormat(user, 'SVG');
    expect(downloads[0]?.filename).toBe('Poster spring summer.svg');
  });
});
