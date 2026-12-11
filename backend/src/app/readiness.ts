import type { RequestHandler } from "express";

export function createReadinessHandler({
  database, cache, timeoutMs = 1000, isStopping = () => false,
}: { database: () => Promise<boolean>; cache: () => Promise<boolean>; timeoutMs?: number; isStopping?: () => boolean }): RequestHandler {
  let inFlight: Promise<boolean> | undefined;

  function probe() {
    if (inFlight) return inFlight;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const checked = Promise.allSettled([Promise.resolve().then(database), Promise.resolve().then(cache)])
      .then(results => results.every(result => result.status === "fulfilled" && result.value));
    const deadline = new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), timeoutMs); });
    inFlight = Promise.race([checked, deadline]);
    void checked.then(() => {
      clearTimeout(timer);
      inFlight = undefined;
    });
    return inFlight;
  }

  return async (_request, response) => {
    const ready = !isStopping() && await probe() && !isStopping();
    response.setHeader("Cache-Control", "no-store");
    response.status(ready ? 200 : 503).json({ status: ready ? "ready" : "not-ready" });
  };
}
