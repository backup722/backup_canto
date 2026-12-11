import { createPublicKey } from "node:crypto";

export interface ClerkAuthConfig {
  publishableKey: string;
  secretKey: string;
  jwtKey: string;
  issuer: string;
  authorizedParties: readonly string[];
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Missing required configuration: ${name}`);
  return value;
}

export function exactOrigin(value: string, allowLocalHttp = false): string {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    url.origin !== value ||
    url.username ||
    url.password ||
    (url.protocol !== "https:" &&
      !(allowLocalHttp && local && url.protocol === "http:"))
  ) {
    throw new Error(
      "Expected an exact HTTPS origin (HTTP is allowed only for loopback authorized parties)",
    );
  }
  return value;
}

export function readClerkAuthConfig(env: NodeJS.ProcessEnv): ClerkAuthConfig {
  const publishableKey = required(env, "CLERK_PUBLISHABLE_KEY");
  if (!/^pk_(?:test|live)_[A-Za-z0-9_-]+={0,2}$/.test(publishableKey)) {
    throw new Error("Invalid Clerk publishable key");
  }
  const secretKey = required(env, "CLERK_SECRET_KEY");
  if (!/^sk_(?:test|live)_[A-Za-z0-9]+$/.test(secretKey))
    throw new Error("Invalid server-only Clerk secret key");
  if (publishableKey.split("_")[1] !== secretKey.split("_")[1])
    throw new Error("Clerk key environments must match");
  const jwtKey = required(env, "CLERK_JWT_KEY").replace(/\\n/g, "\n");
  if (
    /PRIVATE KEY/.test(jwtKey) ||
    !jwtKey.includes("-----BEGIN PUBLIC KEY-----") ||
    !jwtKey.includes("-----END PUBLIC KEY-----")
  ) {
    throw new Error(
      "CLERK_JWT_KEY must contain the public PEM verification key, never a private key",
    );
  }
  const publicKey = createPublicKey(jwtKey);
  if (
    publicKey.asymmetricKeyType !== "rsa" ||
    (publicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
  ) {
    throw new Error(
      "CLERK_JWT_KEY must be an RSA public key of at least 2048 bits",
    );
  }
  const issuer = exactOrigin(required(env, "CLERK_ISSUER"));
  const frontendHost = Buffer.from(
    publishableKey.replace(/^pk_(?:test|live)_/, ""),
    "base64",
  ).toString("utf8");
  if (frontendHost !== `${new URL(issuer).host}$`)
    throw new Error("Issuer must match the publishable key instance");
  const parties = required(env, "CLERK_AUTHORIZED_PARTIES")
    .split(",")
    .map((s) => exactOrigin(s.trim(), true));
  if (!parties.length)
    throw new Error("At least one authorized party is required");
  return Object.freeze({
    publishableKey,
    secretKey,
    jwtKey,
    issuer,
    authorizedParties: Object.freeze([...new Set(parties)]),
  });
}

export type AuthConfig = {
  clerk: ClerkAuthConfig;
  provisioningEnabled: boolean;
};
export function readAuthConfig(env: NodeJS.ProcessEnv): AuthConfig {
  const provisioning = env.CLERK_PROVISIONING_ENABLED ?? "false";
  if (!["true", "false"].includes(provisioning))
    throw new Error("CLERK_PROVISIONING_ENABLED must be true or false");
  if (provisioning === "true" && env.CLERK_LIFECYCLE_ENABLED !== "true") {
    throw new Error("Clerk provisioning requires lifecycle protection");
  }
  return Object.freeze({
    clerk: readClerkAuthConfig(env),
    provisioningEnabled: provisioning === "true",
  });
}
