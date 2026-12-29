import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { trace, SpanStatusCode } from '@opentelemetry/api';
import { NodeTracerProvider, BatchSpanProcessor } from '@opentelemetry/sdk-trace-node';
import { Resource } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { logger } from './logger.js';
import { recordHttpMetric } from './metrics.js';

let initialized = false;

export function initTelemetry(): void {
  if (initialized) return;
  initialized = true;

  const spanProcessors: any[] = [];
  const otlpEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  if (otlpEndpoint) {
    const exporter = new OTLPTraceExporter({
      url: otlpEndpoint.endsWith('/v1/traces') ? otlpEndpoint : `${otlpEndpoint.replace(/\/$/, '')}/v1/traces`,
    });
    spanProcessors.push(new BatchSpanProcessor(exporter));
  }

  const provider = new NodeTracerProvider({
    resource: new Resource({
      [ATTR_SERVICE_NAME]: 'crisco-api',
      [ATTR_SERVICE_VERSION]: '1.0.0',
    }),
    spanProcessors,
  });
  provider.register();
}

export function getTracer() {
  return trace.getTracer('crisco-api', '1.0.0');
}

export interface TracedRequest extends Request {
  requestId?: string;
  traceId?: string;
}

export function telemetryMiddleware(req: TracedRequest, res: Response, next: NextFunction): void {
  const startNs = process.hrtime.bigint();
  const requestId = String(req.headers['x-request-id'] || crypto.randomUUID());
  const tracer = getTracer();
  const span = tracer.startSpan(`HTTP ${req.method} ${req.path}`, {
    attributes: {
      'http.method': req.method,
      'http.target': req.originalUrl,
      'http.request_id': requestId,
    },
  });

  const traceId = span.spanContext().traceId || crypto.randomBytes(16).toString('hex');
  const spanId = span.spanContext().spanId || crypto.randomBytes(8).toString('hex');
  req.requestId = requestId;
  req.traceId = traceId;

  res.setHeader('X-Request-Id', requestId);
  res.setHeader('X-Trace-Id', traceId);
  res.setHeader('traceparent', `00-${traceId}-${spanId}-01`);

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    const roundedMs = Number(durationMs.toFixed(2));
    const routePath = req.route?.path ? `${req.baseUrl || ''}${req.route.path}` : req.path;
    const routeKey = `${req.method} ${routePath}`;

    span.setAttribute('http.status_code', res.statusCode);
    span.setAttribute('http.duration_ms', roundedMs);
    if (res.statusCode >= 500) {
      span.setStatus({ code: SpanStatusCode.ERROR });
    } else {
      span.setStatus({ code: SpanStatusCode.OK });
    }
    span.end();

    recordHttpMetric(routeKey, res.statusCode, roundedMs);

    if (req.path !== '/health' && req.path !== '/metrics') {
      logger.info('http_request', {
        requestId,
        traceId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: roundedMs,
        userId: (req as any).user?.userId || null,
      });
    }
  });

  next();
}
