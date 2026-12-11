import { setTimeout as delay } from "node:timers/promises";
import { settleShutdown } from "../../app/shutdown.js";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { observability, type DeliveryOutcome } from "../../observability/runtime.js";
type Delivery = { runId: string };

export function createDurableDeliveryWorker(
  url: string,
  queueName: string,
  reserveDispatch: () => Promise<{ id: string }[]>,
  process: (id: string) => Promise<DeliveryOutcome>,
) {
  const stop = new AbortController();
  const producer = new Redis(url, { enableOfflineQueue: false, maxRetriesPerRequest: 0, commandTimeout: 3_000 });
  producer.on("error", () => observability.logger.error({ event: "queue.dispatch.redis_error", queue: queueName }));
  let queue: Queue<Delivery, null, "sync"> | undefined;
  async function dispatchQueue() {
    if (!queue) {
      queue = new Queue<Delivery, null, "sync">(queueName, {
        connection: producer,
        defaultJobOptions: { attempts: 1, removeOnComplete: true, removeOnFail: true },
      });
      queue.on("error", () => {});
      try {
        await queue.waitUntilReady();
      } catch (error) {
        const failed = queue;
        queue = undefined;
        await failed.close();
        throw error;
      }
    }
    return queue;
  }

  const worker = new Worker<Delivery, null, "sync">(queueName, async job => {
    const id = job.data?.runId;
    if (job.name !== "sync" || !id || id !== job.id || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) {
      observability.logger.warn({ event: "queue.delivery.invalid", queue: queueName });
      throw new Error("Invalid durable delivery");
    }
    await observability.delivery(queueName, id, () => process(id));
    return null;
  }, { connection: { url, maxRetriesPerRequest: null }, concurrency: 1 });
  worker.on("error", () => observability.logger.error({ event: "queue.worker.redis_error", queue: queueName }));

  const dispatch = (async () => {
    while (!stop.signal.aborted) {
      try {
        if (producer.status === "ready") {
          const queue = await dispatchQueue();
          if (!stop.signal.aborted) {
            const due = await reserveDispatch();
            if (due.length) await queue.addBulk(due.map(({ id }) => ({ name: "sync", data: { runId: id }, opts: { jobId: id } })));
          }
        }
      } catch {
        observability.logger.error({ event: "queue.dispatch.failed", queue: queueName });
      }
      await delay(2_000, undefined, { signal: stop.signal }).catch(() => {});
    }
  })();

  return {
    async close() {
      stop.abort();
      await settleShutdown([
        () => worker.close(),
        () => dispatch.finally(async () => {
          producer.disconnect();
          await queue?.close();
        }),
      ]);
    },
  };
}
