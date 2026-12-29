import cluster from 'node:cluster';
import os from 'node:os';
import { logger } from './utils/logger.js';

const workers = Math.max(
  1,
  Number(process.env.CLUSTER_WORKERS || Math.min(os.cpus().length, 4))
);

if (cluster.isPrimary && workers > 1) {
  logger.info('Starting CriSco cluster primary', { workers });
  for (let i = 0; i < workers; i += 1) {
    cluster.fork();
  }
  cluster.on('exit', (worker, code, signal) => {
    logger.warn('Cluster worker exited, spawning replacement', {
      pid: worker.process.pid,
      code,
      signal,
    });
    cluster.fork();
  });
} else {
  await import('./index.js');
}
