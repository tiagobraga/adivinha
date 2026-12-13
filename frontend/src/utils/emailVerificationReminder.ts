const SESSION_DEFER_KEY = "advinha_just_signed_up_uid";

/** Remember the user just signed up via an invite so we don't block their first entry. */
export function deferEmailVerificationBanner(userId: string): void {
  try {
    window.sessionStorage.setItem(SESSION_DEFER_KEY, userId);
  } catch {
    // ignore storage restrictions
  }
}

/** Clear any deferred verification flag (used on login/logout so the next visit reminds them). */
export function clearDeferredEmailVerificationBanner(): void {
  try {
    window.sessionStorage.removeItem(SESSION_DEFER_KEY);
  } catch {
    // ignore storage restrictions
  }
}

/** Check if the email verification reminder was deferred during the current signup session. */
export function isEmailVerificationBannerDeferred(userId: string): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_DEFER_KEY) === userId;
  } catch {
    return false;
  }
}
