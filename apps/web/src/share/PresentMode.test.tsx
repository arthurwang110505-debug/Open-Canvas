import {
  createBlankDocument,
  createPage,
  createRectElement,
  solidFill,
  type DesignDocument,
  type PageTransition,
} from '@opencanvas/document';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PresentMode } from './PresentMode';

function twoPageDocument(): DesignDocument {
  const document = createBlankDocument({ id: 'doc_present', name: 'Deck' });
  document.pages[0]?.elements.push(
    createRectElement({ id: 'a', width: 200, height: 200, fill: solidFill('#ff0000') }),
  );
  const second = createPage({ id: 'page_2' });
  second.elements.push(
    createRectElement({ id: 'b', width: 200, height: 200, fill: solidFill('#0000ff') }),
  );
  document.pages.push(second);
  return document;
}

describe('present mode', () => {
  it('animates page changes with the page transition from the document', async () => {
    const doc = twoPageDocument();
    doc.pages[0]!.transition = 'slide';
    doc.pages[1]!.transition = 'slide';
    const user = userEvent.setup();
    const { container } = render(<PresentMode document={doc} onClose={vi.fn()} />);

    expect(await screen.findByText('Deck — 1 / 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('Deck — 2 / 2')).toBeInTheDocument();
    expect(container.querySelector('[class*="animate-present-next"]')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(await screen.findByText('Deck — 1 / 2')).toBeInTheDocument();
    expect(container.querySelector('[class*="animate-present-prev"]')).not.toBeNull();
  });

  it('can turn transitions off per page', async () => {
    const doc = twoPageDocument();
    doc.pages[0]!.transition = 'none';
    doc.pages[1]!.transition = 'none';
    const user = userEvent.setup();
    const { container } = render(<PresentMode document={doc} onClose={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('Deck — 2 / 2')).toBeInTheDocument();
    expect(container.querySelector('[class*="animate-present-"]')).toBeNull();
  });

  it('edits the displayed page transition in the editor context only', async () => {
    const doc = twoPageDocument();
    const firstPageId = doc.pages[0]!.id;
    const onSetTransition = vi.fn(
      (_pageId: string, _transition: PageTransition | null) => undefined,
    );
    const user = userEvent.setup();
    render(<PresentMode document={doc} onClose={vi.fn()} onSetTransition={onSetTransition} />);

    await screen.findByText('Deck — 1 / 2');
    await user.click(screen.getByRole('radio', { name: 'Slide' }));
    expect(onSetTransition).toHaveBeenCalledWith(firstPageId, 'slide');
  });

  it('hides the transition picker in the read-only share viewer', () => {
    render(<PresentMode document={twoPageDocument()} onClose={vi.fn()} />);
    expect(screen.queryByRole('radio', { name: 'Slide' })).not.toBeInTheDocument();
  });

  it('shows speaker notes to the presenter', async () => {
    const doc = twoPageDocument();
    doc.pages[0]!.notes = 'Introduce the roadmap';
    const user = userEvent.setup();
    render(<PresentMode document={doc} onClose={vi.fn()} />);

    expect(screen.queryByText('Introduce the roadmap')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Notes' }));
    expect(await screen.findByText('Introduce the roadmap')).toBeInTheDocument();
    expect(screen.getByText(/visible to you only/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('No notes on this page.')).toBeInTheDocument();
  });

  it('toggles the talk timer', async () => {
    const user = userEvent.setup();
    render(<PresentMode document={twoPageDocument()} onClose={vi.fn()} />);
    await screen.findByText('Deck — 1 / 2');
    expect(screen.queryByText('0:00')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Timer' }));
    expect(await screen.findByText('0:00')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Timer' }));
    expect(screen.queryByText(/0:0/)).not.toBeInTheDocument();
  });

  it('autoplay advances pages using the page duration', async () => {
    const doc = twoPageDocument();
    doc.pages[0]!.duration = 0.5;
    doc.pages[1]!.duration = 0.5;
    const user = userEvent.setup();
    render(<PresentMode document={doc} onClose={vi.fn()} />);

    await screen.findByText('Deck — 1 / 2');
    await user.click(screen.getByRole('button', { name: 'Play' }));
    expect(await screen.findByText('Deck — 2 / 2', undefined, { timeout: 3000 })).toBeInTheDocument();
    // The last page stops playback instead of looping.
    await waitFor(
      () => expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument(),
      { timeout: 3000 },
    );
  });
});
