import { environment } from "../../config/environment.js";
import prisma from "../../config/database.js";
import type { IdentityStore } from "../../middleware/clerk-authentication.js";
import { provisionClerkUser } from "./clerk-provisioning.js";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { rateLimitConfigs } from "../../config/rate-limit.config.js";

export const authIdentityStore: IdentityStore = {
  async findEnabledUser(issuer, subject, ip) {
    const identity = await prisma.authIdentity.findUnique({
      where: { issuer_subject: { issuer, subject } },
      select: {
        enabled: true,
        user: { select: { id: true, name: true, email: true, avatar: true, isEmailVerified: true } },
      },
    });
    if (environment.clerkLifecycle.enabled && (!identity || identity.enabled)) {
      const tombstones = await prisma.$queryRaw<Array<{ subject: string }>>`
        SELECT subject FROM auth_identity_tombstones WHERE issuer=${issuer} AND subject=${subject}`;
      if (tombstones.length) return null;
    }
    if (!identity && environment.clerkLifecycle.enabled && environment.auth.provisioningEnabled && issuer === environment.auth.clerk.issuer) {
      if (!ip || !isIP(ip)) throw new Error('Provisioning request IP is unavailable');
      const { rateLimitService } = await import('../../infrastructure/rate-limit/rate-limit.service.js');
      const userId = createHash('sha256').update(JSON.stringify([issuer, subject])).digest('hex');
      await rateLimitService.consume(rateLimitConfigs.clerkProvisioningIdentity, { userId });
      await rateLimitService.consume(rateLimitConfigs.clerkProvisioningIp, { ip });
      const { createClerkClient } = await import('@clerk/express');
      const client = createClerkClient({ ...environment.auth.clerk, telemetry: { disabled: true } });
      let profile;
      try { profile = await client.users.getUser(subject); }
      catch (error) {
        if ((error as { status?: number })?.status === 404) return null;
        throw error;
      }
      return provisionClerkUser(prisma, issuer, subject, profile);
    }
    return identity?.enabled ? identity.user : null;
  },
};
