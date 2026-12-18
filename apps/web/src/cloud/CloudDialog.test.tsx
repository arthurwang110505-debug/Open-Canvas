import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMemoryProjectStore, type ProjectStore } from '@opencanvas/storage';
import type { Result } from '@opencanvas/document';
import { CloudDialog } from './CloudDialog';
import {
  cloudError,
  type CloudAuth,
  type CloudError,
  type CloudServices,
  type CloudUser,
  type FirebaseConfig,
} from './types';

const OWNER_ENV = {
  VITE_FIREBASE_API_KEY: 'AIza-test',
  VITE_FIREBASE_AUTH_DOMAIN: 'demo.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'demo',
  VITE_FIREBASE_STORAGE_BUCKET: 'demo.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
};

function ok<T>(value: T): Result<T, CloudError> {
  return { ok: true, value };
}

function err<T>(error: CloudError): Result<T, CloudError> {
  return { ok: false, error };
}

const listeners = new Set<(user: CloudUser | null) => void>();

function fakeCloud(initialUser: CloudUser | null = null) {
  let user = initialUser;
  const projects = createMemoryProjectStore();
  const auth: CloudAuth = {
    currentUser: () => user,
    observe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    signIn: (email) => {
      if (email === 'wrong@example.com') {
        return Promise.resolve(err<CloudUser>(cloudError('auth-failed', 'That did not work.')));
      }
      user = { uid: 'u1', email };
      return Promise.resolve(ok(user));
    },
    signUp: (email) => {
      user = { uid: 'u1', email };
      return Promise.resolve(ok(user));
    },
    signInWithGoogle: () => {
      user = { uid: 'u1', email: 'google@example.com' };
      return Promise.resolve(ok(user));
    },
    signOut: () => {
      user = null;
      return Promise.resolve();
    },
  };
  const services: CloudServices = { auth, projects };
  return { services, projects };
}

function servicesFactory(
  result: Result<CloudServices, CloudError>,
): (config: FirebaseConfig) => Promise<Result<CloudServices, CloudError>> {
  return () => Promise.resolve(result);
}

function renderDialog(
  options: {
    local?: ProjectStore;
    createServices?: (config: FirebaseConfig) => Promise<Result<CloudServices, CloudError>>;
    onSynced?: () => void;
  } = {},
) {
  return render(
    <CloudDialog
      local={options.local ?? createMemoryProjectStore()}
      onClose={() => undefined}
      onSynced={options.onSynced}
      createServices={
        options.createServices ??
        servicesFactory(ok(fakeCloud(null).services))
      }
    />,
  );
}

describe('CloudDialog', () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = '';
    for (const [key, value] of Object.entries(OWNER_ENV)) vi.stubEnv(key, value);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('signs in with email and reaches the signed-in panel', async () => {
    const user = userEvent.setup();
    const cloud = fakeCloud(null);
    renderDialog({ createServices: servicesFactory(ok(cloud.services)) });

    const emailField = await screen.findByLabelText('Email');
    await user.type(emailField, 'me@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(screen.getByText(/Signed in as/)).toBeTruthy();
      expect(screen.getByText('me@example.com')).toBeTruthy();
    });
  });

  it('reports sign-in failures instead of failing silently', async () => {
    const user = userEvent.setup();
    const cloud = fakeCloud(null);
    renderDialog({ createServices: servicesFactory(ok(cloud.services)) });

    const emailField = await screen.findByLabelText('Email');
    await user.type(emailField, 'wrong@example.com');
    await user.type(screen.getByLabelText('Password'), 'nope');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('That did not work.');
    });
  });

  it('syncs and reports counts, then signs out', async () => {
    const user = userEvent.setup();
    const cloud = fakeCloud({ uid: 'u1', email: 'me@example.com' });
    const local = createMemoryProjectStore();
    const onSynced = vi.fn();
    render(
      <CloudDialog
        local={local}
        onClose={() => undefined}
        onSynced={onSynced}
        createServices={servicesFactory(ok(cloud.services))}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Sync now/ })).toBeTruthy();
    });
    await user.click(screen.getByRole('button', { name: /Sync now/ }));
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Pushed 0');
    });
    expect(onSynced).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Sign out/ }));
    await waitFor(() => {
      expect(screen.queryByText(/Signed in as/)).toBeNull();
    });
  });

  it('surfaces service startup failures', async () => {
    renderDialog({
      createServices: servicesFactory(err(cloudError('network', 'Firebase could not start: nope'))),
    });

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Firebase could not start');
    });
  });

  it('shows sign-in messaging while signed out and closes after signing in', async () => {
    const user = userEvent.setup();
    const cloud = fakeCloud(null);
    const onClose = vi.fn();
    render(
      <CloudDialog
        local={createMemoryProjectStore()}
        onClose={onClose}
        createServices={servicesFactory(ok(cloud.services))}
      />,
    );

    const emailField = await screen.findByLabelText('Email');
    expect(screen.getByText('Sign in to enable cloud sync')).toBeTruthy();
    expect(screen.getByText(/Sign in to turn on cloud sync/)).toBeTruthy();
    await user.type(emailField, 'me@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('shows an honest unconfigured state without a deployment cloud', () => {
    vi.unstubAllEnvs();
    renderDialog();
    expect(screen.getByText('Cloud sync is not available yet')).toBeTruthy();
    expect(screen.queryByLabelText(/Firebase web app config/i)).toBeNull();
  });
});
