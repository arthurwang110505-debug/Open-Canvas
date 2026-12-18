import { createBlankDocument, createRectElement } from '@opencanvas/document';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CloudSyncContext } from '../cloud/CloudSyncContext';
import type { PublicShareDraft, PublicShareMeta, PublicShareStore } from './publish';
import { ShareDialog } from './ShareDialog';

const fixedDate = new Date('2026-05-06T07:08:09.000Z');

function design() {
  const document = createBlankDocument({ id: 'doc_share', name: 'Share me', now: fixedDate });
  document.pages[0]?.elements.push(createRectElement({ id: 'r1' }));
  return document;
}

function renderDialog(onPresent = vi.fn()) {
  const onClose = vi.fn();
  const user = userEvent.setup();
  render(<ShareDialog document={design()} onClose={onClose} onPresent={onPresent} />);
  return { user, onPresent, onClose };
}

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('ShareDialog', () => {
  it('describes a view link as local to this browser instead of promising public access', () => {
    renderDialog();
    expect(screen.queryByText(/Anyone with the link/i)).not.toBeInTheDocument();
    expect(screen.getByText(/stored in this browser/i)).toBeInTheDocument();
    expect(screen.getByText(/View links do not travel between devices/i)).toBeInTheDocument();
    expect(screen.getByText(/Download/)).toBeInTheDocument();
  });

  it('creates a real view link and stores it for the share viewer', async () => {
    const { user } = renderDialog();

    await user.click(screen.getByRole('button', { name: 'Create view link' }));

    const input = await screen.findByLabelText('Share link');
    const url = (input as HTMLInputElement).value;
    expect(url).toContain('#/share/shr_');
    expect(screen.getByText(/works in this browser and its tabs/i)).toBeInTheDocument();
    const shareId = url.split('#/share/')[1];
    expect(shareId).toBeTruthy();
    const stored = window.localStorage.getItem(`opencanvas:share:${shareId}`);
    expect(stored).toContain('"schemaVersion"');
  });

  it('reports storage failure instead of offering a link that cannot open', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage is full', 'QuotaExceededError');
    });
    const { user } = renderDialog();

    await user.click(screen.getByRole('button', { name: 'Create view link' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /could not save a view link.*download or export/i,
    );
    expect(screen.queryByLabelText('Share link')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create view link' })).toBeEnabled();
  });

  it('leaves presenting to the editor', async () => {
    const { user, onPresent } = renderDialog();
    await user.click(screen.getByRole('button', { name: /Present fullscreen/i }));
    expect(onPresent).toHaveBeenCalledTimes(1);
  });
});

function fakeShares() {
  const metas = new Map<string, PublicShareMeta>();
  const store: PublicShareStore = {
    getMeta: (shareId) => Promise.resolve(metas.get(shareId) ?? null),
    getDocument: () => Promise.resolve(null),
    listOwned: () => Promise.resolve([...metas.values()]),
    put: (draft: PublicShareDraft) => {
      metas.set(draft.shareId, { ...draft, ownerUid: 'u1' });
      return Promise.resolve();
    },
    remove: (shareId) => {
      metas.delete(shareId);
      return Promise.resolve();
    },
    listAssetIds: () => Promise.resolve([]),
    putAsset: () => Promise.resolve(),
    getAsset: () => Promise.resolve(undefined),
    hasAsset: () => Promise.resolve(false),
  };
  return { store, metas };
}

describe('published view links', () => {
  it('asks the reader to sign in instead of promising a public link', () => {
    renderDialog();
    expect(screen.getByText(/Sign in to publish a view link/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish view link' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Anyone with the link/i)).not.toBeInTheDocument();
  });

  it('publishes, shows the public link, and unpublishes it', async () => {
    const { store, metas } = fakeShares();
    const user = userEvent.setup();
    render(
      <CloudSyncContext.Provider
        value={{ phase: 'signed-in', account: 'you@example.com', sync: {} as never, shares: store }}
      >
        <ShareDialog document={design()} onClose={vi.fn()} onPresent={vi.fn()} />
      </CloudSyncContext.Provider>,
    );

    await user.click(screen.getByRole('button', { name: 'Publish view link' }));
    await screen.findByLabelText('Published share link');
    expect(screen.getByDisplayValue(/#\/share\/shr_/)).toBeInTheDocument();
    expect(screen.getByText(/Anyone with the link can open it/i)).toBeInTheDocument();
    expect(metas.size).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Unpublish' }));
    await screen.findByRole('button', { name: 'Publish view link' });
    expect(metas.size).toBe(0);
    expect(screen.queryByLabelText('Published share link')).not.toBeInTheDocument();
  });

  it('reuses a design that is already published on the account', async () => {
    const { store, metas } = fakeShares();
    metas.set('shr_existing', {
      shareId: 'shr_existing',
      ownerUid: 'u1',
      projectId: 'doc_share',
      name: 'Share me',
      updatedAt: '2026-05-06T07:08:09.000Z',
      publishedAt: '2026-05-06T07:08:09.000Z',
      mirroredAt: '2026-05-06T07:08:09.000Z',
    });
    render(
      <CloudSyncContext.Provider
        value={{ phase: 'signed-in', account: 'you@example.com', sync: {} as never, shares: store }}
      >
        <ShareDialog document={design()} onClose={vi.fn()} onPresent={vi.fn()} />
      </CloudSyncContext.Provider>,
    );
    await screen.findByLabelText('Published share link');
    expect(screen.getByDisplayValue(/#\/share\/shr_existing/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeInTheDocument();
  });
});
