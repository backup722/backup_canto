import type { Server } from "node:http";
import { observability } from "../observability/runtime.js";

export async function settleShutdown(steps: (() => unknown)[]): Promise<void> {
  const results = await Promise.allSettled(steps.map(step => Promise.resolve().then(step)));
  if (results.some(result => result.status === "rejected")) throw new Error("Shutdown cleanup failed");
}

export function installShutdown(service: string, timeoutMs: number, stop: () => Promise<void>): void {
  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => {
      observability.logger.error({ event: "shutdown.deadline", component: service, timeoutMs });
      process.exit(1);
    }, timeoutMs);
    observability.logger.info({ event: "shutdown.started", component: service });
    void Promise.resolve().then(stop).then(() => {
      observability.logger.info({ event: "shutdown.completed", component: service });
    }, () => {
      observability.logger.error({ event: "shutdown.failed", component: service });
      process.exitCode = 1;
    }).finally(() => clearTimeout(deadline));
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

export function createHttpDrain(server: Server): () => Promise<void> {
  let draining = false;
  server.prependListener("request", (_, response) => {
    response.once("finish", () => {
      if (draining) setImmediate(() => server.closeIdleConnections());
    });
  });
  return () => {
    draining = true;
    return new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  };
}
