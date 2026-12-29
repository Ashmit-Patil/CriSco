const MAX_SAMPLES = 2000;
const ROUTE_MAX_SAMPLES = 400;

interface RouteMetric {
  count: number;
  errorCount: number;
  samples: number[];
}

const latencySamples: number[] = [];
const routeMetrics = new Map<string, RouteMetric>();

let totalRequests = 0;
let error4xxCount = 0;
let error5xxCount = 0;
let cacheHits = 0;
let cacheMisses = 0;
const startedAt = Date.now();

function pushBounded(arr: number[], value: number, limit: number): void {
  arr.push(value);
  if (arr.length > limit) {
    arr.shift();
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

export function recordHttpMetric(routeKey: string, statusCode: number, durationMs: number): void {
  totalRequests += 1;
  if (statusCode >= 500) error5xxCount += 1;
  else if (statusCode >= 400) error4xxCount += 1;

  pushBounded(latencySamples, durationMs, MAX_SAMPLES);

  let rm = routeMetrics.get(routeKey);
  if (!rm) {
    rm = { count: 0, errorCount: 0, samples: [] };
    routeMetrics.set(routeKey, rm);
  }
  rm.count += 1;
  if (statusCode >= 500) rm.errorCount += 1;
  pushBounded(rm.samples, durationMs, ROUTE_MAX_SAMPLES);
}

export function recordCacheOutcome(hit: boolean): void {
  if (hit) cacheHits += 1;
  else cacheMisses += 1;
}

export function getMetricsSnapshot() {
  const sorted = [...latencySamples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const avgMs = sorted.length > 0 ? Number((sum / sorted.length).toFixed(2)) : 0;

  const topRoutes: Record<string, { count: number; errorCount: number; p95Ms: number }> = {};
  for (const [route, rm] of routeMetrics.entries()) {
    const rSorted = [...rm.samples].sort((a, b) => a - b);
    topRoutes[route] = {
      count: rm.count,
      errorCount: rm.errorCount,
      p95Ms: percentile(rSorted, 95),
    };
  }

  const totalCacheOps = cacheHits + cacheMisses;
  return {
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    totalRequests,
    error4xxCount,
    error5xxCount,
    latencyMs: {
      sampleCount: sorted.length,
      avg: avgMs,
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      p99: percentile(sorted, 99),
    },
    cache: {
      hits: cacheHits,
      misses: cacheMisses,
      hitRate: totalCacheOps > 0 ? Number((cacheHits / totalCacheOps).toFixed(3)) : 0,
    },
    routes: topRoutes,
  };
}

export function getPrometheusMetrics(): string {
  const snap = getMetricsSnapshot();
  return [
    '# HELP crisco_http_requests_total Total HTTP requests processed',
    '# TYPE crisco_http_requests_total counter',
    `crisco_http_requests_total ${snap.totalRequests}`,
    '# HELP crisco_http_errors_5xx_total Total HTTP 5xx errors',
    '# TYPE crisco_http_errors_5xx_total counter',
    `crisco_http_errors_5xx_total ${snap.error5xxCount}`,
    '# HELP crisco_http_request_duration_p95_ms Sliding window p95 HTTP API latency in ms',
    '# TYPE crisco_http_request_duration_p95_ms gauge',
    `crisco_http_request_duration_p95_ms ${snap.latencyMs.p95}`,
    '# HELP crisco_http_request_duration_p99_ms Sliding window p99 HTTP API latency in ms',
    '# TYPE crisco_http_request_duration_p99_ms gauge',
    `crisco_http_request_duration_p99_ms ${snap.latencyMs.p99}`,
    '# HELP crisco_cache_hits_total Total cache hits',
    '# TYPE crisco_cache_hits_total counter',
    `crisco_cache_hits_total ${snap.cache.hits}`,
  ].join('\n');
}
