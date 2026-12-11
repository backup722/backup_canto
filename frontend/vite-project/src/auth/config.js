export const clerkPublishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
export function configurationError(key = clerkPublishableKey) {
  if (!/^pk_(test|live)_[A-Za-z0-9+/=_-]+$/.test(key || '')) {
    return 'Clerk sign-in is not configured. Set VITE_CLERK_PUBLISHABLE_KEY and restart the app.';
  }
  return null;
}
