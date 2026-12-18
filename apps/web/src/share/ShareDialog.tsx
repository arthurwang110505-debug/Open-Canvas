import { Button, Dialog, Input } from '@opencanvas/ui';
import {
  Check,
  Copy,
  ExternalLink,
  FileDown,
  Globe,
  MonitorPlay,
  Share2,
  X,
} from 'lucide-react';
import { useContext, useEffect, useState } from 'react';
import type { DesignDocument } from '@opencanvas/document';
import { AssetContext } from '../editor/assets/AssetContext';
import { useCloudSync } from '../cloud/CloudSyncContext';
import { copyToClipboard, createShareLink } from './cloud';
import { publishShare, unpublishShare, type PublicShareMeta } from './publish';

interface Props {
  document: DesignDocument;
  onClose: () => void;
  onPresent: () => void;
}

/**
 * Sharing is deliberately described for what it is: the link opens a copy that lives in this
 * browser. Designs travel to other machines as exported files. No button here claims more than
 * it can do — the share link is real, it is just local to this device.
 */
export function ShareDialog({ document, onClose, onPresent }: Props) {
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cloud = useCloudSync();
  const shares = cloud?.shares ?? null;
  const phase = cloud?.phase ?? 'idle';
  const assets = useContext(AssetContext)?.blobStore;
  const [published, setPublished] = useState<PublicShareMeta | null>(null);
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishedCopied, setPublishedCopied] = useState(false);

  const publishedUrl = published
    ? `${window.location.origin}${window.location.pathname}#/share/${encodeURIComponent(published.shareId)}`
    : null;

  // A design may already have a published link (this or another device of the account).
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
    const result = await publishShare({ store: shares, document, assets });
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

  const handleCopyPublished = async () => {
    if (!publishedUrl) return;
    const ok = await copyToClipboard(publishedUrl);
    setPublishedCopied(ok);
    setTimeout(() => setPublishedCopied(false), 2000);
  };

  const handleCreate = async () => {
    setBusy(true);
    setError(null);
    const created = createShareLink(document);
    if (!created.ok) {
      setError(created.error.message);
      setBusy(false);
      return;
    }
    setLink(created.value.url);
    setBusy(false);
    const ok = await copyToClipboard(created.value.url);
    setCopied(ok);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleCopy = async () => {
    if (!link) return;
    const ok = await copyToClipboard(link);
    setCopied(ok);
    setTimeout(() => setCopied(false), 2000);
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
          {error ? (
            <p
              role="alert"
              className="rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-3 text-xs leading-relaxed text-destructive"
            >
              {error}
            </p>
          ) : null}
          {!link ? (
            <>
              <p className="text-xs leading-relaxed text-muted-foreground">
                View links open a read-only copy stored in this browser. Nothing is uploaded.
              </p>
              <Button onClick={() => void handleCreate()} disabled={busy} className="rounded-full">
                {busy ? 'Creating…' : 'Create view link'}
              </Button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={link}
                  className="min-w-0 flex-1 rounded-full bg-muted/50 text-xs"
                  aria-label="Share link"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  className="shrink-0 rounded-full"
                  onClick={() => void handleCopy()}
                >
                  {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
              <p className="flex items-center gap-1 text-xs text-success">
                <Check className="size-3.5" />
                Link ready — it works in this browser and its tabs.
                <span className="ml-1 rounded-md border border-border bg-muted/60 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                  Works only in this browser
                </span>
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 rounded-full"
                  onClick={() => window.open(link, '_blank')}
                >
                  <ExternalLink className="size-4" /> Open preview
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 rounded-full"
                  onClick={onPresent}
                >
                  <MonitorPlay className="size-4" /> Present
                </Button>
              </div>
            </>
          )}

          <div className="rounded-xl border border-border p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Globe className="size-3.5" /> Published view link
            </p>
            {!shares ? (
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {phase === 'unconfigured'
                  ? 'Publishing a link that works everywhere needs cloud sync, which is not configured for this deployment.'
                  : 'Sign in to publish a view link that anyone can open, on any device. Until then, view links work only in this browser.'}
              </p>
            ) : published ? (
              <>
                <div className="mt-2 flex items-center gap-2">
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
                    onClick={() => void handleCopyPublished()}
                  >
                    {publishedCopied ? <Check className="size-4" /> : <Copy className="size-4" />}
                    {publishedCopied ? 'Copied' : 'Copy'}
                  </Button>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  Anyone with the link can open it. Viewers see your latest saved changes
                  automatically.
                </p>
                <div className="mt-2 flex gap-2">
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
                    Unpublish
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Publish a read-only snapshot that anyone with the link can open, on any device.
                  Viewers see your latest saved changes automatically.
                </p>
                {publishError ? (
                  <p role="alert" className="mt-1.5 text-xs leading-relaxed text-destructive">
                    {publishError}
                  </p>
                ) : null}
                <Button
                  size="sm"
                  className="mt-2 rounded-md"
                  disabled={publishBusy}
                  onClick={() => void handlePublish()}
                >
                  {publishBusy ? 'Publishing…' : 'Publish view link'}
                </Button>
              </>
            )}
          </div>

          <div className="rounded-xl bg-muted/60 p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <FileDown className="size-3.5" /> Sending it to someone else?
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              View links do not travel between devices. Use <strong>Download</strong> to export a
              PNG, SVG or PDF, or export the design file from the dashboard — those open anywhere.
            </p>
          </div>

          {!link ? (
            <Button variant="outline" className="rounded-full" onClick={onPresent}>
              <MonitorPlay className="size-4" /> Present fullscreen
            </Button>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}
