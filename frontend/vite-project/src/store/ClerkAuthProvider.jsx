import { useAuth as useClerkAuth, useClerk } from '@clerk/react';
import { Fragment, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { AuthContext } from './useAuth';
import { playlistStore } from './playlistStore';
import AXIOS_INSTANCE, { AUTH_EXPIRED_EVENT } from '../api/axiosInstance';
import { clerkTransport } from '../auth/clerkTransport';
import { adapterValue, createSessionModel, parseLocalUser, SessionProblem } from '../auth/clerkSessionModel';

export function ClerkAuthProvider({ children }) {
  const { isLoaded, isSignedIn, userId, sessionId } = useClerkAuth({ treatPendingAsSignedOut: true });
  const clerk = useClerk();
  const [model] = useState(() => createSessionModel({
    reset() {
      clerkTransport.clear();
      playlistStore.getState().resetSession();
      playlistStore.getState().migrateLegacySelection();
    },
    onUserVerified: user => playlistStore.getState().restoreSelection(user.id),
    async loadUser(signal, expected) {
      clerkTransport.bind({ ...expected, getSession: () => clerk.session });
      try {
        const response = await AXIOS_INSTANCE.get('/api/auth/me', { signal, timeout: 15000 });
        return parseLocalUser(response.data);
      } catch (error) {
        const status = error.response?.status;
        throw new SessionProblem(status || 503, status === 403
          ? 'This sign-in is not linked to a Canto account, or its access has been disabled. Ask your administrator to review your access; retrying will not link accounts automatically. Your notes and progress have not been moved. Or sign out and choose another account.'
          : status === 401 ? 'Your session could not be verified. Sign out and sign in again.'
          : status === 429 ? 'Too many account setup attempts. Wait a minute, then retry or sign out.'
          : 'Could not verify your local account. Check your connection and retry, or sign out.');
      }
    },
    signOut: (activeSessionId) => clerk.signOut({ sessionId: activeSessionId }),
    openSignIn: () => clerk.openSignIn({}),
    openSignUp: () => clerk.openSignUp({}),
  }));
  const snapshot = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const key = isSignedIn && userId && sessionId ? `${userId}:${sessionId}` : null;
  useLayoutEffect(() => {
    model.activate();
    const expired = () => model.retrySession();
    window.addEventListener(AUTH_EXPIRED_EVENT, expired);
    return () => { window.removeEventListener(AUTH_EXPIRED_EVENT, expired); model.dispose(); };
  }, [model]);
  useLayoutEffect(() => {
    model.updateSession({ key, sessionId: sessionId ?? null, userId: userId ?? null, isLoaded, isSignedIn: isSignedIn === true });
  }, [model, key, sessionId, userId, isLoaded, isSignedIn]);
  const value = adapterValue(snapshot, { key, isLoaded, isSignedIn: isSignedIn === true }, model);
  return <AuthContext.Provider value={{ ...value, isSignedIn: isSignedIn === true }}>
    <Fragment key={key || 'signed-out'}>{children}</Fragment>
  </AuthContext.Provider>;
}
