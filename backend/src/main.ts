import { observability } from "./observability/runtime.js";
import { assertEnvironment } from "./config/environment.js";
import { startServer } from "./app/server.js";

try {
  assertEnvironment();
  await startServer();
} catch (error) {
  const message = error instanceof Error ? error.message : "";
  const configuration = /^(Missing required environment variables: [A-Z0-9_, ]+|Invalid NODE_ENV|Invalid PORT)$/.test(message)
    ? message : undefined;
  observability.logger.error({ event: "server.start_failed", configuration });
  process.exit(1);
}
