const KEY = 'oc:login-next';

/**
 * Sign-in should return people to wherever they were ("Sign in to sync" in the editor,
 * for example) instead of dropping them on an account page. The destination is remembered
 * in sessionStorage — it survives the Google popup round-trip and is consumed on success.
 */
export function rememberLoginNext(hash: string): void {
  try {
    sessionStorage.setItem(KEY, hash);
  } catch {
    // Private-mode browsers without sessionStorage fall back to the default destination.
  }
}

export function consumeLoginNext(): string | null {
  try {
    const value = sessionStorage.getItem(KEY);
    if (value) sessionStorage.removeItem(KEY);
    return value;
  } catch {
    return null;
  }
}
