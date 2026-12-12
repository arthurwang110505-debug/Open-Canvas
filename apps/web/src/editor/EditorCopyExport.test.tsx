import {
  createBlankDocument,
  createRectElement,
  ok,
  type DesignDocument,
} from '@opencanvas/document';
import { TooltipProvider } from '@opencanvas/ui';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EditorPage } from './EditorPage';
import type { ExportServices } from './export/ExportServices';

const fixedDate = new Date('2026-05-06T07:08:09.000Z');

const ONE_PIXEL_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function designWithRectangle(): DesignDocument {
  const document = createBlankDocument({ id: 'doc_copy', name: 'Poster', now: fixedDate });
  document.pages[0]?.elements.push(
    createRectElement({ id: 'r1', x: 40, y: 50, width: 200, height: 100 }),
  );
  return document;
}

interface ClipboardState {
  writes: Record<string, Blob>[];
  writeTexts: string[];
}

let clipboard: ClipboardState;

/**
 * Stubs the async clipboard API. jsdom has neither `navigator.clipboard` nor
 * `ClipboardItem`, so both are installed per test — including the absent/broken shapes the
 * helpers must report honestly.
 *
 * Must be called **after** `userEvent.setup()` (i.e. after `renderEditor`): user-event
 * installs its own clipboard stub at setup time, and it would answer `write` calls before
 * ours exists.
 */
function stubClipboard(
  options: {
    noImageSupport?: boolean;
    rejectWrites?: boolean;
    textOnly?: boolean;
  } = {},
): ClipboardState {
  clipboard = { writes: [], writeTexts: [] };
  if (!options.noImageSupport) {
    vi.stubGlobal(
      'ClipboardItem',
      class FakeClipboardItem {
        readonly items: Record<string, Blob>;
        constructor(items: Record<string, Blob>) {
          this.items = items;
        }
      },
    );
  } else {
    vi.stubGlobal('ClipboardItem', undefined);
  }
  const value: Record<string, unknown> = {
    write: vi.fn((items: { items: Record<string, Blob> }[]) =>
      options.rejectWrites === true
        ? Promise.reject(new Error('Document is not focused.'))
        : Promise.resolve(clipboard.writes.push(items[0]?.items ?? {})),
    ),
    writeText: vi.fn((text: string) =>
      options.rejectWrites === true
        ? Promise.reject(new Error('Document is not focused.'))
        : Promise.resolve(clipboard.writeTexts.push(text)),
    ),
  };
  if (options.textOnly === true) delete value['write'];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value });
  return clipboard;
}

function renderEditor(): {
  user: ReturnType<typeof userEvent.setup>;
  rasterize: ReturnType<typeof vi.fn>;
} {
  const rasterize = vi.fn((_svg: string, _size: unknown, _scale: unknown) =>
    Promise.resolve(ok(ONE_PIXEL_PNG)),
  );
  const services: Partial<ExportServices> = {
    rasterize,
    download: () => undefined,
    resolveFontFaces: () => Promise.resolve([]),
  };
  const user = userEvent.setup();
  render(
    <TooltipProvider>
      <EditorPage document={designWithRectangle()} exportServices={services} />
    </TooltipProvider>,
  );
  return { user, rasterize };
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Download' }));
  return screen.findByRole('dialog', { name: 'Download design' });
}

afterEach(() => {
  vi.unstubAllGlobals();
  // Remove the per-test own property so the next stub starts clean.
  delete (navigator as { clipboard?: unknown }).clipboard;
});

describe('copying a design to the clipboard', () => {
  it('puts a PNG on the clipboard as an image, ready to paste', async () => {
    const { user } = renderEditor();
    stubClipboard();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', { name: 'Copy PNG' }));

    expect(clipboard.writes).toHaveLength(1);
    const image = clipboard.writes[0]?.['image/png'];
    expect(image).toBeInstanceOf(Blob);
    expect(image?.type).toBe('image/png');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('copies a PNG at the size shown in the dialog, not a hidden fixed one', async () => {
    const { user, rasterize } = renderEditor();
    stubClipboard();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('radio', { name: '1× — standard' }));
    await user.click(within(dialog).getByRole('button', { name: 'Copy PNG' }));

    expect(rasterize).toHaveBeenCalledTimes(1);
    const [, , scale] = rasterize.mock.calls[0] as [string, unknown, number];
    expect(scale).toBe(1);
    expect(clipboard.writes).toHaveLength(1);
  });

  it('puts SVG markup on the clipboard as text for design tools to parse', async () => {
    const { user } = renderEditor();
    stubClipboard();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('radio', { name: /SVG/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Copy SVG' }));

    expect(clipboard.writes).toHaveLength(1);
    const text = clipboard.writes[0]?.['text/plain'];
    expect(text).toBeInstanceOf(Blob);
    expect(await text?.text()).toContain('<svg');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('falls back to writeText where the richer clipboard write does not exist', async () => {
    const { user } = renderEditor();
    stubClipboard({ textOnly: true });
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('radio', { name: /SVG/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Copy SVG' }));

    expect(clipboard.writeTexts).toHaveLength(1);
    expect(clipboard.writeTexts[0]).toContain('<svg');
  });

  it('says plainly when the browser cannot copy images, before rendering anything', async () => {
    const { user, rasterize } = renderEditor();
    stubClipboard({ noImageSupport: true });
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', { name: 'Copy PNG' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'This browser cannot copy images to the clipboard. Use Download instead.',
    );
    expect(rasterize).not.toHaveBeenCalled();
    expect(clipboard.writes).toHaveLength(0);
  });

  it('surfaces a refused write instead of pretending the copy worked', async () => {
    const { user } = renderEditor();
    stubClipboard({ rejectWrites: true });
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', { name: 'Copy PNG' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /refused to copy the image.*[Uu]se Download instead/,
    );
    // The dialog stays open so the message is read in place and Download remains one click away.
    expect(screen.getByRole('dialog', { name: 'Download design' })).toBeInTheDocument();
  });
});
