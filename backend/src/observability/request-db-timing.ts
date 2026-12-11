import { AsyncLocalStorage } from "node:async_hooks";
import { PrismaPg } from "@prisma/adapter-pg";

export const requestDbTiming = new AsyncLocalStorage<{ dbQueryCount: number; dbDurationMs: number }>();

export async function timeDbQuery<T>(run: () => Promise<T>): Promise<T> {
  const timing = requestDbTiming.getStore();
  if (!timing) return run();
  const started = performance.now();
  try {
    return await run();
  } finally {
    timing.dbQueryCount++;
    timing.dbDurationMs += performance.now() - started;
  }
}

type Queryable = Pick<Awaited<ReturnType<PrismaPg["connect"]>>, "queryRaw" | "executeRaw">;

function observeQueries<T extends Queryable>(connection: T): T {
  const query = connection.queryRaw.bind(connection);
  const execute = connection.executeRaw.bind(connection);
  connection.queryRaw = (input) => timeDbQuery(() => query(input));
  connection.executeRaw = (input) => timeDbQuery(() => execute(input));
  return connection;
}

export class ObservedPrismaPg extends PrismaPg {
  override async connect() {
    const driver = observeQueries(await super.connect());
    const start = driver.startTransaction.bind(driver);
    driver.startTransaction = async (...args) => observeQueries(await start(...args));
    return driver;
  }
}
