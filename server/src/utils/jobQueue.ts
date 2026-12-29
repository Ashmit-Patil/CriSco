import crypto from 'node:crypto';
import { logger } from './logger.js';

export type JobHandler<T = any> = (payload: T) => Promise<void>;

interface QueuedJob<T = any> {
  id: string;
  type: string;
  payload: T;
  attempts: number;
  maxAttempts: number;
}

const handlers = new Map<string, JobHandler>();
const queue: QueuedJob[] = [];
let activeCount = 0;
let processedCount = 0;
let failedCount = 0;
const MAX_CONCURRENCY = 2;

export function registerJobHandler<T = any>(type: string, handler: JobHandler<T>): void {
  handlers.set(type, handler as JobHandler);
}

async function processNext(): Promise<void> {
  if (activeCount >= MAX_CONCURRENCY || queue.length === 0) return;
  const job = queue.shift();
  if (!job) return;

  const handler = handlers.get(job.type);
  if (!handler) {
    failedCount += 1;
    logger.warn('No job handler registered', { jobType: job.type, jobId: job.id });
    void processNext();
    return;
  }

  activeCount += 1;
  try {
    await handler(job.payload);
    processedCount += 1;
  } catch (err) {
    job.attempts += 1;
    if (job.attempts < job.maxAttempts) {
      const backoffMs = 250 * Math.pow(2, job.attempts - 1);
      setTimeout(() => {
        queue.push(job);
        void processNext();
      }, backoffMs).unref?.();
    } else {
      failedCount += 1;
      logger.error('Background job failed permanently', {
        jobType: job.type,
        jobId: job.id,
        attempts: job.attempts,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  } finally {
    activeCount -= 1;
    void processNext();
  }
}

export function enqueueJob<T = any>(
  type: string,
  payload: T,
  options?: { maxAttempts?: number }
): string {
  const id = `job_${crypto.randomUUID().slice(0, 10)}`;
  queue.push({
    id,
    type,
    payload,
    attempts: 0,
    maxAttempts: options?.maxAttempts ?? 3,
  });
  queueMicrotask(() => {
    void processNext();
  });
  return id;
}

export function getJobQueueStats() {
  return {
    queued: queue.length,
    active: activeCount,
    processed: processedCount,
    failed: failedCount,
  };
}
