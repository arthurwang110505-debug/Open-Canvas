import { createBlankDocument, type DesignDocument } from '@opencanvas/document';
import { TooltipProvider } from '@opencanvas/ui';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { EditorPage } from './EditorPage';
import { activateSidebarTab, openPropertiesPanel } from './testHelpers';
import { ELEMENT_DRAG_MIME, parseElementDragPayload } from './elements/drag';
import { ILLUSTRATION_ITEMS } from './elements/illustrations';

const fixedDate = new Date('2026-12-10T09:30:00.000Z');

function renderEditor(document?: DesignDocument) {
  const doc =
    document ??
    createBlankDocument({ id: 'doc_illus_editor', name: 'Illustrations', now: fixedDate });
  const user = userEvent.setup();
  render(
    <TooltipProvider>
      <EditorPage document={doc} />
    </TooltipProvider>,
  );
  return { user };
}

/** jsdom ships no `DataTransfer`; same tiny record shape as the other drag tests use. */
function fakeDataTransfer(initial: Record<string, string> = {}) {
  const entries = new Map(Object.entries(initial));
  return {
    get types() {
      return [...entries.keys()];
    },
    getData: (type: string) => entries.get(type) ?? '',
    setData: (type: string, value: string) => {
      entries.set(type, value);
    },
    dropEffect: 'none',
    effectAllowed: 'none',
    files: [] as File[],
  };
}

describe('elements panel — illustrations', () => {
  it('shows every illustration as a preview tile in the All view', async () => {
    const { user } = renderEditor();
    await activateSidebarTab(user, 'Elements');

    const region = screen.getByRole('region', { name: 'Illustrations' });
    const tiles = within(region).getAllByRole('button');
    expect(tiles).toHaveLength(ILLUSTRATION_ITEMS.length);
    expect(within(region).getByRole('button', { name: 'Mountain sunrise' })).toBeInTheDocument();
    // The tile previews the same spec the canvas builds from.
    expect(
      within(region).getByRole('button', { name: 'Rocket' }).querySelector('svg'),
    ).toBeTruthy();
  });

  it('shows only illustrations when the chip is active', async () => {
    const { user } = renderEditor();
    await activateSidebarTab(user, 'Elements');

    await user.click(screen.getByRole('button', { name: 'Illustrations' }));
    expect(screen.getByRole('region', { name: 'Illustrations' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Shapes' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Frames' })).not.toBeInTheDocument();
    expect(screen.queryByRole('listbox', { name: 'Photos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('listbox', { name: 'Icons' })).not.toBeInTheDocument();
  });

  it('inserts an illustration as a named group and undoes in one step', async () => {
    const { user } = renderEditor();
    await activateSidebarTab(user, 'Elements');

    await user.click(screen.getByRole('button', { name: 'Rainbow' }));
    const properties = openPropertiesPanel();
    expect(
      within(properties).getByRole('heading', { level: 2, name: 'Group' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled();

    await activateSidebarTab(user, 'Layers');
    expect(screen.getByText('Rainbow')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByText('Rainbow')).not.toBeInTheDocument();
  });

  it('filters illustrations with the shared search box', async () => {
    const { user } = renderEditor();
    await activateSidebarTab(user, 'Elements');
    const search = screen.getByRole('searchbox', { name: 'Search elements' });

    await user.type(search, 'rocket');
    const region = screen.getByRole('region', { name: 'Illustrations' });
    expect(within(region).getAllByRole('button')).toHaveLength(1);
    expect(within(region).getByRole('button', { name: 'Rocket' })).toBeInTheDocument();
    expect(within(region).queryByRole('button', { name: 'Coffee cup' })).not.toBeInTheDocument();
  });

  it('drags an illustration payload and drops it at the pointer', async () => {
    const { user } = renderEditor();
    await activateSidebarTab(user, 'Elements');
    const region = screen.getByRole('region', { name: 'Illustrations' });

    const transfer = fakeDataTransfer();
    fireEvent.dragStart(within(region).getByRole('button', { name: 'Sailboat' }), {
      dataTransfer: transfer,
    });
    expect(parseElementDragPayload(transfer.getData(ELEMENT_DRAG_MIME))).toEqual({
      kind: 'illustration',
      illustration: 'sailboat',
    });

    const stage = screen.getByTestId('canvas-stage');
    fireEvent.dragOver(stage, { dataTransfer: transfer, clientX: 2000, clientY: 2000 });
    expect(screen.getByTestId('element-drop-ghost')).toBeInTheDocument();

    fireEvent.drop(stage, { dataTransfer: transfer, clientX: 2000, clientY: 2000 });
    const properties = openPropertiesPanel();
    expect(
      within(properties).getByRole('heading', { level: 2, name: 'Group' }),
    ).toBeInTheDocument();
    // Dropped far past the corner, so it clamps onto the page rather than centring.
    expect(within(properties).getByLabelText('X')).toHaveValue('540');
    expect(screen.queryByTestId('element-drop-ghost')).not.toBeInTheDocument();
  });

  it('rejects illustration payloads the catalogue does not ship', () => {
    expect(parseElementDragPayload('{"kind":"illustration","illustration":"rocket"}')).toEqual({
      kind: 'illustration',
      illustration: 'rocket',
    });
    expect(parseElementDragPayload('{"kind":"illustration","illustration":"decal"}')).toBeNull();
    expect(parseElementDragPayload('{"kind":"illustration"}')).toBeNull();
  });
});
