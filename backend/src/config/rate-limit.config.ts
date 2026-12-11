import type { BurstLimiterConfig, CooldownConfig, EndpointRateLimitConfig, FixedWindowConfig } from "../infrastructure/rate-limit/rate-limit.types.js";

export const authCooldownConfig: CooldownConfig = {
  delaysSeconds: [30, 60, 300, 900],
  terminalBlockSeconds: 86_400,
};

const normalApiLimit: BurstLimiterConfig = {
  sustained: {
    points: 100,
    durationSeconds: 60,
    keyPrefix: "rl:api:normal",
    blockDurationSeconds: 0,
  },
  burst: {
    points: 20,
    durationSeconds: 10,
    keyPrefix: "rl:api:normal:burst",
    blockDurationSeconds: 0,
  },
};

const mutationLimit: BurstLimiterConfig = {
  sustained: {
    points: 60,
    durationSeconds: 60,
    keyPrefix: "rl:api:mutation",
    blockDurationSeconds: 0,
  },
  burst: {
    points: 10,
    durationSeconds: 10,
    keyPrefix: "rl:api:mutation:burst",
    blockDurationSeconds: 0,
  },
};

const playlistImportLimit: BurstLimiterConfig = {
  sustained: {
    points: 10,
    durationSeconds: 3_600,
    keyPrefix: "rl:playlist:import",
    blockDurationSeconds: 0,
  },
  burst: {
    points: 2,
    durationSeconds: 600,
    keyPrefix: "rl:playlist:import:burst",
    blockDurationSeconds: 0,
  },
};

function fixedWindow(input: {
  points: number;
  durationSeconds: number;
  keyPrefix: string;
  blockDurationSeconds?: number;
}): FixedWindowConfig {
  return {
    points: input.points,
    durationSeconds: input.durationSeconds,
    keyPrefix: input.keyPrefix,
    blockDurationSeconds: input.blockDurationSeconds ?? 0,
  };
}

export const rateLimitConfigs = {
  clerkProvisioningIdentity: {
    name: "clerk-provisioning-identity",
    algorithm: "fixed-window",
    keyDimensions: ["userId"],
    fixedWindow: fixedWindow({ points: 5, durationSeconds: 60, keyPrefix: "rl:clerk:provisioning:identity" }),
  },
  clerkProvisioningIp: {
    name: "clerk-provisioning-ip",
    algorithm: "fixed-window",
    keyDimensions: ["ip"],
    fixedWindow: fixedWindow({ points: 20, durationSeconds: 60, keyPrefix: "rl:clerk:provisioning:ip" }),
  },
  normalApi: {
    name: "normal-api",
    algorithm: "bursty",
    keyDimensions: ["userId"],
    burst: normalApiLimit,
  },
  mutation: {
    name: "mutation",
    algorithm: "bursty",
    keyDimensions: ["userId"],
    burst: mutationLimit,
  },
  playlistImport: {
    name: "playlist-import",
    algorithm: "bursty",
    keyDimensions: ["userId"],
    burst: playlistImportLimit,
  },
  videoToggle: {
    name: "video-toggle",
    algorithm: "bursty",
    keyDimensions: ["userId"],
    burst: mutationLimit,
  },
  deleteOperation: {
    name: "delete-operation",
    algorithm: "bursty",
    keyDimensions: ["userId"],
    burst: {
      sustained: {
        points: 30,
        durationSeconds: 60,
        keyPrefix: "rl:api:delete",
        blockDurationSeconds: 0,
      },
      burst: {
        points: 5,
        durationSeconds: 10,
        keyPrefix: "rl:api:delete:burst",
        blockDurationSeconds: 0,
      },
    },
  },
  clipMutation: {
    name: "clip-mutation",
    algorithm: "bursty",
    keyDimensions: ["userId"],
    burst: {
      sustained: { ...mutationLimit.sustained, keyPrefix: "rl:api:clip" },
      burst: { ...mutationLimit.burst, keyPrefix: "rl:api:clip:burst" },
    },
  },
  noteMutation: {
    name: "note-mutation",
    algorithm: "bursty",
    keyDimensions: ["userId"],
    burst: mutationLimit,
  },
} satisfies Record<string, EndpointRateLimitConfig>;
