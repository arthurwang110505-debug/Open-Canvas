import type { ImageSourceLoader } from '@opencanvas/canvas-fabric';
import { createBlankDocument } from '@opencanvas/document';
import type { ImageDecoder } from '@opencanvas/storage';
import { TooltipProvider } from '@opencanvas/ui';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { EditorPage } from './EditorPage';
import { activateSidebarTab, openPagePropertiesPanel, openPropertiesPanel } from './testHelpers';

const fixedDate = new Date('2026-12-12T09:30:00.000Z');
const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48];

function pngFile(name = 'photo.png'): File {
  const data = new Uint8Array(256);
  data.set(PNG_HEADER);
  return new File([data], name, { type: 'image/png' });
}

function bitmap(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function renderEditor(options: { withImage?: boolean } = {}) {
  const document = createBlankDocument({ id: 'doc_v13', name: 'V13', now: fixedDate });
  const decode: ImageDecoder = () => Promise.resolve({ width: 1600, height: 900 });
  const loadImage: ImageSourceLoader = () => Promise.resolve(bitmap(1600, 900));
  const user = userEvent.setup();
  render(
    <TooltipProvider>
      <EditorPage
        document={document}
        assetServices={options.withImage ? { decode, loadImage } : undefined}
      />
    </TooltipProvider>,
  );
  return { user };
}

describe('image filter presets (schema v13)', () => {
  it('applies a one-click preset and shows the active look', async () => {
    const { user } = renderEditor({ withImage: true });
    await activateSidebarTab(user, 'Uploads');
    await user.upload(screen.getByLabelText('Upload images'), pngFile());
    await screen.findByRole('list', { name: 'Uploaded images' });

    let properties = openPropertiesPanel();
    const bwPreset = within(properties).getByRole('button', { name: 'B&W' });
    expect(bwPreset).toHaveAttribute('aria-pressed', 'false');

    await user.click(bwPreset);
    properties = openPropertiesPanel();
    expect(within(properties).getByRole('button', { name: 'B&W' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(properties).getByLabelText('Grayscale')).toHaveValue('100');

    // A preset click is one undo step back to the untouched photo.
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    properties = openPropertiesPanel();
    expect(within(properties).getByLabelText('Grayscale')).toHaveValue('0');
    expect(within(properties).getByRole('button', { name: 'B&W' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('auto-enhance brightens without touching unrelated sliders', async () => {
    const { user } = renderEditor({ withImage: true });
    await activateSidebarTab(user, 'Uploads');
    await user.upload(screen.getByLabelText('Upload images'), pngFile());
    await screen.findByRole('list', { name: 'Uploaded images' });

    let properties = openPropertiesPanel();
    await user.click(within(properties).getByRole('button', { name: /Auto-enhance/ }));
    properties = openPropertiesPanel();
    expect(within(properties).getByLabelText('Brightness')).toHaveValue('106');
    expect(within(properties).getByLabelText('Contrast')).toHaveValue('108');
    expect(within(properties).getByLabelText('Saturation')).toHaveValue('112');
    expect(within(properties).getByLabelText('Hue rotate')).toHaveValue('0');
    // Enhanced counts as modified, so the reset shortcut is offered.
    expect(within(properties).getByRole('button', { name: 'Reset filters' })).toBeInTheDocument();
  });
});

describe('gradient text (schema v13)', () => {
  it('turns gradient text on and off with one undo step each', async () => {
    const { user } = renderEditor();
    await activateSidebarTab(user, 'Text');
    await user.click(screen.getByRole('button', { name: 'Add a heading' }));

    let properties = openPropertiesPanel();
    expect(within(properties).getByRole('checkbox', { name: /Gradient text/ })).not.toBeChecked();
    expect(
      within(properties).queryByRole('group', { name: 'Gradient presets' }),
    ).not.toBeInTheDocument();

    await user.click(within(properties).getByRole('checkbox', { name: /Gradient text/ }));
    properties = openPropertiesPanel();
    expect(within(properties).getByRole('checkbox', { name: /Gradient text/ })).toBeChecked();
    expect(within(properties).getByRole('group', { name: 'Gradient presets' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    properties = openPropertiesPanel();
    expect(within(properties).getByRole('checkbox', { name: /Gradient text/ })).not.toBeChecked();
  });
});

describe('text effect presets (schema v13)', () => {
  it('Lift fills the shadow controls', async () => {
    const { user } = renderEditor();
    await activateSidebarTab(user, 'Text');
    await user.click(screen.getByRole('button', { name: 'Add a heading' }));

    let properties = openPropertiesPanel();
    expect(within(properties).getByRole('checkbox', { name: 'Shadow' })).not.toBeChecked();
    await user.click(within(properties).getByRole('button', { name: 'Lift' }));
    properties = openPropertiesPanel();
    expect(within(properties).getByRole('checkbox', { name: 'Shadow' })).toBeChecked();
    expect(within(properties).getByLabelText('Blur')).toHaveValue('10');
  });
});

describe('element links (schema v13)', () => {
  it('stores a validated link and removes it again', async () => {
    const { user } = renderEditor();
    await activateSidebarTab(user, 'Text');
    await user.click(screen.getByRole('button', { name: 'Add a heading' }));

    let properties = openPropertiesPanel();
    const input = within(properties).getByLabelText(/Opens on click/);
    await user.type(input, 'https://example.com');
    await user.keyboard('{Enter}');
    properties = openPropertiesPanel();
    expect(within(properties).getByRole('button', { name: 'Remove' })).toBeInTheDocument();

    await user.click(within(properties).getByRole('button', { name: 'Remove' }));
    properties = openPropertiesPanel();
    expect(within(properties).queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
    expect(within(properties).getByLabelText(/Opens on click/)).toHaveValue('');
  });

  it('rejects non-http links with an inline error', async () => {
    const { user } = renderEditor();
    await activateSidebarTab(user, 'Text');
    await user.click(screen.getByRole('button', { name: 'Add a heading' }));

    const properties = openPropertiesPanel();
    const input = within(properties).getByLabelText(/Opens on click/);
    await user.type(input, 'javascript:alert(1)');
    await user.keyboard('{Enter}');
    expect(await within(properties).findByRole('alert')).toHaveTextContent(/http/);
  });
});

describe('page notes and playback (schema v13)', () => {
  it('stores speaker notes through the page command', async () => {
    const { user } = renderEditor();
    const page = openPagePropertiesPanel();
    const notes = within(page).getByLabelText('Notes for this page');
    await user.type(notes, 'Say hello to everyone');
    await user.tab();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    const afterUndo = openPagePropertiesPanel();
    expect(within(afterUndo).getByLabelText('Notes for this page')).toHaveValue('');
  });

  it('sets a page duration and transition for autoplay and video', async () => {
    const { user } = renderEditor();
    let page = openPagePropertiesPanel();
    await user.clear(within(page).getByLabelText('On screen for'));
    await user.type(within(page).getByLabelText('On screen for'), '8');
    await user.tab();
    await user.selectOptions(within(page).getByLabelText('Transition'), 'slide');
    page = openPagePropertiesPanel();
    expect(within(page).getByLabelText('On screen for')).toHaveValue('8');
    expect(within(page).getByLabelText('Transition')).toHaveValue('slide');

    // One undo restores the previous playback settings.
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    page = openPagePropertiesPanel();
    expect(within(page).getByLabelText('Transition')).toHaveValue('fade');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    page = openPagePropertiesPanel();
    expect(within(page).getByLabelText('On screen for')).toHaveValue('5');
    expect(
      within(page).queryByRole('button', { name: 'Back to automatic timing' }),
    ).not.toBeInTheDocument();
  });
});
