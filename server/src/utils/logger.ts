import os from 'node:os';

export type LogLevel = 'info' | 'warn' | 'error';

const INSTANCE_ID =
  process.env.RENDER_INSTANCE_ID ||
  process.env.HOSTNAME ||
  `${os.hostname()}-${process.pid}`;

export function getInstanceId(): string {
  return INSTANCE_ID;
}

function writeLog(level: LogLevel, msg: string, meta?: Record<string, unknown>): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    service: 'crisco-api',
    instanceId: INSTANCE_ID,
    msg,
    ...(meta || {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

export const logger = {
  info(msg: string, meta?: Record<string, unknown>): void {
    writeLog('info', msg, meta);
  },
  warn(msg: string, meta?: Record<string, unknown>): void {
    writeLog('warn', msg, meta);
  },
  error(msg: string, meta?: Record<string, unknown>): void {
    writeLog('error', msg, meta);
  },
};
