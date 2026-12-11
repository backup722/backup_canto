import axios from 'axios';
import { baseURL } from '../api/SummaryApi.js';

export function createClerkTransport(trustedBaseURL) {
  let binding = null;
  let epoch = 0;
  const stale = () => new axios.CanceledError('Authentication session changed');
  const matches = (expected) => {
    const current = expected?.getSession();
    return binding === expected && current?.id === expected.sessionId && current?.user?.id === expected.userId;
  };
  return {
    bind(next) { epoch++; binding = next; },
    clear() { epoch++; binding = null; },
    sessionEpoch: () => epoch,
    async authorize(config) {
      if (config.requestSessionEpoch !== undefined && config.requestSessionEpoch !== epoch) throw stale();
      const expected = binding;
      const version = epoch;
      if (!expected || !matches(expected)) throw stale();
      const target = new URL(axios.getUri(config));
      const origin = new URL(trustedBaseURL).origin;
      if (target.origin !== origin || !target.pathname.startsWith('/api/') ||
          (target.pathname.startsWith('/api/auth/') && target.pathname !== '/api/auth/me')) {
        throw new Error('This endpoint is not available with Clerk authentication');
      }
      const pinned = expected.getSession();
      const token = await pinned.getToken();
      if (epoch !== version || !matches(expected) || !token) throw stale();
      config.headers.set('Authorization', `Bearer ${token}`);
      config.withCredentials = false;
      config._clerkEpoch = version;
      config._clerkBinding = expected;
      return config;
    },
    assertCurrent(config) {
      if (config?._clerkEpoch !== epoch || !matches(config?._clerkBinding)) throw stale();
    },
  };
}
export const clerkTransport = createClerkTransport(baseURL);
