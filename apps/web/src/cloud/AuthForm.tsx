import { Button, Input } from '@opencanvas/ui';
import { useState, type FormEvent } from 'react';

/** The scope statement every auth surface shows — keep it identical everywhere. */
export const CLOUD_SYNC_NOTE =
  'Signing in connects this browser to your Firebase project for cloud sync. Your designs stay on this device until you sync.';

interface FirebaseConfigFormProps {
  busy: boolean;
  /** Runs JSON parse + validation + persistence; returns false with an error already set. */
  connectFromText: (text: string) => boolean;
}

export function FirebaseConfigForm({ busy, connectFromText }: FirebaseConfigFormProps) {
  const [configText, setConfigText] = useState('');

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    connectFromText(configText);
  };

  return (
    <form onSubmit={submit} className="space-y-3">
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
        Project settings → General → Your apps → SDK setup and configuration. The config is kept
        in this browser only.
      </p>
      <Button type="submit" disabled={busy || configText.trim() === ''}>
        {busy ? 'Connecting…' : 'Connect'}
      </Button>
    </form>
  );
}

interface AuthFormProps {
  busy: boolean;
  onSignIn: (email: string, password: string) => void;
  onSignUp: (email: string, password: string) => void;
  onGoogle: () => void;
}

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"
      />
    </svg>
  );
}

/** Google first, email second — the same order and labels on every auth surface. */
export function AuthForm({ busy, onSignIn, onSignUp, onGoogle }: AuthFormProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  return (
    <div className="space-y-4">
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={onGoogle}
        className="w-full"
      >
        <GoogleGlyph />
        Continue with Google
      </Button>

      <div className="flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />
        <span className="text-xs text-muted-foreground">or with email</span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          onSignIn(email, password);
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
            onClick={() => onSignUp(email, password)}
          >
            Create account
          </Button>
        </div>
      </form>
    </div>
  );
}
