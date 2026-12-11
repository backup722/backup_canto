import { z } from 'zod';

export const MAX_REHEARSAL_BYTES = 2 * 1024 * 1024;
const MAX_ROWS = 10_000;
const localId = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const subject = z.string().min(6).max(128).regex(/^user_[A-Za-z0-9_-]+$/);
const issuer = z.string().max(2048).refine(isExactHttpsOrigin);
const mapping = z.object({ issuer, subject, userId: localId }).strict();
const manifestSchema = z.object({ version: z.literal(1), mappings: z.array(mapping).max(MAX_ROWS) }).strict();
const snapshotSchema = z.object({
  version: z.literal(1),
  users: z.array(z.object({ id: localId }).strict()).max(MAX_ROWS),
  identities: z.array(mapping.extend({ enabled: z.boolean() }).strict()).max(MAX_ROWS),
  tombstones: z.array(z.object({ issuer, subject }).strict()).max(MAX_ROWS),
}).strict();

export function isExactHttpsOrigin(value: string): boolean {
  try { const url = new URL(value); return url.protocol === 'https:' && url.origin === value && !url.username && !url.password; }
  catch { return false; }
}
export class RehearsalInputError extends Error {
  constructor() { super('Invalid rehearsal input. Check the documented schema and limits; no input values are logged.'); }
}
export function parseBoundedJson(bytes: Uint8Array): unknown {
  if (bytes.byteLength > MAX_REHEARSAL_BYTES) throw new RehearsalInputError();
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw new RehearsalInputError(); }
}
export type RehearsalIssue = {
  source: 'manifest' | 'snapshot'; row: number;
  code: 'UNTRUSTED_ISSUER' | 'DUPLICATE_LOCAL_USER' | 'DUPLICATE_IDENTITY' | 'MISSING_LOCAL_USER' | 'IDENTITY_CONFLICT' | 'IDENTITY_DISABLED' | 'IDENTITY_DELETED';
};
export interface RehearsalReport {
  mode: 'offline-read-only'; readyForReview: boolean; authorizationGranted: false;
  counts: { requested: number; newMappings: number; unchangedMappings: number; blockedMappings: number; snapshotIssues: number };
  issues: RehearsalIssue[];
}
export function rehearseIdentityMappings(manifestInput: unknown, snapshotInput: unknown, trustedIssuer: string): RehearsalReport {
  const manifest = manifestSchema.safeParse(manifestInput); const snapshot = snapshotSchema.safeParse(snapshotInput);
  if (!isExactHttpsOrigin(trustedIssuer) || trustedIssuer.length > 2048 || !manifest.success || !snapshot.success) throw new RehearsalInputError();
  const issues: RehearsalIssue[] = [];
  const users = new Set<string>();
  snapshot.data.users.forEach((user, index) => {
    if (users.has(user.id)) issues.push({ source: 'snapshot', row: index + 1, code: 'DUPLICATE_LOCAL_USER' });
    users.add(user.id);
  });
  const existing = new Map<string, (typeof snapshot.data.identities)[number]>();
  const key = (entry: { issuer: string; subject: string }) => JSON.stringify([entry.issuer, entry.subject]);
  snapshot.data.identities.forEach((entry, index) => {
    if (existing.has(key(entry))) issues.push({ source: 'snapshot', row: index + 1, code: 'DUPLICATE_IDENTITY' });
    if (!users.has(entry.userId)) issues.push({ source: 'snapshot', row: index + 1, code: 'MISSING_LOCAL_USER' });
    existing.set(key(entry), entry);
  });
  const tombstones = new Set<string>();
  snapshot.data.tombstones.forEach((entry, index) => {
    if (tombstones.has(key(entry))) issues.push({ source: 'snapshot', row: index + 1, code: 'DUPLICATE_IDENTITY' });
    tombstones.add(key(entry));
  });
  const snapshotIssues = issues.length;
  const frequencies = new Map<string, number>();
  for (const entry of manifest.data.mappings) frequencies.set(key(entry), (frequencies.get(key(entry)) ?? 0) + 1);
  let newMappings = 0; let unchangedMappings = 0; let blockedMappings = 0;
  manifest.data.mappings.forEach((entry, index) => {
    const codes: RehearsalIssue['code'][] = [];
    if (entry.issuer !== trustedIssuer) codes.push('UNTRUSTED_ISSUER');
    if ((frequencies.get(key(entry)) ?? 0) > 1) codes.push('DUPLICATE_IDENTITY');
    if (!users.has(entry.userId)) codes.push('MISSING_LOCAL_USER');
    const prior = existing.get(key(entry));
    if (prior && prior.userId !== entry.userId) codes.push('IDENTITY_CONFLICT');
    if (prior && !prior.enabled) codes.push('IDENTITY_DISABLED');
    if (tombstones.has(key(entry))) codes.push('IDENTITY_DELETED');
    for (const code of codes) issues.push({ source: 'manifest', row: index + 1, code });
    if (codes.length || snapshotIssues) blockedMappings++;
    else if (prior) unchangedMappings++;
    else newMappings++;
  });
  return {
    mode: 'offline-read-only', readyForReview: issues.length === 0, authorizationGranted: false,
    counts: { requested: manifest.data.mappings.length, newMappings, unchangedMappings, blockedMappings, snapshotIssues }, issues,
  };
}
