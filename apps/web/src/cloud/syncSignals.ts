/**
 * A tiny pub/sub for "the local project store changed". The editor's autosave pipeline
 * announces every landed write here, and the cloud auto-sync scheduler listens — so cloud
 * sync can be continuous without the editor knowing anything about the cloud.
 */

type Listener = () => void;

const listeners = new Set<Listener>();

/** Called after a local save landed. */
export function notifyLocalChange(): void {
  for (const listener of [...listeners]) listener();
}

export function onLocalChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
