import { constants, mkdirSync, openSync } from "node:fs";
import pino from "pino";

export function createLogDestination(env: NodeJS.ProcessEnv, directory = new URL("../../logs/", import.meta.url)) {
  const mode = env.LOG_DESTINATION ?? (env.NODE_ENV === "test" ? "stdout" : "file");
  if (mode === "stdout") return undefined;
  if (mode !== "file") throw new Error("Invalid LOG_DESTINATION");

  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const fd = openSync(new URL("backend.jsonl", directory),
    constants.O_APPEND | constants.O_CREAT | constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0), 0o600);
  return pino.destination({ dest: fd, sync: true });
}
