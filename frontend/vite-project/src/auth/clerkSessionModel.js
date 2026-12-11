class SessionProblem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.name = "SessionProblem";
  }
  status;
}
function parseLocalUser(payload) {
  if (!payload || typeof payload !== "object" || !("user" in payload)) {
    throw new SessionProblem(502, "The API returned an invalid local user.");
  }
  const user = payload.user;
  if (!user || typeof user !== "object" || !("id" in user) || typeof user.id !== "string" || user.id.length === 0 || !("name" in user) || typeof user.name !== "string" || !("email" in user) || typeof user.email !== "string") {
    throw new SessionProblem(502, "The API returned an invalid local user.");
  }
  return Object.freeze({
    id: user.id,
    name: user.name,
    email: user.email,
    ..."avatar" in user && (user.avatar === null || typeof user.avatar === "string") ? { avatar: user.avatar } : {},
    ..."isEmailVerified" in user && typeof user.isEmailVerified === "boolean" ? { isEmailVerified: user.isEmailVerified } : {}
  });
}
function createSessionModel(deps) {
  let input = { key: null, sessionId: null, userId: null, isLoaded: false, isSignedIn: false };
  let snapshot = Object.freeze({
    key: null,
    user: null,
    loading: false,
    error: null,
    hydrating: true,
    sessionError: null
  });
  let epoch = 0;
  let alive = true;
  let request = null;
  let blockedKey = null;
  let logoutJob = null;
  const listeners = /* @__PURE__ */ new Set();
  function publish(next) {
    if (!alive) return;
    snapshot = Object.freeze({ ...snapshot, ...next });
    listeners.forEach((listener) => listener());
  }
  function invalidate() {
    deps.reset?.();
    epoch += 1;
    request?.abort();
    request = null;
  }
  function retrySession() {
    if (!alive || !input.isLoaded || !input.isSignedIn || !input.key || blockedKey === input.key) return;
    invalidate();
    const generation = epoch;
    const key = input.key;
    const controller = new AbortController();
    request = controller;
    publish({ key, user: null, hydrating: true, sessionError: null });
    const expected = Object.freeze({ ...input });
    void deps.loadUser(controller.signal, expected).then((user) => {
      if (alive && generation === epoch && input.key === key) {
        deps.onUserVerified?.(user);
        publish({ user });
      }
    }).catch((problem) => {
      if (alive && generation === epoch && !controller.signal.aborted) {
        publish({ user: null, sessionError: problem instanceof SessionProblem ? problem.message : "Could not verify the local account. Retry or sign out." });
      }
    }).finally(() => {
      if (alive && generation === epoch) {
        request = null;
        publish({ hydrating: false });
      }
    });
  }
  function updateSession(next) {
    if (!alive) return;
    const same = next.key === input.key && next.sessionId === input.sessionId && next.userId === input.userId && next.isLoaded === input.isLoaded && next.isSignedIn === input.isSignedIn;
    if (same) return;
    invalidate();
    input = next;
    if (next.key && next.key !== blockedKey || next.isLoaded && !next.isSignedIn) blockedKey = null;
    publish({
      key: next.key,
      user: null,
      loading: false,
      error: null,
      hydrating: !next.isLoaded,
      sessionError: null
    });
    if (next.isLoaded && next.isSignedIn) retrySession();
  }
  function openModal(which, args) {
    if (args.length) return Promise.reject(new Error("Use Clerk UI; raw credential arguments are not accepted."));
    if (!alive || !input.isLoaded || snapshot.loading) {
      return Promise.reject(new Error("Authentication is not ready."));
    }
    publish({ error: null });
    try {
      if (which === "login") deps.openSignIn();
      else deps.openSignUp();
      return Promise.resolve({ success: false, pending: true });
    } catch {
      publish({ error: "The sign-in window could not be opened. Please retry." });
      return Promise.reject(new Error("Authentication UI is unavailable."));
    }
  }
  const login = (...args) => openModal("login", args);
  const register = (...args) => openModal("register", args);
  function logout() {
    if (!alive || !input.key || !input.sessionId) return Promise.resolve();
    const key = input.key;
    const sessionId = input.sessionId;
    if (logoutJob?.key === key) return logoutJob.promise;
    invalidate();
    blockedKey = key;
    publish({ user: null, loading: true, hydrating: false, error: null, sessionError: null });
    const promise = Promise.resolve().then(() => deps.signOut(sessionId)).catch(() => {
      if (alive && logoutJob?.promise === promise) {
        if (blockedKey === key) blockedKey = null;
        if (input.key === key || !input.isLoaded && input.key === null) {
          publish({ error: "Sign-out failed. Retry sign-out or verify your session again." });
        }
      }
      throw new Error("Sign-out failed.");
    }).finally(() => {
      if (alive && logoutJob?.promise === promise && (input.key === key || !input.isLoaded && input.key === null)) publish({ loading: false });
      if (logoutJob?.promise === promise) logoutJob = null;
    });
    logoutJob = { key, promise };
    return promise;
  }
  function setUser(user) {
    if (user !== null) throw new Error("Local identity is server-owned; setUser only accepts null.");
    invalidate();
    publish({ user: null });
    retrySession();
  }
  function setError(message) {
    publish({ error: message });
  }
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    updateSession,
    retrySession,
    login,
    register,
    logout,
    setUser,
    setError,
    activate: () => {
      alive = true;
      input = { key: null, sessionId: null, userId: null, isLoaded: false, isSignedIn: false };
    },
    dispose: () => {
      invalidate();
      alive = false;
      listeners.clear();
    }
  };
}
function adapterValue(snapshot, input, actions) {
  const current = input.isLoaded && input.isSignedIn && input.key === snapshot.key;
  return {
    user: current ? snapshot.user : null,
    loading: current ? snapshot.loading : false,
    error: input.key === snapshot.key ? snapshot.error : null,
    hydrating: !input.isLoaded || input.isSignedIn && (!current || snapshot.hydrating),
    sessionError: current ? snapshot.sessionError : null,
    retrySession: actions.retrySession,
    login: actions.login,
    register: actions.register,
    logout: actions.logout,
    setUser: actions.setUser,
    setError: actions.setError
  };
}
export {
  SessionProblem,
  adapterValue,
  createSessionModel,
  parseLocalUser
};
