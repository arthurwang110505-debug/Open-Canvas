import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Result } from '@opencanvas/document';
import { createMemoryProjectStore } from '@opencanvas/storage';
import { LoginPage } from './LoginPage';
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

function fakeCloud(initialUser: CloudUser | null = null) {
  let user = initialUser;
  const auth: CloudAuth = {
    currentUser: () => user,
    observe: (listener) => {
      void listener;
      return () => undefined;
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
  return {
    services: {
      auth,
      projects: createMemoryProjectStore(),
    } satisfies CloudServices,
  };
}

function servicesFactory(
  result: Result<CloudServices, CloudError>,
): (config: FirebaseConfig) => Promise<Result<CloudServices, CloudError>> {
  return () => Promise.resolve(result);
}

function renderLogin(result: Result<CloudServices, CloudError>) {
  return render(<LoginPage createServices={servicesFactory(result)} />);
}

describe('LoginPage', () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = '';
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    window.location.hash = '';
  });

  it('signs in with Google and lands on the designs dashboard', async () => {
    const user = userEvent.setup();
    for (const [key, value] of Object.entries(OWNER_ENV)) vi.stubEnv(key, value);
    const cloud = fakeCloud(null);
    renderLogin(ok(cloud.services));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeTruthy();
    });
    await user.click(screen.getByRole('button', { name: /Continue with Google/ }));

    await waitFor(() => {
      expect(window.location.hash).toBe('#/app');
    });
  });

  it('signs in with email and lands on the designs dashboard', async () => {
    const user = userEvent.setup();
    for (const [key, value] of Object.entries(OWNER_ENV)) vi.stubEnv(key, value);
    const cloud = fakeCloud(null);
    renderLogin(ok(cloud.services));

    await waitFor(() => {
      expect(screen.getByLabelText('Email')).toBeTruthy();
    });
    await user.type(screen.getByLabelText('Email'), 'me@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(window.location.hash).toBe('#/app');
    });
  });

  it('returns to the page the user came from after sign-in', async () => {
    const user = userEvent.setup();
    for (const [key, value] of Object.entries(OWNER_ENV)) vi.stubEnv(key, value);
    const cloud = fakeCloud(null);
    sessionStorage.setItem('oc:login-next', '#/design/doc_a');
    renderLogin(ok(cloud.services));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeTruthy();
    });
    await user.click(screen.getByRole('button', { name: /Continue with Google/ }));

    await waitFor(() => {
      expect(window.location.hash).toBe('#/design/doc_a');
    });
  });

  it('shows sign-in failures instead of navigating', async () => {
    const user = userEvent.setup();
    for (const [key, value] of Object.entries(OWNER_ENV)) vi.stubEnv(key, value);
    const cloud = fakeCloud(null);
    renderLogin(ok(cloud.services));

    await waitFor(() => {
      expect(screen.getByLabelText('Email')).toBeTruthy();
    });
    await user.type(screen.getByLabelText('Email'), 'wrong@example.com');
    await user.type(screen.getByLabelText('Password'), 'nope');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('That did not work.');
    });
    expect(window.location.hash).not.toBe('#/app');
  });

  it('shows an honest unconfigured state when the deployment has no cloud', () => {
    renderLogin(ok(fakeCloud(null).services));

    expect(screen.getByText('Cloud sync is not available yet')).toBeTruthy();
    // No config paste step and no auth form: nothing for the user to set up.
    expect(screen.queryByLabelText(/Firebase web app config/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Continue with Google/ })).toBeNull();
  });

  it('surfaces service startup failures', async () => {
    for (const [key, value] of Object.entries(OWNER_ENV)) vi.stubEnv(key, value);
    renderLogin(err(cloudError('network', 'Firebase could not start: nope')));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Firebase could not start');
    });
  });

  it('offers a way back to the designs', () => {
    for (const [key, value] of Object.entries(OWNER_ENV)) vi.stubEnv(key, value);
    renderLogin(ok(fakeCloud(null).services));
    expect(screen.getByRole('button', { name: /Back to your designs/ })).toBeTruthy();
  });
});
