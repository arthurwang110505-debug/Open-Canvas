import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createMemoryProjectOrganizationStore,
  createMemoryProjectStore,
  type ProjectStore,
} from '@opencanvas/storage';
import type { Result } from '@opencanvas/document';
import { AccountDashboard } from './AccountDashboard';
import { ProjectsProvider } from '../projects/ProjectsProvider';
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

function fakeCloud(initialUser: CloudUser | null, cloudProjects: ProjectStore) {
  let user = initialUser;
  const auth: CloudAuth = {
    currentUser: () => user,
    observe: (listener) => {
      void listener;
      return () => undefined;
    },
    signIn: (email) => {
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
  return { services: { auth, projects: cloudProjects } satisfies CloudServices };
}

function servicesFactory(
  result: Result<CloudServices, CloudError>,
): (config: FirebaseConfig) => Promise<Result<CloudServices, CloudError>> {
  return () => Promise.resolve(result);
}

function renderAccount(
  options: {
    createServices?: (config: FirebaseConfig) => Promise<Result<CloudServices, CloudError>>;
    local?: ProjectStore;
  } = {},
) {
  const store = options.local ?? createMemoryProjectStore();
  return {
    store,
    view: render(
      <ProjectsProvider
        services={{
          store,
          organization: createMemoryProjectOrganizationStore(),
          backend: 'memory',
          download: () => undefined,
        }}
      >
        <AccountDashboard createServices={options.createServices} />
      </ProjectsProvider>,
    ),
  };
}

describe('AccountDashboard', () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = '';
    for (const key of Object.keys(OWNER_ENV)) vi.stubEnv(key, '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('offers sign-in with the deployment cloud when the owner config is set', async () => {
    const user = userEvent.setup();
    for (const [key, value] of Object.entries(OWNER_ENV)) vi.stubEnv(key, value);
    const cloud = fakeCloud(null, createMemoryProjectStore());
    renderAccount({ createServices: servicesFactory(ok(cloud.services)) });

    // No paste step: the owner config connects straight to the auth form.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeTruthy();
    });
    expect(screen.queryByLabelText(/Firebase web app config/i)).toBeNull();

    await user.click(screen.getByRole('button', { name: /Continue with Google/ }));
    await waitFor(() => {
      expect(screen.getByText('google@example.com')).toBeTruthy();
      // The owner-cloud wording shows in the header note and the profile badge.
      expect(screen.getAllByText(/OpenCanvas cloud sync/).length).toBeGreaterThan(0);
    });
  });

  it('shows usage and syncs on demand', async () => {
    const user = userEvent.setup();
    for (const [key, value] of Object.entries(OWNER_ENV)) vi.stubEnv(key, value);
    const local = createMemoryProjectStore();
    const cloudProjects = createMemoryProjectStore();
    const cloud = fakeCloud({ uid: 'u1', email: 'me@example.com' }, cloudProjects);
    renderAccount({ createServices: servicesFactory(ok(cloud.services)), local });

    await waitFor(() => {
      expect(screen.getByText('me@example.com')).toBeTruthy();
    });

    // Empty stores → both counts show 0; nothing has synced yet.
    await waitFor(() => {
      expect(screen.getByText('Designs on this device')).toBeTruthy();
      expect(screen.getAllByText('Never').length).toBeGreaterThan(0);
    });

    await user.click(screen.getByRole('button', { name: /Sync now/ }));
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Pushed 0');
    });
  });

  it('signs out back to the sign-in form', async () => {
    const user = userEvent.setup();
    for (const [key, value] of Object.entries(OWNER_ENV)) vi.stubEnv(key, value);
    const cloud = fakeCloud({ uid: 'u1', email: 'me@example.com' }, createMemoryProjectStore());
    renderAccount({ createServices: servicesFactory(ok(cloud.services)) });

    await waitFor(() => {
      expect(screen.getByText('me@example.com')).toBeTruthy();
    });
    await user.click(screen.getByRole('button', { name: /Sign out/ }));
    await waitFor(() => {
      expect(screen.queryByText('me@example.com')).toBeNull();
      expect(screen.getByRole('button', { name: /Continue with Google/ })).toBeTruthy();
    });
  });

  it('shows an honest unconfigured state without a deployment cloud', () => {
    renderAccount({ createServices: servicesFactory(ok(fakeCloud(null, createMemoryProjectStore()).services)) });

    expect(screen.getByText('Cloud sync is not available yet')).toBeTruthy();
    // Nothing for the user to configure: no paste form, no sign-in form.
    expect(screen.queryByLabelText(/Firebase web app config/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Continue with Google/ })).toBeNull();
  });

  it('surfaces startup failures', async () => {
    for (const [key, value] of Object.entries(OWNER_ENV)) vi.stubEnv(key, value);
    renderAccount({
      createServices: servicesFactory(err(cloudError('network', 'Firebase could not start: nope'))),
    });

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Firebase could not start');
    });
  });

  it('links back to the designs', () => {
    for (const [key, value] of Object.entries(OWNER_ENV)) vi.stubEnv(key, value);
    const cloud = fakeCloud(null, createMemoryProjectStore());
    renderAccount({ createServices: servicesFactory(ok(cloud.services)) });
    expect(screen.getByRole('button', { name: /Back to designs/ })).toBeTruthy();
  });
});
