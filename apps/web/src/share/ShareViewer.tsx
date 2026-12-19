import { useEffect, useMemo, useState } from 'react';
import { renderPageToSvg } from '@opencanvas/export';
import type { DesignDocument, ImageAsset } from '@opencanvas/document';
import type { AssetBlobStore } from '@opencanvas/storage';
import { Button } from '@opencanvas/ui';
import { ChevronLeft, ChevronRight, MonitorPlay } from 'lucide-react';
import { resolveAssetHref } from '../editor/assets/assetHref';
import { navigate } from '../router';
import { loadSharedDocument } from './cloud';
import { loadShareForViewer, publicAssetReader } from './publish';
import { PresentMode } from './PresentMode';

interface ViewerState {
  shareId: string;
  doc: DesignDocument | null;
  /** Present for cloud-loaded shares: resolves image assets from the public snapshot. */
  assets: AssetBlobStore | null;
  /** True once the cloud fallback finished looking; drives the not-found screen. */
  checked: boolean;
}

export function ShareViewer({ shareId }: { shareId: string }) {
  // Reading localStorage is synchronous, so the document is derived from the id during render.
  const [loaded, setLoaded] = useState<ViewerState>(() => ({
    shareId,
    doc: loadSharedDocument(shareId),
    assets: null,
    checked: false,
  }));
  if (loaded.shareId !== shareId) {
    setLoaded({ shareId, doc: loadSharedDocument(shareId), assets: null, checked: false });
  }
  const doc = loaded.shareId === shareId ? loaded.doc : null;

  // Browser-only link? Fall back to the published snapshot in the owner's cloud (if any).
  useEffect(() => {
    if (doc || loaded.checked || loaded.shareId !== shareId) return undefined;
    let cancelled = false;
    void (async () => {
      try {
        const { createCloudPublicShareReader } = await import('../cloud/firebaseCloud');
        const store = await createCloudPublicShareReader();
        const remote = store ? await loadShareForViewer(store, shareId) : null;
        if (cancelled) return;
        if (remote && store) {
          setLoaded({ shareId, doc: remote, assets: publicAssetReader(store, shareId), checked: true });
        } else {
          setLoaded((current) => ({ ...current, checked: true }));
        }
      } catch {
        if (!cancelled) setLoaded((current) => ({ ...current, checked: true }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc, loaded.checked, loaded.shareId, shareId]);

  const assets = loaded.shareId === shareId ? loaded.assets : null;
  const resolveImageHref = useMemo(
    () => (assets ? (asset: ImageAsset) => resolveAssetHref(asset, assets) : undefined),
    [assets],
  );
  const [pageIdx, setPageIdx] = useState(0);
  const [rendered, setRendered] = useState<{ pageId: string; svg: string } | null>(null);
  const [present, setPresent] = useState(false);

  const page = doc?.pages[pageIdx];
  const svg = page && rendered?.pageId === page.id ? rendered.svg : null;

  useEffect(() => {
    if (!doc || !page) return;
    let cancelled = false;
    void (async () => {
      // A shared link is a viewer, not a file: entrances play here the same way they do in
      // Present mode.
      const res = await renderPageToSvg(doc, {
        pageId: page.id,
        animations: true,
        resolveImageHref,
      });
      if (!cancelled && res.ok) setRendered({ pageId: page.id, svg: res.value });
    })();
    return () => {
      cancelled = true;
    };
  }, [doc, page, resolveImageHref]);

  if (!doc && loaded.shareId === shareId && !loaded.checked) {
    return (
      <div className="grid h-full place-items-center bg-workspace p-6">
        <p className="text-sm text-muted-foreground">Looking for this link…</p>
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="grid h-full place-items-center bg-workspace p-6">
        <div className="max-w-md rounded-2xl bg-panel p-8 text-center shadow-sm ring-1 ring-border">
          <h1 className="text-lg font-semibold">Share not found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This may be a browser-only link from another device, or its owner may have unpublished
            it. Ask the owner for a new share link or an exported design file.
          </p>
          <Button className="mt-4 rounded-full" onClick={() => navigate({ name: 'dashboard' })}>
            Go to your designs
          </Button>
        </div>
      </div>
    );
  }

  if (present)
    return (
      <PresentMode
        document={doc}
        initialPageIndex={pageIdx}
        onClose={() => setPresent(false)}
        resolveImageHref={resolveImageHref}
      />
    );

  const total = doc.pages.length;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-workspace">
      <header className="flex shrink-0 items-center justify-between border-b border-border bg-panel px-4 py-3 shadow-sm">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{doc.name}</p>
          <p className="text-xs text-muted-foreground">
            Shared view · {total} page{total === 1 ? '' : 's'} · {doc.size.width}×{doc.size.height}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="rounded-full"
            onClick={() => navigate({ name: 'dashboard' })}
          >
            Open OpenCanvas
          </Button>
          <Button size="sm" className="rounded-full" onClick={() => setPresent(true)}>
            <MonitorPlay className="size-4" /> Present
          </Button>
        </div>
      </header>

      <div className="flex flex-1 flex-col overflow-hidden">
        {total > 1 ? (
          <div className="flex shrink-0 items-center justify-center gap-2 border-b border-border bg-panel px-4 py-2">
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full"
              disabled={pageIdx === 0}
              onClick={() => setPageIdx((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <span className="min-w-[80px] text-center text-xs font-medium tabular-nums">
              {pageIdx + 1} / {total}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full"
              disabled={pageIdx === total - 1}
              onClick={() => setPageIdx((i) => Math.min(total - 1, i + 1))}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        ) : null}

        <div className="flex flex-1 items-center justify-center overflow-auto p-6 sm:p-10">
          {svg ? (
            <div
              // theme-ok: the shared design keeps its own paper colour.
              className="max-h-full max-w-full overflow-hidden rounded-xl bg-white p-2 shadow-lg ring-1 ring-border [&_svg]:h-auto [&_svg]:w-auto [&_svg]:max-w-[min(90vw,1200px)] [&_svg]:object-contain"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ) : (
            <p className="text-sm text-muted-foreground">Rendering…</p>
          )}
        </div>
      </div>
    </div>
  );
}
