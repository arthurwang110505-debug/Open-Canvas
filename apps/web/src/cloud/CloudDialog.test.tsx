import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createMemoryProjectStore } from '@opencanvas/storage';
import type { Result } from '@opencanvas/document';
import { CloudDialog } from './CloudDialog';
import type { CloudError, CloudServices, CloudUser, FirebaseConfig } from './types';
import { cloudError, type CloudAuth } from './types';

const VALID_CONFIG = {
  apiKey: 'AIza-test',
  authDomain: 'demo.firebaseapp.com',
  projectId: 'demo',
  storageBucket: 'demo.appspot.com',
  messagingSenderId: '123',
  appId: '1:123:web:abc',
};

function ok<T>(value: T): Result<T, CloudError> {
  return { ok: true, value };
}

function err<T>(error: CloudError): Result<T, CloudError> {
  return { ok: false, error };
}

function fakeCloud(initialUser: CloudUser | null = null) {
  let user = initialUser;
  const listeners = new Set<(user: CloudUser | null) => void>();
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

describe('CloudDialog', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('walks config paste → sign-in → signed-in', async () => {
    const user = userEvent.setup();
    const cloud = fakeCloud(null);
    render(
      <CloudDialog
        local={createMemoryProjectStore()}
        onClose={() => undefined}
        createServices={servicesFactory(ok(cloud.services))}
      />,
    );

    // No saved config: the paste form is the entry point.
    fireEvent.change(screen.getByLabelText(/Firebase web app config/i), {
      target: { value: JSON.stringify(VALID_CONFIG) },
    });
    await user.click(screen.getByRole('button', { name: 'Connect' }));

    // Fake cloud starts signed out → sign-in form.
    await user.type(screen.getByLabelText('Email'), 'me@example.com');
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
    render(
      <CloudDialog
        local={createMemoryProjectStore()}
        onClose={() => undefined}
        createServices={servicesFactory(ok(cloud.services))}
      />,
    );
    // Connect is disabled while the textarea is empty — paste a config first.
    fireEvent.change(screen.getByLabelText(/Firebase web app config/i), {
      target: { value: JSON.stringify(VALID_CONFIG) },
    });
    await user.click(screen.getByRole('button', { name: 'Connect' }));

    await user.type(screen.getByLabelText('Email'), 'wrong@example.com');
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
    // Saved config + already signed-in user → straight to the signed-in panel.
    localStorage.setItem('opencanvas.firebase-config', JSON.stringify(VALID_CONFIG));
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
      expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
    });
    expect(onSynced).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Sign out/ }));
    await waitFor(() => {
      expect(screen.queryAllByText(/Signed in as/).length).toBe(0);
    });
  });

  it('surfaces service startup failures and allows forgetting the config', async () => {
    const user = userEvent.setup();
    localStorage.setItem('opencanvas.firebase-config', JSON.stringify(VALID_CONFIG));
    render(
      <CloudDialog
        local={createMemoryProjectStore()}
        onClose={() => undefined}
        createServices={servicesFactory(err(cloudError('network', 'Firebase could not start: nope')))}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Firebase could not start');
    });

    await user.click(screen.getByRole('button', { name: /Forget this Firebase config/ }));
    expect(localStorage.getItem('opencanvas.firebase-config')).toBeNull();
    await waitFor(() => {
      expect(screen.getByLabelText(/Firebase web app config/i)).toBeTruthy();
    });
  });
});
