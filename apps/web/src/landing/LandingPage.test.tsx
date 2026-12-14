import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LandingPage } from './LandingPage';

describe('LandingPage', () => {
  beforeEach(() => {
    window.location.hash = '';
    Element.prototype.scrollIntoView = vi.fn();
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    window.location.hash = '';
  });

  it('shows the hero, features and honest FAQ', () => {
    render(<LandingPage />);

    expect(screen.getByRole('heading', { level: 1, name: /Design anything/i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Everything you need to finish the job/i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /From blank canvas to finished file/i })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Straight answers/i })).toBeTruthy();

    // Marketing copy stays honest: no counts, no AI claims, cloud is optional and user-supplied.
    expect(screen.getAllByText(/your own Firebase project/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/unlimited projects/i)).toBeNull();
  });

  it('routes the main calls to action to the app and the login page', async () => {
    const user = userEvent.setup();
    render(<LandingPage />);

    await user.click(screen.getAllByRole('button', { name: /Start designing/ })[0]!);
    expect(window.location.hash).toBe('#/app');

    // Scope to the page header — the footer repeats both links.
    const banner = screen.getByRole('banner');
    await user.click(within(banner).getByRole('button', { name: 'Sign in' }));
    expect(window.location.hash).toBe('#/login');

    await user.click(within(banner).getByRole('button', { name: /Open the app/ }));
    expect(window.location.hash).toBe('#/app');
  });

  it('opens FAQ answers on demand', async () => {
    const user = userEvent.setup();
    render(<LandingPage />);

    const summary = screen.getByText('Do I need an account?');
    const details = summary.closest('details');
    expect(details).toBeTruthy();
    expect(details!.open).toBe(false);

    await user.click(summary);
    expect(details!.open).toBe(true);
    expect(
      within(details as HTMLElement).getByText(/without ever signing in/),
    ).toBeTruthy();
  });
});
