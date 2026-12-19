import { Button, Dialog, Input } from '@opencanvas/ui';
import { Check, Copy, ExternalLink, FileDown, Globe, Link2, Share2, X } from 'lucide-react';
import { useContext, useEffect, useState } from 'react';
import type { DesignDocument } from '@opencanvas/document';
import type { AssetBlobStore } from '@opencanvas/storage';
import { AssetContext } from '../editor/assets/AssetContext';
import { useCloudSync } from '../cloud/CloudSyncContext';
import { rememberLoginNext } from '../cloud/loginReturn';
import { navigate } from '../router';
import { copyToClipboard, createShareLink } from './cloud';
import { publishShare, unpublishShare, type PublicShareMeta } from './publish';

interface Props {
  document: DesignDocument;
  onClose: () => void;
  /** Project-scoped asset bytes for dashboard shares; editor shares fall back to the editor context. */
  assets?: AssetBlobStore;
}

/**
 * One concept: sharing means a link you can send. Signed in, the link works anywhere and
 * viewers always see the latest saved version; signed out, the dialog says so and offers a
 * clearly-labelled temporary link for this browser. Files are a separate concern — the
 * Download/Export flows own those, and the footer points there in one line.
 */
export function ShareDialog({ document, onClose, assets: assetsOverride }: Props) {
  const cloud = useCloudSync();
  const shares = cloud?.shares ?? null;
  const phase = cloud?.phase ?? 'idle';
  const contextAssets = useContext(AssetContext)?.blobStore;
  const assetSource = assetsOverride ?? contextAssets;

  const [published, setPublished] = useState<PublicShareMeta | null>(null);
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishCopied, setPublishCopied] = useState(false);
  const [localLink, setLocalLink] = useState<string | null>(null);
  const [localBusy, setLocalBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localCopied, setLocalCopied] = useState(false);

  const publishedUrl = published
    ? `${window.location.origin}${window.location.pathname}#/share/${encodeURIComponent(published.shareId)}`
    : null;

  // A design may already have a live link (this or another device of the account).
  useEffect(() => {
    if (!shares) return undefined;
    let cancelled = false;
    void shares
      .listOwned()
      .then((owned) => {
        if (cancelled) return;
        setPublished(owned.find((meta) => meta.projectId === document.id) ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [shares, document.id]);

  const handlePublish = async () => {
    if (!shares) return;
    setPublishBusy(true);
    setPublishError(null);
    const result = await publishShare({ store: shares, document, assets: assetSource });
    setPublishBusy(false);
    if (result.ok) setPublished(result.value);
    else setPublishError(result.error.message);
  };

  const handleUnpublish = async () => {
    if (!shares || !published) return;
    setPublishBusy(true);
    await unpublishShare(shares, published.shareId).catch(() => undefined);
    setPublishBusy(false);
    setPublished(null);
  };

  const handleCreateLocal = () => {
    setLocalBusy(true);
    setLocalError(null);
    const created = createShareLink(document);
    setLocalBusy(false);
    if (created.ok) setLocalLink(created.value.url);
    else setLocalError(created.error.message);
  };

  const flash = (set: (value: boolean) => void) => {
    set(true);
    setTimeout(() => set(false), 2000);
  };

  const handleCopy = async (url: string, which: 'publish' | 'local') => {
    const ok = await copyToClipboard(url);
    flash(which === 'publish' ? setPublishCopied : setLocalCopied);
    return ok;
  };

  const signInHere = () => {
    rememberLoginNext(window.location.hash);
    navigate({ name: 'login' });
  };

  return (
    <Dialog
      labelledBy="share-dialog-title"
      describedBy="share-dialog-description"
      onClose={onClose}
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="share-dialog-title" className="flex items-center gap-2 text-lg font-semibold">
              <Share2 className="size-5 text-primary" /> Share this design
            </h2>
            <p
              id="share-dialog-description"
              className="mt-2 text-sm leading-relaxed text-muted-foreground"
            >
              Share a read-only view of this design.
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full"
            onClick={onClose}
            aria-label="Close share dialog"
          >
            <X />
          </Button>
        </div>

        <div className="mt-5 flex flex-col gap-3">
          {shares ? (
            published ? (
              <>
                <div className="flex items-center gap-2">
                  <Input
                    readOnly
                    value={publishedUrl ?? ''}
                    className="min-w-0 flex-1 bg-muted/50 text-xs"
                    aria-label="Published share link"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    className="shrink-0 rounded-md"
                    onClick={() => void handleCopy(publishedUrl ?? '', 'publish')}
                  >
                    {publishCopied ? <Check className="size-4" /> : <Copy className="size-4" />}
                    {publishCopied ? 'Copied' : 'Copy'}
                  </Button>
                </div>
                <p className="flex items-start gap-1.5 text-xs leading-relaxed text-success">
                  <Check className="mt-0.5 size-3.5 shrink-0" />
                  Anyone with the link can open it. Viewers see your latest saved changes
                  automatically.
                </p>
                {publishError ? (
                  <p role="alert" className="text-xs leading-relaxed text-destructive">
                    {publishError}
                  </p>
                ) : null}
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 rounded-md"
                    onClick={() => window.open(publishedUrl ?? '', '_blank')}
                  >
                    <ExternalLink className="size-4" /> Open preview
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-md text-destructive hover:text-destructive"
                    disabled={publishBusy}
                    onClick={() => void handleUnpublish()}
                  >
                    {publishBusy ? 'Removing…' : 'Unpublish'}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Anyone with the link can open this design, on any device. Viewers see your
                  latest saved changes automatically.
                </p>
                {publishError ? (
                  <p role="alert" className="text-xs leading-relaxed text-destructive">
                    {publishError}
                  </p>
                ) : null}
                <Button
                  className="rounded-md"
                  disabled={publishBusy}
                  onClick={() => void handlePublish()}
                >
                  <Globe className="size-4" />
                  {publishBusy ? 'Creating…' : 'Create share link'}
                </Button>
              </>
            )
          ) : (
            <>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {phase === 'unconfigured'
                  ? 'Share links that work everywhere need cloud sync, which is not configured for this deployment. You can still make a temporary link for this browser.'
                  : 'Sign in to create a share link that works anywhere. Until then, you can only make a temporary link for this browser.'}
              </p>
              {phase !== 'unconfigured' ? (
                <Button className="rounded-md" onClick={signInHere}>
                  Sign in
                </Button>
              ) : null}
              {localError ? (
                <p role="alert" className="text-xs leading-relaxed text-destructive">
                  {localError}
                </p>
              ) : null}
              {localLink ? (
                <>
                  <div className="flex items-center gap-2">
                    <Input
                      readOnly
                      value={localLink}
                      className="min-w-0 flex-1 bg-muted/50 text-xs"
                      aria-label="Temporary share link"
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      className="shrink-0 rounded-md"
                      onClick={() => void handleCopy(localLink, 'local')}
                    >
                      {localCopied ? <Check className="size-4" /> : <Copy className="size-4" />}
                      {localCopied ? 'Copied' : 'Copy'}
                    </Button>
                  </div>
                  <p className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
                    <Link2 className="mt-0.5 size-3.5 shrink-0" />
                    <span>
                      <span className="rounded-md border border-border bg-muted/60 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide">
                        Works only in this browser
                      </span>{' '}
                      — it stops working if this browser's data is cleared. Sign in for a link
                      that travels.
                    </span>
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-md"
                    onClick={() => window.open(localLink, '_blank')}
                  >
                    <ExternalLink className="size-4" /> Open preview
                  </Button>
                </>
              ) : (
                <Button
                  variant="outline"
                  className="rounded-md"
                  disabled={localBusy}
                  onClick={handleCreateLocal}
                >
                  <Link2 className="size-4" />
                  {localBusy ? 'Creating…' : 'Create a temporary link for this browser'}
                </Button>
              )}
            </>
          )}

          <p className="flex items-start gap-1.5 border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
            <FileDown className="mt-0.5 size-3.5 shrink-0" />
            Need a file instead? <strong className="font-medium">Download</strong> in the editor
            exports a PNG, SVG or PDF, and <strong className="font-medium">Export</strong> in the
            dashboard saves the design file. Files open anywhere.
          </p>
        </div>
      </div>
    </Dialog>
  );
}
