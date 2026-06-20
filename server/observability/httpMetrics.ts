import { randomUUID } from "crypto";
import { performance } from "perf_hooks";
import type { NextFunction, Request, Response } from "express";

interface RecordedHttpRequest {
  durationMs: number;
  method: string;
  path: string;
  statusCode: number;
}

export interface HttpMetricsSnapshot {
  averageLatencyMs: number;
  byRoute: Record<string, number>;
  byStatusClass: Record<string, number>;
  inflightRequests: number;
  lastRequestAt?: string;
  maxLatencyMs: number;
  p95LatencyMs: number;
  startedAt: string;
  totalRequests: number;
  uptimeSeconds: number;
}

export interface HttpRequestLogEntry {
  durationMs: number;
  identityContext: "enterprise_audit_log";
  level: "error" | "info" | "warn";
  message: "HTTP request completed";
  method: string;
  path: string;
  requestId: string;
  statusCode: number;
  timestamp: string;
}

const requestIdHeader = "x-digentra-request-id";
const maxLatencySamples = 500;
const metricsState = {
  byRoute: new Map<string, number>(),
  byStatusClass: new Map<string, number>(),
  inflightRequests: 0,
  lastRequestAt: undefined as string | undefined,
  latencySamples: [] as number[],
  maxLatencyMs: 0,
  startedAt: new Date(),
  totalLatencyMs: 0,
  totalRequests: 0
};

function sanitizedRequestId(value: unknown): string | undefined {
  const requestId = Array.isArray(value) ? value[0] : value;

  if (typeof requestId !== "string") {
    return undefined;
  }

  const trimmed = requestId.trim();

  return /^[a-zA-Z0-9._:-]{1,120}$/.test(trimmed) ? trimmed : undefined;
}

export function resolveHttpRequestId(request: Request): string {
  return sanitizedRequestId(request.headers[requestIdHeader]) ?? `api_${randomUUID()}`;
}

function routeKey(input: RecordedHttpRequest): string {
  return `${input.method.toUpperCase()} ${input.path}`;
}

function statusClass(statusCode: number): string {
  return `${Math.floor(statusCode / 100)}xx`;
}

function increment(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function percentile(values: number[], percent: number): number {
  if (!values.length) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.ceil((percent / 100) * sorted.length) - 1;

  return Math.round(sorted[Math.max(0, index)]);
}

function rounded(value: number): number {
  return Math.round(value);
}

export function recordHttpRequest(input: RecordedHttpRequest): void {
  metricsState.totalRequests += 1;
  metricsState.totalLatencyMs += input.durationMs;
  metricsState.maxLatencyMs = Math.max(metricsState.maxLatencyMs, input.durationMs);
  metricsState.lastRequestAt = new Date().toISOString();
  metricsState.latencySamples.push(input.durationMs);

  if (metricsState.latencySamples.length > maxLatencySamples) {
    metricsState.latencySamples.shift();
  }

  increment(metricsState.byRoute, routeKey(input));
  increment(metricsState.byStatusClass, statusClass(input.statusCode));
}

function objectFromMap(map: Map<string, number>): Record<string, number> {
  return Object.fromEntries([...map.entries()].sort(([left], [right]) => left.localeCompare(right)));
}

export function getHttpMetricsSnapshot(now = new Date()): HttpMetricsSnapshot {
  return {
    averageLatencyMs: metricsState.totalRequests
      ? rounded(metricsState.totalLatencyMs / metricsState.totalRequests)
      : 0,
    byRoute: objectFromMap(metricsState.byRoute),
    byStatusClass: objectFromMap(metricsState.byStatusClass),
    inflightRequests: metricsState.inflightRequests,
    lastRequestAt: metricsState.lastRequestAt,
    maxLatencyMs: rounded(metricsState.maxLatencyMs),
    p95LatencyMs: percentile(metricsState.latencySamples, 95),
    startedAt: metricsState.startedAt.toISOString(),
    totalRequests: metricsState.totalRequests,
    uptimeSeconds: Math.max(
      0,
      Math.round((now.getTime() - metricsState.startedAt.getTime()) / 1000)
    )
  };
}

export function resetHttpMetricsForTests(): void {
  metricsState.byRoute.clear();
  metricsState.byStatusClass.clear();
  metricsState.inflightRequests = 0;
  metricsState.lastRequestAt = undefined;
  metricsState.latencySamples = [];
  metricsState.maxLatencyMs = 0;
  metricsState.startedAt = new Date();
  metricsState.totalLatencyMs = 0;
  metricsState.totalRequests = 0;
}

export function buildHttpRequestLogEntry(input: {
  durationMs: number;
  method: string;
  path: string;
  requestId: string;
  statusCode: number;
}): HttpRequestLogEntry {
  const level = input.statusCode >= 500 ? "error" : input.statusCode >= 400 ? "warn" : "info";

  return {
    durationMs: rounded(input.durationMs),
    identityContext: "enterprise_audit_log",
    level,
    message: "HTTP request completed",
    method: input.method,
    path: input.path,
    requestId: input.requestId,
    statusCode: input.statusCode,
    timestamp: new Date().toISOString()
  };
}

function logRequestFinished(input: {
  durationMs: number;
  method: string;
  path: string;
  requestId: string;
  statusCode: number;
}): void {
  if (process.env.NODE_ENV === "test" || process.env.SUPPRESS_REQUEST_LOGS === "true") {
    return;
  }

  const entry = buildHttpRequestLogEntry(input);

  console[entry.level === "error" ? "error" : "log"](JSON.stringify(entry));
}

export function createRequestObservabilityMiddleware() {
  return function requestObservabilityMiddleware(
    request: Request,
    response: Response,
    next: NextFunction
  ) {
    const startedAt = performance.now();
    const requestId = resolveHttpRequestId(request);

    request.headers[requestIdHeader] = requestId;
    response.locals.requestId = requestId;
    response.setHeader(requestIdHeader, requestId);
    metricsState.inflightRequests += 1;

    response.on("finish", () => {
      metricsState.inflightRequests = Math.max(0, metricsState.inflightRequests - 1);

      const durationMs = performance.now() - startedAt;
      const path = request.route?.path ? String(request.route.path) : request.path;

      recordHttpRequest({
        durationMs,
        method: request.method,
        path,
        statusCode: response.statusCode
      });
      logRequestFinished({
        durationMs,
        method: request.method,
        path,
        requestId,
        statusCode: response.statusCode
      });
    });

    next();
  };
}
