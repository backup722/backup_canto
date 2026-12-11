-- Additive auth-only metadata. No accounts are linked, enabled, imported or removed.
CREATE TABLE auth_lifecycle_events (
  issuer TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "payloadHash" TEXT NOT NULL,
  subject TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT auth_lifecycle_events_pkey PRIMARY KEY (issuer, "eventId"),
  CONSTRAINT auth_lifecycle_events_hash CHECK ("payloadHash" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT auth_lifecycle_events_type CHECK ("eventType" IN ('user.created','user.updated','user.deleted'))
);
CREATE TABLE auth_identity_tombstones (
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  "sourceEventId" TEXT NOT NULL,
  "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT auth_identity_tombstones_pkey PRIMARY KEY (issuer, subject)
);
-- Tombstones intentionally have no FK to users/identities: unknown deleted subjects must be retained.
