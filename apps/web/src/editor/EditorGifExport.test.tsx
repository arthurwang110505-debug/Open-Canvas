import {
  createBlankDocument,
  createPage,
  createRectElement,
  ok,
  type DesignDocument,
} from '@opencanvas/document';
import type { VideoFrameRecorder, VideoRecordingSpec } from '@opencanvas/export';
import { TooltipProvider } from '@opencanvas/ui';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { EditorPage } from './EditorPage';
import type { ExportServices } from './export/ExportServices';

const fixedDate = new Date('2026-05-06T07:08:09.000Z');

const ONE_PIXEL_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** The design the tests encode: one rectangle with a one second entrance. */
function animatedDesign(pages = 1): DesignDocument {
  const document = createBlankDocument({ id: 'doc_gif', name: 'Promo', now: fixedDate });
  document.pages[0]?.elements.push({
    ...createRectElement({ id: 'r1', x: 40, y: 50, width: 200, height: 100 }),
    animation: { type: 'rise', duration: 1, delay: 0 },
  });
  for (let index = 1; index < pages; index += 1) {
    document.pages.push(createPage({ id: `page_${String(index + 1)}` }));
  }
  return document;
}

interface Harness {
  user: ReturnType<typeof userEvent.setup>;
  downloads: { blob: Blob; filename: string }[];
  frames: string[];
  specs: VideoRecordingSpec[];
  rasterize: ReturnType<typeof vi.fn>;
}

/**
 * jsdom has no canvas, so the GIF encoder is replaced by a fake that records what it was
 * given. Everything above it — planning, frame rendering, rasterizing, naming, downloading —
 * is the real code path, shared with video export.
 */
function renderEditor(document: DesignDocument): Harness {
  const downloads: { blob: Blob; filename: string }[] = [];
  const frames: string[] = [];
  const specs: VideoRecordingSpec[] = [];
  const rasterize = vi.fn(() => Promise.resolve(ok(ONE_PIXEL_PNG)));

  const createGifRecorder = (spec: VideoRecordingSpec): VideoFrameRecorder => {
    specs.push(spec);
    return {
      addFrame: (dataUrl) => {
        frames.push(dataUrl);
      },
      finish: () =>
        Promise.resolve({
          blob: new Blob(['fake-gif'], { type: 'image/gif' }),
          mimeType: 'image/gif',
          extension: 'gif' as const,
        }),
      cancel: () => undefined,
    };
  };

  const services: Partial<ExportServices> = {
    rasterize,
    download: (blob, filename) => downloads.push({ blob, filename }),
    resolveFontFaces: () => Promise.resolve([]),
    createGifRecorder,
  };

  const user = userEvent.setup();
  render(
    <TooltipProvider>
      <EditorPage document={document} exportServices={services} />
    </TooltipProvider>,
  );
  return { user, downloads, frames, specs, rasterize };
}

/** The dialog's live region: what it promises the download will be. */
function summaryOf(dialog: HTMLElement): HTMLElement {
  const node = dialog.querySelector('[aria-live="polite"]');
  if (!(node instanceof HTMLElement)) throw new Error('the dialog has no summary');
  return node;
}

async function openGifFormat(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Download' }));
  const dialog = await screen.findByRole('dialog', { name: 'Download design' });
  await user.click(within(dialog).getByRole('radio', { name: /GIF/ }));
  return dialog;
}

describe('exporting the animations as a GIF', () => {
  it('states the capped frame size, rate, length, and page count before encoding', async () => {
    const { user } = renderEditor(animatedDesign());
    const dialog = await openGifFormat(user);

    expect(within(dialog).getByText('Promo.gif')).toBeInTheDocument();
    // The default 1080 × 1080 design is capped to GIF_LONG_EDGE on its long edge.
    expect(summaryOf(dialog).textContent).toContain('640 × 640 px');
    expect(summaryOf(dialog).textContent).toContain('15 fps');
    expect(summaryOf(dialog).textContent).toContain('page');
  });

  it('offers GIF frame rates, not the video rates', async () => {
    const { user } = renderEditor(animatedDesign());
    const dialog = await openGifFormat(user);

    expect(within(dialog).getByRole('radio', { name: '10 frames per second' })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: '15 frames per second' })).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('radio', { name: '30 frames per second' }),
    ).not.toBeInTheDocument();
    // Quality tiers are a video concept; GIF's cap is fixed, so no quality group appears.
    expect(within(dialog).queryByRole('radio', { name: /Standard — / })).not.toBeInTheDocument();
  });

  it('records at the chosen rate and hands the file over as .gif', async () => {
    const { user, downloads, frames, specs, rasterize } = renderEditor(animatedDesign());
    const dialog = await openGifFormat(user);
    await user.click(within(dialog).getByRole('radio', { name: '10 frames per second' }));
    await user.click(within(dialog).getByRole('button', { name: 'Download GIF' }));

    expect(rasterize).toHaveBeenCalled();
    expect(frames.length).toBeGreaterThan(0);
    expect(specs[0]?.fps).toBe(10);
    expect(specs[0]?.width).toBe(640);
    expect(downloads).toHaveLength(1);
    expect(downloads[0]?.filename).toBe('Promo.gif');
    expect(downloads[0]?.blob.type).toBe('image/gif');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('says so when nothing is animated instead of promising motion', async () => {
    const document = createBlankDocument({ id: 'doc_still', name: 'Still', now: fixedDate });
    document.pages[0]?.elements.push(
      createRectElement({ id: 'r1', x: 10, y: 20, width: 100, height: 50 }),
    );
    const { user } = renderEditor(document);
    const dialog = await openGifFormat(user);

    expect(within(dialog).getByText(/holds the design still/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Add an entrance under Animate/)).toBeInTheDocument();
  });

  it('lists the pages the GIF will play', async () => {
    const { user } = renderEditor(animatedDesign(3));
    const dialog = await openGifFormat(user);

    expect(within(dialog).getByRole('radio', { name: 'All pages (3)' })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Current page only' })).toBeInTheDocument();
  });
});
