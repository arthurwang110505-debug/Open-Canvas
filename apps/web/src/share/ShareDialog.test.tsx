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

function renderDialog() {
  const onClose = vi.fn();
  const user = userEvent.setup();
  render(<ShareDialog document={design()} onClose={onClose} />);
  return { user, onClose };
}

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

function renderSignedIn(store: PublicShareStore) {
  const user = userEvent.setup();
  render(
    <CloudSyncContext.Provider
      value={{ phase: 'signed-in', account: 'you@example.com', sync: {} as never, shares: store }}
    >
      <ShareDialog document={design()} onClose={vi.fn()} />
    </CloudSyncContext.Provider>,
  );
  return { user };
}

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('ShareDialog', () => {
  it('asks the reader to sign in instead of promising a public link', () => {
    renderDialog();
    expect(screen.queryByText(/Anyone with the link/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Sign in to create a share link that works anywhere/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    // Files are a separate, honest path — the dialog points there in one line.
    expect(screen.getByText(/Files open anywhere/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create a temporary link for this browser/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create share link' })).not.toBeInTheDocument();
  });

  it('creates a temporary link labelled as browser-only', async () => {
    const { user } = renderDialog();
    await user.click(screen.getByRole('button', { name: /Create a temporary link for this browser/i }));
    await screen.findByLabelText('Temporary share link');
    expect(screen.getByDisplayValue(/#\/share\/shr_/)).toBeInTheDocument();
    expect(screen.getByText(/Works only in this browser/i)).toBeInTheDocument();
    expect(screen.getByText(/Sign in for a link that travels/i)).toBeInTheDocument();
  });

  it('keeps the unconfigured state honest about why links are local', () => {
    render(
      <CloudSyncContext.Provider
        value={{ phase: 'unconfigured', account: null, sync: {} as never, shares: null }}
      >
        <ShareDialog document={design()} onClose={vi.fn()} />
      </CloudSyncContext.Provider>,
    );
    expect(
      screen.getByText(/need cloud sync, which is not configured for this deployment/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Anyone with the link/i)).not.toBeInTheDocument();
  });

  it('publishes one link that works anywhere, and unpublishes it', async () => {
    const { store, metas } = fakeShares();
    const { user } = renderSignedIn(store);

    expect(screen.getByText(/Viewers see your latest saved changes automatically/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create share link' }));
    await screen.findByLabelText('Published share link');
    expect(screen.getByDisplayValue(/#\/share\/shr_/)).toBeInTheDocument();
    expect(screen.getByText(/Anyone with the link can open it/i)).toBeInTheDocument();
    expect(metas.size).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Unpublish' }));
    await screen.findByRole('button', { name: 'Create share link' });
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
    renderSignedIn(store);
    await screen.findByLabelText('Published share link');
    expect(screen.getByDisplayValue(/#\/share\/shr_existing/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeInTheDocument();
  });
});
