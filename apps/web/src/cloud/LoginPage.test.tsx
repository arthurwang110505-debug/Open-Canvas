import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import type { Result } from '@opencanvas/document';
import { createMemoryProjectStore } from '@opencanvas/storage';
import { LoginPage } from './LoginPage';
import { cloudError, type CloudAuth, type CloudError, type CloudServices, type CloudUser, type FirebaseConfig } from './types';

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

  it('signs in with Google from the auth step', async () => {
    const user = userEvent.setup();
    const cloud = fakeCloud(null);
    localStorage.setItem('opencanvas.firebase-config', JSON.stringify(VALID_CONFIG));
    renderLogin(ok(cloud.services));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeTruthy();
    });
    await user.click(screen.getByRole('button', { name: /Continue with Google/ }));

    await waitFor(() => {
      expect(screen.getByText('google@example.com')).toBeTruthy();
      expect(screen.getByRole('button', { name: /Continue to OpenCanvas/ })).toBeTruthy();
    });
  });

  it('signs in with email and can sign out again', async () => {
    const user = userEvent.setup();
    const cloud = fakeCloud(null);
    localStorage.setItem('opencanvas.firebase-config', JSON.stringify(VALID_CONFIG));
    renderLogin(ok(cloud.services));

    await waitFor(() => {
      expect(screen.getByLabelText('Email')).toBeTruthy();
    });
    await user.type(screen.getByLabelText('Email'), 'me@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(screen.getByText('me@example.com')).toBeTruthy();
    });

    await user.click(screen.getByRole('button', { name: /Sign out/ }));
    await waitFor(() => {
      expect(screen.queryByText('me@example.com')).toBeNull();
      expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeTruthy();
    });
  });

  it('shows sign-in failures instead of failing silently', async () => {
    const user = userEvent.setup();
    const cloud = fakeCloud(null);
    localStorage.setItem('opencanvas.firebase-config', JSON.stringify(VALID_CONFIG));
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
  });

  it('asks for the Firebase config first when none is saved', async () => {
    const user = userEvent.setup();
    const cloud = fakeCloud(null);
    renderLogin(ok(cloud.services));

    expect(screen.getByLabelText(/Firebase web app config/i)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Firebase web app config/i), {
      target: { value: JSON.stringify(VALID_CONFIG) },
    });
    await user.click(screen.getByRole('button', { name: 'Connect' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeTruthy();
    });
    expect(localStorage.getItem('opencanvas.firebase-config')).toContain('demo');
  });

  it('surfaces service startup failures and can forget the config', async () => {
    const user = userEvent.setup();
    localStorage.setItem('opencanvas.firebase-config', JSON.stringify(VALID_CONFIG));
    renderLogin(err(cloudError('network', 'Firebase could not start: nope')));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Firebase could not start');
    });

    await user.click(screen.getByRole('button', { name: /Forget config/ }));
    expect(localStorage.getItem('opencanvas.firebase-config')).toBeNull();
    await waitFor(() => {
      expect(screen.getByLabelText(/Firebase web app config/i)).toBeTruthy();
    });
  });

  it('offers a way back to the designs', () => {
    const cloud = fakeCloud(null);
    renderLogin(ok(cloud.services));
    expect(screen.getByRole('button', { name: /Back to your designs/ })).toBeTruthy();
  });
});
