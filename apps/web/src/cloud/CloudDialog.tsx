import { Button, Input } from '@opencanvas/ui';
import { Cloud, CloudOff, LogOut, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import type { ProjectStore } from '@opencanvas/storage';
import type { Result } from '@opencanvas/document';
import {
  clearFirebaseConfig,
  loadFirebaseConfig,
  saveFirebaseConfig,
  validateFirebaseConfig,
} from '../cloud/firebaseConfig';
import { createFirebaseCloudServices } from '../cloud/firebaseCloud';
import {
  createLocalStorageSyncStateStore,
  syncProjectStores,
  type SyncReport,
} from '../cloud/syncEngine';
import {
  describeCloudError,
  type CloudError,
  type CloudServices,
  type CloudUser,
  type FirebaseConfig,
} from '../cloud/types';
import { Modal } from '../projects/Modal';

interface CloudDialogProps {
  local: ProjectStore;
  onClose: () => void;
  /** Called after a sync so the dashboard can refresh its project list. */
  onSynced?: () => void;
  /** Injectable for tests; defaults to the real lazy Firebase loader. */
  createServices?: (config: FirebaseConfig) => Promise<Result<CloudServices, CloudError>>;
}

type Phase = 'starting' | 'config' | 'signed-out' | 'signed-in';

const HONEST_NOTE =
  'Sync mirrors project documents and images both ways. Starred flags, folders and trash stay on this device.';

export function CloudDialog({ local, onClose, onSynced, createServices }: CloudDialogProps) {
  const [phase, setPhase] = useState<Phase>(() =>
    loadFirebaseConfig() ? 'starting' : 'config',
  );
  const [configText, setConfigText] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<SyncReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [account, setAccount] = useState<string | null>(null);

  const servicesRef = useRef<CloudServices | null>(null);
  const [savedConfig, setSavedConfig] = useState<FirebaseConfig | null>(null);
  const stateRef = useRef(createLocalStorageSyncStateStore());
  const loadServices = createServices ?? createFirebaseCloudServices;

  const connect = useCallback(
    async (config: FirebaseConfig) => {
      setBusy(true);
      setError(null);
      setSavedConfig(config);
      const result = await loadServices(config);
      setBusy(false);
      if (!result.ok) {
        setError(describeCloudError(result.error));
        return;
      }
      servicesRef.current = result.value;
      const user = result.value.auth.currentUser();
      setAccount(user?.email ?? null);
      setPhase(user ? 'signed-in' : 'signed-out');
    },
    [loadServices],
  );

  useEffect(() => {
    const saved = loadFirebaseConfig();
    if (saved) {
      // Deferred one tick so connection state updates land outside the effect body.
      void Promise.resolve().then(() => connect(saved));
    }
  }, [connect]);

  const submitConfig = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    let parsed: unknown;
    try {
      parsed = JSON.parse(configText);
    } catch {
      setError('That is not valid JSON. Paste the config object from the Firebase console.');
      return;
    }
    const validated = validateFirebaseConfig(parsed);
    if (!validated.ok) {
      setError(validated.error);
      return;
    }
    saveFirebaseConfig(validated.value);
    void connect(validated.value);
  };

  const runAuth = async (
    action: () => Promise<Result<CloudUser, CloudError>>,
  ) => {
    setBusy(true);
    setError(null);
    const result = await action();
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    setAccount(result.value.email ?? null);
    setPhase('signed-in');
  };

  const runSync = async () => {
    const services = servicesRef.current;
    if (!services) return;
    setBusy(true);
    setError(null);
    setReport(null);
    const result = await syncProjectStores({
      local,
      cloud: services.projects,
      state: stateRef.current,
    });
    setBusy(false);
    if (!result.ok) {
      setError(describeCloudError(result.error));
      return;
    }
    setReport(result.value);
    onSynced?.();
  };

  const signOut = async () => {
    await servicesRef.current?.auth.signOut();
    setAccount(null);
    setReport(null);
    setPhase('signed-out');
  };

  const forgetConfig = () => {
    clearFirebaseConfig();
    servicesRef.current = null;
    setSavedConfig(null);
    setReport(null);
    setError(null);
    setPhase('config');
  };

  return (
    <Modal labelledBy="cloud-dialog-title" onClose={onClose} className="max-w-[520px]">
      <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
            {phase === 'signed-in' ? <Cloud className="size-4" /> : <CloudOff className="size-4" />}
          </span>
          <h2 id="cloud-dialog-title" className="mt-2 text-lg font-semibold">
            Cloud sync with Firebase
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{HONEST_NOTE}</p>
        </div>
      </header>

      <div className="space-y-4 px-5 py-4">
        {error ? (
          <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {phase === 'starting' ? <p className="text-sm text-muted-foreground">Connecting…</p> : null}

        {phase === 'config' ? (
          <form onSubmit={submitConfig} className="space-y-3">
            <label className="block text-sm font-medium" htmlFor="cloud-config">
              Firebase web app config (JSON)
            </label>
            <textarea
              id="cloud-config"
              value={configText}
              onChange={(event) => setConfigText(event.target.value)}
              rows={7}
              spellCheck={false}
              placeholder='{"apiKey": "…", "authDomain": "…", "projectId": "…", …}'
              className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs"
            />
            <p className="text-xs text-muted-foreground">
              Project settings → General → Your apps → SDK setup and configuration. The config is
              kept in this browser only.
            </p>
            <Button type="submit" disabled={busy || configText.trim() === ''}>
              {busy ? 'Connecting…' : 'Connect'}
            </Button>
          </form>
        ) : null}

        {phase === 'signed-out' ? (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void runAuth(() => servicesRef.current!.auth.signIn(email, password));
            }}
          >
            <label className="block text-sm font-medium" htmlFor="cloud-email">
              Email
            </label>
            <Input
              id="cloud-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <label className="block text-sm font-medium" htmlFor="cloud-password">
              Password
            </label>
            <Input
              id="cloud-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy}>
                Sign in
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void runAuth(() => servicesRef.current!.auth.signUp(email, password))}
              >
                Create account
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void runAuth(() => servicesRef.current!.auth.signInWithGoogle())}
              >
                Continue with Google
              </Button>
            </div>
          </form>
        ) : null}

        {phase === 'signed-in' ? (
          <div className="space-y-3">
            <p className="text-sm">
              Signed in as <span className="font-medium">{account ?? 'your account'}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void runSync()} disabled={busy}>
                <RefreshCw className="size-4" />
                {busy ? 'Syncing…' : 'Sync now'}
              </Button>
              <Button variant="outline" onClick={() => void signOut()} disabled={busy}>
                <LogOut className="size-4" />
                Sign out
              </Button>
            </div>
            {report ? (
              <p role="status" className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm">
                Pushed {report.pushed.length}, pulled {report.pulled.length}, conflicts{' '}
                {report.conflicts.length}, removed locally {report.deletedLocally.length}, removed
                from cloud {report.deletedRemotely.length}.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <footer className="flex items-center justify-between gap-3 border-t border-border px-5 py-4">
        {savedConfig ? (
          <Button variant="ghost" onClick={forgetConfig} disabled={busy}>
            <Trash2 className="size-4" />
            Forget this Firebase config
          </Button>
        ) : (
          <span />
        )}
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      </footer>
    </Modal>
  );
}
