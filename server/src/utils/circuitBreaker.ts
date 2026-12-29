import { logger } from './logger.js';

export type BreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerOptions {
  name: string;
  failureThreshold?: number;
  resetTimeoutMs?: number;
  callTimeoutMs?: number;
}

const registry = new Map<string, CircuitBreaker>();

export class CircuitBreaker {
  readonly name: string;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly callTimeoutMs: number;

  private state: BreakerState = 'CLOSED';
  private failures = 0;
  private lastFailureAt = 0;
  private totalTrips = 0;

  constructor(opts: CircuitBreakerOptions) {
    this.name = opts.name;
    this.failureThreshold = opts.failureThreshold ?? 4;
    this.resetTimeoutMs = opts.resetTimeoutMs ?? 30_000;
    this.callTimeoutMs = opts.callTimeoutMs ?? 8_000;
    registry.set(this.name, this);
  }

  getState(): BreakerState {
    if (this.state === 'OPEN' && Date.now() - this.lastFailureAt >= this.resetTimeoutMs) {
      this.state = 'HALF_OPEN';
    }
    return this.state;
  }

  getSnapshot() {
    return {
      name: this.name,
      state: this.getState(),
      failures: this.failures,
      totalTrips: this.totalTrips,
      lastFailureAt: this.lastFailureAt ? new Date(this.lastFailureAt).toISOString() : null,
    };
  }

  private onSuccess(): void {
    this.failures = 0;
    this.state = 'CLOSED';
  }

  private onFailure(err: unknown): void {
    this.failures += 1;
    this.lastFailureAt = Date.now();
    if (this.failures >= this.failureThreshold && this.state !== 'OPEN') {
      this.state = 'OPEN';
      this.totalTrips += 1;
      logger.warn('Circuit breaker opened', {
        breaker: this.name,
        failures: this.failures,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  async execute<T>(fn: () => Promise<T>, fallback?: () => T | Promise<T>): Promise<T> {
    const current = this.getState();
    if (current === 'OPEN') {
      if (fallback) return fallback();
      throw new Error(`Circuit breaker "${this.name}" is OPEN`);
    }

    let timer: NodeJS.Timeout | undefined;
    try {
      const result = await Promise.race([
        fn(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Circuit breaker "${this.name}" timed out after ${this.callTimeoutMs}ms`)),
            this.callTimeoutMs
          );
          timer.unref?.();
        }),
      ]);
      this.onSuccess();
      return result;
    } catch (err) {
      this.onFailure(err);
      if (fallback) return fallback();
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}

export function getCircuitBreakerStates() {
  const out: Record<string, ReturnType<CircuitBreaker['getSnapshot']>> = {};
  for (const [k, br] of registry.entries()) {
    out[k] = br.getSnapshot();
  }
  return out;
}
