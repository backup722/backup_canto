import "dotenv/config";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { ROOT_CONTEXT, SpanKind, SpanStatusCode, trace, type Span } from "@opentelemetry/api";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BatchSpanProcessor, SimpleSpanProcessor, TracerProvider, type SpanExporter } from "@opentelemetry/sdk-trace";
import type { RequestHandler } from "express";
import pino, { type DestinationStream, type LoggerOptions } from "pino";
import { createLogDestination } from "./log-destination.js";
import { requestDbTiming } from "./request-db-timing.js";

export type DeliveryOutcome = "completed" | "deferred" | "failed" | "skipped" | "stale";
const receiptPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function roundedDuration(ms: number): number {
  return Number(ms.toFixed(2));
}

function traceFields(span?: Pick<Span, "spanContext">) {
  if (!span) return {};
  const { traceId, spanId } = span.spanContext();
  const ddTraceId = BigInt(`0x${traceId.slice(-16)}`).toString();
  const ddSpanId = BigInt(`0x${spanId}`).toString();
  return { traceId, spanId, "dd.trace_id": ddTraceId, "dd.span_id": ddSpanId };
}

function validateTraceEndpoint(value: string | undefined) {
  if (!value?.trim()) throw new Error("OTEL_EXPORTER_OTLP_TRACES_ENDPOINT is required when tracing is otlp");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid OTLP trace endpoint");
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!(url.protocol === "https:" || (url.protocol === "http:" && loopback))
    || url.username || url.password || url.search || url.hash) throw new Error("Invalid OTLP trace endpoint");
  return url.href;
}

export function createObservability(env: NodeJS.ProcessEnv, destination?: DestinationStream) {
  const service = env.OTEL_SERVICE_NAME?.trim() || "canto-backend";
  const options: LoggerOptions = { level: env.LOG_LEVEL?.trim() || "info", base: { service },
    redact: { paths: ["req", "res", "headers", "body", "query", "url", "err", "error",
      "token", "password", "authorization", "cookie", "apiKey",
      "*.token", "*.password", "*.authorization", "*.cookie", "*.apiKey"], remove: true },
    hooks: { logMethod(args, method) {
      const first = args[0];
      if (first instanceof Error) {
        method.call(this, { event: "log.error" });
        return;
      }
      if (first && typeof first === "object" && "err" in first && args[1] === undefined) {
        method.call(this, first, "");
        return;
      }
      method.apply(this, args);
    } },
  };
  const logger = destination ? pino(options, destination) : pino(options);
  const mode = env.OBSERVABILITY_TRACES?.trim() || "off";
  const localExporter: SpanExporter = {
    export(spans, done) {
      for (const span of spans) {
        if (span.kind === SpanKind.SERVER && span.attributes["app.request_id"]) continue;
        logger.info({ event: "span.completed", name: span.name, attributes: span.attributes, ...traceFields(span),
          parentSpanId: span.parentSpanContext?.spanId, durationMs: roundedDuration(span.duration[0] * 1000 + span.duration[1] / 1_000_000) });
      }
      done({ code: 0 });
    },
    shutdown: async () => {},
  };
  if (!["off", "local", "otlp"].includes(mode)) throw new Error("Invalid OBSERVABILITY_TRACES");
  const provider = mode === "off" ? undefined : new TracerProvider({
    resource: resourceFromAttributes({ "service.name": service }),
    spanProcessors: [mode === "local" ? new SimpleSpanProcessor({ exporter: localExporter })
      : new BatchSpanProcessor({ exporter: new OTLPTraceExporter({ url: validateTraceEndpoint(env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT) }) })],
  });
  const tracer = provider?.getTracer("canto");
  const spans = new AsyncLocalStorage<Span>();
  const http: RequestHandler = (request, response, next) => {
    if (request.method === "OPTIONS") return next();
    const timing = { dbQueryCount: 0, dbDurationMs: 0 };
    const started = performance.now();
    const requestId = randomUUID();
    const span = tracer?.startSpan("http.request", { kind: SpanKind.SERVER, attributes: {
      "http.request.method": request.method, "app.request_id": requestId,
    } });
    response.locals.requestId = requestId;
    response.setHeader("X-Request-Id", requestId);
    response.once("close", () => {
      const aborted = !response.writableFinished;
      const status = aborted ? 499 : response.statusCode;
      const routePath: unknown = request.route?.path;
      const route = typeof routePath === "string" ? routePath : "unmatched";
      const receipt = response.locals.receiptId;
      const receiptId = typeof receipt === "string" && receiptPattern.test(receipt) ? receipt : undefined;
      span?.updateName(`${request.method} ${route}`);
      span?.setAttributes({ "http.response.status_code": status, "http.route": route });
      if (receiptId) span?.setAttribute("app.receipt_id", receiptId);
      if (aborted || status >= 500) span?.setStatus({ code: SpanStatusCode.ERROR });
      logger[status >= 500 ? "error" : status >= 400 ? "warn" : "info"]({
        event: "http.request", requestId, route, method: request.method, status, receiptId,
        durationMs: roundedDuration(performance.now() - started), dbQueryCount: timing.dbQueryCount,
        dbDurationMs: roundedDuration(timing.dbDurationMs), ...traceFields(span),
      });
      span?.end();
    });
    requestDbTiming.run(timing, () => span ? spans.run(span, next) : next());
  };

  async function delivery(queue: string, receiptId: string, process: () => Promise<DeliveryOutcome>) {
    const started = performance.now();
    const span = tracer?.startSpan("queue.delivery", { kind: SpanKind.CONSUMER, attributes: {
      "messaging.destination.name": queue, "app.receipt_id": receiptId,
    } });
    let outcome: DeliveryOutcome | "error" = "error";
    try {
      outcome = await (span ? spans.run(span, process) : process());
      return outcome;
    } finally {
      span?.setAttribute("app.outcome", outcome);
      if (outcome === "failed" || outcome === "error") span?.setStatus({ code: SpanStatusCode.ERROR });
      logger[outcome === "failed" || outcome === "error" ? "error" : "info"]({
        event: "queue.delivery", queue, receiptId, outcome, durationMs: roundedDuration(performance.now() - started), ...traceFields(span),
      });
      span?.end();
    }
  }

  async function youtube<T>(request: () => Promise<T>): Promise<T> {
    const parent = spans.getStore();
    const span = tracer?.startSpan("youtube.request", { kind: SpanKind.CLIENT }, parent ? trace.setSpan(ROOT_CONTEXT, parent) : ROOT_CONTEXT);
    try {
      return await request();
    } catch (error) {
      span?.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span?.end();
    }
  }

  return { logger, http, delivery, youtube, shutdown: () => provider?.shutdown(), flush: () => provider?.forceFlush() };
}

export const observability = createObservability(process.env, createLogDestination(process.env));
