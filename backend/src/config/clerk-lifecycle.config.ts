import { exactOrigin } from './auth.config.js';

export type ClerkLifecycleConfig = { enabled: false } | {
  enabled: true; issuer: string; instanceId: string; signingSecret: string;
};
export function readClerkLifecycleConfig(env: NodeJS.ProcessEnv): ClerkLifecycleConfig {
  const enabled = env.CLERK_LIFECYCLE_ENABLED ?? 'false';
  if (enabled === 'false') return Object.freeze({ enabled: false });
  if (enabled !== 'true') throw new Error('CLERK_LIFECYCLE_ENABLED must be true or false');
  const issuer = exactOrigin(env.CLERK_ISSUER?.trim() ?? '');
  const instanceId = env.CLERK_WEBHOOK_INSTANCE_ID?.trim() ?? '';
  if (!/^[A-Za-z0-9_-]{1,255}$/.test(instanceId)) throw new Error('Invalid CLERK_WEBHOOK_INSTANCE_ID');
  const signingSecret = env.CLERK_WEBHOOK_SIGNING_SECRET?.trim() ?? '';
  if (!/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(signingSecret) || Buffer.from(signingSecret.slice(6), 'base64').length < 24) {
    throw new Error('Invalid CLERK_WEBHOOK_SIGNING_SECRET');
  }
  return Object.freeze({ enabled: true, issuer, instanceId, signingSecret });
}
