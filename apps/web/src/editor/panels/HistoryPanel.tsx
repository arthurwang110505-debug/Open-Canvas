import { Button } from '@opencanvas/ui';
import { BookmarkPlus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { useCloudSync } from '../../cloud/CloudSyncContext';
import type { CloudVersionMeta } from '../../cloud/versionArchive';
import { Modal } from '../../projects/Modal';
import { formatRelativeTime } from '../../projects/format';
import { useEditorActions } from '../actions';
import { useEditor, useEditorStore, useNotificationStore } from '../hooks';
import { PageThumbnail } from '../PageThumbnail';
import {
  deleteVersion,
  listVersions,
  MAX_SAVED_VERSIONS,
  saveSafetyVersion,
  saveVersion,
  type SavedVersion,
  type VersionSource,
} from '../versions';

const SOURCE_LABELS: Record<VersionSource, string> = {
  manual: 'Named',
  auto: 'Auto',
  'restore-safety': 'Backup',
};

function VersionSourceBadge({ source }: { source: VersionSource }) {
  return (
    <span className="shrink-0 rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
      {SOURCE_LABELS[source]}
    </span>
  );
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** Non-destructive timeline: every retained state is clickable, including redo states. */
export function HistoryPanel({ onClose }: { onClose: () => void }) {
  const store = useEditorStore();
  const document = useEditor((state) => state.document);
  const past = useEditor((state) => state.past);
  const future = useEditor((state) => state.future);
  const pastLabels = useEditor((state) => state.pastLabels);
  const futureLabels = useEditor((state) => state.futureLabels);
  const actions = useEditorActions();
  const notifications = useNotificationStore();
  const [versions, setVersions] = useState<SavedVersion[]>(() => listVersions(document.id));
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const archive = useCloudSync()?.archive ?? null;
  const [cloudVersions, setCloudVersions] = useState<CloudVersionMeta[]>([]);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const currentIndex = past.length;
  const entries = useMemo(() => {
    const documents = [...past, document, ...future];
    const labels = [...pastLabels, ...futureLabels];
    return documents.map((_, index) => ({
      index,
      label: index === 0 ? 'Starting point' : (labels[index - 1] ?? 'Edited design'),
      current: index === currentIndex,
      future: index > currentIndex,
    }));
  }, [currentIndex, document, future, futureLabels, past, pastLabels]);

  const jump = (index: number) => store.getState().jumpToHistory(index);

  const notify = (title: string, message: string) =>
    notifications.getState().show({ kind: 'info', title, message });

  const handleSave = () => {
    const saved = saveVersion(document, name);
    if (!saved) {
      setError(
        name.trim().length === 0
          ? 'Give this version a name first.'
          : `You already keep ${MAX_SAVED_VERSIONS} named versions for this design. Delete one to save another.`,
      );
      return;
    }
    setVersions(listVersions(document.id));
    setName('');
    setError(null);
    notify('Version saved', `"${saved.name}" is stored in this browser.`);
  };

  const handleRestore = (version: SavedVersion) => {
    // The state being replaced is kept as a durable backup on top of the undo step.
    saveSafetyVersion(document, `restoring "${version.name}"`);
    actions.restoreVersion(version.document);
    setVersions(listVersions(document.id));
    notify(
      'Version restored',
      `"${version.name}" is back on screen. Your previous state is kept as a backup, and Undo works too.`,
    );
  };

  const handleDelete = (version: SavedVersion) => {
    if (deleteVersion(document.id, version.id)) {
      setVersions(listVersions(document.id));
      notify('Version deleted', `"${version.name}" was removed from this browser.`);
    }
  };

  // Cloud-archived snapshots are pulled lazily when the panel opens (or the account appears).
  useEffect(() => {
    if (!archive) return undefined;
    let cancelled = false;
    void archive
      .list(document.id)
      .then((listed) => {
        if (!cancelled) {
          setCloudVersions(listed);
          setCloudError(null);
        }
      })
      .catch(() => {
        if (!cancelled) setCloudError('Cloud versions could not be loaded right now.');
      });
    return () => {
      cancelled = true;
    };
  }, [archive, document.id]);

  const cloudOnly = cloudVersions.filter(
    (meta) => !versions.some((version) => version.id === meta.id),
  );

  const handleRestoreCloud = async (meta: CloudVersionMeta) => {
    if (!archive) return;
    const restored = await archive.download(document.id, meta.id).catch(() => null);
    if (!restored) {
      notify(
        'Version unavailable',
        `"${meta.name}" could not be read from your account right now.`,
      );
      return;
    }
    saveSafetyVersion(document, `restoring "${meta.name}"`);
    actions.restoreVersion(restored);
    setVersions(listVersions(document.id));
    notify(
      'Version restored',
      `"${meta.name}" is back on screen. Your previous state is kept as a backup, and Undo works too.`,
    );
  };

  const handleDeleteCloud = async (meta: CloudVersionMeta) => {
    if (!archive) return;
    await archive.remove(document.id, meta.id).catch(() => undefined);
    setCloudVersions((current) => current.filter((entry) => entry.id !== meta.id));
    notify('Version deleted', `"${meta.name}" was removed from your account archive.`);
  };

  return (
    <Modal labelledBy="history-title" onClose={onClose} className="max-w-[560px]">
      <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-5">
        <div>
          <h2 id="history-title" className="text-lg font-semibold tracking-tight">
            History
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Revisit an edit without losing the states after it.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={onClose}>
          Done
        </Button>
      </div>
      <div className="border-b border-border px-6 py-4">
        <h3 className="text-sm font-semibold">Saved versions</h3>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          {archive
            ? 'Name a snapshot to come back to later. Snapshots also archive to your account; restoring keeps your current state as a backup.'
            : 'Name a snapshot to come back to later. Stored in this browser only; restoring is one undo step.'}
        </p>
        <div className="mt-2.5 flex gap-2">
          <label htmlFor="version-name" className="sr-only">
            Version name
          </label>
          <input
            id="version-name"
            type="text"
            value={name}
            maxLength={60}
            placeholder="e.g. Before launch"
            onChange={(event) => {
              setName(event.target.value);
              setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') handleSave();
            }}
            className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button size="sm" className="h-9 shrink-0 rounded-lg text-xs" onClick={handleSave}>
            <BookmarkPlus aria-hidden="true" /> Save
          </Button>
        </div>
        {error ? (
          <p role="alert" className="mt-1.5 text-xs text-destructive">
            {error}
          </p>
        ) : null}
        {versions.length > 0 ? (
          <ul className="mt-2.5 flex flex-col gap-1.5">
            {versions.map((version) => (
              <li
                key={version.id}
                className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 px-3 py-2"
              >
                <span className="hidden size-14 shrink-0 overflow-hidden rounded-md border border-border bg-background sm:block">
                  <PageThumbnail
                    document={version.document}
                    pageId={version.document.pages[0]?.id ?? ''}
                    targetWidth={56}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="block min-w-0 flex-1 truncate text-sm font-medium" title={version.name}>
                      {version.name}
                    </span>
                    <VersionSourceBadge source={version.source} />
                  </span>
                  <span
                    className="block text-[11px] text-muted-foreground"
                    title={formatTime(version.createdAt)}
                  >
                    {formatRelativeTime(version.createdAt)}
                  </span>
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0 rounded-lg text-xs"
                  onClick={() => handleRestore(version)}
                >
                  Restore
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Delete version ${version.name}`}
                  onClick={() => handleDelete(version)}
                  className="shrink-0 rounded-lg"
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {archive ? (
        <div className="border-b border-border px-6 py-4">
          <h3 className="text-sm font-semibold">Archived in your account</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            Cloud sync keeps snapshots of this design even if this browser loses them.
          </p>
          {cloudError ? (
            <p role="alert" className="mt-1.5 text-xs text-destructive">
              {cloudError}
            </p>
          ) : null}
          {cloudOnly.length > 0 ? (
            <ul className="mt-2.5 flex flex-col gap-1.5">
              {cloudOnly.map((meta) => (
                <li
                  key={meta.id}
                  className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium" title={meta.name}>
                      {meta.name}
                    </span>
                    <span
                      className="block text-[11px] text-muted-foreground"
                      title={formatTime(meta.createdAt)}
                    >
                      {formatRelativeTime(meta.createdAt)} · {SOURCE_LABELS[meta.source]}
                    </span>
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 shrink-0 rounded-lg text-xs"
                    onClick={() => void handleRestoreCloud(meta)}
                  >
                    Restore
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete cloud version ${meta.name}`}
                    onClick={() => void handleDeleteCloud(meta)}
                    className="shrink-0 rounded-lg"
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">
              {cloudVersions.length === 0
                ? 'Snapshots appear here once cloud sync archives them.'
                : 'Nothing extra in your account — the list above is complete.'}
            </p>
          )}
        </div>
      ) : null}
      <div className="border-b border-border px-6 py-4">
        <div className="mb-2 flex items-center justify-between gap-3">
          <label htmlFor="history-position" className="text-xs font-medium">
            History position
          </label>
          <span className="text-xs text-muted-foreground">
            {currentIndex + 1} of {entries.length}
          </span>
        </div>
        <input
          id="history-position"
          type="range"
          min={0}
          max={Math.max(0, entries.length - 1)}
          step={1}
          value={currentIndex}
          aria-valuetext={entries[currentIndex]?.label}
          onChange={(event) => jump(Number(event.target.value))}
          className="w-full accent-primary"
        />
      </div>
      <ol className="max-h-[55vh] overflow-y-auto p-2" aria-label="Document history">
        {entries.map((entry) => (
          <li key={entry.index}>
            <button
              type="button"
              aria-current={entry.current ? 'step' : undefined}
              onClick={() => jump(entry.index)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring ${
                entry.current ? 'bg-primary/10 text-foreground' : 'text-muted-foreground'
              }`}
            >
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 rounded-full ${
                  entry.current ? 'bg-primary' : entry.future ? 'bg-border' : 'bg-muted-foreground'
                }`}
              />
              <span className="flex-1 text-sm font-medium">{entry.label}</span>
              <span className="text-[11px]">
                {entry.current ? 'Current' : entry.future ? 'Redo' : `${entry.index + 1}`}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <p className="border-t border-border bg-muted/35 px-6 py-3 text-xs text-muted-foreground">
        A new edit after going back replaces the redo branch, just like Undo and Redo.
      </p>
    </Modal>
  );
}
